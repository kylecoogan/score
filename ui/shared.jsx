import { createContext, useContext, useRef, useEffect } from 'react'
import { X } from 'lucide-react'
export const Studio = createContext(null)
export const useLab = () => useContext(Studio)
export const num = (n) => String(n).padStart(2, '0')
export const keyURL = (key) => '/media/' + key
export const isClip = (k) => /\.(mp4|webm)$/.test(k || '')
export const cleanName = (s) =>
  s
    .trim()
    .replace(/[^a-z0-9 -]/gi, '')
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 70) || 'board'
export function download(name, data, type = 'application/json') {
  const href = URL.createObjectURL(
    new Blob([typeof data === 'string' ? data : JSON.stringify(data, null, 2)], { type }),
  )
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 4000)
}
export function IconButton({ label, children, ...rest }) {
  return (
    <button className="ic" aria-label={label} title={label} {...rest}>
      {children}
    </button>
  )
}
export function Seg({ name, options, value, set }) {
  return (
    <div className="seg" role="group" aria-label={name}>
      {options.map(([v, t]) => (
        <button key={v} aria-pressed={value === v} onClick={() => set(v)}>
          {t}
        </button>
      ))}
    </div>
  )
}
export function Modal({ title, close, children, wide = false, variant = '', extra = null }) {
  const ref = useRef()
  useEffect(() => {
    const original = document.activeElement
    ref.current.showModal()
    return () => {
      ref.current?.close()
      original?.focus?.({ preventScroll: true })
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={variant || (wide ? 'wideModal' : '')}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modalInside">
        <header>
          <h2>{title}</h2>
          {extra}
          <span className="grow" />
          <IconButton label="Close dialog" onClick={close}>
            <X />
          </IconButton>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export function Brand() {
  return (
    <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true">
      <rect width="36" height="36" rx="9" fill="#df542a" />
      <path
        d="M6 23Q12 17 16 8Q20 12 26 7L19 18 27 14 21 22 29 21 22 26 14 24 8 29 13 22Z M8 23L5 11 14 17Z"
        fill="#fffdf4"
      />
    </svg>
  )
}
export async function api(action, params = {}, file = null, route = '/api') {
  const res = await fetch(file ? '/upload' : route, {
    method: 'POST',
    headers: {
      'content-type': file?.type || 'application/json',
      'x-score': document.querySelector('meta[name=score]').content,
    },
    body: file || JSON.stringify({ action, ...params }),
  })
  const obj = await res.json()
  if (!res.ok)
    throw Object.assign(Error(obj.error || 'Could not reach your project.'), { status: res.status })
  return obj
}
export const upload = async (f) => (await api('upload', {}, f)).key
export { outline } from '../core/outline.mjs'
export function videoTime(element, sec) {
  if (!element || !Number.isFinite(element.duration)) return
  const t = Math.min(element.duration - 0.01, Math.max(0, sec))
  if (Math.abs(element.currentTime - t) > 0.02) element.currentTime = Math.max(0, t)
}
export function Still({ q, seconds = 0, marks = true, placeholder = 'Add a frame' }) {
  const ref = useRef()
  useEffect(() => {
    if (isClip(q.art)) videoTime(ref.current, seconds)
  }, [seconds, q.art])
  return (
    <div
      className="mediaInner"
      style={{
        transform: 'scale(' + (q.crop || 1) + ')',
        filter:
          q.tint === 'cool'
            ? 'saturate(.74) hue-rotate(165deg) contrast(1.14)'
            : q.tint === 'warm'
              ? 'sepia(.38)'
              : 'none',
      }}
    >
      {q.art ? (
        isClip(q.art) ? (
          <video
            muted
            playsInline
            preload="metadata"
            src={keyURL(q.art)}
            ref={ref}
            onLoadedMetadata={() => videoTime(ref.current, seconds)}
          />
        ) : (
          <img alt={q.picture || q.title} src={keyURL(q.art)} draggable={false} />
        )
      ) : (
        <span className="slateBlank">{q.picture || placeholder}</span>
      )}
      {marks &&
        q.marks?.map((m, i) => (
          <Stroke
            key={i}
            path={m.points}
            color={m.kind === 'camera' ? '#1167a1' : '#c93022'}
            label={m.label}
            kind="arrow"
          />
        ))}
    </div>
  )
}
export function Stroke({ path, color = '#a62581', label, kind = 'arrow' }) {
  if (!path?.length) return null
  const xy = path.map(([x, y]) => [x * 480, y * 270]),
    p = xy.at(-1),
    a = xy.at(-2) || p
  const angle = Math.atan2(p[1] - a[1], p[0] - a[0])
  return (
    <svg className="ink" aria-label={label} viewBox="0 0 480 270" preserveAspectRatio="none">
      {['#fffdf4', color].map((c, i) => (
        <g
          key={c}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
          stroke={c}
          strokeWidth={i ? (color === '#1167a1' ? 'var(--cameraWidth,3.1)' : 4) : 7}
        >
          {path.length === 1 ? (
            <circle cx={p[0]} cy={p[1]} r="9" />
          ) : (
            <polyline points={xy.map((z) => z.join(',')).join(' ')} />
          )}
          {kind === 'arrow' && path.length >= 2 && (
            <path
              transform={'translate(' + p.join(' ') + ') rotate(' + (angle * 180) / Math.PI + ')'}
              d="M-16 -7L0 0L-16 7"
            />
          )}
        </g>
      ))}
    </svg>
  )
}
export const xy = (e, el = e.currentTarget) => {
  const b = el.getBoundingClientRect()
  return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height].map(
    (x) => +Math.min(1, Math.max(0, x)).toFixed(4),
  )
}
