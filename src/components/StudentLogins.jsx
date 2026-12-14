import { useState } from 'react'
import { db } from '../lib/db'
import { isDemo } from '../lib/supabase'
import { normalizeStudent, parseCsv, splitClass, validateFile } from '../lib/utils'
import { Badge, Modal, toast } from './ui'

const TEMPLATE = 'name,roll,class,section,email\nAarav Sharma,1,10,A,aarav@example.com\nDiya Patel,2,10,A,diya@example.com'
const MAX_ROWS = 300

const FIELDS = {
  name: ['name', 'studentname', 'fullname'],
  roll: ['roll', 'rollno', 'rollnumber', 'rollnum'],
  cls: ['class', 'grade', 'classname', 'standard'],
  section: ['section', 'sec', 'division'],
  email: ['email', 'emailaddress', 'mail'],
}

function findColumns(header) {
  const idx = {}
  header.forEach((h, i) => {
    const k = String(h).toLowerCase().replace(/[^a-z]/g, '')
    for (const f of Object.keys(FIELDS)) if (FIELDS[f].includes(k) && idx[f] === undefined) idx[f] = i
  })
  return idx
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text)
    toast(message)
  } catch {
    toast('Could not copy automatically. Select the text and copy it.', 'error')
  }
}

// ---------------------------------------------------------------------------
// Outcome of creating logins: one row per student, with links to share if needed.
// ---------------------------------------------------------------------------
export function ResultsModal({ results, onClose }) {
  const ok = results.filter((r) => r.ok).length
  const bad = results.length - ok
  const emailed = results.filter((r) => r.ok && r.emailed).length
  const share = results
    .filter((r) => r.ok && (r.link || r.tempPassword))
    .map((r) => `${r.name} (${r.email}): ${r.link || 'temporary password ' + r.tempPassword}`)
    .join('\n')

  return (
    <Modal title="Student logins" onClose={onClose} wide>
      <p className="mb-3 text-sm text-slate-600">
        {ok} of {results.length} done{bad ? `, ${bad} need attention` : ''}.
        {emailed ? ` ${emailed} setup email${emailed > 1 ? 's' : ''} sent.` : ''}
      </p>
      {isDemo && ok > 0 && (
        <div className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Demo mode: no email is sent. Give each student their temporary password below. They can change it in Profile.
        </div>
      )}

      <div className="max-h-[45vh] overflow-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="px-3 py-2">Student</th><th className="px-3 py-2">Result</th><th className="px-3 py-2">Details</th></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {results.map((r, i) => (
              <tr key={i}>
                <td className="px-3 py-2">
                  <div className="font-medium text-slate-800">{r.name || '—'}</div>
                  <div className="break-all text-xs text-slate-500">{r.email}</div>
                </td>
                <td className="px-3 py-2"><Badge color={r.ok ? 'green' : 'red'}>{r.ok ? 'Done' : 'Failed'}</Badge></td>
                <td className="px-3 py-2 text-slate-600">
                  {r.message}
                  {r.tempPassword && <div className="mt-1 font-mono text-xs text-slate-800">Temporary password: {r.tempPassword}</div>}
                  {r.link && (
                    <button className="mt-1 block text-xs font-semibold text-blue-600" onClick={() => copyText(r.link, 'Link copied')}>
                      Copy setup link
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {share && (
        <div className="mt-4">
          <div className="mb-1 flex items-center justify-between">
            <label className="label !mb-0" htmlFor="share-text">{isDemo ? 'Passwords to hand out' : 'Links to share with students'}</label>
            <button className="btn-ghost !px-2 !py-1 text-xs" onClick={() => copyText(share, 'Copied')}>Copy all</button>
          </div>
          <textarea id="share-text" readOnly rows={4} className="input font-mono text-xs" value={share} onFocus={(e) => e.target.select()} />
          {!isDemo && (
            <p className="mt-1 text-xs text-slate-500">
              Each link works once and expires after a while (about an hour by default). If it has expired, the student can tap “Forgot password?” on the sign-in screen.
            </p>
          )}
        </div>
      )}

      <div className="mt-4 flex justify-end">
        <button className="btn-primary" onClick={onClose}>Done</button>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// Import many students from a CSV file and create their logins.
// ---------------------------------------------------------------------------
export function ImportModal({ students, onClose, onDone }) {
  const [rows, setRows] = useState(null)
  const [fileName, setFileName] = useState('')
  const [sendEmail, setSendEmail] = useState(true)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')

  async function pick(file) {
    if (!file) return
    const bad = validateFile(file, { exts: ['.csv'], maxMB: 1 })
    if (bad) return toast(bad, 'error')
    let text
    try {
      text = await file.text()
    } catch {
      return toast('Could not read that file.', 'error')
    }
    const table = parseCsv(text)
    if (table.length < 2) return toast('The file has no student rows. Use the template: a header row, then one student per row.', 'error')
    const col = findColumns(table[0])
    const missing = ['name', 'roll', 'cls', 'email'].filter((k) => col[k] === undefined)
    if (missing.length) {
      const names = { name: 'name', roll: 'roll', cls: 'class', email: 'email' }
      return toast(`Missing column: ${missing.map((m) => names[m]).join(', ')}. The first row must be: name,roll,class,section,email`, 'error')
    }
    if (table.length - 1 > MAX_ROWS) return toast(`That file has more than ${MAX_ROWS} students. Split it into smaller files.`, 'error')

    const seenRoll = new Set()
    const seenEmail = new Set()
    const out = table.slice(1).map((r, i) => {
      const get = (k) => (col[k] === undefined ? '' : String(r[col[k]] ?? '').trim())
      const sc = splitClass(get('cls'))
      const item = { name: get('name'), roll: get('roll'), grade: sc.grade, section: get('section') || sc.section, email: get('email') }
      const n = normalizeStudent(item)
      let error = n.error || ''
      if (!error) {
        const rk = `${n.roll}|${n.class_name}`
        if (students.some((s) => String(s.roll) === n.roll && (s.class_name || '') === n.class_name)) error = `Roll ${n.roll} already exists in ${n.class_name}`
        else if (students.some((s) => (s.email || '').toLowerCase() === n.email)) error = 'This email already belongs to a student'
        else if (seenRoll.has(rk)) error = 'Repeated roll number in this file'
        else if (seenEmail.has(n.email)) error = 'Repeated email in this file'
        seenRoll.add(rk)
        seenEmail.add(n.email)
      }
      return { line: i + 2, item, n: error ? null : n, error }
    })
    setFileName(file.name)
    setRows(out)
  }

  const good = rows ? rows.filter((r) => !r.error) : []
  const skipped = rows ? rows.length - good.length : 0

  async function submit() {
    if (!good.length) return
    setBusy(true)
    try {
      const results = await db.createStudents(
        good.map((r) => ({ name: r.n.name, roll: r.n.roll, grade: r.n.grade, section: r.n.section, email: r.n.email })),
        { sendEmail, onProgress: (done, total) => setProgress(`Creating logins: ${done} of ${total}`) }
      )
      onDone(results)
    } catch (e) {
      toast(e.message || 'Import failed', 'error')
    } finally {
      setBusy(false)
      setProgress('')
    }
  }

  return (
    <Modal title="Import students from CSV" onClose={busy ? () => {} : onClose} wide>
      <p className="mb-2 text-sm text-slate-600">
        Each student gets a login. The first row of the file must be these column names (class is a number from 6 to 12):
      </p>
      <pre className="mb-2 overflow-x-auto rounded-lg bg-slate-100 p-3 text-xs text-slate-700">{TEMPLATE}</pre>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className="btn-ghost !py-1 text-xs" onClick={() => copyText(TEMPLATE, 'Template copied. Paste it into a spreadsheet or a .csv file.')}>Copy template</button>
        <label className="btn-primary cursor-pointer">
          {rows ? 'Choose another file' : 'Choose CSV file'}
          <input type="file" hidden accept=".csv,text/csv" onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; pick(f) }} />
        </label>
        {fileName && <span className="text-xs text-slate-500">{fileName}</span>}
      </div>

      {rows && (
        <>
          <div className="mb-2 text-sm text-slate-700">
            <b>{good.length}</b> ready to import{skipped ? <>, <b className="text-red-700">{skipped}</b> will be skipped</> : ''}.
          </div>
          <div className="max-h-[36vh] overflow-auto rounded-lg border border-slate-200">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500">
                <tr><th className="px-3 py-2">Row</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Roll</th><th className="px-3 py-2">Class</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.line} className={r.error ? 'bg-red-50/50' : ''}>
                    <td className="px-3 py-1.5 text-slate-400">{r.line}</td>
                    <td className="px-3 py-1.5">{r.item.name}</td>
                    <td className="px-3 py-1.5">{r.item.roll}</td>
                    <td className="px-3 py-1.5">{r.n ? r.n.class_name : r.item.grade ? `Class ${r.item.grade}${r.item.section ? '-' + r.item.section : ''}` : ''}</td>
                    <td className="break-all px-3 py-1.5">{r.item.email}</td>
                    <td className="px-3 py-1.5">{r.error ? <span className="text-red-700">{r.error}</span> : <Badge color="green">Ready</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {isDemo ? (
            <p className="mt-3 text-xs text-slate-500">Demo mode: no emails are sent. You will get a temporary password for each student.</p>
          ) : (
            <label className="mt-3 flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-1" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
              <span>
                Email each student a link to set their password
                <span className="block text-xs text-slate-500">Turn this off to get the links and share them yourself (for example on WhatsApp). The free Supabase email service only sends a few emails per hour, so for a whole class set up your own email provider first, or turn this off.</span>
              </span>
            </label>
          )}
        </>
      )}

      <div className="mt-4 flex items-center justify-end gap-2">
        {progress && <span className="mr-auto text-xs text-slate-500">{progress}</span>}
        <button className="btn-ghost" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy || !good.length} onClick={submit}>
          {busy ? 'Importing...' : `Import ${good.length || ''} student${good.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </Modal>
  )
}
