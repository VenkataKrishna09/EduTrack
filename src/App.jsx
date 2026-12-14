import { useEffect, useState } from 'react'
import { auth, resetDemo } from './lib/db'
import { isDemo } from './lib/supabase'
import { Spinner, Toaster } from './components/ui'
import Login from './components/Login'
import Courses from './components/Courses'
import Attendance from './components/Attendance'
import History from './components/History'
import Homework from './components/Homework'
import Profile from './components/Profile'
import ResetPassword from './components/ResetPassword'

const TABS = [
  { id: 'courses', label: 'Courses', icon: '📚', C: Courses, student: true },
  { id: 'attendance', label: 'Attendance', icon: '✅', C: Attendance },
  { id: 'history', label: 'History', icon: '🕘', C: History },
  { id: 'homework', label: 'Homework', icon: '📝', C: Homework, student: true },
  { id: 'profile', label: 'Profile', icon: '👤', C: Profile, student: true },
]

export default function App() {
  const [user, setUser] = useState(undefined)
  const [tab, setTab] = useState('courses')
  const [recovery, setRecovery] = useState(false)

  useEffect(() => {
    auth.current().then(setUser).catch(() => setUser(null))
  }, [])

  // Arriving from a password-reset email (real Supabase mode only).
  useEffect(() => auth.onRecovery(() => setRecovery(true)), [])

  if (recovery) {
    return (
      <>
        <Toaster />
        <ResetPassword
          onDone={async () => {
            setRecovery(false)
            setTab('courses')
            try {
              setUser(await auth.current())
            } catch {
              setUser(null)
            }
          }}
        />
      </>
    )
  }

  if (user === undefined) return <Spinner />
  if (!user) {
    return (
      <>
        <Toaster />
        <Login onLogin={(u) => { setTab('courses'); setUser(u) }} />
      </>
    )
  }

  const isTeacher = user.role === 'teacher'
  const tabs = isTeacher ? TABS : TABS.filter((t) => t.student)
  const Active = (tabs.find((t) => t.id === tab) || tabs[0]).C

  const logout = async () => {
    await auth.logout()
    setUser(null)
  }

  return (
    <div className="min-h-screen md:flex">
      <Toaster />

      {/* Side navigation (desktop) */}
      <aside className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-white md:flex">
        <div className="px-5 py-5 text-xl font-bold text-blue-700">EduTrack</div>
        <nav className="flex flex-1 flex-col gap-1 px-3">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium ${
                tab === t.id ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <span>{t.icon}</span> {t.label}
            </button>
          ))}
        </nav>
        <div className="border-t border-slate-200 p-4 text-sm">
          <button className="mb-2 block w-full text-left" onClick={() => setTab('profile')} title="Open profile">
            <div className="font-semibold text-slate-800">{user.name}</div>
            <div className="text-xs capitalize text-slate-500">{user.role}</div>
          </button>
          <button className="btn-ghost w-full" onClick={logout}>Log out</button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar (mobile) */}
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
          <div className="text-lg font-bold text-blue-700">EduTrack</div>
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <button onClick={() => setTab('profile')} className="font-medium text-blue-700">{user.name}</button>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={logout}>Log out</button>
          </div>
        </header>

        {isDemo && (
          <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <span>Demo mode: data is saved in this browser only. Add Supabase keys in .env to use a real backend.</span>
            <button
              className="font-semibold underline"
              onClick={() => {
                resetDemo()
                window.location.reload()
              }}
            >
              Reset demo data
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-5xl flex-1 p-4 pb-24 md:p-6 md:pb-6">
          <Active user={user} />
        </main>
      </div>

      {/* Bottom navigation (mobile) */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid border-t border-slate-200 bg-white md:hidden"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex flex-col items-center gap-0.5 py-2 text-xs font-medium ${
              tab === t.id ? 'text-blue-700' : 'text-slate-500'
            }`}
          >
            <span className="text-lg">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
