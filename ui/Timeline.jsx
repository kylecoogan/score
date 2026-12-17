import { useState, useRef } from 'react'
import { Brushes, MarkArea } from './Feedback'
import { Play, Pause, Minus, Plus } from 'lucide-react'
import { useLab, IconButton, Still, num } from './shared'
import { fmt, seconds } from '../core/film.mjs'
function Trim({ q, right }) {
  const { film, design, change, last, run } = useLab()
  const [v, show] = useState(null),
    grab = useRef()
  const step = Math.max(1, Math.round(design.step * film.fps))
  const calc = (x) => Math.min(right.frames - 1, Math.max(1 - q.frames, x))
  const shift = (e) =>
    calc(Math.round((((e.clientX - grab.current.x) / grab.current.size) * last) / step) * step)
  function finish(n) {
    grab.current = null
    show(null)
    if (n) change({ op: 'trim', id: q.id, delta: n }, 'Trim after ' + q.title)
  }
  if (q.locked || right.locked) return null
  return (
    <span
      className="trim"
      role="slider"
      tabIndex={0}
      aria-label={'Cut after ' + num(q.num)}
      aria-valuemin={q.start + 1}
      aria-valuemax={right.end - 1}
      aria-valuenow={q.end + (v || 0)}
      style={{ left: ((q.end + (v || 0)) / last) * 100 + '%' }}
      title="Drag to trim · Left or right adjusts by one step"
      onPointerDown={(e) => {
        run(false)
        grab.current = { x: e.clientX, size: e.currentTarget.parentElement.clientWidth }
        e.currentTarget.setPointerCapture(e.pointerId)
        show(0)
      }}
      onPointerMove={(e) => {
        if (grab.current) show(shift(e))
      }}
      onPointerUp={(e) => {
        if (grab.current) finish(shift(e))
      }}
      onPointerCancel={() => finish(0)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') finish(0)
        if (['ArrowRight', 'ArrowLeft'].includes(e.key)) {
          e.preventDefault()
          finish(calc((e.key === 'ArrowRight' ? 1 : -1) * step))
        }
      }}
    >
      <i />
      {v != null && <span>{fmt(q.end + v, film)}</span>}
    </span>
  )
}
export function Timeline() {
  const { film, path, play, toggle, tick, scrub, last, active, select, zoom, scale, add, design } = useLab()
  return (
    <>
      <section className="timeline" aria-label="Timeline" style={{ '--track': design.track + 'px' }}>
        <div className="clock">
          <IconButton label={play ? 'Pause timeline' : 'Play timeline'} onClick={toggle}>
            {play ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </IconButton>
          <div>
            <time>{seconds(tick, film).toFixed(2)}</time>
            <small>/ {fmt(last, film)}</small>
          </div>
        </div>
        <div className="laneScroll">
          <div className="lanes" style={{ minWidth: path.length > 9 ? path.length * 90 : 0 }}>
            <div className="ruler">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <time key={n}>{fmt((last * n) / 5, film)}</time>
              ))}
              <input
                type="range"
                aria-label="Scrub timeline"
                min="0"
                max={last - 1}
                value={tick}
                onChange={(e) => scrub(+e.target.value)}
              />
            </div>
            <div className="lane">
              {path.map((q) => (
                <MarkArea
                  q={q}
                  key={q.id}
                  cls="laneTarget"
                  field="timing"
                  label={'Timing · ' + q.title}
                  excerpt={fmt(q.start, film) + ' – ' + fmt(q.end, film)}
                  style={{ width: (q.frames / last) * 100 + '%' }}
                >
                  <button
                    aria-label={'Select shot ' + num(q.num)}
                    aria-pressed={q.id === active.id}
                    onClick={() => select(q, true)}
                  >
                    {q.art && (
                      <span className="mini">
                        <Still q={q} marks={false} />
                      </span>
                    )}
                    <b>{num(q.num)}</b>
                    <span>{q.title}</span>
                  </button>
                </MarkArea>
              ))}
            </div>
            <div className="soundLane">
              {path.map((q) => (
                <MarkArea
                  q={q}
                  key={q.id}
                  cls="laneTarget"
                  field="cue"
                  label={'Sound · ' + q.title}
                  excerpt={q.sound}
                  time={q.cueAt}
                  style={{ width: (q.frames / last) * 100 + '%' }}
                >
                  <button onClick={() => select(q, true)} aria-label={'Cue ' + num(q.num)}>
                    {q.sound || '·'}
                  </button>
                </MarkArea>
              ))}
              {path
                .filter((q) => (q.sound || q.audio) && q.cueAt >= 0 && q.cueAt < last)
                .map((q) => (
                  <i key={q.id} style={{ left: (q.cueAt / last) * 100 + '%' }} />
                ))}
            </div>
            <div className="needle" style={{ left: (tick / last) * 100 + '%' }} />
            {path.slice(0, -1).map((q, i) => (
              <Trim key={q.id} q={q} right={path[i + 1]} />
            ))}
          </div>
        </div>
      </section>
      <footer className="toolDock">
        <div className="row scales">
          <IconButton
            label="Zoom out"
            disabled={zoom <= 0.8}
            onClick={() => scale((z) => Math.max(0.8, z - 0.2))}
          >
            <Minus />
          </IconButton>
          <button aria-label="Fit Score" onClick={() => scale(1)}>
            {Math.round(zoom * 100)}%
          </button>
          <IconButton
            label="Zoom in"
            disabled={zoom >= 2}
            onClick={() => scale((z) => Math.min(2, z + 0.2))}
          >
            <Plus />
          </IconButton>
        </div>
        <Brushes />
        <div className="row additions">
          <button onClick={() => add()}>
            <Plus />
            Add shot
          </button>
          <button onClick={() => add(true)}>
            <Plus />
            Add scene
          </button>
        </div>
      </footer>
    </>
  )
}
