import { useEffect, useState } from 'react'
import { auth, db } from '../lib/db'
import { validatePassword } from '../lib/utils'
import { Badge, PasswordInput, toast } from './ui'

export default function Profile({ user }) {
  const [student, setStudent] = useState(null)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!user.student_id) return
    db.list('students', { id: user.student_id })
      .then(([s]) => setStudent(s || null))
      .catch(() => {})
  }, [user.student_id])

  async function submit(e) {
    e.preventDefault()
    if (!current) return setError('Enter your current password.')
    const bad = validatePassword(next)
    if (bad) return setError(bad)
    if (next === current) return setError('The new password must be different from the current one.')
    if (next !== confirm) return setError('The two new passwords do not match.')
    setError('')
    setBusy(true)
    try {
      await auth.changePassword(current, next)
      toast('Password updated')
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch (err) {
      setError(err.message || 'Could not update the password. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const rows = [
    ['Name', user.name],
    ['Email', user.email],
    ['Role', <Badge key="r" color={user.role === 'teacher' ? 'blue' : 'green'}>{user.role === 'teacher' ? 'Teacher' : 'Student'}</Badge>],
  ]
  if (student) {
    rows.push(['Class', student.class_name || 'Not set'])
    rows.push(['Roll number', student.roll])
  }

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold text-slate-900">Profile</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="card h-fit">
          <h2 className="mb-3 font-semibold text-slate-900">Your details</h2>
          <dl className="divide-y divide-slate-100 text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-3 py-2">
                <dt className="text-slate-500">{k}</dt>
                <dd className="min-w-0 break-words text-right font-medium text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>
        </div>

        <form onSubmit={submit} className="card h-fit">
          <h2 className="mb-1 font-semibold text-slate-900">Change password</h2>
          <p className="mb-3 text-xs text-slate-500">Use at least 8 characters, with a letter and a number.</p>
          <label className="label" htmlFor="pw-current">Current password</label>
          <div className="mb-3"><PasswordInput id="pw-current" autoComplete="current-password" value={current} onChange={setCurrent} /></div>
          <label className="label" htmlFor="pw-new">New password</label>
          <div className="mb-3"><PasswordInput id="pw-new" autoComplete="new-password" value={next} onChange={setNext} /></div>
          <label className="label" htmlFor="pw-confirm">Confirm new password</label>
          <div className="mb-3"><PasswordInput id="pw-confirm" autoComplete="new-password" value={confirm} onChange={setConfirm} /></div>
          {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
          <button className="btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Update password'}</button>
        </form>
      </div>
    </div>
  )
}
