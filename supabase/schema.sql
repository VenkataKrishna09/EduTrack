-- EduTrack schema for Supabase. Run this once in the Supabase SQL editor.

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table public.students (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  roll text not null,
  class_name text,
  email text,
  created_at timestamptz default now()
);

-- A roll number can only be used once per class.
create unique index students_roll_per_class on public.students (roll, coalesce(class_name, ''));

-- One row per login. id must match the auth user's id.
create table public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  name text,
  role text not null default 'student' check (role in ('teacher', 'student')),
  student_id uuid references public.students(id) on delete set null,
  created_at timestamptz default now()
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  grade int not null check (grade between 6 and 12),  -- the class (6 to 12) this course is for
  title text not null,
  subject text,
  description text,
  created_at timestamptz default now()
);

create table public.course_files (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  name text not null,
  file_url text not null,
  size bigint,
  created_at timestamptz default now()
);

create table public.attendance (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  date date not null,
  status text not null check (status in ('present', 'absent')),
  created_at timestamptz default now(),
  unique (student_id, date)
);

create table public.assignments (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  due_date date not null,
  paper_name text,
  paper_url text,
  created_at timestamptz default now()
);

create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null references public.assignments(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  file_name text not null,
  file_url text not null,
  submitted_at timestamptz default now(),
  marks numeric,
  feedback text,
  created_at timestamptz default now(),
  unique (assignment_id, student_id)
);

-- ---------- helper functions ----------
create or replace function public.is_teacher() returns boolean
language sql security definer set search_path = public stable as $$
  select exists (select 1 from public.users where id = auth.uid() and role = 'teacher')
$$;

create or replace function public.my_student_id() returns uuid
language sql security definer set search_path = public stable as $$
  select student_id from public.users where id = auth.uid()
$$;

-- The signed-in student's class number (6 to 12), read from students.class_name ("Class 10-A" -> 10).
create or replace function public.my_grade() returns int
language sql security definer set search_path = public stable as $$
  select nullif(substring(class_name from '\d+'), '')::int
  from public.students where id = (select student_id from public.users where id = auth.uid())
$$;

-- Students may not change their own marks or feedback.
create or replace function public.protect_grades() returns trigger
language plpgsql as $$
begin
  if not public.is_teacher() then
    new.marks := old.marks;
    new.feedback := old.feedback;
  end if;
  return new;
end $$;

create trigger submissions_protect_grades
  before update on public.submissions
  for each row execute function public.protect_grades();

-- ---------- row level security ----------
alter table public.users enable row level security;
alter table public.students enable row level security;
alter table public.courses enable row level security;
alter table public.course_files enable row level security;
alter table public.attendance enable row level security;
alter table public.assignments enable row level security;
alter table public.submissions enable row level security;

create policy "users: read own or teacher" on public.users for select using (id = auth.uid() or public.is_teacher());
create policy "users: teacher manages" on public.users for all using (public.is_teacher()) with check (public.is_teacher());

create policy "students: signed-in read" on public.students for select to authenticated using (true);
create policy "students: teacher manages" on public.students for all using (public.is_teacher()) with check (public.is_teacher());

-- Students see only the courses and PDFs for their own class. Teachers see everything.
create policy "courses: own class or teacher read" on public.courses for select to authenticated
  using (public.is_teacher() or grade = public.my_grade());
create policy "courses: teacher manages" on public.courses for all using (public.is_teacher()) with check (public.is_teacher());

create policy "course_files: own class or teacher read" on public.course_files for select to authenticated
  using (public.is_teacher() or exists (
    select 1 from public.courses c where c.id = course_id and c.grade = public.my_grade()
  ));
create policy "course_files: teacher manages" on public.course_files for all using (public.is_teacher()) with check (public.is_teacher());

create policy "attendance: own or teacher read" on public.attendance for select using (student_id = public.my_student_id() or public.is_teacher());
create policy "attendance: teacher manages" on public.attendance for all using (public.is_teacher()) with check (public.is_teacher());

create policy "assignments: signed-in read" on public.assignments for select to authenticated using (true);
create policy "assignments: teacher manages" on public.assignments for all using (public.is_teacher()) with check (public.is_teacher());

create policy "submissions: own or teacher read" on public.submissions for select using (student_id = public.my_student_id() or public.is_teacher());
create policy "submissions: student insert own" on public.submissions for insert
  with check (student_id = public.my_student_id() and marks is null and feedback is null);
create policy "submissions: student update own" on public.submissions for update
  using (student_id = public.my_student_id()) with check (student_id = public.my_student_id());
create policy "submissions: teacher manages" on public.submissions for all using (public.is_teacher()) with check (public.is_teacher());

-- ---------- file storage ----------
insert into storage.buckets (id, name, public) values ('edutrack', 'edutrack', true)
on conflict (id) do nothing;

create policy "edutrack: public read" on storage.objects for select using (bucket_id = 'edutrack');
create policy "edutrack: signed-in upload" on storage.objects for insert to authenticated with check (bucket_id = 'edutrack');
create policy "edutrack: signed-in delete" on storage.objects for delete to authenticated using (bucket_id = 'edutrack');

-- Already ran an older version of this file? Add the class column and new rules with:
--   alter table public.courses add column grade int check (grade between 6 and 12);
--   update public.courses set grade = 10;            -- or set each course's real class
--   alter table public.courses alter column grade set not null;
--   (then drop the old "signed-in read" policies on courses and course_files and re-create them as above)

-- ---------- create your logins ----------
-- 1. In Supabase: Authentication > Users > Add user (email + password) for the teacher and each student.
-- 2. Then link each login with a row here (replace the ids/emails):
--
-- insert into public.users (id, email, name, role)
-- values ('<TEACHER_AUTH_USER_ID>', 'teacher@school.com', 'Mrs. Kapoor', 'teacher');
--
-- insert into public.students (name, roll, class_name, email) values ('Aarav Sharma', '1', 'Class 10-A', 'aarav@school.com');
-- insert into public.users (id, email, name, role, student_id)
-- values ('<STUDENT_AUTH_USER_ID>', 'aarav@school.com', 'Aarav Sharma', 'student',
--         (select id from public.students where email = 'aarav@school.com'));
