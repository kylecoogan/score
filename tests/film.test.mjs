import test from 'node:test'
import assert from 'node:assert/strict'
import { readFilm, score, seconds, revise, asProject } from '../core/film.mjs'
export const brief = {
  title: 'The last train',
  premise: 'Can the last commuter still make the connection?',
  fps: 24,
  scenes: [
    {
      id: 'station',
      title: 'The delay',
      note: 'Do not show the clock until the train leaves.',
      shots: [
        {
          id: 'platform',
          title: 'Empty platform',
          duration: 1.5,
          role: 'Hook',
          feel: 'Calm',
          picture: 'A train pulls away.',
          voice: 'Wait!',
        },
        { id: 'clock', title: 'Late', duration: 1.25, energy: 90, beat: 'Our train is gone.' },
        { id: 'message', title: 'A message', duration: 3, voice: 'Try the other platform.' },
      ],
    },
    {
      id: 'solution',
      title: 'The shortcut',
      shots: [
        {
          id: 'finish',
          title: 'Still here',
          duration: 2.5,
          role: 'Relief',
          sound: 'Doors open',
          cue: -0.25,
        },
      ],
    },
  ],
}
test('the package can read a different cut, with uneven scenes and frame boundaries', () => {
  const film = readFilm(brief)
  assert.equal(
    film.title,
    brief.title,
    'Read the supplied project, without substituting the six-panel demo',
  )
  const view = score(film)
  assert.equal(view.length, 4)
  assert.deepEqual(
    view.map((q) => q.start),
    [0, 36, 66, 138],
  )
  assert.equal(view[3].cueAt, 132)
  assert.equal(seconds(view.at(-1).end, film), 8.25)
  assert.deepEqual(readFilm(JSON.parse(JSON.stringify(asProject(film)))), film)
  const pic = revise(film, { op: 'patch', id: 'message', fields: { duration: 1.12 } })
  assert.equal(score(pic)[2].frames, 27)
  assert.equal(score(film)[2].frames, 72)
})
test('reader rejects conflicting identities, missing shots, invalid durations and paths outside the local asset store', () => {
  const broken = structuredClone(brief)
  broken.scenes[0].shots[0].id = 'clock'
  assert.throws(() => readFilm(broken), /duplicate/i)
  assert.throws(() => readFilm({ ...brief, scenes: [] }), /scene/i)
  for (const fields of [
    { duration: 0 },
    { duration: -9 },
    { art: '../../system.ini' },
    { art: 'https://example.org/img.png' },
    { crop: 25 },
  ]) {
    const a = structuredClone(brief)
    Object.assign(a.scenes[0].shots[0], fields)
    assert.throws(() => readFilm(a), /frame|duration|asset|crop|image/i)
  }
})
test('shot position can change independently of identity, timing and sign-off', () => {
  const film = readFilm(brief)
  const accepted = revise(film, { op: 'approve', id: 'clock', value: true })
  const first = score(accepted)[1]
  assert(first.approved)
  const moved = revise(accepted, { op: 'move', id: first.id, scene: 'solution', before: 'finish' })
  assert.deepEqual(
    score(moved).map((s) => s.id),
    ['platform', 'message', 'clock', 'finish'],
  )
  assert(!score(moved)[2].approved)
  const locked = revise(moved, { op: 'lock', id: 'clock', value: true })
  assert.throws(() => revise(locked, { op: 'delete', id: 'clock' }), /locked/i)
  assert.throws(() => revise(locked, { op: 'patch', id: 'platform', fields: { duration: 1 } }), /locked/i)
  assert.equal(
    score(revise(locked, { op: 'patch', id: 'platform', fields: { voice: 'The doors!' } }))[2].locked,
    true,
  )
  const pair = revise(moved, { op: 'trim', id: 'platform', delta: 6 })
  assert.equal(score(pair).at(-1).end, 198)
  assert.equal(score(pair)[0].frames, 42)
  const revised = revise(pair, [
    { op: 'scene', id: 'solution', fields: { title: 'Way out' } },
    { op: 'insert', scene: 'solution', shot: { id: 'bonus', title: 'Exit', duration: 1 } },
  ])
  assert.equal(revised.scenes.at(-1).title, 'Way out')
  assert.equal(score(revised).length, 5)
  assert.equal(score(revise(revised, { op: 'delete', id: 'bonus' })).length, 4)
  const plus = revise(film, {
    op: 'sceneAdd',
    scene: { id: 'post', title: 'Afterwards', shots: [{ title: 'Postscript' }] },
  })
  assert.equal(plus.scenes.length, 3)
  assert.equal(revise(plus, { op: 'sceneDelete', id: 'post' }).scenes.length, 2)
  assert.throws(() => revise(film, { op: 'patch', id: 'message', fields: { frames: 0 } }), /frame/i)
})
