import { useEffect, useMemo, useState } from 'react'
import { db } from '../lib/db'
import { byRoll, fmtDate, pad } from '../lib/utils'
import Calendar from './Calendar'
import { Badge, Empty, Spinner, run, toast } from './ui'

export default function History() {
  const [students, setStudents] = useState(null)
  const [q, setQ] = useState('')
  const [studentId, setStudentId] = useState('')
  const [records, setRecords] = useState([])
  const [loading, setLoading] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')

  useEffect(() => {
    run(async () => {
      const list = (await db.list('students')).sort(byRoll)
      setStudents(list)
      if (list[0]) setStudentId(list[0].id)
    }).then((ok) => !ok && setStudents((s) => s || []))
  }, [])

  useEffect(() => {
    if (!studentId) return setRecords([])
    let dead = false
    setLoading(true)
    db.list('attendance', { student_id: studentId })
      .then((r) => !dead && setRecords(r))
      .catch((e) => toast(e.message || 'Could not load history', 'error'))
      .finally(() => !dead && setLoading(false))
    return () => { dead = true }
  }, [studentId])

  const filtered = useMemo(
    () =>
      records
        .filter((r) => (!from || r.date >= from) && (!to || r.date <= to))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [records, from, to]
  )

  if (!students) return <Spinner />

  const student = students.find((s) => s.id === studentId)
  const term = q.trim().toLowerCase()
  const options = students.filter((s) => !term || s.name.toLowerCase().includes(term) || String(s.roll).includes(term))

  const total = filtered.length
  const presentDays = filtered.filter((r) => r.status === 'present').length
  const absentDays = total - presentDays
  const pct = total ? Math.round((presentDays / total) * 1000) / 10 : 0
  const marks = Object.fromEntries(filtered.map((r) => [r.date, r.status]))

  function pickMonth(v) {
    if (!v) { setFrom(''); setTo(''); return }
    const [y, m] = v.split('-').map(Number)
    setFrom(`${y}-${pad(m)}-01`)
    setTo(`${y}-${pad(m)}-${pad(new Date(y, m, 0).getDate())}`)
  }

  function exportCsv() {
    if (!student || !filtered.length) return toast('Nothing to export for this selection', 'error')
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const rows = [['Student', 'Roll', 'Class', 'Date', 'Status']]
    ;[...filtered].reverse().forEach((r) => rows.push([student.name, student.roll, student.class_name, r.date, r.status]))
    const blob = new Blob([rows.map((r) => r.map(esc).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `attendance-${student.name.replace(/\s+/g, '_')}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold text-slate-900">Attendance history</h1>

      {students.length === 0 ? (
        <Empty>No students yet. Add students in the Attendance tab.</Empty>
      ) : (
        <>
          <div className="card mb-4 grid gap-3 md:grid-cols-2">
            <div>
              <label className="label">Student</label>
              <input className="input mb-2" placeholder="Search by name or roll no..." value={q} onChange={(e) => setQ(e.target.value)} />
              <select className="input" value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                {options.length === 0 && <option value="">No match</option>}
                {options.map((s) => (
                  <option key={s.id} value={s.id}>{s.name} (Roll {s.roll})</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">Filter</label>
              <div className="grid grid-cols-2 gap-2">
                <input className="input" type="month" aria-label="Month" onChange={(e) => pickMonth(e.target.value)} />
                <button className="btn-ghost" onClick={() => { setFrom(''); setTo('') }}>Clear filter</button>
                <input className="input" type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} />
                <input className="input" type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} />
              </div>
            </div>
          </div>

          {loading ? (
            <Spinner />
          ) : (
            <>
              <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ['Total days', total, 'text-slate-900'],
                  ['Present', presentDays, 'text-green-700'],
                  ['Absent', absentDays, 'text-red-700'],
                  ['Attendance', pct + '%', 'text-blue-700'],
                ].map(([label, val, cls]) => (
                  <div key={label} className="card text-center">
                    <div className={`text-2xl font-bold ${cls}`}>{val}</div>
                    <div className="text-xs text-slate-500">{label}</div>
                  </div>
                ))}
              </div>

              <div className="mb-3 flex items-center justify-between">
                <div className="text-sm text-slate-600">
                  {student && <b>{student.name}</b>} {from || to ? `· ${from ? fmtDate(from) : 'start'} to ${to ? fmtDate(to) : 'now'}` : '· all time'}
                </div>
                <button className="btn-primary" onClick={exportCsv}>Export to CSV</button>
              </div>

              <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
                <div className="card h-fit">
                  <Calendar value={to || from || undefined} marks={marks} />
                  <div className="mt-3 flex gap-3 text-xs text-slate-500">
                    <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-green-500" />Present</span>
                    <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-red-500" />Absent</span>
                  </div>
                </div>
                <div className="card !p-0">
                  {filtered.length === 0 ? (
                    <div className="p-6 text-center text-sm text-slate-500">No attendance records for this selection.</div>
                  ) : (
                    <div className="max-h-[420px] overflow-y-auto">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500">
                          <tr><th className="px-4 py-2">Date</th><th className="px-4 py-2">Day</th><th className="px-4 py-2">Status</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filtered.map((r) => (
                            <tr key={r.id}>
                              <td className="px-4 py-2">{fmtDate(r.date)}</td>
                              <td className="px-4 py-2 text-slate-500">{new Date(r.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short' })}</td>
                              <td className="px-4 py-2"><Badge color={r.status === 'present' ? 'green' : 'red'}>{r.status === 'present' ? 'Present' : 'Absent'}</Badge></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  )
}
