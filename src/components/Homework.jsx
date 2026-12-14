import { useCallback, useEffect, useState } from 'react'
import { db } from '../lib/db'
import { byRoll, fmtDate, todayStr, validateFile } from '../lib/utils'
import { Badge, Empty, FileViewer, Modal, Spinner, run, toast, useConfirm } from './ui'

const COLORS = { Submitted: 'green', Pending: 'amber', Overdue: 'red' }
const isOverdue = (a) => a.due_date < todayStr()
const blank = { title: '', description: '', due_date: '', file: null, paper_name: '', paper_url: '' }

export default function Homework({ user }) {
  const isT = user.role === 'teacher'
  const [assignments, setAssignments] = useState(null)
  const [subs, setSubs] = useState([])
  const [students, setStudents] = useState([])
  const [detailId, setDetailId] = useState(null)
  const [form, setForm] = useState(null)
  const [grade, setGrade] = useState(null)
  const [viewer, setViewer] = useState(null)
  const [busy, setBusy] = useState(null)
  const [ask, confirmNode] = useConfirm()

  const load = useCallback(async () => {
    const ok = await run(async () => {
      const a = await db.list('assignments')
      setAssignments(a.sort((x, y) => x.due_date.localeCompare(y.due_date)))
      if (isT) {
        setSubs(await db.list('submissions'))
        setStudents((await db.list('students')).sort(byRoll))
      } else if (user.student_id) {
        setSubs(await db.list('submissions', { student_id: user.student_id }))
      }
    })
    if (!ok) setAssignments((a) => a || [])
  }, [isT, user.student_id])
  useEffect(() => { load() }, [load])

  if (!assignments) return <Spinner />

  const subOf = (aid, sid) => subs.find((s) => s.assignment_id === aid && s.student_id === sid)
  const statusOf = (a, sub) => (sub ? 'Submitted' : isOverdue(a) ? 'Overdue' : 'Pending')
  const view = (name, url) => setViewer({ name, url })

  // ---------------- teacher actions ----------------
  async function saveForm() {
    if (!form.title.trim()) return toast('Title is required', 'error')
    if (!form.due_date) return toast('Due date is required', 'error')
    if (form.file) {
      const err = validateFile(form.file, { exts: ['.pdf'], maxMB: 20 })
      if (err) return toast(err, 'error')
    }
    setBusy('form')
    const ok = await run(async () => {
      let paper = { paper_name: form.paper_name || null, paper_url: form.paper_url || null }
      if (form.file) {
        const up = await db.upload(form.file, 'assignments')
        if (form.paper_url) await db.removeFile(form.paper_url)
        paper = { paper_name: up.name, paper_url: up.url }
      }
      const row = { title: form.title.trim(), description: form.description.trim(), due_date: form.due_date, ...paper }
      if (form.id) await db.update('assignments', form.id, row)
      else await db.insert('assignments', row)
    }, form.id ? 'Assignment updated' : 'Assignment created')
    setBusy(null)
    if (ok) {
      setForm(null)
      load()
    }
  }

  function deleteAssignment(a) {
    ask(`Delete "${a.title}" and all student submissions for it? This cannot be undone.`, async () => {
      const ok = await run(async () => {
        for (const s of subs.filter((x) => x.assignment_id === a.id)) await db.removeFile(s.file_url)
        await db.removeFile(a.paper_url)
        await db.remove('assignments', a.id)
      }, 'Assignment deleted')
      if (ok) {
        setDetailId(null)
        load()
      }
    })
  }

  async function saveGrade() {
    const m = grade.marks === '' ? null : Number(grade.marks)
    if (m !== null && (Number.isNaN(m) || m < 0)) return toast('Marks must be a positive number', 'error')
    setBusy('grade')
    const ok = await run(() => db.update('submissions', grade.sub.id, { marks: m, feedback: grade.feedback.trim() }), 'Marks saved')
    setBusy(null)
    if (ok) {
      setGrade(null)
      load()
    }
  }

  // ---------------- student actions ----------------
  async function submitWork(a, file) {
    const err = validateFile(file, { exts: ['.pdf', '.png', '.jpg', '.jpeg'], maxMB: 10 })
    if (err) return toast(err, 'error')
    setBusy(a.id)
    const existing = subOf(a.id, user.student_id)
    const ok = await run(async () => {
      const up = await db.upload(file, `submissions/${a.id}`)
      const row = { file_name: up.name, file_url: up.url, submitted_at: new Date().toISOString() }
      if (existing) {
        await db.update('submissions', existing.id, row)
        await db.removeFile(existing.file_url)
      } else {
        await db.insert('submissions', { assignment_id: a.id, student_id: user.student_id, ...row })
      }
    }, existing ? 'Work re-submitted' : 'Work submitted')
    setBusy(null)
    if (ok) load()
  }

  const formModal = form && (
    <Modal title={form.id ? 'Edit assignment' : 'New assignment'} onClose={() => setForm(null)}>
      <label className="label">Title *</label>
      <input className="input mb-3" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <label className="label">Description</label>
      <textarea className="input mb-3" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <label className="label">Due date *</label>
      <input className="input mb-3" type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
      <label className="label">Assignment paper (PDF)</label>
      <input className="input mb-1" type="file" accept="application/pdf,.pdf" onChange={(e) => setForm({ ...form, file: e.target.files[0] || null })} />
      {form.paper_name && !form.file && <p className="mb-3 text-xs text-slate-500">Current: {form.paper_name} (choose a file to replace it)</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-ghost" onClick={() => setForm(null)}>Cancel</button>
        <button className="btn-primary" disabled={busy === 'form'} onClick={saveForm}>{busy === 'form' ? 'Saving...' : 'Save'}</button>
      </div>
    </Modal>
  )

  const viewerNode = viewer && <FileViewer file={viewer} onClose={() => setViewer(null)} />

  // ================= TEACHER: assignment detail =================
  const detail = isT && assignments.find((a) => a.id === detailId)
  if (detail) {
    const a = detail
    const submitted = students.filter((s) => subOf(a.id, s.id)).length
    return (
      <div>
        <button className="btn-ghost mb-4" onClick={() => setDetailId(null)}>← All assignments</button>
        <div className="card mb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">{a.title}</h1>
              <div className="text-sm text-slate-500">Due {fmtDate(a.due_date)} · {submitted}/{students.length} submitted</div>
              {a.description && <p className="mt-2 text-sm text-slate-600">{a.description}</p>}
              {a.paper_url && (
                <button className="mt-2 text-sm font-semibold text-blue-600" onClick={() => view(a.paper_name || 'Assignment paper', a.paper_url)}>
                  📄 {a.paper_name || 'Assignment paper'}
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <button className="btn-ghost" onClick={() => setForm({ ...blank, ...a, description: a.description || '', paper_name: a.paper_name || '', paper_url: a.paper_url || '' })}>Edit</button>
              <button className="btn-danger" onClick={() => deleteAssignment(a)}>Delete</button>
            </div>
          </div>
        </div>

        {students.length === 0 ? (
          <Empty>No students in the class yet.</Empty>
        ) : (
          <div className="card !p-0 overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-2">Student</th><th className="px-4 py-2">Status</th><th className="px-4 py-2">Submitted</th><th className="px-4 py-2">Marks</th><th className="px-4 py-2" /></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {students.map((s) => {
                  const sub = subOf(a.id, s.id)
                  const st = statusOf(a, sub)
                  return (
                    <tr key={s.id}>
                      <td className="px-4 py-2"><div className="font-medium">{s.name}</div><div className="text-xs text-slate-500">Roll {s.roll}</div></td>
                      <td className="px-4 py-2"><Badge color={COLORS[st]}>{st}</Badge></td>
                      <td className="px-4 py-2 text-slate-500">{sub ? fmtDate(sub.submitted_at) : '—'}</td>
                      <td className="px-4 py-2">{sub?.marks != null ? sub.marks : '—'}</td>
                      <td className="px-4 py-2 text-right">
                        {sub && (
                          <div className="flex justify-end gap-1">
                            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => view(sub.file_name, sub.file_url)}>Open</button>
                            <button className="btn-primary !px-2 !py-1 text-xs" onClick={() => setGrade({ sub, student: s, marks: sub.marks ?? '', feedback: sub.feedback || '' })}>
                              {sub.marks != null ? 'Edit marks' : 'Grade'}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}

        {grade && (
          <Modal title={`Grade: ${grade.student.name}`} onClose={() => setGrade(null)}>
            {grade.sub.feedback !== undefined && (
              <button className="mb-3 text-sm font-semibold text-blue-600" onClick={() => view(grade.sub.file_name, grade.sub.file_url)}>📄 {grade.sub.file_name}</button>
            )}
            <label className="label">Marks</label>
            <input className="input mb-3" type="number" min="0" value={grade.marks} onChange={(e) => setGrade({ ...grade, marks: e.target.value })} />
            <label className="label">Feedback</label>
            <textarea className="input mb-4" rows={3} value={grade.feedback} onChange={(e) => setGrade({ ...grade, feedback: e.target.value })} />
            <div className="flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setGrade(null)}>Cancel</button>
              <button className="btn-primary" disabled={busy === 'grade'} onClick={saveGrade}>{busy === 'grade' ? 'Saving...' : 'Save'}</button>
            </div>
          </Modal>
        )}
        {formModal}
        {viewerNode}
        {confirmNode}
      </div>
    )
  }

  // ================= TEACHER: list =================
  if (isT) {
    return (
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold text-slate-900">Homework</h1>
          <button className="btn-primary" onClick={() => setForm({ ...blank })}>+ New assignment</button>
        </div>
        {assignments.length === 0 ? (
          <Empty>No assignments yet. Create the first one.</Empty>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {assignments.map((a) => {
              const n = subs.filter((s) => s.assignment_id === a.id).length
              return (
                <button key={a.id} onClick={() => setDetailId(a.id)} className="card text-left transition hover:border-blue-400 hover:shadow-md">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-slate-900">{a.title}</div>
                    {isOverdue(a) && <Badge color="slate">Closed</Badge>}
                  </div>
                  <div className="mt-1 text-sm text-slate-500">Due {fmtDate(a.due_date)}</div>
                  <div className="mt-3 text-xs font-medium text-blue-700">{n}/{students.length} submitted</div>
                </button>
              )
            })}
          </div>
        )}
        {formModal}
        {viewerNode}
        {confirmNode}
      </div>
    )
  }

  // ================= STUDENT =================
  if (!user.student_id) {
    return (
      <div>
        <h1 className="mb-4 text-xl font-bold text-slate-900">Homework</h1>
        <Empty>Your account is not linked to a student record yet. Ask your teacher to link it.</Empty>
      </div>
    )
  }

  return (
    <div>
      <h1 className="mb-4 text-xl font-bold text-slate-900">Homework</h1>
      {assignments.length === 0 ? (
        <Empty>No homework assigned. Enjoy the break!</Empty>
      ) : (
        <div className="space-y-3">
          {assignments.map((a) => {
            const sub = subOf(a.id, user.student_id)
            const st = statusOf(a, sub)
            const closed = isOverdue(a)
            return (
              <div key={a.id} className="card">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{a.title}</div>
                    <div className="text-sm text-slate-500">Due {fmtDate(a.due_date)}</div>
                  </div>
                  <Badge color={COLORS[st]}>{st}</Badge>
                </div>
                {a.description && <p className="mt-2 text-sm text-slate-600">{a.description}</p>}

                {a.paper_url && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button className="btn-ghost" onClick={() => view(a.paper_name || 'Assignment paper', a.paper_url)}>📄 View paper</button>
                    <a className="btn-ghost" href={a.paper_url} download={a.paper_name || 'assignment.pdf'} target="_blank" rel="noreferrer">Download</a>
                  </div>
                )}

                <div className="mt-3 rounded-lg bg-slate-50 p-3 text-sm">
                  {sub && (
                    <div className="mb-2">
                      <span className="text-slate-600">Submitted {fmtDate(sub.submitted_at)}: </span>
                      <button className="font-semibold text-blue-600" onClick={() => view(sub.file_name, sub.file_url)}>{sub.file_name}</button>
                      {sub.marks != null && <div className="mt-1 font-semibold text-green-700">Marks: {sub.marks}</div>}
                      {sub.feedback && <div className="mt-1 text-slate-600">Feedback: {sub.feedback}</div>}
                    </div>
                  )}
                  {closed ? (
                    <div className="text-slate-500">{sub ? 'The due date has passed, so changes are closed.' : 'The due date has passed. Submissions are closed.'}</div>
                  ) : (
                    <label className={`btn-primary cursor-pointer ${busy === a.id ? 'opacity-50' : ''}`}>
                      {busy === a.id ? 'Uploading...' : sub ? 'Re-upload work' : 'Upload completed work'}
                      <input
                        type="file"
                        hidden
                        disabled={busy === a.id}
                        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                        onChange={(e) => {
                          const f = e.target.files[0]
                          e.target.value = ''
                          if (f) submitWork(a, f)
                        }}
                      />
                    </label>
                  )}
                  {!closed && <div className="mt-1 text-xs text-slate-400">PDF, PNG or JPG, max 10 MB</div>}
                </div>
              </div>
            )
          })}
        </div>
      )}
      {viewerNode}
    </div>
  )
}
