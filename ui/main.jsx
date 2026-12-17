import { useEffect, useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/inter-tight'
import '@fontsource-variable/geist-mono'
import { ArrowRight, Plus, Upload, BookOpen, Clapperboard, ChevronRight, FolderOpen } from 'lucide-react'
import { api, Brand, Modal, outline } from './shared'
import { StudioBoard } from './Studio'
import './score.css'
function NewBoard({ close, open }) {
  const [script, set] = useState(''),
    [error, warn] = useState(''),
    [busy, saving] = useState(false)
  const sections = outline(script, 3),
    count = sections.reduce((n, s) => n + s.shots.length, 0)
  async function submit(e) {
    e.preventDefault()
    const a = Object.fromEntries(new FormData(e.currentTarget))
    saving(true)
    try {
      await open({ title: a.title, premise: a.premise, scenes: outline(script, +a.duration), fps: +a.fps })
    } catch (err) {
      warn(err.message)
      saving(false)
    }
  }
  return (
    <Modal title="New storyboard" close={close}>
      <form onSubmit={submit} className="form">
        <label>
          Storyboard title
          <input
            name="title"
            aria-label="Storyboard title"
            placeholder="Name the film"
            maxLength={140}
            required
            autoFocus
          />
        </label>
        <label>
          What should the audience remember?
          <input name="premise" placeholder="One sentence to guide the cut" maxLength={1600} />
        </label>
        <label>
          Script or outline
          <textarea
            aria-label="Script or outline"
            rows={6}
            value={script}
            onChange={(e) => set(e.target.value)}
            placeholder={
              '# Opening\nFirst shot | What if everything went quiet?\nA second line becomes another shot.'
            }
          />
        </label>
        <p>
          Start scenes with #. Each line becomes a shot. Use a vertical bar between a title and a line of
          dialogue. Leave blank for an empty first shot.
        </p>
        <div className="row wideRow">
          <label>
            Frame rate
            <select name="fps" defaultValue="24">
              {[24, 25, 30, 48, 50, 60].map((n) => (
                <option value={n} key={n}>
                  {n} fps
                </option>
              ))}
            </select>
          </label>
          <label>
            Seconds per shot
            <input name="duration" type="number" step=".1" min=".1" max="3600" defaultValue={3} />
          </label>
        </div>
        {error && <div role="alert">{error}</div>}
        <div className="row">
          <span className="muted">
            {sections.length} {sections.length === 1 ? 'scene' : 'scenes'} · {count}{' '}
            {count === 1 ? 'shot' : 'shots'}
          </span>
          <span className="grow" />
          <button className="primary" disabled={busy}>
            Create storyboard
            <ArrowRight />
          </button>
        </div>
      </form>
    </Modal>
  )
}
function Library() {
  const [rows, set] = useState([]),
    [create, show] = useState(false),
    [error, warn] = useState('')
  const choose = useRef(null)
  const refresh = () =>
    api('list')
      .then(set)
      .catch((e) => warn(e.message))
  useEffect(() => {
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])
  const open = async (project) => {
    const row = await api('new', { project })
    location.hash = row.id
  }
  async function load(e) {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      await open(JSON.parse(await file.text()))
    } catch (e) {
      warn(e.message)
    }
  }
  return (
    <div className="library">
      <header className="topBar">
        <Brand />
        <h1>Score</h1>
        <span className="grow" />
        <span className="muted">Local workspace</span>
      </header>
      <main className="shelf">
        <div className="row shelfTop">
          <h2>Storyboards</h2>
          <span className="grow" />
          <input hidden ref={choose} type="file" accept=".json" onChange={load} />
          <button onClick={() => choose.current.click()}>
            <Upload />
            Import
          </button>
          <button className="primary" onClick={() => show(true)}>
            <Plus />
            New storyboard
          </button>
        </div>
        {error && <div role="alert">{error}</div>}
        {!rows.length && (
          <div className="emptyHome">
            <Clapperboard size={35} />
            <h3>Start with a script or a single shot.</h3>
            <p>Your drawings, timing and decisions stay together on this computer.</p>
          </div>
        )}
        {rows.map((row) => (
          <a key={row.id} href={'#' + row.id} className="shelfItem">
            <FolderOpen />
            <strong>{row.title}</strong>
            <span className="grow" />
            <small>
              {row.linked ? 'Linked to chat · ' : ''}Revision {row.revision}
            </small>
            <ChevronRight />
          </a>
        ))}
        <button
          className="loadExample"
          aria-label="Open example"
          onClick={() =>
            api('sample', {}, null, '/example')
              .then((row) => (location.hash = row.id))
              .catch((e) => warn(e.message))
          }
        >
          <BookOpen />
          Open example · Dawn Chorus <ArrowRight />
        </button>
      </main>
      {create && <NewBoard close={() => show(false)} open={open} />}
    </div>
  )
}
function App() {
  const [id, set] = useState(location.hash.slice(1))
  useEffect(() => {
    const jump = () => set(location.hash.slice(1))
    window.addEventListener('hashchange', jump)
    return () => window.removeEventListener('hashchange', jump)
  }, [])
  return id ? <StudioBoard key={id} id={id} /> : <Library />
}
createRoot(document.getElementById('root')).render(<App />)
