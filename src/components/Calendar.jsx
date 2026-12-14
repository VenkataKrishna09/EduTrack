import { useEffect, useState } from 'react'
import { toStr, todayStr } from '../lib/utils'

const DOW = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

// marks: { 'YYYY-MM-DD': 'present' | 'absent' | 'saved' }
export default function Calendar({ value, onSelect, marks = {} }) {
  const start = value ? new Date(value + 'T00:00:00') : new Date()
  const [view, setView] = useState(new Date(start.getFullYear(), start.getMonth(), 1))

  useEffect(() => {
    if (value) {
      const d = new Date(value + 'T00:00:00')
      setView(new Date(d.getFullYear(), d.getMonth(), 1))
    }
  }, [value])

  const y = view.getFullYear()
  const m = view.getMonth()
  const lead = new Date(y, m, 1).getDay()
  const count = new Date(y, m + 1, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)]
  const today = todayStr()
  const shift = (n) => setView(new Date(y, m + n, 1))

  return (
    <div className="select-none">
      <div className="mb-2 flex items-center justify-between">
        <button className="btn-ghost !px-2 !py-1" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
        <div className="text-sm font-semibold text-slate-800">
          {view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </div>
        <button className="btn-ghost !px-2 !py-1" onClick={() => shift(1)} aria-label="Next month">›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {DOW.map((d) => (
          <div key={d} className="py-1 font-semibold text-slate-400">{d}</div>
        ))}
        {cells.map((d, i) => {
          if (!d) return <div key={i} />
          const ds = toStr(new Date(y, m, d))
          const mark = marks[ds]
          const selected = ds === value
          const cls = [
            'relative flex h-9 items-center justify-center rounded-lg text-sm transition',
            mark === 'present' ? 'bg-green-100 font-semibold text-green-800' : '',
            mark === 'absent' ? 'bg-red-100 font-semibold text-red-800' : '',
            !mark ? 'text-slate-700' : '',
            onSelect && !mark ? 'hover:bg-slate-100' : '',
            selected ? 'ring-2 ring-blue-600 !bg-blue-600 !text-white' : '',
            ds === today && !selected ? 'border border-blue-400' : '',
          ].join(' ')
          const dot = mark === 'saved' && !selected && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-blue-500" />
          return onSelect ? (
            <button key={i} className={cls} onClick={() => onSelect(ds)}>
              {d}
              {dot}
            </button>
          ) : (
            <div key={i} className={cls}>{d}</div>
          )
        })}
      </div>
    </div>
  )
}
