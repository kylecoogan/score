import { useEffect, useState, useRef, useMemo } from 'react'
import {
  ArrowRight,
  MessageCircle,
  AudioLines,
  Clock3,
  Focus,
  FastForward,
  StepBack,
  StepForward,
  Pause,
  Play,
  LocateFixed,
  Repeat,
  ChevronDown,
  Check,
  Type,
  Paintbrush,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useLab, num, IconButton, Still } from './shared'
import { score, seconds, fmt as time, revise } from '../core/film.mjs'
import { MarkArea } from './Feedback'
import { useSound } from './Visual'

const icons = {
  early: AudioLines,
  late: Clock3,
  frame: Focus,
  pace: FastForward,
  voice: Type,
  color: Paintbrush,
}
const compact = (s, n) => (s.length <= n ? s : s.slice(0, n - 1) + '…')
const frameAt = (path, t) => path.find((p) => t < p.end) || path.at(-1)
const names = {
  voice: 'Script',
  beat: 'Purpose',
  feel: 'Feeling',
  title: 'Shot name',
  motion: 'Action',
  transition: 'Cut',
  sound: 'Sound',
  camera: 'Camera',
  energy: 'Intensity',
  crop: 'Crop',
  art: 'Picture',
  audio: 'Audio',
  scale: 'Framing',
  picture: 'Picture note',
  marks: 'Movement arrows',
  look: 'Reference',
  tint: 'Color',
}
const guideKeys = ['early', 'late', 'pace']
function choices(path, film, active, data) {
  const i = active.num - 1
  const cue =
    (i
      ? path.slice(i).find((p) => p.sound || p.audio)
      : path
          .slice(1)
          .filter((q) => q.sound || q.audio)
          .sort((a, b) => b.energy - a.energy)[0]) ||
    path.find((p) => p.sound || p.audio) ||
    active
  const fps = film.fps
  const around = path.length > 1 ? path[Math.max(0, i - 1)] : null
  const offer = (key, title, question, why, focus, fields) => ({
    key,
    title,
    question,
    why,
    focus: focus.id,
    actions: [{ op: 'patch', id: focus.id, fields }],
  })
  const s = [
    ...data.takes
      .filter((x) => x.revision === data.revision)
      .reverse()
      .map((t) => ({ ...t, key: t.id, reply: true })),
    offer(
      'early',
      'Lead with sound',
      'What if we hear the next shot first?',
      'Watch when the cue arrives relative to the picture. The early sound can pull attention into the cut.',
      cue,
      { cueFrames: cue.start ? -Math.min(cue.start, Math.ceil(0.35 * fps)) : 0 },
    ),
    offer(
      'late',
      'Delay the cue',
      'How much silence should we leave?',
      'Leave room to read the picture before its sound. The cut itself stays in place.',
      cue,
      { cueFrames: Math.min(cue.frames - 1, Math.round(fps * 1.1)) },
    ),
    offer(
      'frame',
      'Tighter crop',
      'What deserves attention in shot ' + num(active.num) + '?',
      'Check the edges. Does moving closer make the subject easier to read or cut away a useful detail?',
      active,
      { crop: Math.min(3, +(active.crop * 1.32).toFixed(2)) },
    ),
    offer(
      'color',
      'Cooler palette',
      'Does a cooler image support this beat?',
      'Compare the same framing and duration with a cool tint. Check the subject against the background.',
      active,
      { tint: 'cool' },
    ),
  ]
  const early = s.find((q) => q.key === 'early')
  if (cue.start > 0 && path[cue.num - 2].frames > 3) {
    const shift = Math.min(2, path[cue.num - 2].frames - 1)
    early.actions.unshift({ op: 'trim', id: path[cue.num - 2].id, delta: -shift })
    early.why =
      'Start the cue over the previous picture and bring the cut forward by two frames. Watch whether the sound draws your eye to the next shot.'
  }
  if (around) {
    const left = i ? around : active,
      right = i ? active : path[1],
      amount = Math.min(Math.round(fps * 0.55), Math.max(0, left.frames - 1))
    if (amount)
      s.splice(s.length - 2, 0, {
        key: 'pace',
        title: 'Cut sooner',
        question: 'Does the next image need more time?',
        why:
          'Take ' +
          time(amount, film) +
          ' from shot ' +
          num(left.num) +
          ' and give it to ' +
          num(right.num) +
          '. The rest of the edit stays put.',
        focus: right.id,
        actions: [{ op: 'trim', id: left.id, delta: -amount }],
      })
  }
  if (!s[0].reply && (!cue.start || (!cue.cueFrames && !cue.sound && !cue.audio)))
    s.unshift(
      s.splice(
        s.findIndex((q) => q.key === (around ? 'pace' : 'frame')),
        1,
      )[0],
    )
  return s
}
function compare(film, path, candidate, latest, revision) {
  let after,
    reason = ''
  try {
    after = revise(film, candidate.actions)
  } catch (e) {
    reason = e.message
    const unlocked = structuredClone(film)
    for (const s of unlocked.scenes) for (const q of s.shots) q.locked = false
    try {
      after = revise(unlocked, candidate.actions)
    } catch {
      after = film
    }
  }
  const fields = [],
    marked = new Set(),
    revised = score(after)
  const index = path.findIndex((q) => q.id === candidate.focus)
  function add(q, field, a, b, at) {
    if (a === b) return
    fields.push({ n: q.num, id: q.id, field, from: String(a), to: String(b), at })
    marked.add(q.id)
  }
  path.forEach((p, i) => {
    const q = revised[i],
      at = Math.round((q.start + q.end) / 2)
    if (p.frames !== q.frames)
      add(q, 'Length', time(p.frames, film), time(q.frames, film), Math.round((q.end + p.end) / 2))
    if (q.cueAt !== p.cueAt && (q.sound || q.audio || q.cueFrames !== p.cueFrames))
      add(q, 'Cue', time(p.cueAt, film), time(q.cueAt, film), q.cueAt)
    for (const [key, label] of Object.entries(names)) {
      if (JSON.stringify(p[key]) === JSON.stringify(q[key])) continue
      const pretty = (v) =>
        key === 'crop'
          ? Math.round(v * 100) + '%'
          : key === 'marks'
            ? v.length + ' arrows'
            : key === 'art' || key === 'audio'
              ? v
                ? v.slice(0, 9)
                : 'None'
              : v || '—'
      add(q, label, pretty(p[key]), pretty(q[key]), at)
    }
  })
  const a = path[index],
    b = revised[index],
    last = Math.max(path.at(-1).end, revised.at(-1).end)
  const delta = b.cueAt - a.cueAt,
    cue = !!delta && !!(a.sound || a.audio || a.cueFrames !== b.cueFrames)
  const fmt = (t) => time(t, film)
  const start = Math.max(0, Math.min(a.start, b.start, a.cueAt, b.cueAt) - film.fps)
  const stop = Math.min(last, Math.max(a.end, b.end, a.cueAt, b.cueAt) + film.fps)
  let mark =
    a.start !== b.start
      ? Math.floor((a.start + b.start) / 2)
      : cue
        ? Math.min(b.cueAt, a.cueAt)
        : Math.floor((a.start + a.end) / 2)
  if (latest !== revision) reason = 'A newer revision is available. Reload before applying.'
  else if (!fields.length) reason = reason || 'This already matches your cut.'
  return {
    candidate,
    original: path,
    revised,
    fields,
    marked,
    index,
    last,
    start,
    stop,
    cue,
    mark: Math.max(0, Math.min(last - 1, mark)),
    summary: cue ? fmt(Math.abs(delta)) + (delta < 0 ? ' earlier' : ' later') : '',
    reason,
    blocked: !!reason,
  }
}
function TakePanel({ side, path, t, plan, pause }) {
  const { film } = useLab(),
    q = frameAt(path, t),
    primary = path[plan.index],
    other = frameAt(side === 'A' ? plan.revised : plan.original, t),
    current = side === 'A'
  const experiment = {
    key: plan.candidate.key,
    side,
    time: seconds(t, film),
    title: plan.candidate.title,
    focus: primary.id,
    question: plan.candidate.question,
    changes: plan.fields.slice(0, 8),
    shown: q.id,
  }
  const event = path.find((x) => (x.sound || x.audio) && x.cueAt <= t && t < x.cueAt + film.fps * 0.65)
  const end = t >= path.at(-1).end
  return (
    <section className={'takeWindow side' + side} data-panel={q.id}>
      <div className="takeSub">
        <b className="takeLetter">{side}</b>
        <strong>{current ? 'Current cut' : plan.candidate.title}</strong>
        <span className="grow" />
        <span>
          {num(q.num)} · {q.title}
        </span>
      </div>
      <div onPointerDownCapture={pause}>
        <MarkArea
          q={q}
          field="take"
          time={t}
          cls="takeArt"
          label={side + ' · ' + q.title + ' · ' + time(t, film)}
          force
          experiment={experiment}
        >
          <div className="takePicture">
            <Still q={q} seconds={seconds(t - q.start, film)} />
          </div>
          <span className="pinPrompt">Click or drag an arrow</span>
          {end ? (
            <span className="heardNow">End of cut</span>
          ) : (
            event && (
              <span className="heardNow">
                <AudioLines size={14} />
                {event.sound || 'Audio starts'}
              </span>
            )
          )}
        </MarkArea>
      </div>
      <div className="takeUnder">
        <p className={'takeSpeech ' + (!current && q.voice !== other.voice ? 'proposedValue' : '')}>
          {q.voice ? '“' + q.voice + '”' : q.picture || 'No spoken line'}
        </p>
        <div className="takeEvent">
          {plan.cue ? (
            <>
              <AudioLines size={15} />
              {primary.sound || 'Cue'}
              <b>{time(primary.cueAt, film)}</b>
            </>
          ) : (
            <>
              <span>{q.camera || q.scale || 'Shot ' + num(q.num)}</span>
              <span>{q.crop > 1 ? Math.round(q.crop * 100) + '% crop' : time(q.frames, film)}</span>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
function CompareTrack({ side, path, t, seek, hear, sound, plan }) {
  const { film } = useLab(),
    at = path[plan.index].cueAt,
    active = frameAt(path, t),
    percent = (v) => (v / plan.last) * 100 + '%'
  return (
    <div className={'twoTrack side' + side}>
      <div className="speaker">
        <b className="takeLetter">{side}</b>
        <IconButton
          label={'Hear guide ' + side}
          title={'Listen to ' + side + ' only'}
          aria-pressed={sound === side}
          onClick={() => hear(side)}
        >
          {sound === side ? <Volume2 /> : <VolumeX />}
        </IconButton>
      </div>
      <div className="bothCells">
        {path.map((p) => (
          <button
            key={p.id}
            title={p.title + ' · ' + time(p.start, film) + ' to ' + time(p.end, film)}
            aria-label={side + ' · ' + p.title}
            aria-pressed={p.id === active.id}
            className={plan.marked.has(p.id) ? 'matter' : ''}
            style={{ width: percent(p.frames) }}
            onClick={() => seek(p.start)}
          >
            <b>{num(p.num)}</b>
            <span>{p.title}</span>
            <time>{time(p.frames, film)}</time>
          </button>
        ))}
        {plan.cue && at >= 0 && at < plan.last && (
          <button
            aria-label={'Jump to ' + side + ' cue'}
            className="atSound"
            style={{ left: percent(at) }}
            onClick={() => seek(at)}
          >
            <i />
          </button>
        )}
      </div>
    </div>
  )
}

export function Comparison() {
  const { film, path, data, active, review, change, open, notify } = useLab()
  const options = useMemo(() => choices(path, film, active, data), [path, film, active, data.takes])
  const [pick, setPick] = useState(options[0].key)
  const choice = options.find((a) => a.key === pick) || options[0]
  const plan = useMemo(
    () => compare(film, path, choice, data.latest, data.revision),
    [path, film, choice, data.latest, data.revision],
  )
  const { fields, original: a, revised: b, last } = plan
  const [t, timeAt] = useState(plan.mark),
    [playing, play] = useState(false),
    [loop, setLoop] = useState(true),
    [full, setFull] = useState(false)
  const [speed, setSpeed] = useState(1),
    [sound, speaker] = useState(''),
    scroll = useRef(),
    list = useRef(),
    resume = useRef(false)
  const start = full ? 0 : plan.start,
    stop = full ? last : plan.stop,
    left = start,
    right = stop,
    draft = review.draft
  const sec = (t) => time(t, film),
    fmt = (t) => seconds(t, film).toFixed(2) + 's',
    percent = (t) => (t / last) * 100 + '%'
  const seek = (v) => {
    play(false)
    timeAt(Math.max(0, Math.min(last - 1, Math.round(v))))
    resume.current = true
  }
  const jump = () => seek(plan.mark)
  const tryStudy = (choice) => {
    if (!choice) {
      open(null)
      return
    }
    setPick(choice.key)
    play(false)
    resume.current = false
  }
  async function commitStudy() {
    if (plan.blocked) return
    const ok = choice.reply
      ? await change(null, choice.title, { action: 'adopt', take: choice.id, focus: choice.focus })
      : await change(choice.actions, 'Kept ' + choice.title, { focus: choice.focus })
    if (ok) {
      open(null)
      notify('Kept ' + choice.title + '. Undo returns to the previous cut.')
    }
  }
  const toggle = () => {
    if (!playing && (!resume.current || t < start || t >= stop - 1)) timeAt(start)
    resume.current = true
    play(!playing)
  }
  const hear = (side) => {
    if (sound === side) speaker('')
    else {
      speaker(side)
      timeAt(start)
      play(true)
    }
  }
  const heard = sound === 'A' ? a : b
  useSound(heard, t, playing, film, !!sound)
  const audio = useRef(null),
    was = useRef(-1)
  useEffect(() => {
    if (!sound || !playing || !audio.current) return
    if (heard.some((q) => !q.audio && q.sound && q.cueAt > was.current && q.cueAt <= t)) {
      const ctx = audio.current,
        osc = ctx.createOscillator(),
        g = ctx.createGain()
      osc.connect(g)
      g.connect(ctx.destination)
      g.gain.setValueAtTime(0.04, ctx.currentTime)
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12)
      osc.frequency.setValueAtTime(755, ctx.currentTime)
      osc.start()
      osc.stop(ctx.currentTime + 0.13)
    }
    was.current = t
  }, [t, playing, sound])
  useEffect(
    () => () => {
      audio.current?.close()?.catch(() => {})
    },
    [],
  )
  const listen = (side) => {
    if (!audio.current && window.AudioContext) audio.current = new AudioContext()
    audio.current?.resume().catch(() => {})
    was.current = start - 1
    hear(side)
  }
  useEffect(() => {
    timeAt(plan.mark)
    play(false)
    resume.current = false
    scroll.current.scrollTop = 0
    list.current
      ?.querySelector('[aria-pressed=true]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [choice.key])
  useEffect(() => {
    if (!playing) return
    let f,
      base = performance.now(),
      from = t
    function tick(now) {
      let v = from + Math.floor(((now - base) * film.fps * speed) / 1000)
      if (v >= stop) {
        if (!loop) {
          timeAt(stop - 1)
          play(false)
          resume.current = false
          return
        }
        base = now
        from = start
        v = start
        was.current = v - 1
      }
      timeAt(v)
      f = requestAnimationFrame(tick)
    }
    f = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(f)
  }, [playing, start, stop, speed, loop, choice.key])
  useEffect(() => {
    const keys = (e) => {
      if (draft || e.ctrlKey || e.metaKey || e.target.closest('input,textarea,select')) return
      if (e.key === 'Escape') open(null)
      if (e.key === ' ' && !e.target.closest('button')) {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        seek(t + (e.key === 'ArrowRight' ? 1 : -1))
      }
    }
    addEventListener('keydown', keys)
    return () => removeEventListener('keydown', keys)
  })
  const changeInfo =
    fields.find((f) => f.id === choice.focus && f.field === (plan.cue ? 'Cue' : 'Length')) ||
    fields.find((f) => f.id === choice.focus) ||
    fields[0]
  const before = frameAt(a, t),
    after = frameAt(b, t),
    located = before.id !== after.id
  const lead = plan.cue
    ? 'Cue lands ' + plan.summary + '.'
    : changeInfo
      ? changeInfo.field + ' · ' + num(changeInfo.n)
      : 'No change'
  function suggest() {
    play(false)
    const q = after
    review.ask(
      {
        shot: q.id,
        title: 'Variation · ' + choice.title,
        kind: 'point',
        points: [[0.5, 0.5]],
        field: 'take',
        frame: t,
        comparison: {
          title: choice.title,
          key: choice.key,
          question: choice.question,
          changes: fields.slice(0, 8),
          time: seconds(t, film),
          side: 'B',
        },
      },
      { x: innerWidth * 0.52, y: innerHeight * 0.4 },
      null,
      true,
    )
  }

  return (
    <section className="takeViewer" inert={draft ? true : undefined} aria-label="Compare takes">
      <div className="stageTakes">
        <aside className="takeRail" ref={list}>
          <h2>Try a change</h2>
          {options.map((item) => {
            const Glyph = icons[item.key] || MessageCircle
            const target = path.find((p) => p.id === item.focus)
            return (
              <button
                key={item.key}
                aria-label={item.title}
                aria-pressed={choice.key === item.key}
                onClick={() => tryStudy(item)}
              >
                <Glyph size={17} />
                <span>
                  <strong>{item.title}</strong>
                  <small>
                    {item.reply ? 'From this chat' : 'Shot ' + num(target?.num)}
                    {guideKeys.includes(item.key) ? ' · Timing' : ''}
                  </small>
                </span>
              </button>
            )
          })}
          <button className="anotherTake" onClick={() => suggest()}>
            <MessageCircle size={15} />
            Ask for a variation
          </button>
        </aside>
        <div className="reviewTakes" ref={scroll}>
          <div className="takePrompt">
            <h2>{choice.question}</h2>
            <p>{choice.why}</p>
          </div>
          <div className="pairTakes">
            <TakePanel plan={plan} pause={() => play(false)} side="A" path={a} t={t} />
            <TakePanel plan={plan} pause={() => play(false)} side="B" path={b} t={t} />
          </div>
          <div className="takeEvidence">
            <span className="factShift" key={choice.key} aria-live="polite">
              <strong>{lead}</strong>
              {changeInfo && (
                <span>
                  {compact(changeInfo.from, 40)} <ArrowRight size={14} /> {compact(changeInfo.to, 40)}
                </span>
              )}
            </span>
            {located && (
              <span className="differentShots">
                A is on {num(before.num)} · B is on {num(after.num)}
              </span>
            )}
            <span className="grow" />
            <details className="takeTable">
              <summary>
                {fields.length} {fields.length === 1 ? 'change' : 'changes'} <ChevronDown size={14} />
              </summary>
              <div className="takeRows">
                {fields.map((d, i) => (
                  <button
                    key={i}
                    aria-label={'Jump to shot ' + num(d.n) + ' ' + d.field + ', ' + d.from + ' to ' + d.to}
                    onClick={(e) => {
                      seek(d.at)
                      e.currentTarget.closest('details').open = false
                    }}
                  >
                    <b>
                      {num(d.n)} · {d.field}
                    </b>
                    <span>{d.from}</span>
                    <ArrowRight size={14} />
                    <span>{d.to}</span>
                  </button>
                ))}
                {!fields.length && <p>Both versions use identical settings.</p>}
              </div>
            </details>
          </div>
        </div>
      </div>
      <div className="linkedDeck">
        <div className="takeTransport">
          <button
            className="previewPlay"
            aria-label={playing ? 'Pause comparison' : 'Play comparison'}
            onClick={toggle}
          >
            {playing ? <Pause fill="currentColor" size={15} /> : <Play fill="currentColor" size={15} />}
            {playing ? 'Pause' : 'Play both'}
          </button>
          <time>{fmt(t)}</time>
          <IconButton label="Back one frame" onClick={() => seek(t - 1)}>
            <StepBack />
          </IconButton>
          <IconButton label="Forward one frame" onClick={() => seek(t + 1)}>
            <StepForward />
          </IconButton>
          <button aria-label="Jump to the change" className="jumpToTake" onClick={jump}>
            <LocateFixed size={15} />
            Jump to change
          </button>
          <span className="grow" />
          <button
            className="rangeTakes"
            onClick={() => {
              play(false)
              setFull((v) => !v)
              resume.current = false
              timeAt(full ? plan.start : 0)
              was.current = -1
            }}
            title={full ? 'Play only the changed moment' : 'Play the full sequence'}
          >
            {full ? 'Full ' + sec(last) : 'Moment · ' + sec(left) + ' – ' + sec(right)}
          </button>
          <button aria-label="Playback speed" onClick={() => setSpeed((v) => (v === 1 ? 0.5 : 1))}>
            {speed}×
          </button>
          <IconButton label="Loop comparison" aria-pressed={loop} onClick={() => setLoop(!loop)}>
            <Repeat />
          </IconButton>
        </div>
        <div className="twoLanes">
          <div className="bothRuler">
            <span className="markedTime" style={{ left: percent(left), width: percent(right - left) }} />
            {Array.from({ length: 6 }, (_, i) => (
              <time key={i}>{sec((last * i) / 5)}</time>
            ))}
            <input
              type="range"
              aria-label="Compare both versions"
              min="0"
              max={last - 1}
              value={t}
              step="1"
              onChange={(e) => seek(+e.target.value)}
            />
            <div className="needle" style={{ left: percent(t) }} />
          </div>
          <CompareTrack side="A" path={a} t={t} seek={seek} hear={listen} plan={plan} sound={sound} />
          <CompareTrack side="B" path={b} t={t} seek={seek} hear={listen} plan={plan} sound={sound} />
        </div>
      </div>
      <div className="takeActions">
        <span role="status">
          {plan.reason ||
            (sound
              ? 'Listening to ' + sound + ' · speaker plays attached audio or a short guide tone.'
              : 'Preview only · Your cut stays unchanged until you keep a take.')}
        </span>
        <button className="anotherSmall" onClick={() => suggest()}>
          <MessageCircle size={15} />
          Variation
        </button>
        <span className="grow" />
        <button onClick={() => tryStudy(null)}>Discard</button>
        <button className="adopt" disabled={plan.blocked} onClick={commitStudy}>
          <Check size={16} />
          Keep this take
        </button>
      </div>
    </section>
  )
}
