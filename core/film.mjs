// Shared by the package reader, local host and browser. Frames are the only time base on disk.
export const schema = 'score/1'
export const makeId = (prefix = 's') => prefix + '-' + crypto.randomUUID().slice(0, 12)
export const seconds = (frames, film) => Math.round((frames / film.fps) * 1e5) / 1e5
export const fmt = (frames, film) => +(frames / film.fps).toFixed(2) + 's'
export const idOK = (v) =>
  typeof v === 'string' &&
  /^[a-zA-Z0-9][\w-]{0,79}$/.test(v) &&
  !['__proto__', 'prototype', 'constructor'].includes(v)
export const imageAsset = /^[a-f0-9]{64}\.(?:png|jpe?g|webp|svg|gif)$/
export const visualAsset = /^[a-f0-9]{64}\.(?:png|jpe?g|webp|svg|gif|mp4|webm)$/
export const audioAsset = /^[a-f0-9]{64}\.(?:mp3|wav|ogg|m4a)$/
export const words = {
  title: 140,
  role: 60,
  feel: 64,
  beat: 700,
  picture: 800,
  motion: 800,
  transition: 600,
  voice: 3000,
  sound: 500,
  camera: 120,
  scale: 120,
  prompt: 3000,
}
export function ensure(ok, message) {
  if (!ok) throw Error(message)
}
export function cleanText(s, n = 1000, required = false) {
  ensure(s == null || typeof s === 'string', 'Use text for the project fields.')
  const result = (s ?? '').trim()
  ensure(
    result.length <= n && (!required || result),
    'Use ' + (required ? '1' : '0') + '–' + n + ' characters in this field.',
  )
  return result
}
function number(v, lo, hi, name, integer = false) {
  ensure(
    Number.isFinite(v) && (!integer || Number.isInteger(v)) && v >= lo && v <= hi,
    'Invalid ' + name + '. Expected ' + lo + ' to ' + hi + '.',
  )
  return v
}
export function uniqueIds() {
  const seen = new Set()
  return (v, prefix) => {
    const id = v ?? makeId(prefix)
    ensure(idOK(id), 'Use letters, numbers, underscores and dashes in IDs.')
    ensure(!seen.has(id), 'Duplicate ID ' + id + '. Give each scene, shot and reference a distinct ID.')
    seen.add(id)
    return id
  }
}
function source(value, pattern) {
  if (value == null || value === '') return ''
  ensure(
    typeof value === 'string' && pattern.test(value),
    'Invalid asset. Add a local file to the project first.',
  )
  return value
}
export function toFrames(value, fps) {
  return Math.round(number(value, 1 / fps, 3600, 'duration') * fps)
}
function marks(items = []) {
  ensure(Array.isArray(items) && items.length <= 60, 'Use up to 60 motion arrows per drawing.')
  return items.map(({ kind, points, label }) => {
    ensure(
      ['subject', 'camera'].includes(kind) &&
        Array.isArray(points) &&
        points.length >= 2 &&
        points.length <= 500,
      'A movement needs a subject or camera and a path.',
    )
    return {
      kind,
      label: cleanText(label, 160),
      points: points.map((p) => {
        ensure(Array.isArray(p) && p.length === 2, 'Use a pair of positions on the image.')
        return p.map((v) => number(v, 0, 1, 'mark position'))
      }),
    }
  })
}
function makeShot(s, fps, id) {
  const shot = { id: id(s.id, 'shot') }
  for (const [field, n] of Object.entries(words))
    shot[field] = cleanText(s[field] ?? (field === 'title' ? 'Untitled shot' : ''), n, field === 'title')
  ensure(
    !(s.duration != null && s.frames != null),
    'Set shot duration in seconds or supply frames, not both.',
  )
  shot.frames =
    s.frames == null ? toFrames(s.duration ?? 3, fps) : number(s.frames, 1, 3600 * fps, 'frames', true)
  shot.cueFrames = number(
    s.cueFrames ?? Math.round(number(s.cue ?? 0, -3600, 3600, 'cue') * fps),
    -3600 * fps,
    3600 * fps,
    'cue frames',
    true,
  )
  shot.energy = number(s.energy ?? 50, 0, 100, 'intensity')
  shot.tint = s.tint ?? 'natural'
  ensure(['natural', 'cool', 'warm'].includes(shot.tint), 'Choose a natural, cool or warm grade.')
  shot.crop = number(s.crop ?? 1, 1, 3, 'crop')
  shot.art = source(s.art, visualAsset)
  shot.audio = source(s.audio, audioAsset)
  shot.marks = marks(s.marks)
  shot.locked = s.locked === true
  shot.approved = s.approved === true
  shot.look = cleanText(s.look, 480)
  shot.prompt = cleanText(s.prompt, 3000)
  return shot
}
export function readFilm(input) {
  ensure(
    input && (!input.schema || input.schema === schema),
    'Choose a Score project in the supported format.',
  )
  const fps = number(input.fps ?? 24, 1, 120, 'frame rate', true),
    id = uniqueIds()
  const title = cleanText(input.title, 140, true)
  ensure(
    Array.isArray(input.scenes) && input.scenes.length >= 1 && input.scenes.length <= 300,
    'A board needs 1–300 scenes.',
  )
  const scenes = input.scenes.map((s) => {
    ensure(s && Array.isArray(s.shots) && s.shots.length, 'Give every scene at least one shot.')
    return {
      id: id(s.id, 'scene'),
      title: cleanText(s.title ?? 'Untitled scene', 140, true),
      note: cleanText(s.note, 1600),
      shots: s.shots.map((q) => makeShot(q, fps, id)),
    }
  })
  ensure(
    scenes.reduce((n, s) => n + s.shots.length, 0) <= 2000,
    'Split boards larger than 2,000 shots into sequences.',
  )
  const refs = input.references ?? []
  ensure(Array.isArray(refs) && refs.length <= 600, 'Use up to 600 references per board.')
  const references = refs.map((v) => {
    const art = source(v.art, imageAsset)
    ensure(art, 'Add a reference image.')
    const shot = v.shot ?? ''
    ensure(
      shot === '' || scenes.some((s) => s.shots.some((p) => p.id === shot)),
      'A reference must belong to this project.',
    )
    return {
      id: id(v.id, 'ref'),
      shot,
      art,
      title: cleanText(v.title ?? 'Reference', 140, true),
      reason: cleanText(v.reason, 600),
      traits: cleanText(v.traits, 600),
    }
  })
  return { schema, title, premise: cleanText(input.premise, 1600), fps, scenes, references }
}
export function score(film) {
  let frame = 0,
    index = 0
  return film.scenes.flatMap((scene, si) =>
    scene.shots.map((p, slot) => {
      const start = frame
      frame += p.frames
      return {
        ...p,
        start,
        end: frame,
        num: ++index,
        slot,
        scene: scene.id,
        sceneIndex: si,
        cueAt: start + p.cueFrames,
      }
    }),
  )
}
export const asProject = readFilm
export const patchFields = new Set([
  ...Object.keys(words),
  'energy',
  'crop',
  'art',
  'audio',
  'marks',
  'duration',
  'frames',
  'cue',
  'cueFrames',
  'look',
  'tint',
])
export function identity(q, film) {
  const { approved, locked, num, sceneIndex, slot, ...values } = q
  const s = film.scenes[sceneIndex]
  return JSON.stringify([values, s.title, s.note])
}
export function assets(film) {
  return [
    ...new Set(
      [...score(film).flatMap((q) => [q.art, q.audio]), ...film.references.map((v) => v.art)].filter(
        Boolean,
      ),
    ),
  ]
}
export function revise(film, operation) {
  const batch = Array.isArray(operation) ? operation : [operation]
  ensure(batch.length > 0 && batch.length <= 300, 'Submit one or more changes to this cut.')
  const copy = structuredClone(film)
  for (const act of batch) {
    const { op, id, fields } = act,
      scene = copy.scenes.find((s) => s.shots.some((q) => q.id === id))
    const p = scene?.shots.find((q) => q.id === id)
    const sc = copy.scenes.find((s) => s.id === id)
    const destination = copy.scenes.find((s) => s.id === act.scene)
    function place(shot) {
      ensure(destination, 'Choose an existing scene.')
      const i = act.before
        ? destination.shots.findIndex((q) => q.id === act.before)
        : destination.shots.length
      ensure(i >= 0, 'The destination shot has moved. Reopen the current sequence.')
      destination.shots.splice(i, 0, shot)
    }
    switch (op) {
      case 'title':
        ensure(
          fields && Object.keys(fields).every((k) => ['title', 'premise'].includes(k)),
          'Edit title or brief.',
        )
        Object.assign(copy, fields)
        break
      case 'scene':
        ensure(
          sc && fields && Object.keys(fields).every((k) => ['title', 'note'].includes(k)),
          'Choose an existing scene and edit its heading or note.',
        )
        Object.assign(sc, fields)
        break
      case 'sceneAdd':
        ensure(act.scene?.shots?.length, 'Include an opening shot for the scene.')
        copy.scenes.push(structuredClone(act.scene))
        break
      case 'sceneDelete':
        ensure(sc && copy.scenes.length > 1, 'Keep at least one scene.')
        copy.scenes.splice(copy.scenes.indexOf(sc), 1)
        copy.references = copy.references.filter((a) => !sc.shots.some((q) => q.id === a.shot))
        break
      case 'insert':
        place(structuredClone(act.shot))
        break
      case 'references':
        copy.references = structuredClone(act.items)
        break
      default:
        ensure(p, 'Choose a shot in the current board.')
        if (op === 'lock' || op === 'approve') {
          ensure(batch.length === 1 && typeof act.value === 'boolean', 'Change one decision at a time.')
          p[op === 'lock' ? 'locked' : 'approved'] = act.value
          break
        }
        ensure(!p.locked, 'This shot is locked. Unlock it first.')
        if (op === 'delete' || op === 'move') {
          if (op === 'move' && id === act.before) break
          scene.shots.splice(scene.shots.indexOf(p), 1)
          if (op === 'move') place(p)
          else copy.references = copy.references.filter((a) => a.shot !== id)
          ensure(scene.shots.length, 'Keep a shot in this scene or remove the scene together.')
          break
        }
        if (op === 'trim') {
          const qs = copy.scenes.flatMap((v) => v.shots),
            next = qs[qs.indexOf(p) + 1]
          ensure(next && Number.isInteger(act.delta), 'Trim a boundary in whole frames.')
          p.frames += act.delta
          next.frames -= act.delta
          break
        }
        ensure(
          op === 'patch' && fields && Object.keys(fields).every((k) => patchFields.has(k)),
          'Unsupported shot edit.',
        )
        if ('duration' in fields) delete p.frames
        if ('cue' in fields) delete p.cueFrames
        Object.assign(p, fields)
    }
  }
  const next = readFilm(copy)
  const lookup = new Map(score(next).map((p) => [p.id, p]))
  const original = score(film)
  if (batch.length === 1 && ['lock', 'approve'].includes(batch[0].op)) return next
  for (const before of original) {
    const after = lookup.get(before.id)
    if (!after || identity(before, film) !== identity(after, next)) {
      ensure(
        !before.locked,
        'Shot ' + before.num + ' is locked. Unlock it before changing its content or timing.',
      )
      if (after) next.scenes[after.sceneIndex].shots[after.slot].approved = false
    }
  }
  return next
}
