import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { readFilm, score, ensure, visualAsset, audioAsset, seconds } from '../core/film.mjs'
import { outline } from '../core/outline.mjs'

export function readInput(source) {
  const text = fs.readFileSync(!source || source === '-' ? 0 : source, 'utf8').replace(/^\uFEFF/, '')
  if (!text.trim()) throw Error('Supply a script or JSON project on stdin or as a file.')
  return /^[\s]*[\[{]/.test(text) ? JSON.parse(text) : text
}
export function localFile(lib, base, src) {
  if (!src || visualAsset.test(src) || audioAsset.test(src)) return src
  ensure(
    typeof src === 'string' && !/^[a-z]+:\/\//i.test(src) && !/^[/\\]{2}/.test(src),
    'Use a local image, clip or audio file.',
  )
  const file = path.resolve(base, src)
  ensure(
    fs.statSync(file).isFile() && fs.statSync(file).size < 128 * 1024 * 1024,
    'Check the media path or use a file under 128 MB.',
  )
  return lib.putFile(fs.readFileSync(file), file.toLowerCase())
}
export function importBrief(lib, source, input = readInput(source)) {
  const base = source && source !== '-' ? path.dirname(path.resolve(source)) : process.cwd()
  const data =
    typeof input === 'string' ? { script: input } : Array.isArray(input) ? { shots: input } : input
  if (data?.film) return data
  ensure(data && typeof data === 'object', 'Expected a script or JSON object.')
  const title = data.title || (source && source !== '-' ? path.parse(source).name : 'New storyboard')
  const scenes =
    data.scenes ||
    (data.shots ? [{ title: 'Opening', shots: data.shots }] : outline(data.script || '', data.seconds ?? 3))
  ensure(
    Array.isArray(scenes) && scenes.every((s) => Array.isArray(s.shots)),
    'Give each scene a list of shots.',
  )
  let n = 0
  const shotIds = []
  const normalized = scenes.map((s, i) => ({
    ...s,
    title: s.title || 'Scene ' + (i + 1),
    shots: s.shots.map((item) => {
      const p = typeof item === 'string' ? { voice: item } : item
      n++
      const id = p.id || 'shot-' + n
      shotIds.push(id)
      const title =
        p.title ||
        String(p.voice || p.script || p.picture || '')
          .split(/\s+/)
          .slice(0, 5)
          .join(' ')
          .slice(0, 80) ||
        'Shot ' + shotIds.length
      return {
        ...p,
        id,
        title,
        beat: p.beat ?? p.purpose,
        voice: p.voice ?? p.script,
        motion: p.motion ?? p.action,
        feel: p.feel ?? p.feeling,
        duration: p.duration ?? p.seconds ?? (p.frames == null ? (data.seconds ?? 3) : undefined),
        art: localFile(lib, base, p.art || p.image || p.video),
        audio: localFile(lib, base, p.audio),
      }
    }),
  }))
  const refs = (data.references || []).map((ref) => ({
    ...ref,
    art: localFile(lib, base, ref.art || ref.image),
    shot: typeof ref.shot === 'number' ? shotIds[ref.shot - 1] : ref.shot,
  }))
  return readFilm({ ...data, title, scenes: normalized, references: refs })
}
export function focusBoard(lib, id, actor) {
  if (actor) {
    lib.own(id, actor)
    lib.exec('INSERT OR REPLACE INTO prefs VALUES (?,?)', 'active-' + actor, id)
  }
  return id
}
export function current(lib, actor, explicit) {
  const id = explicit || lib.one('SELECT body FROM prefs WHERE id=?', 'active-' + actor)?.body
  ensure(id && actor, 'Use this command in the chat that opened the board. Start with board or link.')
  lib.own(id, actor)
  return id
}
export function asShot(path, key) {
  const shorthand = Number(String(key).replace(/^@/, ''))
  const result = path.find((p) => p.id === key) || path[shorthand - 1]
  ensure(result, 'Pick a shot by number from 1 to ' + path.length + ' or use its stable ID.')
  return result.id
}
export function inspect(lib, actor, key) {
  const id = current(lib, actor, key?.startsWith('board-') ? key : undefined)
  if (!key || key === id) return lib.inspect(id, actor)
  const { film, revision } = lib.snapshot(id)
  const path = score(film),
    shotId = asShot(path, key)
  const shot = path.find((q) => q.id === shotId)
  const { title, note } = film.scenes[shot.sceneIndex]
  return {
    id,
    revision,
    title: film.title,
    scene: { title, note },
    fps: film.fps,
    shot,
    from: seconds(shot.start, film),
    to: seconds(shot.end, film),
    cue: seconds(shot.cueAt, film),
    pictureFile: shot.art ? lib.getFile(shot.art) : null,
    audioFile: shot.audio ? lib.getFile(shot.audio) : null,
    references: film.references
      .filter((r) => !r.shot || r.shot === shot.id)
      .map((r) => ({ ...r, file: lib.getFile(r.art) })),
  }
}
function toOffer(lib, film, revision, v, base) {
  const path = score(film)
  const changes = {}
  const {
    title: label,
    question,
    why,
    focus: targetId,
    shot,
    revision: rev,
    changes: raw,
    lengths,
    ...rest
  } = v
  const shorthand = shot !== undefined ? { [shot]: rest } : {}
  for (const [target, obj] of Object.entries(raw || shorthand)) {
    const patch = { ...obj }
    if (patch.image || patch.video) {
      patch.art = localFile(lib, base, patch.image || patch.video)
      delete patch.image
      delete patch.video
    }
    if (patch.seconds != null) {
      patch.duration = patch.seconds
      delete patch.seconds
    }
    for (const [name, field] of [
      ['action', 'motion'],
      ['purpose', 'beat'],
      ['feeling', 'feel'],
    ])
      if (patch[name] != null) {
        patch[field] = patch[name]
        delete patch[name]
      }
    if (patch.script != null) {
      patch.voice = patch.script
      delete patch.script
    }
    if (patch.audio) patch.audio = localFile(lib, base, patch.audio)
    changes[asShot(path, target)] = patch
  }
  const focus = asShot(path, v.focus ?? v.shot ?? Object.keys(changes)[0] ?? 1)
  const p = path.find((q) => q.id === focus)
  const title = v.title || 'Alternate ' + p.title.slice(0, 52)
  return {
    focus,
    changes,
    lengths: v.lengths,
    revision: v.revision ?? revision,
    title,
    question: v.question || 'Which version of shot ' + p.num + ' reads better?',
    why: v.why || 'Compare the two versions at the same instant. Your original stays intact.',
  }
}
export function fromFile(lib, src, actor) {
  const raw = readInput(src),
    data = importBrief(lib, src, raw)
  const base = src && src !== '-' ? path.dirname(path.resolve(src)) : process.cwd()
  const takes = (raw.takes || []).map((t) => toOffer(lib, data.film || data, 1, t, base))
  return lib.create(data, actor, takes)
}
export function suggest(lib, id, actor, v, base = process.cwd()) {
  const { film, revision } = lib.snapshot(id)
  return lib.offer(id, toOffer(lib, film, revision, v, base), actor)
}
export function quick(lib, id, actor, args) {
  const [shot, ...rest] = args,
    flags = {},
    patch = {}
  ensure(
    rest.length && rest.length % 2 === 0,
    'Give a shot and a change. Example: try 2 --voice "Hold it."',
  )
  for (let i = 0; i < rest.length; i += 2) {
    const k = rest[i].replace(/^--/, ''),
      v = rest[i + 1]
    if (['why', 'title', 'question'].includes(k)) flags[k] = v
    else if (k === 'revision') flags[k] = Number(v)
    else
      patch[k] = ['duration', 'seconds', 'cue', 'crop', 'energy', 'frames', 'cueFrames'].includes(k)
        ? Number(v)
        : v
  }
  return suggest(lib, id, actor, { ...flags, focus: shot, changes: { [shot]: patch } })
}
export async function running(lib) {
  const value = lib.one('SELECT body FROM prefs WHERE id=?', 'server')?.body
  if (!value) return null
  const { url, instance } = JSON.parse(value)
  if (!/^http:\/\/127\.0\.0\.1:\d+\/$/.test(url)) return null
  try {
    const res = await fetch(url + 'health', { signal: AbortSignal.timeout(1400), redirect: 'error' })
    const health = await res.json()
    if (health.app === 'score' && health.instance === instance) return url
  } catch {}
  return null
}
export async function start(lib, app) {
  const old = await running(lib)
  if (old) return old
  const env = { ...process.env }
  delete env.CODEX_THREAD_ID
  const child = spawn(process.execPath, [path.join(app, 'score.mjs'), 'serve'], {
    cwd: app,
    stdio: 'ignore',
    windowsHide: true,
    detached: true,
    env,
  })
  child.unref()
  for (let i = 0; i < 55; i++) {
    await delay(110)
    const url = await running(lib)
    if (url) return url
  }
  throw Error(
    'The project is saved. Start Score manually with node score.mjs serve and open the project from its library.',
  )
}
export async function opened(lib, id, actor, app, noOpen) {
  const { film, revision } = lib.snapshot(focusBoard(lib, id, actor))
  const path = score(film)
  return {
    id,
    revision,
    title: film.title,
    shots: path.length,
    takes: lib.records(id, 'take').length,
    seconds: seconds(path.at(-1).end, film),
    url: noOpen ? undefined : (await start(lib, app)) + '#' + id,
    next: actor
      ? 'Show the link. Use inbox for feedback or wait 120 during a review. Try a change with try ' +
        (path.length > 1 ? 2 : 1) +
        ' --voice "New line".'
      : 'Use Link to chat from the project to connect feedback.',
  }
}
