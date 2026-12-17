import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, existsSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { openLibrary, ownerOf } from '../server/library.mjs'
import { browserAction } from '../server/http.mjs'
import { link, inbox, answer, issue } from '../server/review.mjs'
import { quick, inspect } from '../server/easy.mjs'

function temporary() {
  return mkdtempSync(path.join(tmpdir(), 'Score exchange '))
}
function open(root = temporary()) {
  return openLibrary(root)
}
const actor = ownerOf('synthetic-chat')
const other = ownerOf('other-chat')
const demo = () => JSON.parse(readFileSync(new URL('../examples/Dawn-Chorus.score.json', import.meta.url)))
const run = (db, id, action, fields = {}) => browserAction(db, { action, id, ...fields })

test('A direct board links only once. Unsent notes stay private and answers survive reopening.', () => {
  const root = temporary()
  let lib = open(root)
  try {
    const { id } = lib.create(demo())
    const { code } = issue(lib, id)
    assert.throws(() => link(lib, code, ''), /conversation/i)
    link(lib, code, actor)
    assert.throws(() => link(lib, code, other), /code/i)
    assert.throws(() => inbox(lib, id, other), /another chat/i)
    const target = {
      shot: 'shot-2',
      field: 'voice',
      excerpt: 'A heron.',
      kind: 'point',
      points: [[0.43, 0.17]],
      frame: 60,
    }
    const { notes } = run(lib, id, 'note', { revision: 1, target, text: 'Shorten this before @04' })
    const note = notes[0].id
    assert.equal(inbox(lib, id, actor).items.length, 0)
    assert.throws(() => answer(lib, id, actor, 1, 'No.'), /submitted/i)
    run(lib, id, 'send', { ids: [note] })
    assert.throws(() => run(lib, id, 'send', { ids: [note] }), /already/i)
    const [item] = inbox(lib, id, actor).items
    assert.equal(item.references[0].number, 4)
    assert.equal(item.time, 2.5)
    assert.throws(() => answer(lib, id, other, 1, 'No.'), /another chat/i)
    const reply = answer(lib, id, actor, 1, 'Try B.')
    assert.equal(answer(lib, id, actor, 1, 'Try B.').id, reply.id)
    const take = quick(lib, id, actor, [
      '2',
      '--seconds',
      '2',
      '--purpose',
      'Read the silhouette.',
      '--revision',
      '1',
    ])
    run(lib, id, 'adopt', { take: take.id, revision: 1 })
    lib.close()
    lib = open(root)
    const cut = inspect(lib, actor, 'shot-2')
    assert.equal(cut.shot.frames, 48)
    assert.equal(cut.shot.beat, 'Read the silhouette.')
    assert(existsSync(cut.pictureFile))
    assert.equal(cut.revision, 2)
    const after = inbox(lib, id, actor, { all: true })
    assert.equal(after.items[0].answers[0].text, 'Try B.')
    assert(after.items[0].earlierVersion)
    assert.equal(after.items[0].shot.to, 5)
    assert.equal(after.recent[0].label, 'Kept ' + take.title)
    assert.equal(inbox(lib, id, actor).items.length, 0)
  } finally {
    lib.close()
  }
})
test('A stale or incomplete proposal leaves the saved version intact', () => {
  const lib = open()
  try {
    const { id } = lib.create(demo(), actor)
    const alt = quick(lib, id, actor, ['1', '--voice', 'Look up.'])
    run(lib, id, 'edit', {
      revision: 1,
      changes: { op: 'patch', id: 'shot-1', fields: { voice: 'Watch.' } },
    })
    assert.throws(
      () => run(lib, id, 'edit', { revision: 1, changes: { op: 'delete', id: 'shot-1' } }),
      /newer revision/i,
    )
    assert.throws(() => run(lib, id, 'adopt', { take: alt.id, revision: 2 }), /fresh take/i)
    assert.throws(
      () => quick(lib, id, actor, ['1', '--voice', 'Go.', '--revision', '1']),
      /newer revision/i,
    )
    const proposal = quick(lib, id, actor, ['1', '--voice', 'Go.', '--revision', '2'])
    const first = lib.snapshot(id).film.scenes[0].shots[0]
    const media = lib.getFile(first.art)
    renameSync(media, media + '.unavailable')
    assert.throws(() => run(lib, id, 'adopt', { take: proposal.id, revision: 2 }), /missing project media/i)
    assert.equal(lib.snapshot(id).revision, 2)
    assert.equal(lib.snapshot(id).film.scenes[0].shots[0].voice, 'Watch.')
  } finally {
    lib.close()
  }
})
test('An offline export opens in a clean library with the same media and no notes or owner', () => {
  const a = open(),
    b = open()
  try {
    const { id } = a.create(demo(), actor)
    run(a, id, 'note', {
      revision: 1,
      text: 'Keep this private.',
      target: { shot: 'board', field: 'canvas', kind: 'point', points: [[0.5, 0.1]] },
    })
    const copy = JSON.parse(JSON.stringify(a.bundle(id)))
    const target = b.create(copy)
    assert.deepEqual(b.snapshot(target.id).film, a.snapshot(id).film)
    assert.equal(b.lookup(target.id).owner, '')
    assert.equal(b.records(target.id, 'note').length, 0)
    assert(Object.keys(copy.assets).length >= 6)
    for (const key of Object.keys(copy.assets))
      assert.deepEqual(readFileSync(b.getFile(key)), readFileSync(a.getFile(key)))
    const key = Object.keys(copy.assets)[0]
    copy.assets[key] = copy.assets[Object.keys(copy.assets)[1]]
    assert.throws(() => b.create(copy), /media content/i)
    assert.equal(b.list().length, 1)
  } finally {
    a.close()
    b.close()
  }
})
