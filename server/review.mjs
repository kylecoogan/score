import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { ensure, cleanText, makeId, score, seconds } from '../core/film.mjs'
import { focusBoard } from './easy.mjs'
import { digest } from './library.mjs'

// The browser can add and submit marks. Only a matching host thread can read
// the agent inbox or write an answer. A human-started board needs a link code.
export function issue(lib, id) {
  return lib.atomic(() => {
    ensure(!lib.lookup(id).owner, 'This board is already linked.')
    const code = randomBytes(7).toString('hex').toUpperCase()
    lib.exec(
      'INSERT OR REPLACE INTO prefs VALUES (?,?)',
      'link-' + digest(code),
      JSON.stringify({ id, until: Date.now() + 600000 }),
    )
    return { code }
  })
}
export function link(lib, code, actor) {
  return lib.atomic(() => {
    ensure(actor, 'Run the link command from the conversation that should receive feedback.')
    const token = 'link-' + digest(String(code).trim().toUpperCase())
    const found = lib.one('SELECT body FROM prefs WHERE id=?', token)
    ensure(found, 'Use a fresh link code from Score.')
    const { id, until } = JSON.parse(found.body)
    ensure(until > Date.now() && !lib.lookup(id).owner, 'This code expired or was already used.')
    lib.exec('UPDATE projects SET owner=? WHERE id=?', actor, id)
    lib.exec('DELETE FROM prefs WHERE id=?', token)
    focusBoard(lib, id, actor)
    return { id, linked: true, next: 'Use inbox to see questions or wait 120 to listen.' }
  })
}
export function comment(lib, m) {
  return lib.atomic(() => {
    const { id, revision, target, send, marked, text, parent } = m
    const { film } = lib.matching(id, revision),
      path = score(film)
    const q = path.find((p) => p.id === target?.shot)
    ensure(q || target?.shot === 'board', 'Choose a shot on this board.')
    ensure(['arrow', 'draw', 'point'].includes(target.kind), 'Choose an annotation type.')
    ensure(
      Array.isArray(target.points) &&
        target.points.length > 0 &&
        target.points.length <= 500 &&
        target.points.every(
          (pt) =>
            Array.isArray(pt) && pt.length === 2 && pt.every((n) => Number.isFinite(n) && n >= 0 && n <= 1),
        ),
      'Point inside the current frame.',
    )
    ensure(
      !parent || lib.records(id, 'note').some((n) => n.id === parent),
      'That note belongs to another project.',
    )
    const description = cleanText(text, 4000, true)
    const refs = [...new Set([...description.matchAll(/@(\d+)\b/g)].map((m) => path[Number(m[1]) - 1]?.id))]
    ensure(!refs.includes(undefined), 'Reference an existing shot number with @.')
    let snapshot = ''
    if (marked) {
      ensure(
        typeof marked === 'string' &&
          marked.startsWith('data:image/jpeg;base64,') &&
          marked.length < 2500000,
        'Use a small JPEG preview.',
      )
      snapshot = lib.putFile(Buffer.from(marked.split(',')[1], 'base64'), 'image/jpeg')
    }
    const note = {
      id: makeId('note'),
      created: Date.now(),
      revision,
      text: description,
      parent: parent || '',
      references: refs,
      marked: snapshot,
      target: {
        shot: target.shot,
        kind: target.kind,
        points: target.points,
        field: cleanText(target.field, 90),
        title: cleanText(target.title, 240),
        excerpt: cleanText(target.excerpt, 3100),
        frame: Number.isFinite(target.frame) ? Math.round(target.frame) : q?.start || 0,
        source: q?.art || '',
        comparison: target.comparison ? cleanText(JSON.stringify(target.comparison), 10000) : '',
      },
    }
    lib.store(id, 'note', note)
    if (send) dispatch(lib, id, [note.id])
    return note
  })
}
function dispatch(lib, id, ids) {
  const row = lib.lookup(id)
  ensure(row.owner, 'Save the note locally or link this board to the current chat first.')
  const notes = lib.records(id, 'note'),
    sent = new Set(lib.records(id, 'request').flatMap((batch) => batch.ids))
  const available = new Set(notes.filter((q) => !q.closed && !sent.has(q.id)).map((q) => q.id))
  ensure(
    Array.isArray(ids) &&
      ids.length &&
      new Set(ids).size === ids.length &&
      ids.every((key) => available.has(key)),
    'Some notes were already submitted or resolved. Refresh your notes.',
  )
  return lib.store(id, 'request', { id: makeId('request'), created: Date.now(), ids })
}
export const sendNotes = (lib, msg) => lib.atomic(() => dispatch(lib, msg.id, msg.ids))
export function resolveNote(lib, { id, note, closed }) {
  return lib.atomic(() => {
    const q = lib.records(id, 'note').find((v) => v.id === note)
    ensure(q && typeof closed === 'boolean', 'Choose a local note.')
    lib.exec(
      'UPDATE records SET body=? WHERE project=? AND id=?',
      JSON.stringify({ ...q, closed }),
      id,
      note,
    )
  })
}
export function inbox(lib, id, actor, { read = true, all = false } = {}) {
  const row = lib.own(id, actor)
  const notes = lib.records(id, 'note'),
    sent = lib.records(id, 'request').flatMap((batch) => batch.ids)
  const answers = lib.records(id, 'answer'),
    seen = new Set(lib.records(id, 'read').map((x) => x.note))
  const items = []
  for (const key of sent) {
    const note = notes.find((n) => n.id === key)
    if (!note || (!all && (note.closed || answers.some((a) => a.note === note.id)))) continue
    const { film } = lib.snapshot(id, note.revision),
      path = score(film)
    const subject = path.find((q) => q.id === note.target.shot)
    const reference = (q) => ({
      id: q.id,
      number: q.num,
      title: q.title,
      from: seconds(q.start, film),
      to: seconds(q.end, film),
      voice: q.voice,
      picture: q.picture,
      sound: q.sound,
      cueSeconds: seconds(q.cueAt, film),
      locked: q.locked,
      source: q.art ? lib.getFile(q.art) : null,
    })
    items.push({
      number: notes.indexOf(note) + 1,
      note: note.id,
      text: note.text,
      replyTo: notes.find((p) => p.id === note.parent)?.text,
      revision: note.revision,
      earlierVersion: note.revision !== row.rev,
      target: {
        ...note.target,
        comparison: note.target.comparison ? JSON.parse(note.target.comparison) : undefined,
      },
      time: seconds(note.target.frame, film),
      shot: subject ? reference(subject) : null,
      markedImage: note.marked ? lib.getFile(note.marked) : null,
      references: path.filter((q) => note.references.includes(q.id)).map(reference),
      ...(all ? { answers: answers.filter((a) => a.note === note.id) } : {}),
    })
    if (read && !seen.has(note.id))
      lib.store(id, 'read', { id: makeId('read'), note: note.id, created: Date.now() })
  }
  const recent = lib.rows(
    'SELECT rev AS revision,label FROM history WHERE project=? AND rev<=? ORDER BY rev DESC LIMIT 5',
    id,
    row.rev,
  )
  return {
    id,
    title: row.title,
    revision: row.rev,
    recent,
    items,
    next: items.length
      ? 'Inspect markedImage where present. Use answer NUMBER "reply" and optionally try SHOT --voice "alternate".'
      : 'No unanswered questions. Use wait 120 to listen.',
  }
}
export function answer(lib, id, actor, n, value) {
  return lib.atomic(() => {
    lib.own(id, actor)
    const notes = lib.records(id, 'note'),
      note = notes[+n - 1] || notes.find((q) => q.id === n)
    ensure(
      note && lib.records(id, 'request').some((batch) => batch.ids.includes(note.id)),
      'Reply only to a submitted note in this project.',
    )
    const text = cleanText(value, 8000, true)
    const same = lib.records(id, 'answer').find((x) => x.note === note.id && x.text === text)
    return (
      same ||
      lib.store(id, 'answer', {
        id: makeId('answer'),
        number: notes.indexOf(note) + 1,
        note: note.id,
        text,
        created: Date.now(),
      })
    )
  })
}
export async function waitForNotes(lib, id, actor, n = 120) {
  const initial = lib.own(id, actor).rev
  const session = randomUUID(),
    until = Date.now() + Math.max(1, Math.min(3600, Number(n) || 120)) * 1000
  const renew = () =>
    lib.exec('INSERT OR REPLACE INTO listeners VALUES(?,?,?)', id, session, Date.now() + 5500)
  const release = () => lib.exec('DELETE FROM listeners WHERE project=? AND session=?', id, session)
  renew()
  try {
    while (Date.now() < until) {
      if (lib.one('SELECT session FROM listeners WHERE project=?', id)?.session !== session) break
      renew()
      const pending = inbox(lib, id, actor, { read: false })
      if (pending.revision !== initial) return { ...inbox(lib, id, actor), changedSince: initial }
      if (pending.items.length) return inbox(lib, id, actor)
      await delay(950)
    }
    return inbox(lib, id, actor, { read: false })
  } finally {
    release()
  }
}
