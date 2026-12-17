import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { issue, comment, sendNotes, resolveNote } from './review.mjs'
import { once } from 'node:events'
import { mediaType } from './library.mjs'
import { revise, ensure, score, identity } from '../core/film.mjs'
import { applyExperiment } from '../core/experiment.mjs'
import { parseRecord } from '../core/defaults.mjs'

export function board(lib, id) {
  const row = lib.lookup(id)
  return {
    ...lib.snapshot(id),
    linked: !!row.owner,
    prefs: JSON.parse(row.prefs),
    defaults: lib.globalPrefs(),
    history: lib.rows(
      'SELECT rev,label,created FROM history WHERE project=? ORDER BY rev DESC LIMIT 120',
      id,
    ),
    ...signals(lib, id),
  }
}
export function signals(lib, id) {
  return {
    linked: !!lib.lookup(id).owner,
    takes: lib.records(id, 'take'),
    notes: lib.records(id, 'note'),
    requests: lib.records(id, 'request'),
    answers: lib.records(id, 'answer'),
    receipts: lib.records(id, 'read'),
    active: (lib.one('SELECT expires FROM listeners WHERE project=?', id)?.expires || 0) > Date.now(),
    latest: lib.lookup(id).rev,
  }
}
function change(lib, msg) {
  const { id, revision, action } = msg
  lib.atomic(() => {
    const current = lib.matching(id, revision)
    let film, label
    if (action === 'edit') {
      film = revise(current.film, msg.changes)
      label = msg.label || 'Edit'
    } else if (action === 'adopt') {
      const offer = lib.records(id, 'take').find((v) => v.id === msg.take)
      ensure(offer, 'No such take.')
      film = applyExperiment(current.film, revision, offer)
      label = 'Kept ' + offer.title
    } else {
      film = lib.snapshot(id, msg.version).film
      label = 'Restored revision ' + msg.version
      const after = new Map(score(film).map((q) => [q.id, q]))
      for (const q of score(current.film).filter((q) => q.locked)) {
        const target = after.get(q.id)
        ensure(
          target?.locked && identity(target, film) === identity(q, current.film),
          'Unlock affected shots before restoring this revision.',
        )
      }
    }
    lib.save(id, revision + 1, film, label)
  })
  return board(lib, id)
}
export function browserAction(lib, msg) {
  const { id, action } = msg
  switch (action) {
    case 'list':
      return lib.list()
    case 'link':
      return issue(lib, id)
    case 'note':
      comment(lib, msg)
      return signals(lib, id)
    case 'send':
      sendNotes(lib, msg)
      return signals(lib, id)
    case 'resolve':
      resolveNote(lib, msg)
      return signals(lib, id)
    case 'new':
      return lib.create(msg.project)
    case 'open':
      return board(lib, id)
    case 'poll':
      return signals(lib, id)
    case 'export':
      return lib.bundle(id)
    case 'restore':
    case 'edit':
    case 'adopt':
      return change(lib, msg)
    case 'settings': {
      const value = parseRecord(msg.settings)
      lib.lookup(id)
      if (msg.future) lib.exec('INSERT OR REPLACE INTO prefs VALUES(?,?)', 'shared', JSON.stringify(value))
      else lib.exec('UPDATE projects SET prefs=? WHERE id=?', JSON.stringify(value), id)
      return board(lib, id)
    }
    default:
      throw Error('Unknown action.')
  }
}
async function body(req, limit = 8 * 1024 * 1024) {
  const list = []
  let count = 0
  for await (const block of req) {
    count += block.length
    ensure(count <= limit, 'File too large for this local transfer.')
    list.push(block)
  }
  return Buffer.concat(list)
}
function stream(req, res, fn, kind, media = false) {
  const total = fs.statSync(fn).size
  let start = 0,
    end = total - 1,
    code = 200
  const match = media && req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
  if (match) {
    start = Number(match[1])
    end = match[2] ? Math.min(Number(match[2]), end) : end
    if (start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + total })
      res.end()
      return
    }
    code = 206
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + total)
  }
  res.writeHead(code, {
    'Content-Type': kind,
    'Content-Length': end - start + 1,
    'Accept-Ranges': 'bytes',
    'Cache-Control': media ? 'private, max-age=3600' : 'no-cache',
  })
  fs.createReadStream(fn, { start, end })
    .on('error', () => res.destroy())
    .pipe(res)
}
export async function serve(lib, app, port = 0) {
  const base = path.join(app, 'dist'),
    index = path.join(base, 'index.html')
  ensure(fs.existsSync(index), 'Missing built app. Use the full Score release or run npm run build.')
  const nonce = randomUUID(),
    instance = randomUUID(),
    shutdown = randomUUID()
  const server = http.createServer(async (req, res) => {
    const address = '127.0.0.1:' + req.socket.localPort,
      origin = 'http://' + address
    const json = (value, status = 200) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      })
      res.end(JSON.stringify(value))
    }
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src 'self' blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'",
      )
      if (req.headers.host !== address || (req.headers.origin && req.headers.origin !== origin))
        return json({ error: 'Local access only.' }, 403)
      const route = new URL(req.url, origin).pathname
      if (req.method === 'GET' && route === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        return res.end(fs.readFileSync(index, 'utf8').replace('SCORE_TOKEN', nonce))
      }
      if (req.method === 'GET' && route === '/health') return json({ app: 'score', v: 1, instance })
      if (req.method === 'GET' && /^\/assets\/[\w.-]+\.(?:css|js|woff2|svg)$/.test(route)) {
        const kind = { js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', svg: 'image/svg+xml' }[
          route.split('.').at(-1)
        ]
        return stream(req, res, path.join(base, route), kind)
      }
      if (req.method === 'GET' && route.startsWith('/media/')) {
        const key = route.slice(7)
        if (key.endsWith('.svg')) res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'")
        return stream(req, res, lib.getFile(key), mediaType[key.split('.').at(-1)], true)
      }
      if (route === '/close' && req.method === 'POST' && req.headers['x-score-exit'] === shutdown) {
        res.on('finish', () => {
          server.close()
          server.closeAllConnections()
          process.stdin.pause()
        })
        return json({ stopped: true })
      }
      if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['x-score'] !== nonce)
        return json({ error: 'Reload Score in the browser.' }, 403)
      if (route === '/example')
        return json(
          lib.create(
            JSON.parse(fs.readFileSync(path.join(app, 'examples', 'Dawn-Chorus.score.json'), 'utf8')),
          ),
        )
      if (route === '/upload')
        return json({ key: lib.putFile(await body(req, 128 * 1024 * 1024), req.headers['content-type']) })
      if (route === '/api')
        return json(browserAction(lib, JSON.parse((await body(req, 230 * 1024 * 1024)).toString('utf8'))))
      json({ error: 'Not found' }, 404)
    } catch (error) {
      if (!res.headersSent) json({ error: error.message }, error.status || 400)
      else res.destroy()
    }
  })
  server.listen(port, '127.0.0.1')
  await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port + '/'
  lib.exec(
    'INSERT OR REPLACE INTO prefs VALUES (?,?)',
    'server',
    JSON.stringify({ url, instance, shutdown }),
  )
  return { server, url }
}
