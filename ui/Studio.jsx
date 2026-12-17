import { useState, useRef, useEffect, useMemo, useCallback } from 'react'
import {
  ArrowLeft,
  Undo2,
  Redo2,
  Play,
  Ellipsis,
  FlaskConical,
  Columns2,
  MessageCircle,
  BookOpen,
  Download,
  X,
  History,
  FileText,
  Link2,
} from 'lucide-react'
import { Studio, IconButton, Brand, api, download, cleanName, num } from './shared'
import { score, makeId, fmt } from '../core/film.mjs'
import { Sheet, Editor } from './Sheet'
import { useReview, Notes, FloatingNotes } from './Feedback'
import { Lab } from './Lab'
import { record } from '../core/defaults.mjs'
import { Comparison } from './Comparison'
import { Timeline } from './Timeline'

export function StudioBoard({ id }) {
  const [data, setData] = useState(),
    [fault, warn] = useState(),
    [saving, busy] = useState(false)
  const [selected, choose] = useState(null),
    [layer, pane] = useState(null),
    [message, flash] = useState(''),
    [more, menu] = useState(false)
  const [play, run] = useState(false),
    [tick, frame] = useState(0),
    [zoom, scale] = useState(1)
  const [back, past] = useState([]),
    [forward, future] = useState([])
  const timer = useRef(),
    latest = useRef(null),
    dropper = useRef()
  const hold = useRef(false)
  const notify = useCallback((msg) => {
    clearTimeout(timer.current)
    flash(msg)
    timer.current = setTimeout(() => flash(''), 5000)
  }, [])
  const set = useCallback((row) => {
    latest.current = row
    setData(row)
  }, [])
  useEffect(() => {
    api('open', { id })
      .then(set)
      .catch((e) => warn(e.message))
    return () => clearTimeout(timer.current)
  }, [])
  const film = data?.film,
    path = useMemo(() => (film ? score(film) : []), [film]),
    last = path.at(-1)?.end || 1
  const active =
    (play ? path.find((q) => tick < q.end) : path.find((q) => q.id === selected)) ||
    path.find((q) => tick < q.end) ||
    path.at(-1)
  const current = useRef({})
  current.current = { active, path, film }
  const reveal = (q) => {
    const node = document.querySelector('[data-shot="' + q.id + '"]')
    node?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' })
  }
  const select = (q, show = false) => {
    if (!q) return
    run(false)
    choose(q.id)
    frame(q.start)
    if (show) requestAnimationFrame(() => reveal(q))
  }
  const scrub = (t, follow = false) => {
    const at = Math.min(Math.max(0, Math.round(t)), last - 1)
    frame(at)
    const shot = path.find((q) => q.end > at)
    choose(shot.id)
    run(false)
    if (follow)
      requestAnimationFrame(() => {
        reveal(shot)
        document
          .querySelector('.timeline .lane button[aria-pressed=true]')
          ?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' })
      })
  }
  const open = (next) => {
    menu(false)
    flash('')
    run(false)
    pane(next)
    if (layer === 'compare' && !next)
      requestAnimationFrame(() => document.querySelector('.openStudies')?.focus())
  }
  async function change(changes, label, opts = {}) {
    const base = latest.current
    if (hold.current) {
      notify('Wait for the previous change to save.')
      return false
    }
    hold.current = true
    busy(true)
    try {
      const r = await api(opts.action || 'edit', {
        id,
        changes,
        label,
        revision: base.revision,
        version: opts.version,
        take: opts.take,
      })
      if (opts.undo) {
        past((v) => v.slice(0, -1))
        future((v) => [...v, base.revision])
      } else if (opts.redo) {
        future((v) => v.slice(0, -1))
        past((v) => [...v, base.revision])
      } else {
        past((v) => [...v, base.revision])
        future([])
      }
      set(r)
      const next = score(r.film),
        focus =
          next.find((p) => p.id === (opts.focus || active.id)) ||
          next[Math.min(active.num - 1, next.length - 1)]
      choose(focus.id)
      frame(focus.start)
      run(false)
      if (opts.focus) requestAnimationFrame(() => reveal(focus))
      return true
    } catch (e) {
      notify(
        e.status === 409
          ? 'Another window saved changes. Your edit was not applied. Reload to review.'
          : e.message,
      )
      return false
    } finally {
      busy(false)
      hold.current = false
    }
  }
  const restore = (version, how) => change(null, 'Restore', { action: 'restore', version, [how]: true })
  const undo = () => {
    if (back.length) restore(back.at(-1), 'undo')
  }
  const redo = () => {
    if (forward.length) restore(forward.at(-1), 'redo')
  }
  function add(scene = false) {
    const id = makeId('shot'),
      shot = { id, title: 'Shot ' + num(path.length + 1), duration: 3 }
    const next = path[active.num]
    if (scene)
      return change(
        { op: 'sceneAdd', scene: { title: 'Scene ' + num(film.scenes.length + 1), shots: [shot] } },
        'Add scene',
        { focus: id },
      )
    return change(
      { op: 'insert', scene: active.scene, shot, before: next?.scene === active.scene ? next.id : null },
      'Add shot',
      { focus: id },
    )
  }
  const toggle = () => {
    if (!play && tick >= last - 1) frame(0)
    run(!play)
  }
  useEffect(() => {
    if (!play || !film) return
    let raf,
      base = performance.now(),
      start = tick
    function advance(t) {
      const value = Math.min(last - 1, start + Math.floor(((t - base) * film.fps) / 1000))
      frame(value)
      if (value < last - 1) raf = requestAnimationFrame(advance)
      else {
        choose(path.at(-1).id)
        run(false)
      }
    }
    raf = requestAnimationFrame(advance)
    return () => cancelAnimationFrame(raf)
  }, [play, film])
  useEffect(() => {
    if (play) choose(active.id)
  }, [active?.id, play])
  useEffect(() => {
    function key(e) {
      if (e.key === 'Escape' && ['lab', 'notes'].includes(layer)) return open(null)
      if (
        layer ||
        !active ||
        e.target.closest('textarea,input,select,[contenteditable],[role=slider],dialog')
      )
        return
      if (e.key === 'Escape') menu(false)
      if (e.key === ' ' && !e.target.closest('button')) {
        e.preventDefault()
        toggle()
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        select(path[active.num - 1 + (e.key === 'ArrowRight' ? 1 : -1)], true)
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    function out(e) {
      if (!dropper.current?.contains(e.target)) menu(false)
    }
    addEventListener('keydown', key)
    addEventListener('pointerdown', out)
    return () => {
      removeEventListener('keydown', key)
      removeEventListener('pointerdown', out)
    }
  })
  const [sample, previewDesign] = useState(null)
  const review = useReview({ id, data, set, latest, notify, run, open, layer })
  if (fault)
    return (
      <div className="opening">
        <p>{fault}</p>
        <a href="#">Return to library</a>
      </div>
    )
  if (!data) return <div className="opening">Opening Score…</div>
  const exportProject = async () => {
    try {
      download(cleanName(film.title) + '.score.json', await api('export', { id }))
    } catch (e) {
      notify(e.message)
    }
  }
  async function changeDefaults(next, toFuture) {
    try {
      set(await api('settings', { id, future: toFuture, settings: record(next) }))
      if (!toFuture) open(null)
      notify(toFuture ? 'New boards will use these defaults.' : 'Applied on this board.')
    } catch (e) {
      notify(e.message)
    }
  }
  const bag = {
    id,
    data,
    review,
    set,
    film,
    path,
    active,
    last,
    select,
    play,
    run,
    tick,
    frame,
    scrub,
    open,
    layer,
    change,
    notify,
    undo,
    redo,
    toggle,
    zoom,
    scale,
    add,
    design: layer === 'lab' ? sample || data.defaults : data.prefs,
    restore,
    future: data.defaults,
    here: data.prefs,
    previewDesign,
    saveDesign: (c) => changeDefaults(c, true),
    applyDesign: (c) => changeDefaults(c, false),
    setDrawer: () => open(null),
  }
  return (
    <Studio.Provider value={bag}>
      <div
        className={'workspace stock-' + bag.design.art}
        style={{ '--cameraWidth': bag.design.weight }}
        data-saving={saving ? 'yes' : 'no'}
      >
        <header className="topBar">
          <a href="#" title="All storyboards" aria-label="All storyboards">
            <Brand />
          </a>
          <button className="boardTitle" onClick={() => open('title')}>
            <strong>{film.title}</strong>
            <small>
              {path.length} shots · {fmt(last, film)} · {film.fps} fps
            </small>
          </button>
          {layer !== 'compare' && film.premise && <em className="premise">{film.premise}</em>}
          <span className="grow" />
          {layer === 'compare' ? (
            <button onClick={() => open(null)}>
              <ArrowLeft />
              Back to Score
            </button>
          ) : (
            <>
              <span role="status" className="sync">
                {saving ? 'Saving…' : data.active ? 'Chat listening' : 'Saved · v' + data.revision}
              </span>
              {!data.linked && (
                <button aria-label="Link to chat" onClick={() => open('link')}>
                  <Link2 />
                  <span>Link to chat</span>
                </button>
              )}
              <button
                aria-label="Notes and replies"
                onClick={() => open(layer === 'notes' ? null : 'notes')}
              >
                <MessageCircle />
                <span>{data.notes.filter((m) => !m.closed).length || 'Notes'}</span>
              </button>
              <IconButton label="Undo" onClick={undo} disabled={!back.length || saving}>
                <Undo2 />
              </IconButton>
              <IconButton label="Redo" onClick={redo} disabled={!forward.length || saving}>
                <Redo2 />
              </IconButton>
              <div className="more" ref={dropper}>
                <IconButton label="Project tools" onClick={() => menu(!more)}>
                  <Ellipsis />
                </IconButton>
                {more && (
                  <div className="popup" onClick={() => menu(false)}>
                    <button onClick={() => open('title')}>
                      <FileText />
                      Edit brief
                    </button>
                    <button onClick={() => open('history')}>
                      <History />
                      Version history
                    </button>
                    <button onClick={exportProject}>
                      <Download />
                      Export project
                    </button>
                    <button onClick={() => window.print()}>
                      <BookOpen />
                      Print storyboard
                    </button>
                  </div>
                )}
              </div>
              <button
                className="labMode"
                aria-label="Lab mode"
                aria-pressed={layer === 'lab'}
                onClick={() => {
                  previewDesign(null)
                  open(layer === 'lab' ? null : 'lab')
                }}
              >
                <FlaskConical />
                <span>Lab</span>
              </button>
              <button className="openStudies" aria-label="Compare takes" onClick={() => open('compare')}>
                <Columns2 />
                <span>Compare takes</span>
                {data.takes.some((k) => k.revision === data.revision) && (
                  <b>{data.takes.filter((k) => k.revision === data.revision).length}</b>
                )}
              </button>
              <button className="primary" onClick={() => open('play')} aria-label="Play animatic">
                <Play fill="currentColor" />
                <span>Play cut</span>
              </button>
            </>
          )}
        </header>
        {layer === 'compare' ? (
          <Comparison />
        ) : (
          <>
            <div className="sheetHost">
              <Sheet />
              {layer === 'notes' && <Notes />}
              {layer === 'lab' && <Lab />}
            </div>
            <Timeline />
          </>
        )}
        {layer && <Editor />}
        <FloatingNotes />
        {message && (
          <button className="toast" role="status" onClick={() => flash('')}>
            {message}
            <X />
          </button>
        )}
      </div>
    </Studio.Provider>
  )
}
