import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

export const full = {
  title: 'The last train',
  premise: 'What if saving one minute was enough?',
  fps: 24,
  scenes: [
    {
      title: 'Almost',
      id: 'one',
      shots: [
        { id: 'q1', title: 'See it leave', duration: 2, voice: 'Running late?' },
        { id: 'q2', title: 'Check the time', duration: 3 },
      ],
    },
    {
      title: 'Make it',
      id: 'two',
      shots: [{ id: 'q3', title: 'Arrive', duration: 3.375, sound: 'The doors close' }],
    },
  ],
}
export const sandbox = () => mkdtempSync(path.join(tmpdir(), 'Score test '))
export function run(dir, args, input, thread = 'owner', pass = true) {
  const res = spawnSync(process.execPath, ['score.mjs', ...args], {
    encoding: 'utf8',
    input: input ? JSON.stringify(input) : '',
    env: { ...process.env, SCORE_DATA: dir, CODEX_THREAD_ID: thread },
  })
  if (!pass) {
    assert.notEqual(res.status, 0)
    return res.stderr
  }
  assert.equal(res.status, 0, 'The shipped CLI should support ' + args[0] + ': ' + res.stderr)
  return JSON.parse(res.stdout)
}
test('a film opened in another process has the same content and permits proposals only in its owning chat', () => {
  const dir = sandbox()
  const { id } = run(dir, ['new', '-'], full)
  const view = run(dir, ['inspect', id])
  assert.equal(view.film.title, full.title)
  assert.equal(view.film.scenes[1].shots[0].frames, 81)
  assert.equal(view.revision, 1)
  assert.match(run(dir, ['inspect', id], null, 'foreign', false), /another chat/i)
  assert.match(run(dir, ['new', '-'], { ...full, scenes: [] }, 'owner', false), /scene/i)
  assert.equal(run(dir, ['list']).length, 1)
  assert.equal(run(dir, ['list'], null, 'foreign').length, 0)
  const offer = {
    title: 'Cut sooner',
    question: 'Can you see the time?',
    why: 'Let the clock land early.',
    focus: 'q2',
    revision: 1,
    changes: { q2: { voice: 'Too late?' } },
    lengths: [1.5, 3.5, 3.375],
  }
  const bad = run(dir, ['offer', id], { ...offer, changes: { q2: { id: 'other' } } }, 'owner', false)
  assert.match(bad, /change|field/i)
  assert.match(run(dir, ['offer', id], offer, 'foreign', false), /another chat/i)
  const proposed = run(dir, ['offer', id], offer)
  assert.equal(proposed.title, 'Cut sooner')
  assert.equal(run(dir, ['inspect', id]).film.scenes[0].shots[1].voice, '')
  const out = path.join(dir, 'saved.score.json')
  run(dir, ['export', id, out])
  const archive = JSON.parse(readFileSync(out))
  assert.equal(archive.film.scenes.length, 2)
  assert.equal(archive.film.title, full.title)
  assert(!archive.owner && !archive.threads && !archive.notes)
  assert.match(run(dir, ['export', id, out], null, 'owner', false), /exist/i)
  const imported = run(sandbox(), ['new', out])
  assert.notEqual(imported.id, id)
})
test('one input, implicit current board, simple file paths and numbered suggestions', () => {
  const dir = sandbox(),
    fn = path.join(dir, 'Three shots.txt')
  writeFileSync(fn, '# Opening\nFlight | The last train.\nLook up.\n# Act two\nRun!')
  const init = run(dir, ['board', fn, '--no-open'])
  assert.equal(init.title, 'Three shots')
  assert.equal(init.shots, 3)
  assert.equal(init.seconds, 9)
  assert.match(init.next, /inbox/)
  assert.equal(run(dir, ['inspect']).id, init.id)
  const proposed = run(dir, ['try', '2', '--voice', 'Look again!'])
  assert.equal(proposed.focus, run(dir, ['inspect']).film.scenes[0].shots[1].id)
  assert.equal(proposed.revision, 1)
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='
  writeFileSync(path.join(dir, 'camera.png'), Buffer.from(png, 'base64'))
  const shotList = path.join(dir, 'cut.json')
  const another = {
    title: 'Two images',
    shots: [{ title: 'First', image: 'camera.png', seconds: 1.25 }, 'A moment later.'],
  }
  writeFileSync(shotList, JSON.stringify(another))
  const quick = run(dir, ['board', shotList, '--no-open'])
  assert.equal(quick.shots, 2)
  const view = run(dir, ['inspect'])
  assert.equal(view.id, quick.id)
  assert.equal(view.film.scenes[0].shots[0].frames, 30)
  assert.equal(Object.keys(view.media).length, 1)
  assert.equal(run(dir, ['inspect', init.id]).id, init.id)
  assert.equal(run(dir, ['inspect'], null, 'foreign', false).includes('chat'), true)
  assert.match(run(dir, ['try', '55', '--voice', 'What?'], null, 'owner', false), /shot/i)
})
test('one plain brief can carry multiple experiments and an original static SVG, with no hidden duplicate on failure', () => {
  const dir = sandbox(),
    base = path.join(dir, 'Try this'),
    svgName = base + '.svg',
    file = base + '.json'
  writeFileSync(
    svgName,
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect x="10" width="200" height="50" fill="#f90"/><path d="M0 0L20 40"/></svg>',
  )
  const data = {
    title: 'A visual test',
    shots: [{ id: 'custom', title: 'First', image: 'Try this.svg' }, { title: 'Next' }],
    takes: [
      { title: 'Push closer', shot: 1, crop: 1.2, why: 'Is the label easier to read?' },
      { title: 'Say less', shot: 2, voice: 'Now.', why: 'Trust the frame.' },
    ],
  }
  writeFileSync(file, JSON.stringify(data))
  const row = run(dir, ['board', file, '--no-open'])
  assert.equal(row.takes, 2)
  const now = run(dir, ['inspect'])
  assert.equal(now.takes[1].title, 'Say less')
  assert.equal(now.film.scenes[0].shots[1].id, 'shot-2')
  assert.equal(now.film.scenes[0].shots[0].crop, 1)
  assert.match(now.film.scenes[0].shots[0].art, /\.svg$/)
  writeFileSync(file, JSON.stringify({ ...data, takes: [{ shot: 88, crop: 1.2 }] }))
  assert.match(run(dir, ['board', file, '--no-open'], null, 'owner', false), /shot/i)
  assert.equal(run(dir, ['list']).length, 1)
  writeFileSync(svgName, '<svg xmlns="http://www.w3.org/2000/svg"><script>dummy</script></svg>')
  assert.match(run(dir, ['board', file, '--no-open'], null, 'owner', false), /static|svg/i)
})
test('the user launcher serves a fresh board once, reuses the same app, and stops its own process', async () => {
  const dir = sandbox()
  const first = run(dir, ['launch', '--no-browser'])
  assert.match(first.url, /^http:\/\/127\.0\.0\.1:\d+\/$/)
  try {
    const second = run(dir, ['board', '-'], { title: 'Another project', shots: ['A single line'] })
    assert.equal(second.url, first.url + '#' + second.id)
    const res = await fetch(first.url)
    assert(res.ok && /Score/.test(await res.text()))
    const foreign = await fetch(first.url + 'api', {
      method: 'POST',
      headers: { origin: 'https://unrelated.invalid' },
      body: '{}',
    })
    assert.equal(foreign.status, 403)
    const missing = await fetch(first.url + 'api', {
      method: 'POST',
      headers: { origin: first.url.slice(0, -1) },
      body: '{}',
    })
    assert.equal(missing.status, 403)
  } finally {
    assert.equal(run(dir, ['stop']).stopped, true)
  }
})
