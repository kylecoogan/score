import { useRef, useEffect, useState } from 'react'
import { MousePointer2, Pencil, MessageCircle, MoveUpRight, X, Copy, ArrowUp } from 'lucide-react'
import { useLab, api, Modal, IconButton, Stroke, keyURL } from './shared'
import { xy } from './shared'

function snapshot(area, target) {
  if (!area || !['picture', 'take', 'reference'].includes(target.field)) return ''
  const media = area.querySelector('img,video')
  if (!media) return ''
  const w = media.naturalWidth || media.videoWidth,
    h = media.naturalHeight || media.videoHeight
  if (!w || !h) return ''
  const c = document.createElement('canvas')
  c.width = 960
  c.height = 540
  const g = c.getContext('2d'),
    crop = Number(area.dataset.crop) || 1,
    k = (target.field === 'reference' ? Math.max : Math.min)(960 / w, 540 / h) * crop
  g.fillStyle = '#eeeae0'
  g.fillRect(0, 0, 960, 540)
  g.filter = area.querySelector('.mediaInner')?.style.filter || 'none'
  g.drawImage(media, (960 - w * k) / 2, (540 - h * k) / 2, w * k, h * k)
  g.filter = 'none'
  const line = (pts, color, arrow) => {
    const values = pts.map(([x, y]) => [x * 960, y * 540])
    g.lineCap = 'round'
    g.lineJoin = 'round'
    for (const [stroke, width] of [
      ['white', 10],
      [color, 6],
    ]) {
      g.strokeStyle = stroke
      g.lineWidth = width
      g.beginPath()
      const [x, y] = values.at(-1)
      if (values.length === 1) g.arc(x, y, 17, 0, Math.PI * 2)
      else {
        values.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)))
        if (arrow) {
          const prev = values.at(-2),
            theta = Math.atan2(y - prev[1], x - prev[0])
          for (const angle of [theta - 0.48, theta + 0.48]) {
            g.moveTo(x, y)
            g.lineTo(x - 28 * Math.cos(angle), y - 28 * Math.sin(angle))
          }
        }
      }
      g.stroke()
    }
  }
  for (const m of target.visualMarks || [])
    line(
      m.points.map((pt) => pt.map((v) => (v - 0.5) * crop + 0.5)),
      m.kind === 'camera' ? '#1167a1' : '#c93022',
      true,
    )
  line(target.points, '#a62581', target.kind === 'arrow')
  return c.toDataURL('image/jpeg', 0.84)
}

export function useReview({ id, data, set, latest, notify, run, open, layer }) {
  const [draft, compose] = useState(null),
    [tool, mode] = useState('select'),
    [thread, discuss] = useState(null)
  const poll = useRef(0)
  function reflect(signals, request) {
    if (!latest.current || request !== poll.current) return
    const old = latest.current,
      merged = { ...old, ...signals }
    if (signals.answers.length > old.answers.length) notify('A reply from this chat is on the board.')
    if (signals.takes.length > old.takes.length) notify('New take · ' + signals.takes.at(-1).title)
    if (signals.latest > old.revision && old.latest !== signals.latest)
      notify('A newer cut is available. Reload before editing.')
    if (
      JSON.stringify([
        old.notes,
        old.requests,
        old.receipts,
        old.answers,
        old.takes,
        old.active,
        old.linked,
        old.latest,
      ]) !==
      JSON.stringify([
        signals.notes,
        signals.requests,
        signals.receipts,
        signals.answers,
        signals.takes,
        signals.active,
        signals.linked,
        signals.latest,
      ])
    )
      set(merged)
  }
  useEffect(() => {
    let stopped = false,
      timer
    const pulse = async () => {
      try {
        const n = poll.current
        const signals = await api('poll', { id })
        if (!stopped) reflect(signals, n)
      } catch {
        if (latest.current?.active && !stopped) set({ ...latest.current, active: false })
      }
      if (!stopped) timer = setTimeout(pulse, document.hidden ? 4400 : 1400)
    }
    timer = setTimeout(pulse, 750)
    return () => {
      stopped = true
      clearTimeout(timer)
    }
  }, [id])
  useEffect(() => {
    if (layer) mode('select')
  }, [layer])
  useEffect(() => {
    const esc = (e) => {
      if (e.key === 'Escape') {
        mode('select')
        discuss(null)
        compose(null)
      }
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [])
  const sent = new Set((data?.requests || []).flatMap((r) => r.ids))
  const queue = (data?.notes || []).filter((m) => !sent.has(m.id) && !m.closed)
  async function post(action, value) {
    try {
      const n = ++poll.current
      reflect(await api(action, { id, ...value }), n)
      return true
    } catch (e) {
      notify(e.message)
      return false
    }
  }
  function ask(target, anchor, rect, now = true, source = null) {
    run(false)
    discuss(null)
    mode('select')
    const marked = source || snapshot(rect, target)
    const { visualMarks, ...selection } = target
    compose({ target: selection, x: anchor.x, y: anchor.y, now, marked })
  }
  function send(ids = queue.map((x) => x.id)) {
    if (!data.linked) return open('link')
    return post('send', { ids }).then((ok) => {
      if (ok)
        notify(
          data.active ? 'Sent to this chat' : 'Queued for this chat. Ask it to check Score when ready.',
        )
    })
  }
  return { draft, compose, tool, mode, thread, discuss, sent, queue, post, ask, send }
}

const pos = (pt) => ({ left: pt[0] * 100 + '%', top: pt[1] * 100 + '%' })
export function MarkArea({
  q,
  field = 'picture',
  label,
  children,
  cls = '',
  experiment,
  force = false,
  time,
  span = false,
  excerpt,
  style,
  ...attributes
}) {
  const { review: rv, data, run } = useLab(),
    { tool, ask, discuss, draft } = rv
  const active = force || tool !== 'select',
    root = useRef(null),
    start = useRef(),
    [trace, show] = useState(null),
    Tag = span ? 'span' : 'div'
  const quotation =
    excerpt ??
    (field === 'picture'
      ? [q.picture || q.title, 'Crop ' + q.crop + '×', q.tint].join(' · ')
      : (q[field] ?? ''))
  // A stable shot ID survives a move. Only reattach if the content at the mark still matches.
  function anchored(m) {
    if (m.revision === data.revision) return true
    const t = m.target
    if (
      t.field !== field ||
      t.shot !== q.id ||
      ['take', 'canvas', 'scene'].includes(field) ||
      t.excerpt !== quotation
    )
      return false
    if (field === 'picture') return t.source === q.art && !/\.(webm|mp4)$/.test(q.art)
    return field !== 'cue' || t.frame === q.cueAt
  }
  const match = (t) =>
    t?.shot === q.id &&
    t.field === field &&
    (field !== 'reference' || t.excerpt === quotation) &&
    (!experiment || (t.comparison?.key === experiment.key && t.comparison.side === experiment.side))
  const pins = data.notes.filter(
    (m) =>
      !m.closed &&
      !m.parent &&
      anchored(m) &&
      match({ ...m.target, comparison: m.target.comparison ? JSON.parse(m.target.comparison) : null }),
  )
  function begin(e) {
    if (!active || e.button || e.target.closest('.pin') || e.target.closest('.markArea') !== root.current)
      return
    e.preventDefault()
    e.stopPropagation()
    run(false)
    root.current.setPointerCapture(e.pointerId)
    start.current = { id: e.pointerId, kind: force ? 'arrow' : tool, points: [xy(e, root.current)] }
  }
  function drag(e) {
    const a = start.current
    if (!a || e.pointerId !== a.id) return
    const pt = xy(e, root.current)
    if (a.kind === 'draw') {
      if (a.points.length < 470) a.points.push(pt)
    } else if (a.kind === 'arrow') a.points[1] = pt
    show({ ...a })
  }
  function fire(a, x, y) {
    const pt = a.points
    const drawn = a.kind === 'draw' && pt.length > 2
    const distance = Math.hypot(pt[0][0] - pt.at(-1)[0], pt[0][1] - pt.at(-1)[1])
    const kind = drawn || distance > 0.012 ? a.kind : 'point'
    const target = {
      shot: q.id,
      frame: time ?? q.start,
      source: q.art,
      visualMarks: q.marks,
      title: label || q.title,
      field,
      kind,
      points: kind === 'point' ? [pt.at(-1)] : pt,
      excerpt: quotation,
      comparison: experiment,
    }
    ask(target, { x, y }, root.current, force || a.kind === 'ask')
  }
  function finish(e) {
    const a = start.current
    if (!a || a.id !== e.pointerId) return
    drag(e)
    start.current = null
    show(null)
    fire(a, e.clientX, e.clientY)
  }
  return (
    <Tag
      {...attributes}
      style={style}
      ref={root}
      data-crop={q.crop}
      className={'markArea ' + cls + (active ? ' aiming' : '')}
      tabIndex={active ? 0 : undefined}
      aria-label={active ? 'Point at ' + (label || q.title) : undefined}
      onPointerDownCapture={begin}
      onPointerMove={drag}
      onPointerUp={finish}
      onPointerCancel={() => {
        show(null)
        start.current = null
      }}
      onClickCapture={(e) => {
        if (active && e.target.closest('.markArea') === root.current && !e.target.closest('.pin')) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
      onKeyDown={(e) => {
        if (active && e.target === root.current && e.key === 'Enter') {
          const b = root.current.getBoundingClientRect()
          fire({ points: [[0.5, 0.5]], kind: tool }, b.x + b.width / 2, b.y + b.height / 2)
        }
      }}
    >
      {children}
      {trace && <Stroke path={trace.points} kind={trace.kind} />}
      {match(draft?.target) && <Stroke path={draft.target.points} kind={draft.target.kind} />}
      {pins.map((m) => (
        <span key={m.id}>
          <Stroke path={m.target.points} kind={m.target.kind} />
          <button
            className="pin"
            aria-label={'Comment ' + (data.notes.indexOf(m) + 1)}
            style={pos(m.target.points.at(-1))}
            onClick={(e) => {
              run(false)
              discuss({ note: m.id, x: e.clientX, y: e.clientY })
            }}
          >
            {data.notes.indexOf(m) + 1}
          </button>
        </span>
      ))}
    </Tag>
  )
}

export function Brushes() {
  const { review: r, run } = useLab()
  return (
    <div className="brushes" role="toolbar" aria-label="Annotation tools">
      {[
        [MousePointer2, 'select', 'Select'],
        [MessageCircle, 'point', 'Add comment'],
        [Pencil, 'draw', 'Draw'],
        [MoveUpRight, 'arrow', 'Draw arrow'],
      ].map(([Icon, k, label]) => (
        <IconButton
          key={k}
          label={label}
          aria-pressed={r.tool === k}
          onClick={() => {
            run(false)
            r.mode(r.tool === k ? 'select' : k)
          }}
        >
          <Icon />
        </IconButton>
      ))}
      <button
        className="ask"
        aria-pressed={r.tool === 'ask'}
        onClick={() => {
          run(false)
          r.mode(r.tool === 'ask' ? 'select' : 'ask')
        }}
      >
        Ask AI
      </button>
      {!!r.queue.length && (
        <button className="send" onClick={() => r.send()}>
          Send all ({r.queue.length})
        </button>
      )}
    </div>
  )
}
function Floating({ at, children, close, cls = '' }) {
  const ref = useRef()
  useEffect(() => {
    const el = ref.current
    const fit = () => {
      const b = el.getBoundingClientRect()
      el.style.left =
        Math.max(
          8,
          Math.min(
            innerWidth - b.width - 8,
            at.x + b.width + 26 < innerWidth ? at.x + 12 : at.x - b.width - 15,
          ),
        ) + 'px'
      el.style.top = Math.max(8, Math.min(innerHeight - b.height - 8, at.y - 28)) + 'px'
    }
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    fit()
    return () => observer.disconnect()
  }, [at])
  return (
    <div className={'floating ' + cls} ref={ref} role="dialog">
      <IconButton label="Close comment" onClick={close}>
        <X />
      </IconButton>
      {children}
    </div>
  )
}
function Compose() {
  const { data, review: r, notify } = useLab(),
    item = r.draft
  const [text, type] = useState(''),
    [pending, send] = useState(false),
    ref = useRef()
  useEffect(() => {
    ref.current.focus({ preventScroll: true })
  }, [])
  async function submit(now) {
    if (!text.trim() || pending) return
    send(true)
    const ok = await r.post('note', {
      revision: data.revision,
      text,
      target: item.target,
      send: now && data.linked,
      marked: item.marked,
      parent: item.parent,
    })
    if (ok) {
      r.compose(null)
      if (now)
        notify(
          !data.linked
            ? 'Note saved. Link the board before sending.'
            : data.active
              ? 'Sent to this chat'
              : 'Queued for this chat',
        )
    }
    send(false)
  }
  return (
    <Floating at={item} close={() => r.compose(null)} cls="composer">
      <strong>{item.target.title}</strong>
      <textarea
        autoFocus
        ref={ref}
        placeholder="Describe a change…  @04 to cite a shot"
        aria-label="Describe a change"
        maxLength={4000}
        rows={3}
        value={text}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            submit(item.now || e.ctrlKey || e.metaKey)
          }
        }}
      />
      <div className="row">
        <button disabled={!text.trim() || pending} onClick={() => submit(false)}>
          Save note
        </button>
        <span className="grow" />
        {data.linked && (
          <button className="primary" disabled={!text.trim() || pending} onClick={() => submit(true)}>
            {data.active ? 'Send now' : 'Queue for chat'}
            <ArrowUp />
          </button>
        )}
      </div>
    </Floating>
  )
}
function Entry({ note: m }) {
  const { review: r, data, path, select, open } = useLab(),
    q = path.find((p) => p.id === m.target.shot)
  const old = m.revision !== data.revision,
    thread = data.notes.filter((x) => x.id === m.id || x.parent === m.id)
  const changed =
    m.target.shot === 'board'
      ? false
      : !q ||
        q.art !== m.target.source ||
        ((m.target.field === 'cue' ? q.cueAt : q.start) !== m.target.frame &&
          !['take', 'picture'].includes(m.target.field)) ||
        (m.target.excerpt &&
          m.target.field !== 'picture' &&
          m.target.field in q &&
          q[m.target.field] !== m.target.excerpt)
  return (
    <article className="entry">
      <button
        className="toShot"
        onClick={() => {
          if (q) {
            open(null)
            r.discuss(null)
            select(q, true)
          }
        }}
      >
        {data.notes.indexOf(m) + 1} · {m.target.title}
      </button>
      {old && (
        <p className="muted">
          {changed ? 'Original target changed' : 'Earlier revision'} · v{m.revision}
        </p>
      )}
      {m.marked && <img className="marked" alt="Original marked frame" src={keyURL(m.marked)} />}
      {thread.map((v) => (
        <div key={v.id} className="letter">
          <p>{v.text}</p>
          <small>
            {v.closed
              ? 'Resolved'
              : data.answers.some((a) => a.note === v.id)
                ? 'Answered'
                : data.receipts.some((a) => a.note === v.id)
                  ? 'Read in chat'
                  : r.sent.has(v.id)
                    ? 'Queued'
                    : 'Saved on board'}
          </small>
          {data.answers
            .filter((a) => a.note === v.id)
            .map((a) => (
              <blockquote key={a.id}>
                <b>This chat</b>
                {a.text}
              </blockquote>
            ))}
        </div>
      ))}
      <div className="row">
        <button
          onClick={(e) => {
            r.discuss(null)
            open(null)
            r.compose({ parent: m.id, target: m.target, x: e.clientX, y: e.clientY, now: true })
          }}
        >
          Reply
        </button>
        <button
          onClick={() =>
            r.post('resolve', { note: m.id, closed: !m.closed }).then((ok) => {
              if (ok) r.discuss(null)
            })
          }
        >
          {m.closed ? 'Reopen' : 'Resolve'}
        </button>
        {!m.closed && r.queue.some((v) => v.id === m.id) && (
          <button onClick={() => r.send([m.id])}>Send</button>
        )}
      </div>
    </article>
  )
}
export function Notes() {
  const { data, review: r, open } = useLab()
  return (
    <aside className="drawer">
      <header>
        <h2>Notes & replies</h2>
        <span className="grow" />
        <IconButton label="Close notes" onClick={() => open(null)}>
          <X />
        </IconButton>
      </header>
      <div className="inside">
        <p className="muted">
          {!data.linked
            ? 'Link this board to send feedback.'
            : data.active
              ? 'This chat is listening.'
              : 'Send to the linked chat. When it is idle, ask the agent to check Score.'}
        </p>
        {!data.notes.length && (
          <p>Choose Comment, Arrow or Ask AI, then point at a frame, line, scene, reference or cue.</p>
        )}
        {data.notes
          .filter((m) => !m.parent)
          .map((m) => (
            <Entry key={m.id} note={m} />
          ))}
      </div>
      <footer>
        {r.queue.length > 0 && (
          <button className="primary" onClick={() => r.send()}>
            Send all ({r.queue.length})
          </button>
        )}
      </footer>
    </aside>
  )
}
export function FloatingNotes() {
  const { data, review: r, layer, open, id } = useLab()
  const [token, set] = useState('')
  useEffect(() => {
    if (layer === 'link' && !data.linked)
      api('link', { id })
        .then((result) => set(result.code))
        .catch(() => set(''))
  }, [layer])
  const note = r.thread && data.notes.find((n) => n.id === r.thread.note)
  if (layer === 'link')
    return (
      <Modal title="Link to chat" close={() => open(null)}>
        <div className="form">
          {data.linked ? (
            <p>This board is linked to its conversation. Close to continue.</p>
          ) : (
            <>
              <p>
                Paste this request into a local Codex conversation with access to Score. The code works
                once and expires in ten minutes.
              </p>
              <code className="linkCode" data-code={token}>
                From the Score folder, run node score.mjs link {token} and then node score.mjs inbox to
                check my notes in this conversation.
              </code>
              <button
                className="primary"
                disabled={!token}
                onClick={async (e) => {
                  const button = e.currentTarget
                  try {
                    await navigator.clipboard.writeText(document.querySelector('.linkCode').textContent)
                    button.textContent = 'Copied'
                  } catch {
                    button.textContent = 'Select the request above to copy it'
                  }
                }}
              >
                <Copy />
                Copy request
              </button>
            </>
          )}
        </div>
      </Modal>
    )
  if (r.draft) return <Compose />
  if (!note) return null
  return (
    <Floating at={r.thread} close={() => r.discuss(null)}>
      <Entry note={note} />
    </Floating>
  )
}
