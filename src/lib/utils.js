export const pad = (n) => String(n).padStart(2, '0')
export const toStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const todayStr = () => toStr(new Date())
export const addDays = (n) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return toStr(d)
}

export const fmtDate = (s) => {
  if (!s) return ''
  const d = new Date(s.length === 10 ? s + 'T00:00:00' : s)
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

export const fmtSize = (b) => {
  if (!b && b !== 0) return ''
  if (b < 1024) return b + ' B'
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + ' KB'
  return (b / 1024 / 1024).toFixed(1) + ' MB'
}

// Returns an error message, or null if the file is fine.
export function validateFile(file, { exts, maxMB }) {
  const name = file.name.toLowerCase()
  if (!exts.some((e) => name.endsWith(e))) {
    return `"${file.name}" is not allowed. Accepted types: ${exts.join(', ')}`
  }
  if (file.size > maxMB * 1024 * 1024) {
    return `"${file.name}" is ${fmtSize(file.size)}. The limit is ${maxMB} MB.`
  }
  return null
}

// Returns an error message, or null if the password is acceptable.
export function validatePassword(p) {
  if (!p || p.length < 8) return 'Password must be at least 8 characters.'
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return 'Password must include at least one letter and one number.'
  return null
}

export const GRADES = [6, 7, 8, 9, 10, 11, 12]

// "Class 10-A" -> 10. Returns null if there is no class between 6 and 12.
export const gradeOf = (name) => {
  const m = String(name || '').match(/\d+/)
  const n = m ? Number(m[0]) : null
  return GRADES.includes(n) ? n : null
}

// "Class 10-A" -> { grade: '10', section: 'A' }
export const splitClass = (name) => {
  const m = String(name || '').match(/(\d+)\s*[-\s]?\s*(.*)$/)
  if (!m) return { grade: '', section: '' }
  return { grade: GRADES.includes(Number(m[1])) ? String(m[1]) : '', section: m[2].trim() }
}

export const isEmail = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim())

// Checks one student entered by the teacher. Returns { error } or the cleaned-up fields.
export function normalizeStudent(it) {
  const name = String(it.name ?? '').trim()
  const roll = String(it.roll ?? '').trim()
  const email = String(it.email ?? '').trim().toLowerCase()
  const grade = Number(it.grade)
  const section = String(it.section ?? '').trim()
  if (!name) return { error: 'Name is missing' }
  if (!roll) return { error: 'Roll number is missing' }
  if (!GRADES.includes(grade)) return { error: 'Class must be between 6 and 12' }
  if (section.length > 10) return { error: 'Section is too long' }
  if (!isEmail(email)) return { error: 'Email is missing or not valid' }
  return { name, roll, grade, section, email, class_name: `Class ${grade}${section ? '-' + section : ''}` }
}

// Minimal CSV reader: handles quotes, commas inside quotes, CRLF and a leading BOM.
export function parseCsv(text) {
  text = String(text).replace(/^﻿/, '')
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
      } else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); cell = ''; rows.push(row); row = []
    } else cell += c
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((x) => String(x).trim() !== ''))
}

export const byRoll = (a, b) =>
  String(a.roll).localeCompare(String(b.roll), undefined, { numeric: true })
