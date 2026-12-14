import { makePdf } from './pdf'
import { addDays } from './utils'

const daysAgoISO = (n) => {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return d.toISOString()
}

export function buildSeed() {
  const people = [
    ['Aarav Sharma', '1'],
    ['Diya Patel', '2'],
    ['Ishaan Reddy', '3'],
    ['Ananya Iyer', '4'],
    ['Vihaan Gupta', '5'],
    ['Saanvi Rao', '6'],
    ['Arjun Nair', '7'],
    ['Meera Joshi', '8'],
  ]
  const students = people.map(([name, roll], i) => ({
    id: 's' + (i + 1),
    name,
    roll,
    class_name: 'Class 10-A',
    email: i === 0 ? 'student@edutrack.com' : `${name.split(' ')[0].toLowerCase()}@edutrack.com`,
    created_at: daysAgoISO(60),
  }))

  const users = [
    { id: 'u-teacher', email: 'teacher@edutrack.com', password: 'teacher123', name: 'Mrs. Kapoor', role: 'teacher', student_id: null },
    { id: 'u-student', email: 'student@edutrack.com', password: 'student123', name: 'Aarav Sharma', role: 'student', student_id: 's1' },
  ]

  const courses = [
    { id: 'c1', grade: 10, title: 'Algebra Basics', subject: 'Mathematics', description: 'Variables, expressions and linear equations.', created_at: daysAgoISO(30) },
    { id: 'c2', grade: 9, title: "Newton's Laws of Motion", subject: 'Physics', description: 'Force, mass and acceleration with worked examples.', created_at: daysAgoISO(20) },
    { id: 'c3', grade: 10, title: 'Chemical Reactions', subject: 'Chemistry', description: 'Types of reactions and how to balance equations.', created_at: daysAgoISO(10) },
    { id: 'c4', grade: 6, title: 'Fractions and Decimals', subject: 'Mathematics', description: 'Adding, subtracting and converting fractions.', created_at: daysAgoISO(15) },
    { id: 'c5', grade: 12, title: 'Electrostatics', subject: 'Physics', description: 'Coulomb\'s law, electric field and potential.', created_at: daysAgoISO(5) },
  ]

  const mk = (id, course_id, name, lines, ago) => {
    const url = makePdf(name.replace('.pdf', ''), lines)
    return { id, course_id, name, file_url: url, size: url.length * 0.75 | 0, created_at: daysAgoISO(ago) }
  }
  const course_files = [
    mk('f1', 'c1', 'Algebra Notes.pdf', ['Chapter 1: Variables and expressions', 'Solve: 2x + 3 = 11  ->  x = 4'], 29),
    mk('f2', 'c1', 'Practice Problems.pdf', ['1. Solve 3x - 5 = 10', '2. Simplify 4(x + 2) - 3x'], 25),
    mk('f3', 'c2', 'Three Laws Summary.pdf', ['1st law: inertia', '2nd law: F = m x a', '3rd law: action and reaction'], 19),
    mk('f4', 'c3', 'Balancing Equations.pdf', ['H2 + O2 -> H2O (unbalanced)', '2H2 + O2 -> 2H2O (balanced)'], 9),
    mk('f5', 'c4', 'Fractions Worksheet.pdf', ['1. 1/2 + 1/4 = ?', '2. Convert 0.75 to a fraction'], 14),
    mk('f6', 'c5', 'Coulomb Law Notes.pdf', ['F = k q1 q2 / r^2', 'k = 9 x 10^9 N m^2 / C^2'], 4),
  ]

  // Attendance for the past ~5 weeks (weekdays only). Today is left unmarked.
  const attendance = []
  for (let d = 1; d <= 35; d++) {
    const date = new Date()
    date.setDate(date.getDate() - d)
    if (date.getDay() === 0 || date.getDay() === 6) continue
    const ds = addDays(-d)
    students.forEach((s, j) => {
      attendance.push({
        id: `a-${s.id}-${ds}`,
        student_id: s.id,
        date: ds,
        status: (j * 7 + d * 3) % 9 === 0 ? 'absent' : 'present',
        created_at: daysAgoISO(d),
      })
    })
  }

  const assignments = [
    {
      id: 'h1', title: 'Quadratic Equations Worksheet', description: 'Solve all 10 questions and show your working.',
      due_date: addDays(5), paper_name: 'Quadratics Worksheet.pdf',
      paper_url: makePdf('Quadratics Worksheet', ['Solve for x:', '1. x^2 - 5x + 6 = 0', '2. x^2 + 2x - 8 = 0']),
      created_at: daysAgoISO(2),
    },
    {
      id: 'h2', title: 'Motion Problems', description: 'Word problems on speed, distance and time.',
      due_date: addDays(-3), paper_name: 'Motion Problems.pdf',
      paper_url: makePdf('Motion Problems', ['1. A car travels 120 km in 2 h. Find its speed.']),
      created_at: daysAgoISO(9),
    },
    {
      id: 'h3', title: 'Lab Report: Reactions', description: 'Write up the reaction experiment from class.',
      due_date: addDays(10), paper_name: 'Lab Report Template.pdf',
      paper_url: makePdf('Lab Report Template', ['Aim, Apparatus, Procedure, Observations, Result']),
      created_at: daysAgoISO(1),
    },
  ]

  const sub = (id, assignment_id, student_id, ago, extra = {}) => ({
    id, assignment_id, student_id,
    file_name: 'My Work.pdf',
    file_url: makePdf('Submitted work', ['Completed by ' + student_id]),
    submitted_at: daysAgoISO(ago), marks: null, feedback: null, created_at: daysAgoISO(ago), ...extra,
  })
  const submissions = [
    sub('x1', 'h2', 's1', 5, { marks: 8, feedback: 'Good work. Check question 4 units.' }),
    sub('x2', 'h2', 's2', 4),
    sub('x3', 'h2', 's3', 4, { marks: 6, feedback: 'Show more steps.' }),
    sub('x4', 'h1', 's2', 1),
  ]

  return { users, students, courses, course_files, attendance, assignments, submissions }
}
