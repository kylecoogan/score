import { ensure, cleanText, revise, score, patchFields, toFrames, makeId } from './film.mjs'

export function experiment(film, requested) {
  const { focus, title, question, why, changes = {}, lengths, revision } = requested
  const path = score(film)
  ensure(
    path.some((q) => q.id === focus),
    'Focus the experiment on a shot in this version.',
  )
  ensure(
    changes && typeof changes === 'object' && !Array.isArray(changes),
    'Send one change set by shot ID.',
  )
  const edits = structuredClone(changes)
  const ids = new Set(path.map((q) => q.id))
  if (lengths != null) {
    ensure(
      Array.isArray(lengths) && lengths.length === path.length,
      'Specify every shot length in seconds.',
    )
    const frames = lengths.map((v) => toFrames(v, film.fps))
    ensure(
      frames.reduce((s, n) => s + n, 0) === path.at(-1).end,
      'Keep the full runtime fixed or use a single duration change.',
    )
    path.forEach((q, i) => {
      if (q.frames !== frames[i]) (edits[q.id] ??= {}).frames = frames[i]
    })
  }
  const actions = Object.entries(edits).map(([id, fields]) => {
    ensure(
      ids.has(id) &&
        fields &&
        Object.keys(fields).length &&
        Object.keys(fields).every((k) => patchFields.has(k)),
      'Unsupported change. Check every shot ID and field.',
    )
    return { op: 'patch', id, fields }
  })
  ensure(actions.length, 'The experiment needs a concrete change.')
  const revised = revise(film, actions)
  ensure(JSON.stringify(revised) !== JSON.stringify(film), 'The proposed take already matches this cut.')
  return {
    id: makeId('take'),
    title: cleanText(title, 80, true),
    question: cleanText(question, 240, true),
    why: cleanText(why, 600, true),
    focus,
    actions,
    revision,
  }
}
export function applyExperiment(film, version, take) {
  ensure(take.revision === version, 'The cut changed after this proposal. Ask for a fresh take.')
  return revise(film, take.actions)
}
