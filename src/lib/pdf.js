// Builds a tiny valid one-page PDF (ASCII only) as a data URL, used for demo data.
export function makePdf(title, lines = []) {
  const esc = (s) => s.replace(/[()\\]/g, '\\$&')
  let content = `BT /F1 22 Tf 60 740 Td (${esc(title)}) Tj ET\n`
  lines.forEach((l, i) => {
    content += `BT /F1 12 Tf 60 ${700 - i * 20} Td (${esc(l)}) Tj ET\n`
  })
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offs = []
  objs.forEach((o, i) => {
    offs.push(pdf.length)
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const x = pdf.length
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  pdf += offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`
  return 'data:application/pdf;base64,' + btoa(pdf)
}
