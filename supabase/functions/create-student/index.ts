// Supabase Edge Function: create-student
//
// Lets a signed-in TEACHER create student logins from the app. The browser can never hold the
// service-role key, so the privileged work happens here. Actions (body.action):
//   (none)   create student record(s) + login(s)      body.students = [{ name, roll, grade, section, email }]
//                                                      or [{ student_id, email? }] for an existing student
//   "invite" send a new setup link to students that already have a login   [{ student_id }]
//   "delete" delete a student's login and student record                   [{ student_id }]
// Other body fields: sendEmail (default true), redirectTo (the app's address).
//
// Deploy:  supabase functions deploy create-student      (see README)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const MAX_ITEMS = 50

type Result = {
  ok: boolean
  name: string
  email: string
  message: string
  emailed?: boolean
  link?: string
}
// deno-lint-ignore no-explicit-any
type Item = Record<string, any>

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  const url = Deno.env.get('SUPABASE_URL')!
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

  // 1. Who is calling? Must be a signed-in user whose role is "teacher".
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: auth, error: authError } = await userClient.auth.getUser()
  if (authError || !auth?.user) return json({ error: 'Please sign in again.' }, 401)

  
const admin = createClient(url, serviceKey, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
  },
})

const { data: me, error: profileError } = await admin
  .from('users')
  .select('id, email, role')
  .eq('id', auth.user.id)
  .maybeSingle()

if (profileError) {
  console.error('Teacher profile lookup failed:', profileError)
  return json({
    error: 'Could not verify teacher profile.',
    details: profileError.message,
  }, 500)
}

console.log('Authenticated user ID:', auth.user.id)
console.log('Teacher profile:', me)

if (!me) {
  return json({
    error: 'No matching profile found for this login.',
    userId: auth.user.id,
  }, 403)
}

if (me.role !== 'teacher') {
  return json({
    error: 'This account is not registered as a teacher.',
    role: me.role,
  }, 403)
}

  // 2. Read and check the request.
  let body: Item
  try {
    body = await req.json()
  } catch {
    return json({ error: 'The request was not valid.' }, 400)
  }
  const action = body.action === 'invite' || body.action === 'delete' ? body.action : 'create'
  const items: Item[] = Array.isArray(body.students) ? body.students : []
  if (!items.length) return json({ error: 'No students were sent.' }, 400)
  if (items.length > MAX_ITEMS) return json({ error: `Send at most ${MAX_ITEMS} students at a time.` }, 400)
  const sendEmail = body.sendEmail !== false
  const redirectTo =
    typeof body.redirectTo === 'string' && /^https?:\/\//.test(body.redirectTo) ? body.redirectTo : undefined

  // Plain client (no user token) used to send the standard "reset password" email.
  const mailer = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })

  const msg = (e: unknown) => String((e as Error)?.message ?? e)

  const makeLink = async (email: string): Promise<string> => {
    const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email, options: { redirectTo } })
    if (error) throw error
    return data.properties.action_link as string
  }

  // Sends the student a link to set their password, or returns the link for the teacher to share.
  // Only one of the two happens, because a newer link replaces an older one.
  const giveAccess = async (email: string, lead: string): Promise<Partial<Result>> => {
    if (sendEmail) {
      const { error } = await mailer.auth.resetPasswordForEmail(email, { redirectTo })
      if (!error) return { emailed: true, message: `${lead} A link to set a password was emailed.` }
      return {
        emailed: false,
        link: await makeLink(email),
        message: `${lead} The email could not be sent (${error.message}), so share the link below instead.`,
      }
    }
    return { emailed: false, link: await makeLink(email), message: `${lead} Share the link below so they can set a password.` }
  }

  const loginOf = async (studentId: string) => {
    const { data } = await admin.from('users').select('id, email, name, role').eq('student_id', studentId).maybeSingle()
    return data as { id: string; email: string; name: string; role: string } | null
  }

  // 3. Handle one student at a time, undoing partial work if a step fails.
  const handle = async (it: Item): Promise<Result> => {
    const fail = (name: string, email: string, message: string): Result => ({ ok: false, name, email, message })
    try {
      // ----- delete -----
      if (action === 'delete') {
        const id = String(it.student_id ?? '')
        if (!id) return fail('', '', 'No student was given.')
        const login = await loginOf(id)
        if (login) {
          if (login.role !== 'student') return fail(login.name, login.email, 'That login is not a student account.')
          const { error } = await admin.auth.admin.deleteUser(login.id)
          if (error) return fail(login.name, login.email, `Could not delete the login: ${error.message}`)
        }
        const { error } = await admin.from('students').delete().eq('id', id)
        if (error) return fail(login?.name ?? '', login?.email ?? '', `Could not delete the student: ${error.message}`)
        return { ok: true, name: login?.name ?? '', email: login?.email ?? '', message: 'Student and login deleted.' }
      }

      // ----- invite (resend) -----
      if (action === 'invite') {
        const id = String(it.student_id ?? '')
        const login = id ? await loginOf(id) : null
        if (!login) return fail('', '', 'This student has no login yet.')
        const out = await giveAccess(login.email, 'Invite ready.')
        return { ok: true, name: login.name, email: login.email, message: out.message ?? '', emailed: out.emailed, link: out.link }
      }

      // ----- create -----
      let studentId: string
      let name: string
      let email: string
      let createdStudent = false

      if (it.student_id) {
        const { data: st } = await admin.from('students').select('id, name, email').eq('id', String(it.student_id)).maybeSingle()
        if (!st) return fail('', '', 'Student not found.')
        studentId = st.id
        name = st.name
        email = String(it.email || st.email || '').trim().toLowerCase()
        if (!EMAIL_RE.test(email)) return fail(name, email, 'Add a valid email address for this student first.')
        if (await loginOf(studentId)) return fail(name, email, 'This student already has a login.')
        if (email !== (st.email ?? '')) await admin.from('students').update({ email }).eq('id', studentId)
      } else {
        name = String(it.name ?? '').trim()
        const roll = String(it.roll ?? '').trim()
        const grade = Number(it.grade)
        const section = String(it.section ?? '').trim()
        email = String(it.email ?? '').trim().toLowerCase()
        if (!name || name.length > 100) return fail(name, email, 'Name is missing or too long.')
        if (!roll || roll.length > 20) return fail(name, email, 'Roll number is missing or too long.')
        if (!Number.isInteger(grade) || grade < 6 || grade > 12) return fail(name, email, 'Class must be between 6 and 12.')
        if (section.length > 10) return fail(name, email, 'Section is too long.')
        if (!EMAIL_RE.test(email)) return fail(name, email, 'Email is missing or not valid.')
        const className = `Class ${grade}${section ? '-' + section : ''}`

        const { data: dup } = await admin.from('students').select('id').eq('roll', roll).eq('class_name', className).maybeSingle()
        if (dup) return fail(name, email, `Roll ${roll} already exists in ${className}.`)

        const { data: st, error } = await admin
          .from('students')
          .insert({ name, roll, class_name: className, email })
          .select('id')
          .single()
        if (error || !st) return fail(name, email, `Could not save the student: ${error?.message ?? 'unknown error'}`)
        studentId = st.id
        createdStudent = true
      }

      const undoStudent = async () => {
        if (createdStudent) await admin.from('students').delete().eq('id', studentId)
      }

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
        user_metadata: { name },
      })
      if (createError || !created?.user) {
        await undoStudent()
        const m = msg(createError)
        return fail(name, email, /already|registered|exists/i.test(m) ? 'An account with this email already exists.' : `Could not create the login: ${m}`)
      }

      const { error: linkError } = await admin
        .from('users')
        .insert({ id: created.user.id, email, name, role: 'student', student_id: studentId })
      if (linkError) {
        await admin.auth.admin.deleteUser(created.user.id)
        await undoStudent()
        return fail(name, email, `Could not link the login: ${linkError.message}`)
      }

      const out = await giveAccess(email, 'Login created.')
      return { ok: true, name, email, message: out.message ?? 'Login created.', emailed: out.emailed, link: out.link }
    } catch (e) {
      return fail(String(it.name ?? ''), String(it.email ?? ''), msg(e))
    }
  }

  const results: Result[] = []
  for (const it of items) results.push(await handle(it))
  return json({ results })
})
