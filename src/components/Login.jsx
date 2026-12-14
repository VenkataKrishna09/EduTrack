import { useState } from 'react'
import { auth } from '../lib/db'
import { isDemo } from '../lib/supabase'
import { validatePassword } from '../lib/utils'
import { PasswordInput, toast } from './ui'

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login') // login | forgot | sent | code
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [demoCode, setDemoCode] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const go = (m) => {
    setMode(m)
    setError('')
  }

  async function attempt(fn) {
    setError('')
    setBusy(true)
    try {
      await fn()
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const signIn = (e) => {
    e.preventDefault()
    if (!email.trim() || !password) return setError('Enter your email and password.')
    attempt(async () => onLogin(await auth.login(email, password)))
  }

  const sendReset = (e) => {
    e.preventDefault()
    attempt(async () => {
      const res = await auth.requestReset(email)
      if (isDemo && res.demoCode) {
        setDemoCode(res.demoCode)
        go('code')
      } else {
        go('sent')
      }
    })
  }

  const finishDemoReset = (e) => {
    e.preventDefault()
    const bad = validatePassword(next)
    if (bad) return setError(bad)
    if (next !== confirm) return setError('The two passwords do not match.')
    attempt(async () => {
      await auth.resetWithCode(email, code, next)
      toast('Password updated. Sign in with your new password.')
      setPassword('')
      setCode('')
      setNext('')
      setConfirm('')
      go('login')
    })
  }

  const fill = (e, p) => {
    setEmail(e)
    setPassword(p)
  }

  const titles = {
    login: ['EduTrack', 'Sign in to manage your class.'],
    forgot: ['Reset your password', isDemo ? 'Enter your email to get a reset code.' : 'Enter your email and we will send you a reset link.'],
    sent: ['Check your email', ''],
    code: ['Enter reset code', ''],
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-blue-600 to-blue-400 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
        <div className="mb-1 text-2xl font-bold text-blue-700">{titles[mode][0]}</div>
        {titles[mode][1] && <p className="mb-5 text-sm text-slate-500">{titles[mode][1]}</p>}

        {mode === 'login' && (
          <form onSubmit={signIn}>
            <label className="label" htmlFor="login-email">Email</label>
            <input id="login-email" className="input mb-3" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            <label className="label" htmlFor="login-password">Password</label>
            <PasswordInput id="login-password" autoComplete="current-password" value={password} onChange={setPassword} />
            <div className="mb-3 mt-1 text-right">
              <button type="button" className="text-xs font-semibold text-blue-600 hover:underline" onClick={() => go('forgot')}>
                Forgot password?
              </button>
            </div>
            {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
            <button className="btn-primary w-full" disabled={busy}>{busy ? 'Signing in...' : 'Sign in'}</button>

            {isDemo && (
              <div className="mt-5 rounded-lg bg-blue-50 p-3 text-xs text-slate-600">
                <div className="mb-2 font-semibold text-blue-800">Demo mode: try an account</div>
                <div className="flex gap-2">
                  <button type="button" className="btn-ghost flex-1 !py-1 text-xs" onClick={() => fill('teacher@edutrack.com', 'teacher123')}>Teacher</button>
                  <button type="button" className="btn-ghost flex-1 !py-1 text-xs" onClick={() => fill('student@edutrack.com', 'student123')}>Student</button>
                </div>
              </div>
            )}
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={sendReset}>
            <label className="label" htmlFor="forgot-email">Email</label>
            <input id="forgot-email" className="input mb-3" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
            {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
            <button className="btn-primary w-full" disabled={busy}>
              {busy ? 'Please wait...' : isDemo ? 'Get reset code' : 'Send reset link'}
            </button>
            <button type="button" className="btn-ghost mt-2 w-full" onClick={() => go('login')}>Back to sign in</button>
          </form>
        )}

        {mode === 'sent' && (
          <div>
            <p className="mb-4 text-sm text-slate-600">
              If an account exists for <b>{email.trim()}</b>, we have sent a link to reset the password. It can take a few minutes, and it may land in spam.
              {isDemo && ' (Demo mode: no email is ever sent, and no account matched that address.)'}
            </p>
            <button className="btn-primary w-full" onClick={() => go('login')}>Back to sign in</button>
          </div>
        )}

        {mode === 'code' && (
          <form onSubmit={finishDemoReset}>
            <div className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
              Demo mode: no email is sent, so your reset code is shown here: <b className="tracking-widest">{demoCode}</b>
            </div>
            <label className="label" htmlFor="reset-code">Reset code</label>
            <input id="reset-code" className="input mb-3" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
            <label className="label" htmlFor="reset-new">New password</label>
            <div className="mb-3"><PasswordInput id="reset-new" autoComplete="new-password" value={next} onChange={setNext} placeholder="At least 8 characters, with a number" /></div>
            <label className="label" htmlFor="reset-confirm">Confirm new password</label>
            <div className="mb-3"><PasswordInput id="reset-confirm" autoComplete="new-password" value={confirm} onChange={setConfirm} /></div>
            {error && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
            <button className="btn-primary w-full" disabled={busy}>{busy ? 'Saving...' : 'Reset password'}</button>
            <button type="button" className="btn-ghost mt-2 w-full" onClick={() => go('login')}>Cancel</button>
          </form>
        )}
      </div>
    </div>
  )
}
