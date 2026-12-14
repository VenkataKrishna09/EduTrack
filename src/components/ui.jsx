import { useEffect, useState } from 'react'

// ---- toasts -------------------------------------------------------------
export function toast(message, type = 'success') {
  window.dispatchEvent(new CustomEvent('edutrack-toast', { detail: { message, type, id: Math.random() } }))
}

// Runs an async action, shows a toast on success/failure. Returns true/false.
export async function run(fn, okMessage) {
  try {
    const r = await fn()
    if (okMessage) toast(okMessage)
    return r ?? true
  } catch (e) {
    console.error(e)
    toast(e?.message || 'Something went wrong', 'error')
    return false
  }
}

export function Toaster() {
  const [items, setItems] = useState([])
  useEffect(() => {
    const h = (e) => {
      const t = e.detail
      setItems((x) => [...x, t])
      setTimeout(() => setItems((x) => x.filter((i) => i.id !== t.id)), 4000)
    }
    window.addEventListener('edutrack-toast', h)
    return () => window.removeEventListener('edutrack-toast', h)
  }, [])
  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-3">
      {items.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto max-w-md rounded-lg px-4 py-2 text-sm font-medium text-white shadow-lg ${
            t.type === 'error' ? 'bg-red-600' : 'bg-emerald-600'
          }`}
        >
          {t.message}
        </div>
      ))}
    </div>
  )
}

// ---- small pieces -------------------------------------------------------
export function Spinner({ label = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
      {label}
    </div>
  )
}

export function PasswordInput({ id, value, onChange, autoComplete, placeholder }) {
  const [show, setShow] = useState(false)
  return (
    <div className="relative">
      <input
        id={id}
        className="input pr-16"
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        className="absolute inset-y-0 right-2 px-2 text-xs font-semibold text-blue-600"
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? 'Hide' : 'Show'}
      </button>
    </div>
  )
}

export function Empty({ children }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center text-sm text-slate-500">
      {children}
    </div>
  )
}

const BADGE = {
  green: 'bg-green-100 text-green-800',
  red: 'bg-red-100 text-red-800',
  amber: 'bg-amber-100 text-amber-800',
  blue: 'bg-blue-100 text-blue-800',
  slate: 'bg-slate-100 text-slate-700',
}
export function Badge({ color = 'slate', children }) {
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${BADGE[color]}`}>{children}</span>
}

export function Modal({ title, onClose, children, wide }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl ${wide ? 'max-w-4xl' : 'max-w-lg'}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
          <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

// Confirm-before-delete helper: const [ask, node] = useConfirm(); ask('Sure?', fn); render {node}
export function useConfirm() {
  const [state, setState] = useState(null)
  const ask = (message, onYes) => setState({ message, onYes })
  const node = state && (
    <Modal title="Please confirm" onClose={() => setState(null)}>
      <p className="text-sm text-slate-600">{state.message}</p>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-ghost" onClick={() => setState(null)}>Cancel</button>
        <button
          className="btn-danger"
          onClick={async () => {
            const f = state.onYes
            setState(null)
            await f()
          }}
        >
          Delete
        </button>
      </div>
    </Modal>
  )
  return [ask, node]
}

// In-app viewer for PDFs and images.
export function FileViewer({ file, onClose }) {
  const [src, setSrc] = useState(null)
  useEffect(() => {
    let dead = false
    let objUrl = null
    if (file.url.startsWith('data:')) {
      // Browsers often block data: URLs in frames, so convert to a blob URL.
      fetch(file.url)
        .then((r) => r.blob())
        .then((b) => {
          if (dead) return
          objUrl = URL.createObjectURL(b)
          setSrc(objUrl)
        })
    } else {
      setSrc(file.url)
    }
    return () => {
      dead = true
      if (objUrl) URL.revokeObjectURL(objUrl)
    }
  }, [file.url])

  const isImg = /\.(png|jpe?g|gif|webp)$/i.test(file.name) || file.url.startsWith('data:image')
  return (
    <Modal title={file.name} onClose={onClose} wide>
      <div className="mb-3 flex gap-2">
        <a className="btn-primary" href={file.url} download={file.name} target="_blank" rel="noreferrer">
          Download
        </a>
      </div>
      {!src ? (
        <Spinner />
      ) : isImg ? (
        <img src={src} alt={file.name} className="mx-auto max-h-[70vh] rounded border" />
      ) : (
        <iframe title={file.name} src={src} className="h-[70vh] w-full rounded border" />
      )}
    </Modal>
  )
}
