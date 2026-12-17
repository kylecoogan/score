import { useRef, useState, useEffect } from 'react'
import { Camera, Check, Lock, Trash2 } from 'lucide-react'
import { Modal, useLab, Still, num, upload } from './shared'
import { fmt, seconds } from '../core/film.mjs'
import { MarkArea } from './Feedback'
import { VisualEditor, ReferenceShelf } from './Visual'
import { Player } from './Player'
import { cueWarning } from '../core/defaults.mjs'

export function Write({ q, k, label, scene, initial, placeholder = 'Add ' + label }) {
  const { change, notify } = useLab()
  const [editing, edit] = useState(false),
    input = useRef(),
    close = useRef(false)
  const value = initial ?? (scene ? scene[k] : q[k]),
    name = label + ' ' + num(scene ? q.sceneIndex + 1 : q.num)
  useEffect(() => {
    if (editing) {
      close.current = false
      input.current?.focus()
      input.current?.select()
    }
  }, [editing])
  function done(cancel) {
    if (close.current) return
    const text = input.current?.value.trim()
    close.current = true
    edit(false)
    if (cancel || text === value) return
    if (!text && k === 'title') return notify('Keep a title so the shot can be identified.')
    change(
      { op: scene ? 'scene' : 'patch', id: scene ? scene.id : q.id, fields: { [k]: text } },
      'Edit ' + name,
    )
  }
  return editing ? (
    <textarea
      ref={input}
      rows={2}
      aria-label={name}
      defaultValue={value}
      onBlur={() => done()}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
          e.preventDefault()
          done(e.key === 'Escape')
        }
      }}
    />
  ) : (
    <button
      className={'words ' + (value ? '' : 'placeholder')}
      disabled={q.locked && !scene}
      aria-label={'Edit ' + name}
      onClick={() => edit(true)}
    >
      {value || placeholder}
    </button>
  )
}
export function Frame({ q }) {
  const { film, active, open, select, change, tick, notify, design } = useLab(),
    input = useRef()
  async function file(f) {
    if (!f) return
    try {
      const art = await upload(f)
      await change({ op: 'patch', id: q.id, fields: { art, marks: [] } }, 'New image · ' + q.title)
    } catch (e) {
      notify(e.message)
    }
  }
  return (
    <div className={'frameSlate ' + (active.id === q.id ? 'active' : '')} data-shot={q.id}>
      <div className="shotline">
        <span className="seq">{num(q.num)}</span>
        <button
          className="shotName"
          onClick={() => {
            select(q)
            open('shot')
          }}
          aria-label={'Edit shot ' + num(q.num)}
        >
          {q.title}
        </button>
        {q.locked ? <Lock /> : q.approved ? <Check /> : null}
        <span className="grow" />
        <time>{fmt(q.frames, film)}</time>
      </div>
      <MarkArea q={q} cls="artBox" time={q.id === active.id ? tick : q.start}>
        <div
          className="assetDrop"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            file(e.dataTransfer.files[0])
          }}
        >
          <button
            className="artwork"
            aria-label={'Open frame ' + num(q.num)}
            onClick={() => {
              select(q)
              if (!q.art && !q.locked) input.current.click()
              else open('shot')
            }}
          >
            <Still q={q} seconds={q.id === active.id ? seconds(tick - q.start, film) : 0} />
          </button>
          <input
            type="file"
            accept="image/svg+xml,image/png,image/jpeg,image/gif,image/webp,video/mp4,video/webm"
            aria-label={'Attach frame ' + num(q.num)}
            hidden
            ref={input}
            onChange={(e) => {
              file(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
      </MarkArea>
      {q.frames / film.fps < design.hold && <small className="warning">Short hold</small>}
      <div className="tech">
        <span>{q.scale || 'Framing'}</span>
        <Camera />
        <span>{q.camera || 'Camera'}</span>
      </div>
    </div>
  )
}
function Arc({ items }) {
  const { active, select, design } = useLab()
  const pts = items.map((p, i) => [100 + i * 200, 46 - (30 * p.energy) / 100])
  const line =
    pts.reduce(
      (s, [x, y], i) =>
        i
          ? s + ' C' + (x - 112) + ' ' + pts[i - 1][1] + ' ' + (x - 88) + ' ' + y + ' ' + x + ' ' + y
          : 'M0 ' + y + ' L' + x + ' ' + y,
      '',
    ) +
    ' L' +
    items.length * 200 +
    ' ' +
    pts.at(-1)[1]
  const id = 'shade-' + items[0].id
  return (
    <section className="arc" aria-label="Story arc">
      <svg viewBox={'0 0 ' + items.length * 200 + ' 60'} preserveAspectRatio="none">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity={design.wash / 100} />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path fill={'url(#' + id + ')'} d={line + ' V60H0Z'} />
        <path
          d={line}
          stroke="currentColor"
          fill="none"
          strokeWidth={1.7}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {items.map((p, i) => (
        <MarkArea
          key={p.id}
          q={p}
          cls="arcCell"
          field="arc"
          label={'Story arc · ' + p.title}
          excerpt={[p.role, p.feel, p.energy + ' / 100'].join(' · ')}
        >
          <Write q={p} k="role" label="Role" />
          <button
            aria-label={'Select beat ' + num(p.num)}
            aria-pressed={active.id === p.id}
            className="arcDot"
            onClick={() => select(p)}
            style={{ top: (pts[i][1] / 60) * 100 + '%' }}
            title={'Intensity ' + p.energy + ' / 100'}
          />
          <Write q={p} k="feel" label="Feeling" />
        </MarkArea>
      ))}
    </section>
  )
}
function phrases(d) {
  const rows = [
    ['Purpose', 'beat'],
    ['Script', 'voice'],
    ['Action', 'motion'],
    ['Sound', 'sound'],
    ['Next cut', 'transition'],
  ]
  return rows.sort((a, b) => Number(b[1] === d.lead) - Number(a[1] === d.lead))
}
export function Sheet() {
  const { film, path, design, zoom, active, tick, play } = useLab(),
    el = useRef()
  const [count, cap] = useState(6)
  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      cap(Math.max(2, Math.min(8, Math.floor((width - 86) / Math.max(design.column, 154)))))
    })
    ro.observe(el.current)
    return () => ro.disconnect()
  }, [design.column])
  const bands = []
  for (let j = 0; j < path.length; ) {
    let end = Math.min(path.length, j + count)
    if (
      end < path.length &&
      path[end - 1].scene === path[end].scene &&
      path[end - 1].scene !== path[j].scene &&
      path[end].slot >= 1 &&
      path[end].slot < count - 1
    )
      end -= path[end].slot
    bands.push(path.slice(j, end))
    j = end
  }
  useEffect(() => {
    if (play)
      el.current
        ?.querySelector('.frameSlate.active')
        ?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [play, active.id])
  return (
    <main
      className="sheetScroller"
      ref={el}
      aria-label="Score"
      style={{
        '--width': design.column + 'px',
        '--gap': design.gutter / 2 + 'px',
        '--space': design.padding + 'px',
        '--arcH': design.arc + 'px',
        '--type': design.body + 'px',
        '--line': design.line + 'px',
        '--zoom': zoom,
        '--pin': design.pin + 'px',
      }}
    >
      <MarkArea
        q={{ id: 'board', title: film.title, start: 0 }}
        cls={'pageScore ' + design.font}
        field="canvas"
        time={tick}
        excerpt={film.premise}
      >
        {bands.map((items) => (
          <section className="scoreBoard" key={items[0].id} style={{ '--cols': items.length }}>
            <div className="scoreRow scenes">
              <div className="margin">Scene</div>
              {items.map((p, i) => {
                if (items[i - 1]?.scene === p.scene) return null
                const sc = film.scenes[p.sceneIndex],
                  group = items.filter((q) => q.scene === p.scene)
                return (
                  <MarkArea
                    cls="sceneHead"
                    q={p}
                    field="scene"
                    label={'Scene · ' + sc.title}
                    excerpt={sc.note}
                    data-scene={sc.id}
                    key={sc.id}
                    style={{ gridColumn: 'span ' + group.length }}
                  >
                    <div className="sceneTitle">
                      <span className="seq">{num(p.sceneIndex + 1)}</span>
                      <Write q={p} k="title" scene={sc} label="Scene" />
                      <time>
                        {fmt(p.start, film)} – {fmt(group.at(-1).end, film)}
                      </time>
                    </div>
                    <Write q={p} k="note" scene={sc} label="Scene note" placeholder="Describe this scene" />
                  </MarkArea>
                )
              })}
            </div>
            <div className="scoreRow emotional">
              <div className="margin">
                Story arc<small>Intensity</small>
              </div>
              <Arc items={items} />
            </div>
            <div className="scoreRow pictures">
              <div className="margin">
                Sketches<small className="subject">⟶ Subject</small>
                <small className="camera">⟶ Camera</small>
              </div>
              {items.map((p) => (
                <Frame q={p} key={p.id} />
              ))}
            </div>
            {phrases(design).map(([title, k]) => (
              <div key={k} className={'scoreRow caption ' + k}>
                <div className="margin">{title}</div>
                {items.map((q) => {
                  const hint = cueWarning({ data: { ...q, span: seconds(q.frames, film) } }, k, design)
                  return (
                    <div key={q.id} className={active.id === q.id ? 'current' : ''}>
                      <MarkArea q={q} field={k} label={num(q.num) + ' · ' + title}>
                        <Write q={q} k={k} label={title} placeholder={'Add ' + title.toLowerCase()} />
                      </MarkArea>
                      {hint && <small className="warning">{hint}</small>}
                    </div>
                  )
                })}
              </div>
            ))}
          </section>
        ))}
        <ReferenceShelf />
      </MarkArea>
    </main>
  )
}
export function Editor() {
  const { data, film, active: q, layer, open, change, restore } = useLab()
  const close = () => open(null)
  if (layer === 'history')
    return (
      <Modal title="Version history" close={close}>
        <div className="form">
          {data.history.map((v) => (
            <div className="row" key={v.rev}>
              <span className="seq">v{v.rev}</span>
              {v.label}
              <span className="grow" />
              <button
                disabled={v.rev === data.revision}
                onClick={async () => {
                  if (await restore(v.rev)) close()
                }}
              >
                Restore
              </button>
            </div>
          ))}
        </div>
      </Modal>
    )
  if (layer === 'title')
    return (
      <Modal title="Edit brief" close={close}>
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault()
            const fields = Object.fromEntries(new FormData(e.currentTarget))
            if (await change({ op: 'title', fields }, 'Edit brief')) close()
          }}
        >
          <label>
            Title
            <input required name="title" defaultValue={film.title} />
          </label>
          <label>
            Intent
            <textarea name="premise" defaultValue={film.premise} />
          </label>
          <button className="primary">Save brief</button>
        </form>
      </Modal>
    )
  if (layer === 'play') return <Player />
  if (layer !== 'shot') return null
  return (
    <Modal title={num(q.num) + ' · ' + q.title} close={close} wide>
      <form
        className="form frameForm"
        onSubmit={async (e) => {
          e.preventDefault()
          const fields = Object.fromEntries(new FormData(e.currentTarget))
          for (const key of ['energy', 'frames', 'cueFrames', 'crop']) fields[key] = +fields[key]
          fields.marks = JSON.parse(fields.marks)
          const ops = [{ op: 'patch', id: q.id, fields }]
          if (fields.location) {
            const [scene, before] = fields.location.split('/')
            if (scene !== 'same') ops.push({ op: 'move', id: q.id, scene, before })
            delete fields.location
          }
          if (await change(ops, 'Edit shot ' + q.num)) close()
        }}
      >
        <VisualEditor key={q.id} q={q} />
        <fieldset disabled={q.locked}>
          <label>
            Title
            <input required name="title" defaultValue={q.title} />
          </label>
          <label>
            Shot order
            <select name="location" defaultValue="same/">
              <option value="same/">Current position</option>
              {film.scenes.map((s) => (
                <optgroup key={s.id} label={s.title}>
                  {s.shots
                    .filter((p) => p.id !== q.id)
                    .map((p) => (
                      <option key={p.id} value={s.id + '/' + p.id}>
                        Before {p.title}
                      </option>
                    ))}
                  <option value={s.id + '/'}>End of {s.title}</option>
                </optgroup>
              ))}
            </select>
          </label>
          <label>
            Picture
            <textarea name="picture" defaultValue={q.picture} />
          </label>
          <div className="row wideRow">
            <label>
              Framing
              <input name="scale" defaultValue={q.scale} />
            </label>
            <label>
              Camera
              <input name="camera" defaultValue={q.camera} />
            </label>
          </div>
          <div className="row wideRow">
            <label>
              Frames
              <input min={1} type="number" name="frames" defaultValue={q.frames} />
            </label>
            <label>
              Cue offset in frames
              <input type="number" name="cueFrames" defaultValue={q.cueFrames} />
            </label>
            <label>
              Intensity
              <input type="number" min="0" max="100" name="energy" defaultValue={q.energy} />
            </label>
          </div>
          <details>
            <summary>Reference prompt & direction</summary>
            <label>
              Image prompt
              <textarea name="prompt" defaultValue={q.prompt} />
            </label>
            <label>
              Qualities to carry over
              <textarea name="look" defaultValue={q.look} />
            </label>
          </details>
          <button className="primary">Save shot</button>
        </fieldset>
        <div className="row formLast">
          {['lock', 'approve'].map((op) => (
            <button
              type="button"
              key={op}
              onClick={() =>
                change(
                  { op, id: q.id, value: !(op === 'lock' ? q.locked : q.approved) },
                  op === 'lock' ? 'Shot lock' : 'Review',
                )
              }
            >
              {op === 'lock' ? (q.locked ? 'Unlock' : 'Lock') : q.approved ? 'Reopen' : 'Approve'}
            </button>
          ))}
          <span className="grow" />
          <button
            disabled={q.locked || film.scenes[q.sceneIndex].shots.length === 1}
            type="button"
            onClick={async () => {
              if (await change({ op: 'delete', id: q.id }, 'Delete shot')) close()
            }}
          >
            <Trash2 />
            Delete shot
          </button>
        </div>
      </form>
    </Modal>
  )
}
