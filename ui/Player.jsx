import { useEffect, useRef, useState, useMemo, useCallback, useLayoutEffect, memo } from 'react'
import {
  ArrowRight,
  AudioLines,
  Camera,
  Clapperboard,
  ChevronDown,
  Film,
  Image as ImageIcon,
  Lock,
  Check,
  MoveUpRight,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  StepBack,
  StepForward,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { useLab, Modal, Still, IconButton, num, keyURL } from './shared'
import { useSound } from './Visual'
import { seconds, fmt } from '../core/film.mjs'
import './play-cut.css'

// Render frame boundaries from the same clock as the storyboard, including sub-second cuts.
function stamp(frame, fps, precise = false) {
  const total = Math.floor(Math.abs(frame) / fps)
  const time = (frame < 0 ? '−' : '') + num(Math.floor(total / 60)) + ':' + num(total % 60)
  const sub = Math.abs(frame) % fps
  return time + (precise || sub ? '.' + (sub / fps).toFixed(fps > 100 ? 3 : 2).slice(2) : '')
}
function Line({ icon: Glyph, title, children }) {
  if (!children) return null
  return (
    <div>
      <dt>
        <Glyph aria-hidden="true" />
        {title}
      </dt>
      <dd>{children}</dd>
    </div>
  )
}
function SceneHeading({ q, scene, move, pausing, chapters, frames }) {
  const { film } = useLab()
  return (
    <div className="cutScene">
      <label className="cutJump" title="Jump to scene">
        <Film size={17} />
        <b>
          Scene {num(q.sceneIndex + 1)} / {num(chapters.length)}
        </b>
        <span>{scene.title}</span>
        <ChevronDown size={17} />
        <select
          aria-label="Jump to scene"
          value={q.sceneIndex}
          onPointerDown={pausing}
          onKeyDown={(e) => {
            if (e.key !== 'Tab') pausing()
          }}
          onChange={(e) => move(chapters[+e.target.value].start)}
        >
          {chapters.map((chapter, i) => (
            <option key={chapter.id} value={i}>
              {num(i + 1)} · {film.scenes[i].title} — {stamp(chapter.start, film.fps)}
            </option>
          ))}
        </select>
      </label>
      <span className="cutFrames" title={fmt(q.frames - frames + 1, film) + ' remaining in this shot'}>
        Frame {frames} / {q.frames}
        <i aria-hidden="true" style={{ '--shot-progress': frames / q.frames }} />
      </span>
    </div>
  )
}

const SceneShots = memo(function SceneShots({ q, move }) {
  const { path, film } = useLab()
  const count = film.scenes[q.sceneIndex].shots.length
  const first = q.num - q.slot - 1
  const offset = Math.max(0, Math.min(q.slot - 2, count - 6))
  const shots = path.slice(first + offset, first + Math.min(count, offset + 6))
  const row = useRef()
  useEffect(() => {
    const el = row.current?.querySelector('[aria-current="true"]')
    if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
  }, [q.id])
  return (
    <nav ref={row} aria-label="Shots in current scene" className="cutShots">
      {shots.map((s) => (
        <button
          key={s.id}
          aria-current={s === q ? 'true' : undefined}
          onClick={() => move(s.start)}
          aria-label={'Jump to shot ' + num(s.num) + ' · ' + s.title}
          title={s.title + ' · ' + stamp(s.start, film.fps) + ' – ' + stamp(s.end, film.fps)}
        >
          <span className="cutThumb">{s.art ? <Still q={s} marks={false} /> : <Film size={18} />}</span>
          <span className="cutClipName">
            <small>
              {num(s.num)} <span>· {stamp(s.start, film.fps)}</span>
            </small>
            <b>{s.title}</b>
          </span>
        </button>
      ))}
    </nav>
  )
})

function ArcMark({ path, q }) {
  const x = (p) => ((p.num - 0.5) * 92) / path.length + 4
  const y = (p) => 22 - p.energy * 0.18
  const points = path.map((p) => x(p) + ',' + y(p)).join(' ')
  if (path.length < 2) return null
  return (
    <svg className="cutArc" viewBox="0 0 100 26" role="img" aria-label="Current intensity on the story arc">
      <polyline
        points={points}
        stroke="currentColor"
        fill="none"
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={x(q)} cy={y(q)} r="3.25" fill="var(--mark)" stroke="var(--barpaper)" strokeWidth="1.15" />
    </svg>
  )
}

function ShotContext({ q }) {
  const { film, data } = useLab()
  const refs = film.references.filter((ref) => ref.shot === q.id)
  const labels = q.marks.filter((m) => m.label)
  const notes = data.notes.filter(
    (m) =>
      !m.closed &&
      !m.parent &&
      m.target.shot === q.id &&
      !m.target.comparison &&
      m.target.field !== 'take' &&
      m.revision === data.revision,
  )
  return (
    <>
      {labels.length > 0 && (
        <div className="cutSceneNote">
          <strong>Movement</strong>
          {labels.map((m, i) => (
            <p key={i}>
              {m.kind === 'camera' ? 'Camera' : 'Subject'} · {m.label}
            </p>
          ))}
        </div>
      )}
      {(q.look || refs.length > 0) && (
        <div className="cutSceneNote">
          <strong>Look &amp; feel</strong>
          {q.look && <p>{q.look}</p>}
          {refs.map((ref) => (
            <div key={ref.id} className="cutRef">
              <img loading="lazy" alt={ref.title} src={keyURL(ref.art)} />
              <div>
                <b>{ref.title}</b>
                {ref.reason && <p>{ref.reason}</p>}
                {ref.traits && <p>Borrow · {ref.traits}</p>}
              </div>
            </div>
          ))}
        </div>
      )}
      {q.prompt && (
        <details key={q.id} className="cutSceneNote">
          <summary>Image prompt</summary>
          <p>{q.prompt}</p>
        </details>
      )}
      {notes.length > 0 && (
        <div className="cutSceneNote">
          <strong>Open notes · v{data.revision}</strong>
          {notes.map((m) => (
            <div key={m.id} className="cutNote">
              <b>{m.target.title}</b>
              {data.notes
                .filter((v) => v.id === m.id || (v.parent === m.id && v.revision === data.revision))
                .map((v) => (
                  <div key={v.id}>
                    <p>{v.text}</p>
                    {data.answers
                      .filter((a) => a.note === v.id)
                      .map((a) => (
                        <p className="cutAnswer" key={a.id}>
                          <b>Chat</b> {a.text}
                        </p>
                      ))}
                  </div>
                ))}
            </div>
          ))}
        </div>
      )}
    </>
  )
}
function useShotScroll(id) {
  const ref = useRef()
  useLayoutEffect(() => {
    ref.current.scrollTop = 0
  }, [id])
  return ref
}

const Reading = memo(function Reading({ q, scene, following, move }) {
  const { path, film } = useLab()
  const notesBox = useShotScroll(q.id)
  const framing = [q.scale, q.camera].filter(Boolean).join(' · ')
  const t = (f) => stamp(f, film.fps)
  return (
    <aside className="cutDetails" aria-label="Shot details">
      <div ref={notesBox} className="cutText" tabIndex={0} role="region" aria-label="Production notes">
        <div className="cutOrdinal">
          <span>
            Shot {num(q.num)} / {num(path.length)}
          </span>
          <span>
            {t(q.start)} – {t(q.end)} · {fmt(q.frames, film)}
          </span>
        </div>
        <h3>{q.title}</h3>
        <div className="cutBadges">
          {q.role && <b>{q.role}</b>}
          {q.feel && <span>{q.feel}</span>}
          <span>Intensity {q.energy}/100</span>
          <ArcMark path={path} q={q} />
          {q.locked && (
            <span>
              <Lock />
              Locked
            </span>
          )}
          {q.approved && (
            <span>
              <Check />
              Approved
            </span>
          )}
        </div>
        {q.beat && (
          <p className="cutBeat">
            <strong>Purpose</strong> {q.beat}
          </p>
        )}
        <dl className="cutSpecs">
          <Line icon={ImageIcon} title="Picture">
            {q.picture}
          </Line>
          <Line icon={MoveUpRight} title="Action">
            {q.motion}
          </Line>
          <Line icon={Camera} title="Camera">
            {framing}
          </Line>
          {(q.sound || q.audio) && (
            <Line icon={AudioLines} title="Sound">
              <span>{q.sound || 'Attached track'}</span>
              <small>
                {q.audio ? 'Audio cue' : 'Planned cue'} · {t(q.cueAt)}
                {q.cueFrames ? ' (' + (q.cueFrames > 0 ? '+' : '') + fmt(q.cueFrames, film) + ')' : ''}
              </small>
            </Line>
          )}
          <Line icon={Clapperboard} title="Next cut">
            {q.transition}
          </Line>
        </dl>
        {scene.note && (
          <div className="cutSceneNote">
            <strong>Scene direction</strong>
            <p>{scene.note}</p>
          </div>
        )}
        <ShotContext q={q} />
      </div>
      {following ? (
        <button
          className="cutNext"
          onClick={() => move(following.start)}
          aria-label={'Go to next shot · ' + following.title}
        >
          <span className="cutThumb">
            {following.art ? <Still q={following} marks={false} /> : <Film size={18} />}
          </span>
          <span>
            <small>
              Up next · {num(following.num)} · {t(following.start)}
            </small>
            <b>{following.title}</b>
          </span>
          <ArrowRight />
        </button>
      ) : (
        <div className="endCut">Final shot · End of cut</div>
      )}
    </aside>
  )
})

export function Player() {
  const { film, path, open, last, tick: origin, scrub } = useLab()
  const startButton = useRef(null)
  const [arrows, setArrows] = useState(false)
  const chapters = useMemo(() => path.filter((p) => p.slot === 0), [path])
  const showMarks = useMemo(() => path.some((p) => p.marks.length > 0), [path])
  useEffect(() => {
    startButton.current?.focus({ preventScroll: true })
  }, [])
  const [tick, seek] = useState(() => Math.min(origin, last - 1))
  const [run, play] = useState(origin < last - 1)
  const [sound, toggle] = useState(false)
  const q = path.find((x) => x.end > tick) || path.at(-1)
  const scene = film.scenes[q.sceneIndex]
  const hasSound = useMemo(() => path.some((p) => p.audio), [path])
  const scriptBox = useShotScroll(q.id)
  useSound(path, tick, run, film, sound)
  useEffect(() => {
    if (!run) return
    const base = performance.now(),
      start = tick
    let raf
    const step = (now) => {
      const next = Math.min(last - 1, start + Math.max(0, Math.floor(((now - base) * film.fps) / 1000)))
      seek(next)
      if (next < last - 1) raf = requestAnimationFrame(step)
      else play(false)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [run, film.fps, last])
  const move = useCallback(
    (to) => {
      play(false)
      seek(Math.max(0, Math.min(last - 1, to)))
    },
    [last],
  )
  const togglePlay = () => {
    if (tick === last - 1) seek(0)
    play(!run)
  }
  const close = () => {
    scrub(tick, true)
    open(null)
  }
  function keys(e) {
    if (e.altKey || e.metaKey || e.ctrlKey || e.target.closest('input,select,textarea')) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      const d = e.key === 'ArrowLeft' ? -1 : 1
      if (e.shiftKey) {
        const target = path[q.num - 1 + d]
        if (target) move(target.start)
      } else move(tick + d)
    } else if (e.key.toLowerCase() === 'k' || (e.key === ' ' && !e.target.closest('button,summary'))) {
      e.preventDefault()
      if (!e.repeat) togglePlay()
    }
  }
  const info = (
    <div className="cutFilm">
      <span>{film.title}</span>
      <small>{film.fps} fps</small>
    </div>
  )
  return (
    <Modal title="Play cut" close={close} variant="cutModal" extra={info}>
      <div className="animatic" onKeyDown={keys}>
        <div className="cutMain">
          <div className="cutLeft">
            <SceneHeading
              q={q}
              scene={scene}
              chapters={chapters}
              pausing={() => play(false)}
              move={move}
              frames={tick - q.start + 1}
            />
            <div className="cutScreen">
              <div className="cutPicture">
                <Still
                  q={q}
                  seconds={seconds(tick - q.start, film)}
                  marks={arrows}
                  placeholder="No picture for this shot"
                />
              </div>
            </div>
            <div className="cutLine" ref={scriptBox} tabIndex={0} aria-label="Current script" role="region">
              <strong>Script</strong>
              {q.voice ? (
                <blockquote>{q.voice}</blockquote>
              ) : (
                <span className="muted">No script for this shot</span>
              )}
            </div>
          </div>
          <Reading q={q} scene={scene} following={path[q.num]} move={move} />
        </div>
        <div className="cutControls">
          <div className="cutDeck">
            <IconButton
              label="Previous shot"
              title="Previous shot (Shift + ←)"
              disabled={q.num === 1}
              onClick={() => move(path[q.num - 2].start)}
            >
              <SkipBack />
            </IconButton>
            <IconButton
              label="Previous frame"
              title="Previous frame (←)"
              disabled={tick === 0}
              onClick={() => move(tick - 1)}
            >
              <StepBack />
            </IconButton>
            <button ref={startButton} className="primary" title="Play or pause (K)" onClick={togglePlay}>
              {run ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
              {run ? 'Pause' : tick === last - 1 ? 'Replay' : 'Play'}
            </button>
            <IconButton
              label="Next frame"
              title="Next frame (→)"
              disabled={tick === last - 1}
              onClick={() => move(tick + 1)}
            >
              <StepForward />
            </IconButton>
            <IconButton
              label="Next shot"
              title="Next shot (Shift + →)"
              disabled={!path[q.num]}
              onClick={() => move(path[q.num].start)}
            >
              <SkipForward />
            </IconButton>
          </div>
          <time>
            {stamp(tick, film.fps, true)} <span>/ {stamp(last, film.fps)}</span>
          </time>
          <div className="cutScrub">
            <div className="cutRuler" aria-hidden="true">
              {chapters.map((s, i) => (
                <i
                  key={s.id}
                  className={i === q.sceneIndex ? 'on' : ''}
                  style={{ flex: (chapters[i + 1]?.start ?? last) - s.start }}
                />
              ))}
            </div>
            <input
              type="range"
              min="0"
              max={last - 1}
              value={tick}
              aria-label="Scrub animatic"
              aria-valuetext={
                stamp(tick, film.fps, true) + ' · shot ' + q.num + ' · frame ' + (tick - q.start + 1)
              }
              onPointerDown={() => play(false)}
              onChange={(e) => move(+e.target.value)}
            />
          </div>
          <div className="cutSwitches">
            {showMarks && (
              <IconButton label="Motion arrows" aria-pressed={arrows} onClick={() => setArrows(!arrows)}>
                <MoveUpRight />
              </IconButton>
            )}
            {hasSound ? (
              <button
                className="cutSpeaker"
                aria-label="Attached sound"
                aria-pressed={sound}
                onClick={() => toggle(!sound)}
              >
                {sound ? <Volume2 /> : <VolumeX />}
                <span>{sound ? 'On' : 'Muted'}</span>
              </button>
            ) : (
              <small>Silent</small>
            )}
          </div>
        </div>
        <SceneShots q={q} move={move} />
      </div>
    </Modal>
  )
}
