# EduTrack

A responsive class-management app for a teacher and their students: **Courses**, **Attendance**, **History** and **Homework**. Built with React, Vite, Tailwind CSS and Supabase.

## Quick start (demo mode)

```bash
npm install
npm run dev
```

Open the printed URL (usually http://localhost:5173). With no Supabase keys set, EduTrack runs in **demo mode**: sample data is saved in your browser's localStorage, so you can try everything straight away.

| Role | Email | Password |
|---|---|---|
| Teacher | teacher@edutrack.com | teacher123 |
| Student | student@edutrack.com | student123 |

Use "Reset demo data" in the yellow banner to restore the sample data. Demo mode keeps uploaded files in the browser, which has about 5 MB of space, so use small files there.

## Using a real backend (Supabase)

1. Create a project at https://supabase.com.
2. Open **SQL Editor**, paste in `supabase/schema.sql` and run it. This creates the tables, security rules and the `edutrack` storage bucket.
3. Copy `.env.example` to `.env` and fill in your project URL and anon key (Project Settings > API):
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
4. Create logins under **Authentication > Users > Add user**, then link each one to a row in `public.users` using the example SQL at the bottom of `schema.sql`. A teacher needs `role = 'teacher'`. A student needs `role = 'student'` and a `student_id` pointing at their row in `students`.
5. Restart `npm run dev`. The demo banner disappears.

## Passwords

- **Change password:** open **Profile** (the last tab, or tap your name). Enter the current password, then the new one twice. New passwords need at least 8 characters with a letter and a number.
- **Forgot password:** on the login screen, tap "Forgot password?" and enter your email. With Supabase connected, a reset link is emailed. Opening it shows a "Set a new password" screen. In demo mode no email is sent, so the reset code is shown on screen.
- **Supabase setup for reset emails:** in your Supabase project go to **Authentication > URL Configuration** and add your app's address (for local use, `http://localhost:5173`, and later your live address) to **Redirect URLs**, and set the **Site URL**. Reset emails use the default Supabase email service, which is limited to a few emails per hour. For real use, add your own SMTP provider under **Authentication > SMTP Settings**. You can also raise the minimum password length under **Authentication > Providers > Email**.

## Creating student logins

Students cannot sign themselves up. The teacher creates their logins from the app: **Attendance > Manage students**.

- **Add student:** fill in the details, keep "Create a login" ticked, and choose whether to email the student a link to set their password, or to get a link you share yourself (for example on WhatsApp).
- **Import from CSV:** pick a file with the columns `name,roll,class,section,email` (class is 6 to 12). The app shows a preview and flags problems (missing email, repeated roll number, student already exists) before anything is created.
- **Create login / Resend invite:** buttons next to each student in the list. Use "Create login" for students added earlier without one, and "Resend invite" if a link expired.
- **Delete:** deleting a student also deletes their login.

### One-time setup (real Supabase mode)

Creating accounts needs a secret key, so it runs in a small Supabase Edge Function (`supabase/functions/create-student`) rather than in the browser. The function checks that the person calling it is signed in as a teacher.

1. Install the Supabase CLI (https://supabase.com/docs/guides/cli) and sign in: `supabase login`.
2. From this folder: `supabase link --project-ref YOUR_PROJECT_REF` (the ref is in your project's URL).
3. Deploy: `supabase functions deploy create-student`. Supabase supplies the secret keys to the function automatically. Do not put them in `.env`.
4. Make sure your own teacher login exists with `role = 'teacher'` (see the bottom of `schema.sql`).

Emails: the free built-in Supabase email service sends only a few emails per hour. For a class, add your own provider under **Authentication > SMTP Settings**, or untick "email" and share the links yourself. If an email can't be sent, the app automatically gives you the link instead. Setup links expire after about an hour (a setting under **Authentication > Providers > Email**); a student with an expired link can tap "Forgot password?" on the sign-in screen.

In demo mode no emails are sent. The app shows a temporary password for each new student instead.

## Folder structure

```
edutrack/
├─ index.html
├─ package.json, vite.config.js, tailwind.config.js, postcss.config.js
├─ .env.example
├─ supabase/schema.sql          tables, RLS policies, storage bucket
└─ src/
   ├─ main.jsx, App.jsx         app shell + side/bottom navigation
   ├─ index.css                 Tailwind + shared button/input styles
   ├─ lib/
   │  ├─ supabase.js            client + demo-mode switch
   │  ├─ db.js                  data layer (localStorage demo OR Supabase) + auth
   │  ├─ seed.js, pdf.js        demo data and sample PDFs
   │  └─ utils.js               dates, file validation
   └─ components/
      ├─ Login.jsx, ui.jsx, Calendar.jsx
      ├─ Courses.jsx, Attendance.jsx, History.jsx, Homework.jsx
```

## What each role can do

- **Classes 6 to 12:** every course belongs to one class. The teacher picks the class when creating a course and can filter the Courses tab by class. Students see only the courses and PDFs for their own class, which comes from the Class field in the student list (Attendance > Manage students).
- **Teacher:** create, edit and delete courses and PDFs, manage the student list, mark attendance by date, view per-student history (with CSV export), create assignments, and grade submissions with marks and feedback.
- **Student:** view and download course PDFs, see homework with Pending / Submitted / Overdue labels, upload or re-upload work (PDF, PNG or JPG, max 10 MB) until the due date, and see marks and feedback.

## Notes

- Course PDFs and assignment papers are limited to 20 MB each. Submissions are limited to 10 MB.
- After the due date, students can no longer submit or change work. To allow late submissions, relax the `closed` check in `src/components/Homework.jsx`.
- The storage bucket is public so links work in the PDF viewer. Anyone with a file's URL can open it. For private files, switch the bucket to private and use signed URLs.
- Attendance is unique per student per day, so saving a date again updates it.
