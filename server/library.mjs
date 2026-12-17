import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { ensure, makeId, readFilm, assets, cleanText, visualAsset, audioAsset } from '../core/film.mjs'
import { experiment, applyExperiment } from '../core/experiment.mjs'
import { constants } from '../core/defaults.mjs'

export const home = path.resolve(
  process.env.SCORE_DATA || path.join(os.homedir(), 'Documents', 'Codex', 'Score Projects'),
)
export const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const hostThread = () => process.env.CODEX_THREAD_ID || ''
export const ownerOf = (thread) => (thread ? digest(thread) : '')
export const session = () => ownerOf(hostThread())
const pack = JSON.stringify,
  unpack = JSON.parse
export const mediaType = {
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  mp4: 'video/mp4',
  webm: 'video/webm',
}
export function detect(bytes, hint = '') {
  const magic = bytes.subarray(0, 16).toString('latin1')
  if (magic.startsWith('\x89PNG\r\n\x1a\n')) return 'png'
  if (magic.startsWith('\xff\xd8\xff')) return 'jpg'
  if (magic.startsWith('RIFF') && magic.slice(8, 12) === 'WEBP') return 'webp'
  if (magic.startsWith('GIF87a') || magic.startsWith('GIF89a')) return 'gif'
  if (magic.startsWith('RIFF') && magic.slice(8, 12) === 'WAVE') return 'wav'
  if (magic.startsWith('ID3') || (bytes[0] === 255 && (bytes[1] & 224) === 224)) return 'mp3'
  if (magic.startsWith('OggS')) return 'ogg'
  if (magic.startsWith('\x1aE\xdf\xa3')) return 'webm'
  if (magic.slice(4, 8) === 'ftyp') return magic.includes('M4A') || /m4a|audio/.test(hint) ? 'm4a' : 'mp4'
  if (hint.includes('svg') || magic.trimStart().startsWith('<svg')) {
    const s = bytes
      .toString('utf8')
      .trim()
      .replace(/^<\?xml[\s\S]*?\?>/i, '')
      .trim()
    const onlyShapes =
      /^<svg\b[^>]*\bxmlns=["']http:\/\/www\.w3\.org\/2000\/svg["'][^>]*>[\s\S]*<\/svg>$/i.test(s)
    const rejected =
      /<(?!\/?(?:svg|g|title|desc|line|path|rect|circle|ellipse|polyline|polygon|text|tspan|defs|linearGradient|radialGradient|stop|clipPath|mask)\b)|\bon[\w:-]*\s*=|\b(?:href|src|style)\s*=|url\s*\(\s*[^#]|\u0000|<!|<\?|javascript:/i
    ensure(
      bytes.length < 3e6 && onlyShapes && !rejected.test(s),
      'Use a static SVG with the SVG namespace, paths and text. Omit scripts, linked files and stylesheets.',
    )
    return 'svg'
  }
  throw Error('Use a local SVG, PNG, JPEG, WebP, GIF, MP4, WebM, WAV, MP3, M4A or OGG file.')
}
export function openLibrary(root = home) {
  fs.mkdirSync(root, { recursive: true })
  const mediaRoot = path.join(root, 'media')
  fs.mkdirSync(mediaRoot, { recursive: true })
  const db = new DatabaseSync(path.join(root, 'score.sqlite'), { timeout: 5000 })
  db.exec(`
 PRAGMA journal_mode=WAL;
 PRAGMA foreign_keys=ON;
 PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY, owner TEXT NOT NULL, title TEXT NOT NULL, rev INTEGER, modified INTEGER, prefs TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS history(project TEXT,rev INTEGER,label TEXT,film TEXT, created INTEGER,PRIMARY KEY(project,rev));
 CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,project TEXT,kind TEXT,body TEXT,created INTEGER);
 CREATE INDEX IF NOT EXISTS records_by_project ON records(project,kind);
 CREATE TABLE IF NOT EXISTS prefs(id TEXT PRIMARY KEY,body TEXT);
 CREATE TABLE IF NOT EXISTS listeners(project TEXT PRIMARY KEY,session TEXT,expires INTEGER);
 `)
  const one = (q, ...args) => db.prepare(q).get(...args)
  const rows = (q, ...args) => db.prepare(q).all(...args)
  const exec = (q, ...args) => db.prepare(q).run(...args)
  function atomic(fn) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const value = fn()
      db.exec('COMMIT')
      return value
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  function lookup(id) {
    const row = one('SELECT * FROM projects WHERE id=?', id || '')
    ensure(row, 'No board with that ID is available in this library.')
    return row
  }
  function own(id, actor) {
    const row = lookup(id)
    ensure(
      actor && row.owner === actor,
      row.owner ? 'This board belongs to another chat.' : 'Link this project to the current chat first.',
    )
    return row
  }
  function getFile(key) {
    ensure(visualAsset.test(key) || audioAsset.test(key), 'Invalid project media name.')
    const file = path.join(mediaRoot, key)
    ensure(
      fs.existsSync(file) && fs.lstatSync(file).isFile(),
      'Missing project media ' + key.slice(0, 10) + '. Repair the source before applying this change.',
    )
    return file
  }
  function putFile(bytes, hint) {
    ensure(bytes.length && bytes.length <= 128 * 1024 * 1024, 'Choose a nonempty file under 128 MB.')
    const ext = detect(bytes, hint),
      key = digest(bytes) + '.' + ext
    const out = path.join(mediaRoot, key)
    if (!fs.existsSync(out)) fs.writeFileSync(out, bytes, { flag: 'wx' })
    ensure(
      digest(fs.readFileSync(getFile(key))) === key.split('.')[0],
      'Project media does not match its content identifier.',
    )
    return key
  }
  function globalPrefs() {
    return constants(unpack(one('SELECT body FROM prefs WHERE id=?', 'shared')?.body || '{}'))
  }
  function save(id, n, film, label) {
    for (const key of assets(film)) getFile(key)
    const now = Date.now()
    exec('INSERT INTO history VALUES (?,?,?,?,?)', id, n, cleanText(label, 180, true), pack(film), now)
    exec('UPDATE projects SET title=?,rev=?,modified=? WHERE id=?', film.title, n, now, id)
    return { id, revision: n, film }
  }
  function create(data, actor = '', takes = []) {
    const film = readFilm(data.film || data)
    for (const key of assets(film)) {
      const content = data.assets?.[key]
      if (content !== undefined) {
        ensure(typeof content === 'string', 'Expected embedded project media.')
        const bytes = Buffer.from(content, 'base64')
        ensure(
          key.split('.')[0] === digest(bytes) && putFile(bytes, key) === key,
          'The packaged media content changed.',
        )
      } else getFile(key)
    }
    return atomic(() => {
      const id = makeId('board')
      exec(
        'INSERT INTO projects VALUES (?,?,?,?,?,?)',
        id,
        actor,
        film.title,
        0,
        Date.now(),
        pack(globalPrefs()),
      )
      const res = save(id, 1, film, 'Created board')
      for (const take of takes) {
        ensure(take.revision === 1, 'A new board starts at revision 1.')
        const spec = experiment(film, take)
        for (const asset of assets(applyExperiment(film, 1, spec))) getFile(asset)
        store(id, 'take', spec)
      }
      return { id, title: film.title, revision: res.revision }
    })
  }
  function list(actor) {
    const columns = "id,title,rev AS revision,modified,owner!='' AS linked"
    return actor === undefined
      ? rows('SELECT ' + columns + ' FROM projects ORDER BY modified DESC')
      : actor
        ? rows('SELECT ' + columns + ' FROM projects WHERE owner=? ORDER BY modified DESC', actor)
        : []
  }
  function snapshot(id, version) {
    const row = lookup(id),
      rev = version ?? row.rev
    const found = one('SELECT film FROM history WHERE project=? AND rev=?', id, rev)
    ensure(found, 'That revision does not exist.')
    return { id, revision: rev, film: unpack(found.film) }
  }
  function bundle(id) {
    const { film } = snapshot(id)
    return {
      format: 'score-project/1',
      film,
      assets: Object.fromEntries(
        assets(film).map((k) => [k, fs.readFileSync(getFile(k)).toString('base64')]),
      ),
    }
  }
  function store(id, kind, item) {
    exec('INSERT INTO records VALUES (?,?,?,?,?)', item.id, id, kind, pack(item), Date.now())
    return item
  }
  function records(id, kind) {
    return rows('SELECT body FROM records WHERE project=? AND kind=? ORDER BY rowid', id, kind).map((row) =>
      unpack(row.body),
    )
  }
  function matching(id, revision) {
    const current = snapshot(id)
    if (current.revision !== revision)
      throw Object.assign(Error('This board has a newer revision. Reload before applying this edit.'), {
        status: 409,
      })
    return current
  }
  function offer(id, data, actor) {
    return atomic(() => {
      own(id, actor)
      const { film } = matching(id, data.revision)
      const take = experiment(film, data)
      for (const k of assets(applyExperiment(film, data.revision, take))) getFile(k)
      return store(id, 'take', take)
    })
  }
  function inspect(id, actor) {
    own(id, actor)
    const state = snapshot(id)
    return {
      ...state,
      media: Object.fromEntries(assets(state.film).map((k) => [k, getFile(k)])),
      takes: records(id, 'take'),
    }
  }
  return {
    db,
    atomic,
    lookup,
    own,
    one,
    rows,
    exec,
    save,
    store,
    records,
    matching,
    create,
    getFile,
    putFile,
    list,
    bundle,
    snapshot,
    offer,
    inspect,
    globalPrefs,
    close: () => db.close(),
  }
}
