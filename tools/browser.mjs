import { createRequire } from 'node:module'
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const tmp = mkdtempSync(path.join(tmpdir(), 'Real Score '))
const env = { ...process.env, SCORE_DATA: tmp, CODEX_THREAD_ID: 'local-owner-' + crypto.randomUUID() }
const cli = (cmd, payload, e = env) => {
  const result = spawnSync(process.execPath, ['score.mjs', ...cmd], {
    env: e,
    input: payload ? JSON.stringify(payload) : '',
    encoding: 'utf8',
  })
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}
mkdirSync('checks', { recursive: true })
const worker = spawn(process.execPath, ['score.mjs', 'serve', '--port', '0'], {
  env,
  windowsHide: true,
  stdio: ['pipe', 'pipe', 'pipe'],
})
let url,
  errors = [],
  log = '',
  b,
  p,
  code
worker.stderr.on('data', (chunk) => {
  log += chunk
})
const start = new Promise((resolve) => {
  worker.stdout.on('data', (chunk) => {
    const m = String(chunk).match(/http:\/\/127\.0\.0\.1:\d+\//)
    if (m) resolve(m[0])
  })
  worker.on('close', () => resolve(null))
})
async function main() {
  url = await start
  assert(url, 'Start a loopback Score project server. ' + log.slice(-300))
  b = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : existsSync(chromium.executablePath())
        ? { executablePath: chromium.executablePath() }
        : { channel: 'chrome' }),
    args: ['--mute-audio'],
  })
  const ctx = await b.newContext({
    viewport: { width: 1360, height: 840 },
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  p = await ctx.newPage()
  p.setDefaultTimeout(4500)
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('request', (r) => {
    if (!r.url().startsWith(url) && !r.url().startsWith('blob:') && !r.url().startsWith('data:'))
      errors.push('Offsite request')
  })
  const L = (s) => p.locator(s),
    button = (name, base = p) => base.getByRole('button', { name, exact: true }).first(),
    click = async (name, base = p) => button(name, base).click(),
    fill = (name, s) => p.getByLabel(name, { exact: true }).first().fill(s)
  const wait = (ms = 120) => p.waitForTimeout(ms),
    ready = () => p.waitForFunction(() => document.querySelector('[data-saving="no"]'))
  const shot = async (name) => {
    await p.evaluate(() => document.fonts.ready)
    await wait(170)
    await p.screenshot({ path: 'checks/' + name + '.png' })
  }

  await p.goto(url)
  await button('New storyboard').waitFor()
  await shot('library')
  await click('New storyboard')
  await fill('Storyboard title', 'A different day')
  await fill(
    'Script or outline',
    '# Morning\nA hand finds the switch.\nThe sidewalk comes to life.\n\n# Noon\nOne last turn.',
  )
  await click('Create storyboard')
  await L('[data-shot]').first().waitFor()
  assert.equal(await L('[data-shot]').count(), 3, 'Each line is a shot, headings start scenes')
  await shot('script')
  assert.equal(await L('[data-scene]').count(), 2)
  await click('Edit Script 01')
  await fill('Script 01', 'The wake-up call.')
  await p.keyboard.press('Enter')
  await ready()
  await p.reload()
  await button('Edit Script 01').waitFor()
  assert((await L('.scoreBoard').first().innerText()).includes('The wake-up call.'))
  await click('Add shot')
  await p.waitForFunction(() => document.querySelectorAll('[data-shot]').length === 4)
  await click('Add scene')
  await p.waitForFunction(() => document.querySelectorAll('[data-scene]').length === 3)
  await click('Undo')
  await p.waitForFunction(() => document.querySelectorAll('[data-scene]').length === 2)
  await click('Redo')
  await p.waitForFunction(() => document.querySelectorAll('[data-scene]').length === 3)
  console.log(
    'PASS direct script, three shots, two scenes, edit survives reload, adding a shot, a scene, undo and redo',
  )

  await p.goto(url)
  await button('Open example').waitFor()
  await click('Open example')
  await p.waitForFunction(() => document.querySelectorAll('[data-shot]').length === 6)
  await ready()
  await shot('example')
  await click('Play animatic')
  await click('Pause', L('dialog'))
  await click('Jump to shot 01 · First light', L('dialog'))
  await p.waitForFunction(() =>
    [...document.querySelectorAll('dialog img')].every((image) => image.complete && image.naturalWidth > 0),
  )
  await shot('play-cut')
  await click('Close dialog')
  assert.equal(await L('.referenceShelf figure').count(), 3)
  const shotId = () => p.url().split('#')[1]
  const testBoard = shotId()
  await click('Edit shot 02')
  assert(await L('dialog').isVisible())
  await click('Camera arrow')
  const frame = L('dialog .frameEdit'),
    box = await frame.boundingBox()
  await p.mouse.move(box.x + box.width * 0.14, box.y + box.height * 0.8)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * 0.64, box.y + box.height * 0.65, { steps: 8 })
  await p.mouse.up()
  await click('Save shot')
  await L('dialog').waitFor({ state: 'hidden' })
  await ready()
  assert.equal(await L('[data-shot="shot-2"] svg.ink').count(), 3)
  await click('Edit shot 02')
  await click('Lock')
  await button('Unlock').waitFor()
  await click('Close dialog')
  assert.equal(await L('[aria-label="Cut after 01"]').count(), 0)
  await click('Edit shot 02')
  await click('Unlock')
  await button('Lock').waitFor()
  await click('Close dialog')
  const split = L('[aria-label="Cut after 01"]')
  await split.press('ArrowRight')
  await ready()
  assert.equal(await split.getAttribute('aria-valuenow'), '62')
  await click('Undo')
  await p.waitForFunction(() => document.querySelector('[aria-label="Cut after 01"]').ariaValueNow === '60')
  const playFrom = Number(await p.getByLabel('Scrub timeline', { exact: true }).inputValue())
  await click('Play animatic')
  await p.waitForFunction(
    (from) => Number(document.querySelector('.animatic input[type=range]')?.value) > from,
    playFrom,
  )
  await wait(260)
  await shot('animatic')
  await click('Close dialog')
  const before = await L('.artBox img').nth(2).getAttribute('src')
  const png = await L('.artBox').first().screenshot()
  await L('input[aria-label="Attach frame 03"]').setInputFiles({
    name: 'test.png',
    mimeType: 'image/png',
    buffer: png,
  })
  await p.waitForFunction(
    (before) => document.querySelectorAll('.artBox img')[2].getAttribute('src') !== before,
    before,
  )
  await ready()
  await p.reload()
  await L('.artBox img').first().waitFor()
  assert.notEqual(await L('.artBox img').nth(2).getAttribute('src'), before)
  await click('Project tools')
  await click('Version history')
  await L('dialog').waitFor()
  await click('Close dialog')
  console.log(
    'PASS motion arrows, image import, reload, locking and trimming, visual references, history and animatic',
  )

  const usrBoard = p.url().split('#').at(-1)
  await click('Link to chat')
  await button('Copy request').waitFor()
  await p.waitForFunction(() => document.querySelector('[data-code]')?.dataset.code?.length)
  const linkRequest = await L('[data-code]').innerText()
  const command = linkRequest.match(/node score\.mjs link ([0-9A-F]{14})\b/)
  assert(
    command && linkRequest.includes('node score.mjs inbox'),
    'The copied request must link the board and read feedback using the public Score CLI.',
  )
  const owned = cli(['link', command[1]])
  assert.equal(owned.id, usrBoard)
  await click('Close dialog')
  await p.reload()
  await button('Ask AI').waitFor()
  const pin = async (kind, idx, text, end = false) => {
    await click(kind)
    const a = L('.artBox').nth(idx)
    await a.scrollIntoViewIfNeeded()
    const size = await a.boundingBox()
    await p.mouse.move(size.x + size.width * 0.19, size.y + size.height * 0.64)
    await p.mouse.down()
    if (end) await p.mouse.move(size.x + size.width * 0.66, size.y + size.height * 0.27, { steps: 10 })
    await p.mouse.up()
    await fill('Describe a change', text)
    await click('Save note')
    await L('.composer').waitFor({ state: 'hidden' })
  }
  await pin('Draw arrow', 1, 'Borrow the stroke from @04', true)
  await pin('Add comment', 2, 'Leave room for the beak.')
  await p.reload()
  await click('Send all (2)')
  await p.waitForFunction(() => !document.body.innerText.includes('Send all (2)'))
  const received = cli(['inbox'])
  assert.equal(received.items.length, 2)
  assert.equal(received.items[0].target.shot, 'shot-2')
  assert.equal(received.items[0].target.kind, 'arrow')
  assert.equal(received.items[0].references[0].id, 'shot-4')
  assert(existsSync(received.items[0].markedImage))
  assert.equal(cli(['inbox']).items.length, 2, 'Reading does not lose unanswered requests')
  assert.equal(cli(['answer', '1', 'Yes. Use the warm stroke.']).number, 1)
  await click('Notes and replies')
  await p.getByText('Yes. Use the warm stroke.').first().waitFor({ timeout: 6000 })
  await shot('feedback')
  await click('Close notes')
  assert.equal(cli(['inbox']).items.length, 1)
  const created = cli(['board', '--example'])
  assert.equal(created.url, url + '#' + created.id)
  await p.goto(created.url)
  await p.waitForFunction(() => document.querySelectorAll('[data-shot]').length === 6)
  assert.equal(cli(['inbox']).items.length, 0)
  console.log(
    'PASS inline pointing, linked reference, batch, marked image, receipt, reply and new isolated board from a single command',
  )

  const pending = cli([
    'try',
    '3',
    '--voice',
    'Gone in a breath.',
    '--why',
    'Would fewer words leave space for the chirp?',
  ])
  assert.equal(pending.focus, 'shot-3')
  await p.waitForFunction(() => document.querySelector('.openStudies b'), null, { timeout: 3700 })
  await click('Compare takes')
  assert.equal(await L('.takeWindow').count(), 2)
  assert((await L('.takeViewer').innerText()).includes('Gone in a breath.'))
  await click('Discard')
  assert(!(await L('.scoreBoard').innerText()).includes('Gone in a breath.'))
  await click('Compare takes')
  await click('Lead with sound', L('.takeViewer'))
  await shot('compare')
  const compareTime = await L('.bothRuler input').inputValue()
  await click('Play comparison')
  await wait(410)
  await click('Pause comparison')
  assert.notEqual(await L('.bothRuler input').inputValue(), compareTime)
  await click('Tighter crop', L('.takeViewer'))
  const crop = await L('.takePicture .mediaInner').evaluateAll((els) =>
    els.map((n) => getComputedStyle(n).transform),
  )
  assert.notEqual(crop[0], crop[1])
  const B = L('.takeWindow.sideB .takeArt'),
    bb = await B.boundingBox()
  await p.mouse.move(bb.x + bb.width * 0.27, bb.y + bb.height * 0.8)
  await p.mouse.down()
  await p.mouse.move(bb.x + bb.width * 0.64, bb.y + bb.height * 0.39, { steps: 9 })
  await p.mouse.up()
  await fill('Describe a change', 'Hold this angle')
  await click('Queue for chat')
  await L('.composer').waitFor({ state: 'hidden' })
  const held = cli(['inbox']).items[0]
  assert.equal(held.target.comparison.side, 'B')
  assert.equal(held.target.kind, 'arrow')
  assert(existsSync(held.markedImage))
  await click(pending.title, L('.takeViewer'))
  await click('Keep this take')
  await p.waitForFunction(() =>
    document.querySelector('.scoreBoard')?.textContent.includes('Gone in a breath.'),
  )
  assert.equal(cli(['inspect']).film.scenes[1].shots[0].voice, 'Gone in a breath.')
  await click('Undo')
  await p.waitForFunction(
    () => !document.querySelector('.scoreBoard')?.textContent.includes('Gone in a breath.'),
  )
  const three = cli(['board', '-'], {
    title: 'A short control',
    fps: 30,
    shots: [
      { title: 'Here', seconds: 1.1 },
      { title: 'In between', seconds: 4 },
      { title: 'Done', seconds: 3.2 },
    ],
  })
  await p.goto(three.url)
  await button('Compare takes').waitFor()
  await click('Compare takes')
  assert.equal(await L('.bothRuler input').getAttribute('max'), '248')
  await click('Discard')
  console.log(
    'PASS agent take, linked playback, crop, B arrow, acceptance, undo and a different 249-frame film',
  )

  await click('Lab mode')
  await click('Script first')
  assert((await L('.caption').first().innerText()).includes('Script'))
  await click('Save for future boards')
  await wait(220)
  await click('Close Lab')
  assert((await L('.caption').first().innerText()).includes('Purpose'))
  const inherited = cli(['board', '-'], { title: 'Using defaults', shots: ['Test a new film.'] })
  await p.goto(inherited.url)
  await p.waitForFunction(() => document.querySelectorAll('[data-shot]').length === 1)
  assert((await L('.caption').first().innerText()).includes('Script'))
  await click('Lab mode')
  await click('Reset constants')
  await click('Save for future boards')
  await wait(240)
  await click('Use on this board')
  await wait(250)
  assert((await L('.caption').first().innerText()).includes('Purpose'))
  console.log('PASS real defaults across boards and current board isolation')

  const app = cli(['board', '--example'])
  await p.goto(app.url)
  await p.waitForFunction(() => document.querySelectorAll('[data-shot]').length === 6)
  await p.evaluate(() => document.fonts.ready)
  for (const [width, height] of [
    [1360, 840],
    [1280, 720],
    [1110, 820],
    [1440, 900],
    [1920, 1080],
    [393, 852],
    [360, 760],
  ]) {
    await p.setViewportSize({ width, height })
    await wait(230)
    const checkSize = () =>
      p.evaluate(() => {
        const header = document.querySelector('.topBar')
        const deck = document.querySelector('.toolDock,.takeActions')
        const missing = [...document.querySelectorAll('button')].filter(
          (el) =>
            el.getClientRects().length &&
            !el.ariaLabel &&
            !el.innerText.trim() &&
            !el.title &&
            !el.querySelector('img[alt]'),
        ).length
        return {
          overflow: Math.max(
            header.scrollWidth - header.clientWidth,
            deck.scrollWidth - deck.clientWidth,
            document.documentElement.scrollWidth - innerWidth,
          ),
          missing,
          clipped: deck.getBoundingClientRect().bottom > innerHeight + 1,
        }
      })
    const normal = await checkSize()
    await shot('size-' + width)
    await click('Compare takes')
    await shot('view-' + width)
    const pair = await checkSize()
    console.log('geometry', width, normal, pair)
    assert.equal(normal.overflow, 0)
    assert(!normal.clipped && !normal.missing)
    assert.equal(pair.overflow, 0)
    assert(!pair.clipped && !pair.missing)
    await click('Discard')
  }
  await p.setViewportSize({ width: 1360, height: 840 })
  await click('Lab mode')
  await shot('lab')
  await click('Close Lab')
  await click('Add comment')
  await L('.sceneHead')
    .first()
    .click({ position: { x: 7, y: 8 } })
  await fill('Describe a change', 'Open on another scene.')
  await click('Save note')
  await L('.composer').waitFor({ state: 'hidden' })
  await click('Add comment')
  await button('Cue 03').click()
  await fill('Describe a change', 'This cue.')
  await click('Save note')
  await L('.composer').waitFor({ state: 'hidden' })
  await click('Add comment')
  await L('.margin')
    .first()
    .click({ position: { x: 9, y: 4 } })
  await fill('Describe a change', 'A direction for the whole board.')
  await click('Save note')
  await L('.composer').waitFor({ state: 'hidden' })
  await click('Send all (3)')
  await p.waitForFunction(() => !document.body.innerText.includes('Send all (3)'))
  const request = cli(['inbox'])
  assert.deepEqual(
    request.items.map((e) => e.target.field),
    ['scene', 'cue', 'canvas'],
  )
  assert.equal(request.items[1].shot.id, 'shot-3')
  assert.equal(request.items[1].time, 5.75)
  assert.equal(request.items[1].markedImage, null)
  assert.equal(request.items[1].target.excerpt, 'Short birdcall')
  assert.equal(request.items[2].shot, null)
  console.log('PASS seven responsive sizes, an image-independent cue, scene header and canvas context')

  const markedBoard = cli(['board', '--example'])
  await p.goto(markedBoard.url)
  await p.waitForFunction(() => document.querySelectorAll('[data-shot]').length === 6)
  await click('Add comment')
  const first = L('[data-shot="shot-1"]')
  await first.locator('.artBox').click()
  await fill('Describe a change', 'Keep the sunlight here.')
  await click('Save note')
  await L('.composer').waitFor({ state: 'hidden' })
  await click('Edit shot 01')
  const order = L('dialog select[name="location"]')
  const destination = await order.locator('optgroup').first().locator('option').last().getAttribute('value')
  await order.selectOption(destination)
  await click('Save shot')
  await L('dialog').waitFor({ state: 'hidden' })
  await ready()
  assert.equal(await L('[data-shot]').nth(1).getAttribute('data-shot'), 'shot-1')
  assert.equal(
    await first.locator('.pin').count(),
    1,
    'The note should move with the unaltered image when the shot is reordered.',
  )
  const originalArt = await first.locator('.artBox img').getAttribute('src')
  const repl = await L('[data-shot="shot-3"] .artBox').screenshot()
  await first
    .locator('input[type=file]')
    .setInputFiles({ name: 'change.png', mimeType: 'image/png', buffer: repl })
  await p.waitForFunction(
    (old) => document.querySelector('[data-shot="shot-1"] img').getAttribute('src') !== old,
    originalArt,
  )
  await ready()
  assert.equal(await first.locator('.pin').count(), 0, 'Old pins must never land on new art.')
  await click('Notes and replies')
  assert(await L('.entry .marked').first().isVisible())
  await click('Close notes')
  await click('Undo')
  await first.locator('.pin').waitFor()
  await click('Send all (1)')
  await p.waitForFunction(() => !document.body.innerText.includes('Send all (1)'))
  const old = cli(['inbox']).items[0]
  assert(old.earlierVersion && old.revision === 1 && old.shot.number === 1)
  assert(existsSync(old.markedImage))
  console.log(
    'PASS pin moves with an unchanged shot, stays off replaced art and returns on undo with original revision and image',
  )

  const watched = cli(['board', '-'], {
    title: 'Keep or skip',
    shots: [{ title: 'Proposal', voice: 'Let it land.' }],
    takes: [{ title: 'A shorter line', shot: 1, voice: 'Land.' }],
  })
  await p.goto(watched.url)
  await p.waitForFunction(() => document.querySelector('.openStudies b'))
  const observer = spawn(process.execPath, ['score.mjs', 'wait', '12'], {
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let reply = ''
  observer.stdout.on('data', (chunk) => {
    reply += chunk
  })
  const observed = once(observer, 'close')
  try {
    await p.getByText('Chat listening', { exact: true }).waitFor()
    await click('Compare takes')
    await click('Keep this take')
    await p.waitForFunction(() => document.querySelector('.scoreBoard')?.textContent.includes('Land.'))
    const now = cli(['inbox'])
    assert.equal(
      now.recent?.[0]?.label,
      'Kept A shorter line',
      'The agent needs to see which choice became a revision.',
    )
    const [code] = await observed
    assert.equal(code, 0)
    assert.equal(JSON.parse(reply).changedSince, 1)
    const focus = cli(['inspect', '1'])
    assert.equal(focus.shot.voice, 'Land.')
    assert.equal(focus.revision, 2)
    assert(!focus.film)
    assert.equal(cli(['disconnect']).linked, true)
    console.log(
      'PASS a user decision reaches the same conversation without a separate comment or a full board read',
    )
  } finally {
    if (observer.exitCode === null) observer.kill()
  }

  const touchBoard = cli(['board', '--example'])
  const touch = await b.newContext({
    viewport: { width: 393, height: 852 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  })
  const phone = await touch.newPage()
  phone.setDefaultTimeout(5000)
  phone.on('pageerror', (err) => errors.push(err.message))
  await phone.goto(touchBoard.url)
  await button('Ask AI', phone).tap()
  await phone.locator('.artBox').first().tap()
  await phone.getByLabel('Describe a change', { exact: true }).fill('Clearer light on this horizon.')
  await button('Queue for chat', phone).tap()
  await phone.locator('.composer').waitFor({ state: 'hidden' })
  const tapped = cli(['inbox']).items[0]
  assert.equal(tapped.target.field, 'picture')
  assert.equal(tapped.target.shot, 'shot-1')
  assert(existsSync(tapped.markedImage))
  await touch.close()
  await p.goto(touchBoard.url)
  await click('Add comment')
  const cue = L('.refArt').first()
  await cue.scrollIntoViewIfNeeded()
  await cue.click()
  await fill('Describe a change', 'Borrow only this color.')
  await click('Queue for chat')
  await L('.composer').waitFor({ state: 'hidden' })
  const ref = cli(['inbox']).items.at(-1)
  assert.equal(ref.target.field, 'reference')
  assert(existsSync(ref.markedImage))
  await click('Add comment')
  await L('.caption.voice .markArea').first().focus()
  await p.keyboard.press('Enter')
  await fill('Describe a change', 'Keep this short.')
  await click('Queue for chat')
  await L('.composer').waitFor({ state: 'hidden' })
  const words = cli(['inbox']).items.at(-1)
  assert.equal(words.target.field, 'voice')
  assert.equal(words.target.excerpt, 'Listen.')
  assert.equal(words.markedImage, null)
  console.log('PASS touch on a narrow board, original reference capture and keyboard script annotation')

  const rangeTest = cli(['board', '--example'])
  await p.goto(rangeTest.url)
  await p.waitForFunction(() => document.querySelectorAll('[data-shot]').length === 6)
  await click('Compare takes')
  const limit = L('.rangeTakes')
  await limit.click()
  assert.match(await limit.innerText(), /Full/)
  await click('Play comparison')
  await wait(240)
  await click('Pause comparison')
  assert(
    Number(await L('.bothRuler input').inputValue()) < 45,
    'Full playback should start at the head of this cut.',
  )
  await limit.click()
  assert.match(await limit.innerText(), /Moment/)
  await click('Play comparison')
  await wait(180)
  await click('Pause comparison')
  assert(
    Number(await L('.bothRuler input').inputValue()) > 60,
    'Local playback should return to the changed interval.',
  )
  await click('Jump to the change')
  const beforeStep = Number(await L('.bothRuler input').inputValue())
  await click('Forward one frame')
  assert.equal(Number(await L('.bothRuler input').inputValue()), beforeStep + 1)
  await click('Back one frame')
  assert.equal(Number(await L('.bothRuler input').inputValue()), beforeStep)
  await click('Playback speed')
  assert.match(await button('Playback speed').innerText(), /0.5/)
  await click('Loop comparison')
  await click('Ask for a variation')
  await fill('Describe a change', 'Move the sound five frames earlier.')
  await click('Queue for chat')
  await L('.composer').waitFor({ state: 'hidden' })
  assert.equal(cli(['inbox']).items.at(-1).target.comparison.side, 'B')
  assert.deepEqual(errors, [])
  await click('Discard')
  console.log('PASS full and focused replay, frame stepping, half speed, loop and variation request')

  await reviewPlayCut()
  await reviewShotContext()
  await reviewKeyboardAndLongText()
  await reviewPictureSize()
  await reviewPlayerSizes()

  async function reviewPlayCut() {
    const reviewBoard = cli(['board', '-'], {
      title: 'Screening notes',
      fps: 30,
      scenes: [
        {
          title: 'Invitation',
          note: 'Introduce the concert.',
          shots: [{ title: 'Ticket', seconds: 5, voice: 'Stay for one more song?' }],
        },
        {
          title: 'A different route',
          note: 'Give the crowd time to reach the train.',
          shots: [
            {
              title: 'Exit choice',
              seconds: 6,
              role: 'Reversal',
              feeling: 'Doubt',
              energy: 87,
              voice: 'Take another look.',
              picture: 'Two routes share a station.',
              purpose: 'Test the slower walk.',
              action: 'Trace the path to the gate.',
              camera: 'Locked off',
              scale: 'Overhead',
              sound: 'One low note',
              cue: 0.75,
              transition: 'Cut back to the platform.',
            },
            { title: 'Last platform', seconds: 4, voice: 'The last train.' },
          ],
        },
      ],
    })
    await p.goto(reviewBoard.url)
    await click('Select shot 02')
    await click('Play animatic')
    await click('Pause', L('dialog'))
    const reading = L('dialog')
    await shot('play-notes')
    for (const phrase of [
      'Exit choice',
      'A different route',
      'Give the crowd time to reach the train.',
      'Reversal',
      'Doubt',
      '87',
      'Take another look.',
      'Two routes share a station.',
      'Test the slower walk.',
      'Trace the path to the gate.',
      'Locked off',
      'Overhead',
      'One low note',
      'Cut back to the platform.',
      'Last platform',
    ]) {
      assert(
        (await reading.innerText()).includes(phrase),
        'Play cut must show the selected shot and its production notes. Missing ' + phrase,
      )
    }
    await click('Close dialog')
    console.log(
      'PASS Play cut reads the selected shot, scene direction, script, emotion, production notes and upcoming cut',
    )
    await click('Play animatic')
    await click('Pause', reading)
    const scenesJump = reading.getByRole('combobox', { name: 'Jump to scene' })
    assert.equal(
      await scenesJump.count(),
      1,
      'The current scene must let a reviewer jump across a long cut.',
    )
    await scenesJump.selectOption({ index: 0 })
    const clock = reading.getByRole('slider', { name: 'Scrub animatic' })
    assert.equal(await clock.inputValue(), '0')
    await scenesJump.selectOption({ index: 1 })
    assert.equal(await clock.inputValue(), '150')
    await click('Previous frame', reading)
    assert.equal(await clock.inputValue(), '149')
    assert.equal(await reading.getByRole('heading', { name: 'Ticket', exact: true }).count(), 1)
    await click('Next frame', reading)
    assert.equal(await clock.inputValue(), '150')
    await click('Jump to shot 03 · Last platform', reading)
    assert.equal(await clock.inputValue(), '330')
    await click('Next frame', reading)
    await p.keyboard.press('Escape')
    await L('dialog').waitFor({ state: 'hidden' })
    assert.equal(await p.getByLabel('Scrub timeline', { exact: true }).inputValue(), '331')
    assert(
      await button('Play animatic').evaluate((el) => el === document.activeElement),
      'The opener should have focus when the player closes',
    )
    assert.equal(await button('Select shot 03').getAttribute('aria-pressed'), 'true')
    console.log(
      'PASS scene selector, local shots, exact cut boundary, frame-accurate return and keyboard focus',
    )
  }

  async function reviewShotContext() {
    const refPath = path.join(tmp, 'night.png')
    writeFileSync(refPath, png)
    const artBoard = cli(['board', '-'], {
      title: 'Night ride',
      fps: 30,
      shots: [
        {
          title: 'Clock',
          picture: 'See the time.',
          seconds: 6,
          look: 'Pool of cool blue.',
          prompt: 'Night on a train platform.',
          approved: true,
          marks: [
            {
              kind: 'camera',
              label: 'Slide to the right',
              points: [
                [0.2, 0.2],
                [0.7, 0.2],
              ],
            },
          ],
        },
        { title: 'Windows', seconds: 7, look: 'The tunnel.', locked: true },
      ],
      references: [
        {
          shot: 1,
          image: refPath,
          title: 'Platform lighting',
          reason: 'Keep the shadows.',
          traits: 'Pale reflections',
        },
        { shot: 2, image: refPath, title: 'Carriage window' },
      ],
    })
    await p.goto(artBoard.url)
    await button('Select shot 01').waitFor()
    await pin('Add comment', 0, 'Keep this clock readable.')
    await click('Send all (1)')
    await p.waitForFunction(() => !document.body.innerText.includes('Send all (1)'))
    const feedback = cli(['inbox']).items.find((x) => x.text === 'Keep this clock readable.')
    assert(feedback)
    cli(['answer', String(feedback.number), 'I will hold on the dial.'])
    await p.reload()
    await click('Select shot 01')
    await click('Play animatic')
    const view = L('dialog')
    await click('Pause', view)
    await shot('cut-context')
    const rendered = await view.innerText()
    for (const s of [
      'Approved',
      'Pool of cool blue.',
      'Slide to the right',
      'Platform lighting',
      'Keep the shadows.',
      'Pale reflections',
      'Keep this clock readable.',
      'I will hold on the dial.',
      'Image prompt',
    ]) {
      assert(rendered.includes(s), 'Play cut should include this shot’s context. Missing ' + s)
    }
    assert(!rendered.includes('Carriage window'), 'Show references for the current shot only')
    await view.getByText('Image prompt', { exact: true }).click()
    assert((await view.innerText()).includes('Night on a train platform.'))
    await click('Motion arrows', view)
    assert.equal(await view.locator('.cutPicture svg.ink').count(), 1)
    await click('Next shot', view)
    const other = await view.innerText()
    assert(other.includes('Carriage window') && other.includes('Locked'))
    assert(
      !other.includes('Keep this clock readable.') &&
        !other.includes('Platform lighting') &&
        !other.includes('I will hold on the dial.'),
      'Clear previous notes, replies and references at the cut',
    )
    await click('Close dialog')
    console.log(
      'PASS shot-specific references, movement labels, prompt, approval, notes and chat replies follow the cut',
    )
  }

  async function reviewKeyboardAndLongText() {
    const words = 'line '.repeat(540)
    const longBoard = cli(['board', '-'], {
      title: 'Extended dialogue',
      fps: 24,
      scenes: [
        {
          title: 'Through the woods',
          shots: [
            {
              title: 'Departure',
              seconds: 8,
              voice: words,
              picture: 'a'.repeat(790),
              feel: 't'.repeat(64),
              role: 's'.repeat(59),
              prompt: words,
              purpose: words.slice(0, 697),
              camera: 'High',
              sound: 'Call',
              cue: -0.5,
            },
            { title: 'Arrival', frames: 24, voice: 'We made it.' },
          ],
        },
      ],
    })
    await p.goto(longBoard.url)
    await click('Play animatic')
    const wide = L('dialog')
    await click('Pause', wide)
    const forShot = wide.getByRole('region', { name: 'Production notes' })
    const scriptLine = wide.getByRole('region', { name: 'Current script' })
    const scrubPlayer = wide.getByRole('slider', { name: 'Scrub animatic' })
    const overflow = (el) => {
      el.scrollTop = el.scrollHeight
      return [el.scrollTop, el.scrollWidth - el.clientWidth]
    }
    for (const width of [1360, 320]) {
      await p.setViewportSize({ width, height: width === 320 ? 568 : 840 })
      for (const box of [scriptLine, forShot]) {
        const [scrolled, spill] = await box.evaluate(overflow)
        assert(
          scrolled > 0 && spill < 2,
          'Long text must be readable in its own space at ' +
            width +
            'px. Scroll ' +
            scrolled +
            ' spill ' +
            spill,
        )
      }
      assert((await wide.locator('.cutPicture').boundingBox()).width > width * 0.34)
    }
    await forShot.focus()
    await p.keyboard.press('Shift+ArrowRight')
    assert.equal(await scrubPlayer.inputValue(), '192')
    assert((await scriptLine.innerText()).includes('We made it.'))
    for (const box of [scriptLine, forShot]) assert.equal(await box.evaluate((el) => el.scrollTop), 0)
    assert(
      await forShot.evaluate((el) => el === document.activeElement),
      'Preserve keyboard focus on shot changes',
    )
    await p.keyboard.press('ArrowLeft')
    assert.equal(await scrubPlayer.inputValue(), '191')
    await scrubPlayer.press('End')
    assert.equal(await scrubPlayer.inputValue(), '215')
    await click('Replay', wide)
    await p.waitForFunction(
      () =>
        Number(document.querySelector('dialog input[type=range]')?.value) > 1 &&
        Number(document.querySelector('dialog input[type=range]')?.value) < 192,
    )
    await p.keyboard.press('k')
    await button('Play', wide).waitFor()
    await click('Close dialog')
    await p.setViewportSize({ width: 1360, height: 840 })
    const bare = cli(['board', '-'], { title: 'Empty', shots: [{ title: 'Undrawn', frames: 1 }] })
    await p.goto(bare.url)
    await click('Play animatic')
    assert((await wide.innerText()).includes('No script for this shot'))
    assert.equal(await scrubPlayer.inputValue(), '0')
    assert(await button('Next shot', wide).isDisabled())
    assert(await button('Previous frame', wide).isDisabled())
    await click('Close dialog')
    console.log('PASS long notes, keyboard continuity, end, replay, single frame and blank media')
  }

  async function reviewPictureSize() {
    const fixedCanvas = cli(['board', '-'], {
      title: 'Steady preview',
      shots: [
        { title: 'Opening', seconds: 4, voice: 'Short line.' },
        { title: 'Door', seconds: 4, voice: 'First line.\nSecond line.\nThird line.\nFourth line.' },
      ],
    })
    await p.goto(fixedCanvas.url)
    await p.setViewportSize({ width: 1280, height: 720 })
    await click('Play animatic')
    const fixed = L('dialog')
    await click('Pause', fixed)
    const beforeText = await fixed.locator('.cutPicture').boundingBox()
    await click('Next shot', fixed)
    const afterText = await fixed.locator('.cutPicture').boundingBox()
    assert.deepEqual(afterText, beforeText, 'A long script must not resize the picture at a cut')
    await click('Close dialog')
    await p.setViewportSize({ width: 1360, height: 840 })
    console.log('PASS preview size remains stable between short and long dialogue')
  }

  async function reviewPlayerSizes() {
    const sizes = cli(['board', '--example'])
    await p.goto(sizes.url)
    await click('Select shot 02')
    await click('Play animatic')
    const panel = L('dialog')
    await click('Pause', panel)
    for (const [width, height] of [
      [1920, 1080],
      [1360, 840],
      [1280, 720],
      [1024, 768],
      [900, 540],
      [768, 1024],
      [393, 852],
      [360, 740],
      [320, 568],
      [844, 390],
      [667, 375],
      [568, 320],
    ]) {
      await p.setViewportSize({ width, height })
      await shot('cut-size-' + width)
      const geom = await panel.evaluate((el) => {
        const rect = (x) => el.querySelector(x).getBoundingClientRect()
        const box = rect('.cutPicture'),
          btn = rect('.cutDeck .primary'),
          detail = rect('.cutText'),
          sh = rect('.cutShots')
        const out = [
          ...el.querySelectorAll(
            '.cutDeck button,.cutSwitches button,.cutScene,.cutLine,.cutControls input',
          ),
        ]
          .filter((b) => {
            const g = b.getBoundingClientRect()
            return (
              g.x < -1 || g.right > innerWidth + 1 || g.bottom > innerHeight + 1 || g.y < -1 || !g.width
            )
          })
          .map((b) => b.getAttribute('aria-label') || b.className)
        return {
          art: Math.round(box.width),
          info: Math.round(detail.height),
          end: Math.round(sh.bottom),
          extra: el.scrollWidth - el.clientWidth,
          btn: Math.round(btn.top),
          outside: out,
        }
      })

      assert(
        geom.art > Math.min(270, width * 0.35) &&
          geom.info >= 65 &&
          geom.btn > 0 &&
          geom.end <= height + 1 &&
          geom.extra < 2 &&
          !geom.outside.length,
        'The picture, direction and controls should fit together at ' + width + 'px.',
      )
    }
    await click('Close dialog')
    await p.setViewportSize({ width: 1360, height: 840 })
    console.log('PASS Play cut across twelve window sizes')
  }

  assert.deepEqual(errors, [])
}
try {
  await main()
} catch (e) {
  if (p) await p.screenshot({ path: 'checks/failure.png' }).catch(() => {})
  console.error(e.stack?.slice(0, 720) || e, errors.slice(0, 3), log.slice(-280))
  process.exitCode = 1
} finally {
  if (b) await b.close()
  if (worker.exitCode == null) {
    worker.stdin.end('stop\n')
    const kill = setTimeout(() => worker.kill(), 3000)
    await once(worker, 'close').catch(() => {})
    clearTimeout(kill)
  }
}
