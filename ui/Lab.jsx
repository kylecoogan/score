import { useRef, useState } from 'react'
import { X, FlaskConical, RotateCcw, Download, Check, Upload, ChevronDown, Search } from 'lucide-react'
import { IconButton, Seg, download, useLab } from './shared'
import {
  groups,
  defaults,
  constants,
  mismatch,
  record,
  parseRecord,
  cueWarning,
} from '../core/defaults.mjs'
const explanation = [
  'Set how future boards read. Wider columns leave more room for each drawing.',
  'Use the same visual language from the first sketch. Strokes use a 480 × 270 drawing.',
  'Estimates flag crowded lines and short holds. They never retime a shot or rewrite a line.',
  'Set a consistent script style and how finely cut points move.',
]
export function Lab() {
  const {
    design: live,
    future,
    here,
    previewDesign,
    saveDesign,
    applyDesign,
    setDrawer,
    notify,
    path,
    film,
  } = useLab()
  const [term, search] = useState(''),
    [section, expand] = useState(0),
    file = useRef()
  const changed = mismatch(live, future),
    hereDiff = mismatch(live, here)
  const edit = (k, v) => previewDesign(constants({ ...live, [k]: v }))
  const q = term.trim().toLowerCase()
  const found = groups
    .map(([title, list], i) => ({
      title,
      i,
      items: list.filter(([k, label]) => (title + ' ' + label + ' ' + k).toLowerCase().includes(q)),
    }))
    .filter((s) => s.items.length)
  const warnings = path.filter((p) =>
    ['voice', 'duration', 'beat', 'motion', 'transition'].some((k) =>
      cueWarning({ data: { ...p, span: p.frames / film.fps } }, k, live),
    ),
  )
  async function bring(e) {
    const f = e.target.files[0]
    e.target.value = ''
    if (!f) return
    try {
      if (f.size > 8192) throw Error()
      const next = parseRecord(JSON.parse(await f.text()))
      previewDesign(next)
      notify('Imported for preview. Save to keep these constants.')
    } catch {
      notify('Choose a valid Score constants JSON file. Your settings are unchanged.')
    }
  }
  return (
    <aside className="drawer newLab" aria-label="Score design lab">
      <div className="drawerTop">
        <FlaskConical size={17} />
        <h2>Score Lab</h2>
        <span className="grow" />
        <IconButton label="Import constants" onClick={() => file.current.click()}>
          <Upload />
        </IconButton>
        <input
          hidden
          ref={file}
          aria-label="Load constants file"
          type="file"
          accept=".json,application/json"
          onChange={bring}
        />
        <IconButton label="Export constants" onClick={() => download('Score-constants.json', record(live))}>
          <Download />
        </IconButton>
        <IconButton label="Close Lab" onClick={() => setDrawer(false)}>
          <X />
        </IconButton>
      </div>
      <div className="scrollDetail">
        <p className="purposeLab">
          Preview how future boards should look and read. Close to return to this board’s design.
        </p>
        <label className="searchLab">
          <Search size={15} />
          <input
            type="search"
            value={term}
            placeholder="Find a constant…"
            aria-label="Find a constant"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        {!found.length && <p>Try “spacing”, “voice” or “shot”.</p>}
        {found.map(({ title, items, i }) => (
          <section key={title} className="labGroup">
            <button
              className="groupTitle"
              aria-expanded={!!q || section === i}
              onClick={() => expand(i === section ? -1 : i)}
            >
              {title}
              <span className="grow" />
              {items.some(([k]) => changed.includes(k)) && <i className="changedDot" />}
              <ChevronDown size={15} />
            </button>
            {(!!q || section === i) && (
              <div>
                <p className="labExplanation">{explanation[i]}</p>
                {i === 2 && (
                  <div className="checkCount" role="status">
                    {warnings.length
                      ? 'Check ' + warnings.map((p) => String(p.num).padStart(2, '0')).join(', ')
                      : 'All shots fit these limits'}
                  </div>
                )}
                {items.map(([k, label, , lo, hi, tick, units]) => (
                  <div className={'labSetting ' + (changed.includes(k) ? 'altered' : '')} key={k}>
                    <div className="seriesLabel">
                      <b>{label}</b>
                      {changed.includes(k) && <i className="changedDot" />}
                      <span className="grow" />
                      {units && (
                        <output>
                          {live[k]} {units}
                        </output>
                      )}
                    </div>
                    {Array.isArray(lo) ? (
                      <Seg name={label} small options={lo} value={live[k]} set={(v) => edit(k, v)} />
                    ) : (
                      <input
                        aria-label={label}
                        aria-valuetext={live[k] + ' ' + units}
                        type="range"
                        min={lo}
                        max={hi}
                        step={tick}
                        value={live[k]}
                        onChange={(e) => edit(k, +e.target.value)}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
      <div className="labFoot">
        <div className="row">
          <span role="status">{changed.length ? changed.length + ' changed' : 'New board defaults'}</span>
          <span className="grow" />
          <button disabled={!changed.length} onClick={() => previewDesign(future)}>
            Revert
          </button>
          <button aria-label="Reset constants" onClick={() => previewDesign(defaults)}>
            <RotateCcw size={13} />
            Reset
          </button>
        </div>
        <div className="row">
          <button className="strong" onClick={() => saveDesign(live)} disabled={!changed.length}>
            <Check size={15} />
            Save for future boards
          </button>
        </div>
        <div className="row">
          <button className="useHere" disabled={!hereDiff.length} onClick={() => applyDesign(live)}>
            Use on this board
          </button>
        </div>
        <small>Saved to this local library. Export a copy to use elsewhere.</small>
      </div>
    </aside>
  )
}
