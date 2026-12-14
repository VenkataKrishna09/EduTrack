import { useState } from 'react'
import { auth } from '../lib/db'
import { validatePassword } from '../lib/utils'
import { PasswordInput, toast } from './ui'

// Shown when the user opens the link from a password-reset email (real Supabase mode).
export default function ResetPassword({ onDone }) {
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const bad = validatePassword(next)
    if (bad) return setError(bad)
    if (next !== confirm) return setError('The two passwords do not match.')
    setError('')
    setBusy(true)
    try {
      await auth.setNewPassword(next)
      toast('Password updated.')
      onDone()
    } catch (err) {
      setError(err.message || 'Could not update the password. Open the link from your email again.')
    } finally {
      setBusy(false)
    }
  }

  async function cancel() {
    await auth.logout()
    onDone()
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-600 to-blue-400 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-1 text-2xl font-bold text-blue-700">Set a new password</div>
        <p className="mb-5 text-sm text-slate-500">Choose a new password for your EduTrack account.</p>
        <label className="label" htmlFor="rp-new">New password</label>
        <div className="mb-3"><PasswordInput id="rp-new" autoComplete="new-password" value={next} onChange={setNext} placeholder="At least 8 characters, with a number" /></div>
        <label className="label" htmlFor="rp-confirm">Confirm new password</label>
        <div className="mb-3"><PasswordInput id="rp-confirm" autoComplete="new-password" value={confirm} onChange={setConfirm} /></div>
        {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving...' : 'Save new password'}</button>
        <button type="button" className="btn-ghost mt-2 w-full" onClick={cancel}>Cancel</button>
      </form>
    </div>
  )
}
