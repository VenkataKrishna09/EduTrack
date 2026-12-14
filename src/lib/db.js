// One small data layer used by the whole app.
// Demo mode  -> everything is stored in localStorage (seeded with sample data).
// Real mode  -> the same calls go to Supabase (tables + storage bucket).
import { supabase, isDemo, BUCKET } from './supabase'
import { buildSeed } from './seed'
import { isEmail, normalizeStudent } from './utils'

const KEY = 'edutrack_demo_v2'
const SESSION = 'edutrack_demo_session'
const uid = () => crypto.randomUUID()

function save(d) {
  try {
    localStorage.setItem(KEY, JSON.stringify(d))
  } catch {
    throw new Error('Browser storage is full. Use a smaller file in demo mode, or connect Supabase for real storage.')
  }
}
function load() {
  const raw = localStorage.getItem(KEY)
  if (raw) return JSON.parse(raw)
  const seed = buildSeed()
  save(seed)
  return seed
}

// Mirrors the "on delete cascade" rules in the SQL schema.
const CASCADE = {
  students: [['attendance', 'student_id'], ['submissions', 'student_id'], ['users', 'student_id']],
  courses: [['course_files', 'course_id']],
  assignments: [['submissions', 'assignment_id']],
}

const demo = {
  async list(t, where = {}) {
    const d = load()
    return (d[t] || []).filter((r) => Object.entries(where).every(([k, v]) => r[k] === v))
  },
  async insert(t, row) {
    const d = load()
    const r = { id: uid(), created_at: new Date().toISOString(), ...row }
    d[t].push(r)
    save(d)
    return r
  },
  async update(t, id, patch) {
    const d = load()
    const i = d[t].findIndex((r) => r.id === id)
    if (i < 0) throw new Error('Record not found')
    d[t][i] = { ...d[t][i], ...patch }
    save(d)
    return d[t][i]
  },
  async remove(t, id) {
    const d = load()
    d[t] = d[t].filter((r) => r.id !== id)
    ;(CASCADE[t] || []).forEach(([child, key]) => {
      d[child] = d[child].filter((r) => r[key] !== id)
    })
    save(d)
  },
  async saveAttendance(date, records) {
    const d = load()
    d.attendance = d.attendance.filter((r) => r.date !== date)
    records.forEach((r) =>
      d.attendance.push({ id: uid(), created_at: new Date().toISOString(), date, ...r })
    )
    save(d)
  },
  async upload(file) {
    const url = await new Promise((resolve, reject) => {
      const fr = new FileReader()
      fr.onload = () => resolve(fr.result)
      fr.onerror = () => reject(new Error('Could not read the file'))
      fr.readAsDataURL(file)
    })
    return { url, name: file.name, size: file.size }
  },
  async removeFile() {},

  // ---- student logins (demo version: no email is sent, a temporary password is returned) ----
  async createStudents(items, { onProgress } = {}) {
    const out = []
    for (const it of items) {
      out.push(demoCreateOne(it))
      onProgress?.(out.length, items.length)
    }
    return out
  },
  async inviteStudents(ids) {
    const d = load()
    const out = ids.map((id) => {
      const u = d.users.find((x) => x.student_id === id)
      if (!u) return { ok: false, name: '', email: '', message: 'This student has no login yet' }
      u.password = tempPassword()
      return { ok: true, name: u.name, email: u.email, message: 'New temporary password set', tempPassword: u.password }
    })
    save(d)
    return out
  },
  async removeStudentLogin(id) {
    return demo.remove('students', id)
  },
}

const tempPassword = () => 'Ed' + Math.random().toString(36).slice(2, 8) + Math.floor(10 + Math.random() * 90)
const failed = (it, message) => ({ ok: false, name: it.name || '', email: it.email || '', message })

function demoCreateOne(it) {
  const d = load()
  let st
  let email
  if (it.student_id) {
    st = d.students.find((s) => s.id === it.student_id)
    if (!st) return failed(it, 'Student not found')
    email = String(it.email || st.email || '').trim().toLowerCase()
    if (!isEmail(email)) return failed(st, 'Add a valid email for this student first')
  } else {
    const n = normalizeStudent(it)
    if (n.error) return failed(it, n.error)
    if (d.students.some((s) => String(s.roll) === n.roll && (s.class_name || '') === n.class_name)) {
      return failed(n, `Roll ${n.roll} already exists in ${n.class_name}`)
    }
    email = n.email
    st = { id: uid(), created_at: new Date().toISOString(), name: n.name, roll: n.roll, class_name: n.class_name, email }
  }
  if (d.users.some((u) => u.student_id === st.id)) return failed(st, 'This student already has a login')
  if (d.users.some((u) => u.email === email)) return failed({ name: st.name, email }, 'An account with this email already exists')
  if (!it.student_id) d.students.push(st)
  st.email = email
  const pw = tempPassword()
  d.users.push({ id: uid(), email, password: pw, name: st.name, role: 'student', student_id: st.id })
  save(d)
  return { ok: true, name: st.name, email, message: 'Login created', tempPassword: pw }
}

// Calls the "create-student" Edge Function (see supabase/functions). Only teachers are allowed.
async function callFn(body) {
  const { data, error } = await supabase.functions.invoke('create-student', { body })
  if (error) {
    let msg = error.message
    try {
      const j = await error.context.json()
      if (j?.error) msg = j.error
    } catch {
      /* keep the default message */
    }
    if (error.name === 'FunctionsFetchError' || error.context?.status === 404) {
      msg = 'The "create-student" function is not deployed yet. Follow "Creating student logins" in the README.'
    }
    throw new Error(msg)
  }
  if (data?.error) throw new Error(data.error)
  return data.results
}
const appUrl = () => window.location.origin + window.location.pathname

const sb = {
  async list(t, where = {}) {
    let q = supabase.from(t).select('*')
    Object.entries(where).forEach(([k, v]) => {
      q = q.eq(k, v)
    })
    const { data, error } = await q
    if (error) throw error
    return data
  },
  async insert(t, row) {
    const { data, error } = await supabase.from(t).insert(row).select().single()
    if (error) throw error
    return data
  },
  async update(t, id, patch) {
    const { data, error } = await supabase.from(t).update(patch).eq('id', id).select().single()
    if (error) throw error
    return data
  },
  async remove(t, id) {
    const { error } = await supabase.from(t).delete().eq('id', id)
    if (error) throw error
  },
  async saveAttendance(date, records) {
    const rows = records.map((r) => ({ ...r, date }))
    const { error } = await supabase.from('attendance').upsert(rows, { onConflict: 'student_id,date' })
    if (error) throw error
  },
  async upload(file, folder) {
    const safe = file.name.replace(/[^\w.\-]+/g, '_')
    const path = `${folder}/${Date.now()}-${safe}`
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type })
    if (error) throw error
    const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
    return { url: data.publicUrl, name: file.name, size: file.size }
  },
  async removeFile(url) {
    const part = url?.split(`/${BUCKET}/`)[1]
    if (part) await supabase.storage.from(BUCKET).remove([decodeURIComponent(part)])
  },

  // ---- student logins (real version: an Edge Function creates the accounts) ----
  async createStudents(items, { sendEmail = true, onProgress } = {}) {
    const out = []
    for (let i = 0; i < items.length; i += 20) {
      const chunk = items.slice(i, i + 20)
      try {
        out.push(...(await callFn({ students: chunk, sendEmail, redirectTo: appUrl() })))
      } catch (e) {
        out.push(...chunk.map((it) => ({ ok: false, name: it.name || '', email: it.email || '', message: e.message })))
      }
      onProgress?.(Math.min(i + 20, items.length), items.length)
    }
    return out
  },
  async inviteStudents(ids, { sendEmail = true } = {}) {
    return callFn({ action: 'invite', students: ids.map((student_id) => ({ student_id })), sendEmail, redirectTo: appUrl() })
  },
  async removeStudentLogin(id) {
    const [r] = await callFn({ action: 'delete', students: [{ student_id: id }] })
    if (!r?.ok) throw new Error(r?.message || 'Could not delete the student')
  },
}

export const db = isDemo ? demo : sb

export const resetDemo = () => localStorage.removeItem(KEY)

const publicUser = ({ password, ...u }) => u

async function profile(id) {
  const { data, error } = await supabase.from('users').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('No profile found for this account. Add a row for it in the users table.')
  return data
}

// Demo mode only: there is no email service, so reset codes are kept in memory.
const demoCodes = {}

export const auth = {
  async current() {
    if (isDemo) {
      const id = localStorage.getItem(SESSION)
      if (!id) return null
      const [u] = await demo.list('users', { id })
      return u ? publicUser(u) : null
    }
    const { data } = await supabase.auth.getSession()
    return data.session ? profile(data.session.user.id) : null
  },
  async login(email, password) {
    email = email.trim().toLowerCase()
    if (isDemo) {
      const [u] = (await demo.list('users')).filter((x) => x.email === email && x.password === password)
      if (!u) throw new Error('Invalid email or password')
      localStorage.setItem(SESSION, u.id)
      return publicUser(u)
    }
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    try {
      return await profile(data.user.id)
    } catch (e) {
      await supabase.auth.signOut()
      throw e
    }
  },
  async logout() {
    if (isDemo) localStorage.removeItem(SESSION)
    else await supabase.auth.signOut()
  },

  // Forgot password. Real mode emails a reset link (the same answer is shown whether or not
  // the address has an account). Demo mode returns a code to show on screen instead.
  async requestReset(email) {
    email = email.trim().toLowerCase()
    if (!email) throw new Error('Enter your email address.')
    if (isDemo) {
      const [u] = (await demo.list('users')).filter((x) => x.email === email)
      if (!u) return {}
      const demoCode = String(Math.floor(100000 + Math.random() * 900000))
      demoCodes[email] = demoCode
      return { demoCode }
    }
    const redirectTo = window.location.origin + window.location.pathname
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
    if (error) throw error
    return {}
  },

  // Demo mode only: finish a reset using the on-screen code.
  async resetWithCode(email, code, password) {
    email = email.trim().toLowerCase()
    if (!demoCodes[email] || demoCodes[email] !== String(code).trim()) throw new Error('That code is not correct or has expired.')
    const [u] = (await demo.list('users')).filter((x) => x.email === email)
    if (!u) throw new Error('Account not found.')
    await demo.update('users', u.id, { password })
    delete demoCodes[email]
  },

  // Real mode: runs after the user opens the link from the reset email.
  async setNewPassword(password) {
    if (isDemo) throw new Error('Not available in demo mode.')
    const { error } = await supabase.auth.updateUser({ password })
    if (error) throw error
  },

  // Change password from the Profile page. The current password is checked first.
  async changePassword(current, next) {
    if (isDemo) {
      const id = localStorage.getItem(SESSION)
      const [u] = await demo.list('users', { id })
      if (!u) throw new Error('Please sign in again.')
      if (u.password !== current) throw new Error('Your current password is not correct.')
      await demo.update('users', u.id, { password: next })
      return
    }
    const { data } = await supabase.auth.getUser()
    const email = data?.user?.email
    if (!email) throw new Error('Please sign in again.')
    const { error: bad } = await supabase.auth.signInWithPassword({ email, password: current })
    if (bad) throw new Error('Your current password is not correct.')
    const { error } = await supabase.auth.updateUser({ password: next })
    if (error) throw error
  },

  // Calls cb when the user arrives from a password-reset email. Returns an unsubscribe function.
  onRecovery(cb) {
    if (isDemo) return () => {}
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') cb()
    })
    return () => data.subscription.unsubscribe()
  },
}
