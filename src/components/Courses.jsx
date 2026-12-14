import { useCallback, useEffect, useState } from 'react'
import { db } from '../lib/db'
import { GRADES, fmtDate, fmtSize, gradeOf, validateFile } from '../lib/utils'
import { Badge, Empty, FileViewer, Modal, Spinner, run, toast, useConfirm } from './ui'

const blank = { title: '', subject: '', description: '', grade: '' }

export default function Courses({ user }) {
  const isT = user.role === 'teacher'
  const [courses, setCourses] = useState(null)
  const [files, setFiles] = useState([])
  const [q, setQ] = useState('')
  const [openId, setOpenId] = useState(null)
  const [form, setForm] = useState(null)
  const [viewer, setViewer] = useState(null)
  const [busy, setBusy] = useState(false)
  const [gradeFilter, setGradeFilter] = useState('all') // teacher: 'all' or 6..12
  const [myGrade, setMyGrade] = useState(undefined) // student: their class (6..12) or null
  const [ask, confirmNode] = useConfirm()

  const load = useCallback(async () => {
    const ok = await run(async () => {
      const [c, f] = await Promise.all([db.list('courses'), db.list('course_files')])
      if (!isT) {
        const [me] = user.student_id ? await db.list('students', { id: user.student_id }) : []
        setMyGrade(gradeOf(me?.class_name))
      }
      setCourses(c.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || '')))
      setFiles(f)
    })
    if (!ok) {
      setCourses((c) => c || [])
      setMyGrade((g) => (g === undefined ? null : g))
    }
  }, [isT, user.student_id])
  useEffect(() => { load() }, [load])

  if (!courses || (!isT && myGrade === undefined)) return <Spinner />

  // Students only ever see courses for their own class.
  const visible = isT ? courses : courses.filter((c) => c.grade === myGrade)

  const term = q.trim().toLowerCase()
  const filesOf = (id) => files.filter((f) => f.course_id === id)

  async function saveCourse() {
    if (!form.grade) return toast('Select the class this course is for', 'error')
    if (!form.title.trim()) return toast('Course title is required', 'error')
    setBusy(true)
    const row = { grade: Number(form.grade), title: form.title.trim(), subject: form.subject.trim(), description: form.description.trim() }
    const ok = await run(
      () => (form.id ? db.update('courses', form.id, row) : db.insert('courses', row)),
      form.id ? 'Course updated' : 'Course created'
    )
    setBusy(false)
    if (ok) {
      setForm(null)
      load()
    }
  }

  function deleteCourse(c) {
    ask(`Delete "${c.title}" and all its PDFs? This cannot be undone.`, async () => {
      const ok = await run(async () => {
        for (const f of filesOf(c.id)) await db.removeFile(f.file_url)
        await db.remove('courses', c.id)
      }, 'Course deleted')
      if (ok) {
        setOpenId(null)
        load()
      }
    })
  }

  async function upload(course, fileList) {
    const picked = Array.from(fileList)
    const good = []
    for (const f of picked) {
      const err = validateFile(f, { exts: ['.pdf'], maxMB: 20 })
      err ? toast(err, 'error') : good.push(f)
    }
    if (!good.length) return
    setBusy(true)
    const ok = await run(async () => {
      for (const f of good) {
        const up = await db.upload(f, `courses/${course.id}`)
        await db.insert('course_files', { course_id: course.id, name: up.name, file_url: up.url, size: up.size })
      }
    }, `${good.length} PDF${good.length > 1 ? 's' : ''} uploaded`)
    setBusy(false)
    if (ok) load()
  }

  function deleteFile(f) {
    ask(`Delete "${f.name}"?`, async () => {
      const ok = await run(async () => {
        await db.removeFile(f.file_url)
        await db.remove('course_files', f.id)
      }, 'PDF deleted')
      if (ok) load()
    })
  }

  const formModal = form && (
    <Modal title={form.id ? 'Edit course' : 'New course'} onClose={() => setForm(null)}>
      <label className="label">Class *</label>
      <select className="input mb-1" value={form.grade || ''} onChange={(e) => setForm({ ...form, grade: e.target.value })}>
        <option value="">Select class (6 to 12)</option>
        {GRADES.map((g) => (
          <option key={g} value={g}>Class {g}</option>
        ))}
      </select>
      <p className="mb-3 text-xs text-slate-500">Only students in this class can see the course and its PDFs.</p>
      <label className="label">Title *</label>
      <input className="input mb-3" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
      <label className="label">Subject</label>
      <input className="input mb-3" value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
      <label className="label">Description</label>
      <textarea className="input mb-4" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      <div className="flex justify-end gap-2">
        <button className="btn-ghost" onClick={() => setForm(null)}>Cancel</button>
        <button className="btn-primary" disabled={busy} onClick={saveCourse}>{busy ? 'Saving...' : 'Save'}</button>
      </div>
    </Modal>
  )

  // ---- single course view ----
  const course = visible.find((c) => c.id === openId)
  if (course) {
    const list = filesOf(course.id)
      .filter((f) => !term || f.name.toLowerCase().includes(term))
      .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
    return (
      <div>
        <button className="btn-ghost mb-4" onClick={() => { setOpenId(null); setQ('') }}>← All courses</button>
        <div className="card mb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">{course.title}</h1>
              <div className="flex flex-wrap gap-1">
                <Badge color="slate">{course.grade ? `Class ${course.grade}` : 'No class set'}</Badge>
                {course.subject && <Badge color="blue">{course.subject}</Badge>}
              </div>
              {course.description && <p className="mt-2 text-sm text-slate-600">{course.description}</p>}
            </div>
            {isT && (
              <div className="flex gap-2">
                <button className="btn-ghost" onClick={() => setForm({ ...course })}>Edit</button>
                <button className="btn-danger" onClick={() => deleteCourse(course)}>Delete</button>
              </div>
            )}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input className="input max-w-xs" placeholder="Search PDFs..." value={q} onChange={(e) => setQ(e.target.value)} />
          {isT && (
            <label className={`btn-primary cursor-pointer ${busy ? 'opacity-50' : ''}`}>
              {busy ? 'Uploading...' : '+ Upload PDFs'}
              <input
                type="file"
                accept="application/pdf,.pdf"
                multiple
                hidden
                disabled={busy}
                onChange={(e) => {
                  upload(course, e.target.files)
                  e.target.value = ''
                }}
              />
            </label>
          )}
        </div>

        {list.length === 0 ? (
          <Empty>{term ? 'No PDFs match your search.' : isT ? 'No PDFs yet. Upload one to get started.' : 'No PDFs have been added yet.'}</Empty>
        ) : (
          <ul className="space-y-2">
            {list.map((f) => (
              <li key={f.id} className="card flex flex-wrap items-center justify-between gap-2 !p-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-800">📄 {f.name}</div>
                  <div className="text-xs text-slate-500">Uploaded {fmtDate(f.created_at)}{f.size ? ` · ${fmtSize(f.size)}` : ''}</div>
                </div>
                <div className="flex gap-2">
                  <button className="btn-primary" onClick={() => setViewer({ name: f.name, url: f.file_url })}>View</button>
                  <a className="btn-ghost" href={f.file_url} download={f.name} target="_blank" rel="noreferrer">Download</a>
                  {isT && <button className="btn-ghost text-red-600" onClick={() => deleteFile(f)}>Delete</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
        {formModal}
        {viewer && <FileViewer file={viewer} onClose={() => setViewer(null)} />}
        {confirmNode}
      </div>
    )
  }

  // ---- course list ----
  const countOf = (g) => courses.filter((c) => c.grade === g).length
  const shown = visible.filter(
    (c) =>
      (gradeFilter === 'all' || c.grade === gradeFilter) &&
      (!term ||
      [c.title, c.subject, c.description].some((x) => (x || '').toLowerCase().includes(term)) ||
      filesOf(c.id).some((f) => f.name.toLowerCase().includes(term)))
  )

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold text-slate-900">Courses</h1>
        {isT && (
          <button className="btn-primary" onClick={() => setForm({ ...blank, grade: gradeFilter === 'all' ? '' : String(gradeFilter) })}>
            + New course{gradeFilter !== 'all' ? ` for Class ${gradeFilter}` : ''}
          </button>
        )}
      </div>

      {isT ? (
        <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Filter by class">
          {['all', ...GRADES].map((g) => (
            <button
              key={g}
              role="tab"
              aria-selected={gradeFilter === g}
              onClick={() => setGradeFilter(g)}
              className={`shrink-0 rounded-full border px-3 py-1 text-sm font-medium ${
                gradeFilter === g ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {g === 'all' ? `All classes (${courses.length})` : `Class ${g} (${countOf(g)})`}
            </button>
          ))}
        </div>
      ) : (
        myGrade && <p className="mb-3 text-sm text-slate-500">Showing materials for <b>Class {myGrade}</b>.</p>
      )}

      <input className="input mb-4 max-w-md" placeholder="Search courses or PDFs..." value={q} onChange={(e) => setQ(e.target.value)} />

      {shown.length === 0 ? (
        <Empty>
          {term
            ? 'Nothing matches your search.'
            : isT
              ? gradeFilter === 'all'
                ? 'No courses yet. Create your first one.'
                : `No courses for Class ${gradeFilter} yet. Create one to upload materials.`
              : myGrade
                ? `No courses have been added for Class ${myGrade} yet.`
                : 'Your class is not set yet. Ask your teacher to set your class (6 to 12) in the student list.'}
        </Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((c) => (
            <button key={c.id} onClick={() => { setOpenId(c.id); setQ('') }} className="card text-left transition hover:border-blue-400 hover:shadow-md">
              <div className="flex flex-wrap gap-1">
                <Badge color="slate">{c.grade ? `Class ${c.grade}` : 'No class set'}</Badge>
                {c.subject && <Badge color="blue">{c.subject}</Badge>}
              </div>
              <div className="mt-2 font-semibold text-slate-900">{c.title}</div>
              <p className="mt-1 line-clamp-2 text-sm text-slate-500">{c.description}</p>
              <div className="mt-3 text-xs text-slate-400">{filesOf(c.id).length} PDF(s)</div>
            </button>
          ))}
        </div>
      )}
      {formModal}
      {confirmNode}
    </div>
  )
}
