import { useEffect, useState, useRef } from 'react'
import { ArrowRight, Music, ImagePlus, Undo2, X } from 'lucide-react'
import { Still, Stroke, useLab, num, Modal, upload, keyURL, IconButton } from './shared'
import { seconds, makeId } from '../core/film.mjs'
import { MarkArea } from './Feedback'
import { xy } from './shared'
export function VisualEditor({ q }) {
  const { notify } = useLab()
  const [art, image] = useState(q.art),
    [audio, sound] = useState(q.audio),
    [marks, mark] = useState(q.marks),
    [temp, drag] = useState(null),
    [kind, tool] = useState('subject'),
    [crop, frame] = useState(q.crop)
  const path = useRef(null)
  async function attach(e, music = false) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      const key = await upload(file)
      if (music) sound(key)
      else {
        image(key)
        mark([])
        frame(1)
      }
    } catch (err) {
      notify(err.message)
    }
  }
  const pos = (e) => xy(e).map((v) => (v - 0.5) / crop + 0.5)
  function down(e) {
    if (q.locked || e.button) return
    e.currentTarget.setPointerCapture(e.pointerId)
    path.current = pos(e)
  }
  function up(e) {
    if (!path.current) return
    const end = pos(e),
      start = path.current
    if (Math.hypot(end[0] - start[0], end[1] - start[1]) > 0.02)
      mark((v) => [...v, { kind, points: [start, end], label: '' }])
    path.current = null
    drag(null)
  }
  return (
    <div className="visualEdit">
      <input name="marks" type="hidden" value={JSON.stringify(marks)} />
      <input name="art" type="hidden" value={art} />
      <input name="audio" type="hidden" value={audio} />
      <div
        className="frameEdit"
        onPointerDown={down}
        onPointerMove={(e) => {
          if (path.current) drag([path.current, xy(e)])
        }}
        onPointerCancel={() => {
          path.current = null
          drag(null)
        }}
        onPointerUp={up}
      >
        <Still q={{ ...q, art, crop, marks }} />
        {temp && <Stroke path={temp} color={kind === 'subject' ? '#c63322' : '#1867a3'} />}
      </div>
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {['subject', 'camera'].map((key, i) => (
          <button
            type="button"
            key={key}
            disabled={q.locked}
            aria-pressed={kind === key}
            onClick={() => tool(key)}
          >
            <ArrowRight color={i ? '#226fa0' : '#bc2419'} />
            {i ? 'Camera' : 'Subject'} arrow
          </button>
        ))}
        <IconButton
          type="button"
          label="Remove last arrow"
          onClick={() => mark((v) => v.slice(0, -1))}
          disabled={!marks.length || q.locked}
        >
          <Undo2 />
        </IconButton>
      </div>
      <p>Drag across the picture to show movement. Save the shot to keep these marks.</p>
      <label>
        Crop · {Math.round(crop * 100)}%
        <input
          type="range"
          name="crop"
          disabled={q.locked}
          value={crop}
          min="1"
          max="3"
          step=".01"
          onChange={(e) => frame(+e.target.value)}
        />
      </label>
      <div className="row">
        <label className="attach">
          <ImagePlus />
          {art ? 'Replace image or clip' : 'Add image or clip'}
          <input
            hidden
            type="file"
            disabled={q.locked}
            accept="image/svg+xml,image/png,image/jpeg,image/webp,video/mp4,video/webm"
            onChange={attach}
          />
        </label>
        <label className="attach">
          <Music />
          {audio ? 'Replace audio' : 'Attach audio'}
          <input
            type="file"
            hidden
            disabled={q.locked}
            accept="audio/*"
            onChange={(e) => attach(e, true)}
          />
        </label>
      </div>
      {audio && (
        <div className="row">
          <audio controls src={keyURL(audio)} />
          <IconButton type="button" label="Remove sound" disabled={q.locked} onClick={() => sound('')}>
            <X />
          </IconButton>
        </div>
      )}
    </div>
  )
}
export function ReferenceShelf() {
  const { film, path, active, change, notify } = useLab(),
    refs = film.references
  const [view, focus] = useState(null),
    input = useRef()
  const update = (next, label) => change({ op: 'references', items: next }, label)
  async function add(e) {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      const art = await upload(f)
      const ref = {
        id: makeId('ref'),
        art,
        title: f.name.replace(/\.[^.]+$/, ''),
        shot: active.id,
        reason: '',
        traits: '',
      }
      if (await update([...refs, ref], 'Add visual reference')) focus(ref)
    } catch (e) {
      notify(e.message)
    }
  }
  return (
    <section className="referenceShelf">
      <div className="shelfLabel">
        <h3>Look & feel</h3>
        <p>Visual references</p>
        <input hidden ref={input} type="file" accept="image/*" onChange={add} />
        <button onClick={() => input.current.click()}>
          <ImagePlus />
          Add to {num(active.num)}
        </button>
      </div>
      {refs.map((im) => (
        <figure key={im.id}>
          <MarkArea
            cls="refArt"
            q={{
              id: im.shot || 'board',
              start: path.find((s) => s.id === im.shot)?.start ?? 0,
              art: im.art,
            }}
            field="reference"
            label={'Reference · ' + im.title}
            excerpt={[im.title, im.reason, im.traits, im.id].filter(Boolean).join(' · ')}
          >
            <button aria-label={'Open reference ' + im.title} onClick={() => focus(im)}>
              <img src={keyURL(im.art)} alt={im.title} />
            </button>
          </MarkArea>
          <figcaption>
            <strong>{im.title}</strong>
            <p>{im.reason || 'What should we borrow?'}</p>
            <button onClick={() => focus(im)}>{im.traits || 'Add direction'}</button>
          </figcaption>
        </figure>
      ))}
      {view && (
        <Modal title="Visual reference" close={() => focus(null)} wide>
          <form
            className="form frameForm"
            onSubmit={async (e) => {
              e.preventDefault()
              const fields = Object.fromEntries(new FormData(e.currentTarget))
              if (
                await update(
                  refs.map((x) => (x.id === view.id ? { ...x, ...fields } : x)),
                  'Reference direction',
                )
              )
                focus(null)
            }}
          >
            <div className="visualEdit">
              <img src={keyURL(view.art)} alt={view.title} />
              <p>Selected shot · {active.title}</p>
              <div className="row">
                <Still q={active} />
              </div>
            </div>
            <fieldset>
              <label>
                Reference title
                <input required name="title" defaultValue={view.title} />
              </label>
              <label>
                What works here?
                <textarea name="reason" defaultValue={view.reason} />
              </label>
              <label>
                Borrow these qualities
                <input
                  name="traits"
                  placeholder="Lighting, texture, composition…"
                  defaultValue={view.traits}
                />
              </label>
              <label>
                Scope
                <select name="shot" defaultValue={view.shot}>
                  <option value="">Whole film</option>
                  {film.scenes.flatMap((s) =>
                    s.shots.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    )),
                  )}
                </select>
              </label>
              <button className="primary">Save direction</button>
              <button
                type="button"
                disabled={active.locked}
                onClick={async () => {
                  if (
                    await change(
                      { op: 'patch', id: active.id, fields: { art: view.art, marks: [], crop: 1 } },
                      'Use reference',
                    )
                  )
                    focus(null)
                }}
              >
                Use on shot {num(active.num)}
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (
                    await update(
                      refs.filter((x) => x.id !== view.id),
                      'Remove reference',
                    )
                  )
                    focus(null)
                }}
              >
                Remove reference
              </button>
            </fieldset>
          </form>
        </Modal>
      )}
    </section>
  )
}
export function useSound(path, tick, running, film, audible) {
  const playing = useRef(new Map())
  useEffect(() => {
    const current = playing.current
    if (!running || !audible) {
      for (const s of current.values()) s.pause()
      current.clear()
      return
    }
    for (const q of path)
      if (q.audio) {
        const offset = seconds(tick - q.cueAt, film)
        const old = current.get(q.id)
        if (offset < 0) {
          old?.pause()
          current.delete(q.id)
          continue
        }
        if (!old) {
          const el = new Audio(keyURL(q.audio))
          el.currentTime = offset
          el.play().catch(() => {})
          current.set(q.id, el)
        } else if (Math.abs(old.currentTime - offset) > 0.22 && !old.ended) old.currentTime = offset
      }
  }, [path, tick, running, audible])
  useEffect(
    () => () => {
      for (const s of playing.current.values()) s.pause()
      playing.current.clear()
    },
    [path],
  )
}
