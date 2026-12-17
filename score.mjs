import {
  running,
  start,
  fromFile,
  opened,
  current,
  quick,
  suggest,
  focusBoard,
  inspect,
} from './server/easy.mjs'
import { link, inbox, answer, waitForNotes } from './server/review.mjs'
import { serve } from './server/http.mjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readFilm } from './core/film.mjs'
import { openLibrary, session } from './server/library.mjs'
const args = process.argv.slice(2),
  action = args.shift() || 'help'
const noOpen = args.includes('--no-open')
if (noOpen) args.splice(args.indexOf('--no-open'), 1)
const [id, option] = args
const write = (object) => console.log(JSON.stringify(object, null, 2))
const input = (name) =>
  JSON.parse(fs.readFileSync(!name || name === '-' ? 0 : name, 'utf8').replace(/^\uFEFF/, ''))
const app = fileURLToPath(new URL('.', import.meta.url))
let lib
try {
  const actor = session()
  if (action !== 'check' && action !== 'help') lib = openLibrary()
  switch (action) {
    case 'check':
      write(readFilm(input(id)))
      break
    case 'board':
    case 'new': {
      if (!id && process.stdin.isTTY)
        throw Error('Choose board outline.txt, board brief.json, board - or board --example.')
      const src = id === '--example' ? path.join(app, 'examples', 'Dawn-Chorus.score.json') : id
      const project = fromFile(lib, src, actor)
      if (action === 'new') {
        focusBoard(lib, project.id, actor)
        write(project)
      } else write(await opened(lib, project.id, actor, app, noOpen))
      break
    }
    case 'open':
      write(await opened(lib, current(lib, actor, id), actor, app, noOpen))
      break
    case 'try':
      write(quick(lib, current(lib, actor), actor, args))
      break
    case 'inspect':
      write(inspect(lib, actor, id))
      break
    case 'link':
      write(link(lib, id, actor))
      break
    case 'inbox':
      write(
        inbox(lib, current(lib, actor, id?.startsWith('board-') ? id : undefined), actor, {
          all: args.includes('--all'),
        }),
      )
      break
    case 'answer':
      write(answer(lib, current(lib, actor), actor, id, args.slice(1).join(' ')))
      break
    case 'wait':
      write(await waitForNotes(lib, current(lib, actor), actor, id))
      break
    case 'disconnect': {
      const project = current(lib, actor, id)
      lib.exec('DELETE FROM listeners WHERE project=?', project)
      write({ id: project, listening: false, linked: true })
      break
    }
    case 'list':
      write(lib.list(actor))
      break
    case 'offer': {
      const explicit = id?.startsWith('board-'),
        file = explicit ? option : id
      write(
        suggest(
          lib,
          current(lib, actor, explicit ? id : undefined),
          actor,
          input(file),
          file && file !== '-' ? path.resolve(path.dirname(file)) : process.cwd(),
        ),
      )
      break
    }
    case 'export':
      lib.own(id, actor)
      fs.writeFileSync(option, JSON.stringify(lib.bundle(id)), { flag: 'wx' })
      write({ saved: option })
      break
    case 'launch': {
      const url = await start(lib, app)
      write({ url })
      if (!args.includes('--no-browser')) {
        const bin =
          process.platform === 'win32'
            ? 'explorer.exe'
            : process.platform === 'darwin'
              ? 'open'
              : 'xdg-open'
        const child = spawn(bin, [url], { detached: true, windowsHide: true, stdio: 'ignore' })
        child.on('error', () => console.error('Open the printed address in your browser.'))
        child.unref()
      }
      break
    }
    case 'stop': {
      const url = await running(lib)
      if (!url) {
        write({ stopped: false })
        break
      }
      const { shutdown } = JSON.parse(lib.one("SELECT body FROM prefs WHERE id='server'").body)
      const res = await fetch(url + 'close', {
        method: 'POST',
        headers: { 'x-score-exit': shutdown },
        redirect: 'error',
      })
      if (!res.ok) throw Error('Cannot stop this instance.')
      write(await res.json())
      break
    }
    case 'serve': {
      const port = Number(id === '--port' ? option : 0)
      const { server, url } = await serve(lib, app, port)
      const stop = () => {
        server.close()
        server.closeAllConnections()
        process.stdin.pause()
      }
      process.once('SIGINT', stop)
      process.once('SIGTERM', stop)
      process.stdin.on('data', (chunk) => {
        if (chunk.toString().trim() === 'stop') stop()
      })
      process.stdout.write(url + '\n')
      await once(server, 'close')
      break
    }
    case 'help':
    case '--help':
    case '-h':
      console.log(fs.readFileSync(path.join(app, 'AGENT.md'), 'utf8'))
      break
    default:
      throw Error('Use score.mjs help to see supported actions.')
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  lib?.close()
}
