import { useCallback, useEffect, useState } from 'react'
import { db } from '../lib/db'
import { isDemo } from '../lib/supabase'
import { GRADES, byRoll, fmtDate, isEmail, splitClass, todayStr } from '../lib/utils'
import Calendar from './Calendar'
import { ImportModal, ResultsModal } from './StudentLogins'
import { Badge, Empty, Modal, Spinner, run, toast, useConfirm } from './ui'

const blank = { name: '', roll: '', grade: '', section: '', email: '', createLogin: true, sendEmail: true }

export default function Attendance() {
  const [students, setStudents] = useState(null)
  const [date, setDate] = useState(todayStr())
  const [present, setPresent] = useState({}) // student_id -> true/false
  const [saved, setSaved] = useState(false)
  const [marks, setMarks] = useState({})
  const [saving, setSaving] = useState(false)
  const [dayLoading, setDayLoading] = useState(true)
  const [manage, setManage] = useState(false)
  const [form, setForm] = useState(null)
  const [q, setQ] = useState('')
  const [logins, setLogins] = useState(new Set()) // student ids that already have a login
  const [results, setResults] = useState(null) // outcome of creating logins
  const [importing, setImporting] = useState(false)
  const [working, setWorking] = useState(null) // student id (or 'form') being processed
  const [ask, confirmNode] = useConfirm()

  const loadStudents = useCallback(async () => {
    const ok = await run(async () => {
      setStudents((await db.list('students')).sort(byRoll))
      try {
        setLogins(new Set((await db.list('users')).map((u) => u.student_id).filter(Boolean)))
      } catch {
        /* only teachers can read this; the list just shows no login badges */
      }
    })
    if (!ok) setStudents((s) => s || [])
  }, [])

  const loadMarks = useCallback(async () => {
    await run(async () => {
      const all = await db.list('attendance')
      const m = {}
      all.forEach((r) => (m[r.date] = 'saved'))
      setMarks(m)
    })
  }, [])

  useEffect(() => { loadStudents(); loadMarks() }, [loadStudents, loadMarks])

  // Load the saved attendance whenever the date changes.
  useEffect(() => {
    let dead = false
    setDayLoading(true)
    db.list('attendance', { date })
      .then((recs) => {
        if (dead) return
        const map = {}
        recs.forEach((r) => (map[r.student_id] = r.status === 'present'))
        setPresent(map)
        setSaved(recs.length > 0)
      })
      .catch((e) => toast(e.message || 'Could not load attendance', 'error'))
      .finally(() => !dead && setDayLoading(false))
    return () => { dead = true }
  }, [date])

  if (!students) return <Spinner />

  const isPresent = (id) => present[id] ?? false
  const setAll = (v) => setPresent(Object.fromEntries(students.map((s) => [s.id, v])))
  const presentCount = students.filter((s) => isPresent(s.id)).length
  const term = q.trim().toLowerCase()
  const shown = students.filter((s) => !term || s.name.toLowerCase().includes(term) || String(s.roll).includes(term))

  async function save() {
    if (!students.length) return toast('Add students first', 'error')
    setSaving(true)
    const ok = await run(
      () => db.saveAttendance(date, students.map((s) => ({ student_id: s.id, status: isPresent(s.id) ? 'present' : 'absent' }))),
      `Attendance saved for ${fmtDate(date)}`
    )
    setSaving(false)
    if (ok) {
      setSaved(true)
      loadMarks()
    }
  }

  async function saveStudent() {
    const f = form
    if (!f.name.trim() || !String(f.roll).trim()) return toast('Name and roll number are required', 'error')
    if (!f.grade) return toast('Select the student\'s class (6 to 12)', 'error')
    const class_name = `Class ${f.grade}${f.section.trim() ? '-' + f.section.trim() : ''}`
    const dup = students.find(
      (s) => s.id !== f.id && String(s.roll).trim() === String(f.roll).trim() && (s.class_name || '') === class_name
    )
    if (dup) return toast(`Roll number ${f.roll} already exists in ${class_name}`, 'error')
    if (!f.id && f.createLogin) {
      if (!isEmail(f.email)) return toast('Enter a valid email address so the student can sign in', 'error')
      setWorking('form')
      const res = await run(() =>
        db.createStudents([{ name: f.name, roll: f.roll, grade: f.grade, section: f.section, email: f.email }], { sendEmail: f.sendEmail })
      )
      setWorking(null)
      if (res) {
        setForm(null)
        setResults(res)
        loadStudents()
      }
      return
    }
    const row = { name: f.name.trim(), roll: String(f.roll).trim(), class_name, email: f.email.trim() }
    const ok = await run(() => (f.id ? db.update('students', f.id, row) : db.insert('students', row)), f.id ? 'Student updated' : 'Student added')
    if (ok) {
      setForm(null)
      loadStudents()
    }
  }

  function removeStudent(s) {
    ask(`Delete ${s.name}? Their login, attendance and submissions will also be deleted.`, async () => {
      const ok = await run(() => (logins.has(s.id) ? db.removeStudentLogin(s.id) : db.remove('students', s.id)), 'Student deleted')
      if (ok) {
        loadStudents()
        loadMarks()
      }
    })
  }

  async function giveAccess(s) {
    if (!isEmail(s.email)) return toast(`Add an email for ${s.name} first (tap Edit).`, 'error')
    setWorking(s.id)
    const res = await run(() =>
      logins.has(s.id)
        ? db.inviteStudents([s.id], { sendEmail: true })
        : db.createStudents([{ student_id: s.id, name: s.name, email: s.email }], { sendEmail: true })
    )
    setWorking(null)
    if (res) {
      setResults(res)
      loadStudents()
    }
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Attendance</h1>
        <button className="btn-ghost" onClick={() => setManage(true)}>Manage students ({students.length})</button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="card h-fit">
          <Calendar value={date} onSelect={setDate} marks={marks} />
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
            <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-blue-500" />Attendance saved</span>
            <button className="font-semibold text-blue-600" onClick={() => setDate(todayStr())}>Today</button>
          </div>
        </div>

        <div className="card">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-slate-900">{fmtDate(date)}</div>
              <div className="text-xs text-slate-500">
                {presentCount} present · {students.length - presentCount} absent{' '}
                {saved ? <Badge color="green">Saved</Badge> : <Badge color="amber">Not saved yet</Badge>}
              </div>
            </div>
            <div className="flex gap-2">
              <button className="btn-ghost" onClick={() => setAll(true)}>Mark all present</button>
              <button className="btn-primary" disabled={saving || dayLoading} onClick={save}>{saving ? 'Saving...' : 'Save'}</button>
            </div>
          </div>

          <input className="input mb-3" placeholder="Search by name or roll no..." value={q} onChange={(e) => setQ(e.target.value)} />

          {dayLoading ? (
            <Spinner />
          ) : students.length === 0 ? (
            <Empty>No students yet. Use “Manage students” to add your class list.</Empty>
          ) : shown.length === 0 ? (
            <Empty>No students match your search.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {shown.map((s) => {
                const on = isPresent(s.id)
                return (
                  <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-800">{s.name}</div>
                      <div className="text-xs text-slate-500">Roll {s.roll}{s.class_name ? ` · ${s.class_name}` : ''}</div>
                    </div>
                    <button
                      role="switch"
                      aria-checked={on}
                      onClick={() => setPresent({ ...present, [s.id]: !on })}
                      className={`flex w-28 items-center justify-between rounded-full px-3 py-1 text-xs font-semibold transition ${
                        on ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                      }`}
                    >
                      {on ? 'Present' : 'Absent'}
                      <span className={`h-4 w-4 rounded-full ${on ? 'bg-green-500' : 'bg-red-500'}`} />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      {manage && (
        <Modal title="Manage students" onClose={() => setManage(false)} wide>
          <div className="mb-3 flex flex-wrap gap-2">
            <button className="btn-primary" onClick={() => setForm({ ...blank })}>+ Add student</button>
            <button className="btn-ghost" onClick={() => setImporting(true)}>Import from CSV</button>
          </div>
          {students.length === 0 ? (
            <Empty>No students yet.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {students.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{s.name}</div>
                    <div className="text-xs text-slate-500">
                      Roll {s.roll}{s.class_name ? ` · ${s.class_name}` : ''}{s.email ? ` · ${s.email}` : ''}{' '}
                      {logins.has(s.id) ? <Badge color="green">Has login</Badge> : <Badge color="slate">No login</Badge>}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button className="btn-ghost !px-2 !py-1 text-xs" disabled={working === s.id} onClick={() => giveAccess(s)}>
                      {working === s.id ? 'Please wait...' : logins.has(s.id) ? 'Resend invite' : 'Create login'}
                    </button>
                    <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => setForm({ ...blank, ...s, ...splitClass(s.class_name), email: s.email || '' })}>Edit</button>
                    <button className="btn-ghost !px-2 !py-1 text-xs text-red-600" onClick={() => removeStudent(s)}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}

      {form && (
        <Modal title={form.id ? 'Edit student' : 'Add student'} onClose={() => setForm(null)}>
          <label className="label">Name *</label>
          <input className="input mb-3" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <div className="mb-3 grid grid-cols-3 gap-3">
            <div>
              <label className="label">Roll no. *</label>
              <input className="input" value={form.roll} onChange={(e) => setForm({ ...form, roll: e.target.value })} />
            </div>
            <div>
              <label className="label">Class *</label>
              <select className="input" value={form.grade} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
                <option value="">Select</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>Class {g}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Section</label>
              <input className="input" placeholder="A" value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} />
            </div>
          </div>
          <label className="label" htmlFor="st-email">{!form.id && form.createLogin ? 'Email *' : 'Email (optional)'}</label>
          <input id="st-email" className="input mb-3" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          {!form.id && (
            <div className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
              <label className="flex items-start gap-2">
                <input id="st-login" type="checkbox" className="mt-1" checked={form.createLogin} onChange={(e) => setForm({ ...form, createLogin: e.target.checked })} />
                <span>Create a login so this student can sign in</span>
              </label>
              {form.createLogin && !isDemo && (
                <label className="mt-2 flex items-start gap-2">
                  <input id="st-send" type="checkbox" className="mt-1" checked={form.sendEmail} onChange={(e) => setForm({ ...form, sendEmail: e.target.checked })} />
                  <span>Email them a link to set their password<span className="block text-xs text-slate-500">If unchecked, you get a link to share yourself.</span></span>
                </label>
              )}
              {form.createLogin && isDemo && <p className="mt-2 text-xs text-slate-500">Demo mode: no email is sent. You will get a temporary password.</p>}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setForm(null)}>Cancel</button>
            <button className="btn-primary" disabled={working === 'form'} onClick={saveStudent}>
              {working === 'form' ? 'Creating...' : !form.id && form.createLogin ? 'Add and create login' : 'Save'}
            </button>
          </div>
        </Modal>
      )}
      {importing && (
        <ImportModal
          students={students}
          onClose={() => setImporting(false)}
          onDone={(res) => {
            setImporting(false)
            setResults(res)
            loadStudents()
          }}
        />
      )}
      {results && <ResultsModal results={results} onClose={() => setResults(null)} />}
      {confirmNode}
    </div>
  )
}
