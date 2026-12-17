# Score

**Sketch a video, play the timing, and compare a different cut before you change the original.**

Score is a local storyboard editor. Each column follows a shot from the script and drawing to camera movement, sound and the next cut. Give a shot an extra beat, pin a note to the picture, then play the sequence to see how the change feels. A compatible coding assistant can propose alternate takes in the same project.

![Dawn Chorus in Score. Six drawings line up with their story arc, camera notes, script, sound and timeline.](docs/board.png)

## Try it

You need [Node.js 24](https://nodejs.org/) and a recent desktop browser. You can use the editor and example without an AI account, API key or network connection once the app is built.

**From a source checkout**, open a terminal in the project folder.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

Follow the local address printed in the terminal. Press Ctrl+C in that terminal to stop the server.

**From a prebuilt package** containing `dist/index.html`, run `node score.mjs launch` or double-click **Start Score.cmd** on Windows. Close it with `node score.mjs stop` or **Stop Score.cmd**. The launcher opens your browser and reuses a running instance.

### Make your first cut

1. Choose **Open example** to load *Dawn Chorus*, a 15-second story told in six drawings. Pick **Take flight** on the timeline and choose [**Play cut**](docs/play-cut.png).
2. Pause with **K**. Use **←** and **→** to step one frame or hold **Shift** to move one shot. The scene title lets you jump across the film. The script, direction and upcoming shot follow the playhead. **Esc** returns to that frame on the board.
3. Drag the divider after the heron takes flight. Giving this shot more time takes the same number of frames from the next one. Play it again, then use **Undo** to compare the pacing.

To start your own board, choose **New storyboard**. A heading starts a scene. Each other nonempty line becomes a shot. A vertical bar separates its title from the spoken line.

```text
# The platform
Last train | We have one more minute.
Doors | Wait for me!
# On board
Window | The city starts moving.
```

## Work on a sequence

- **Draw and direct.** Click a line to edit it. Drop a local image or clip onto a frame. Open the shot title to set the duration, framing and camera, draw motion arrows, attach audio, lock a shot or approve it.
- **Watch the rough cut.** Play cut uses storyboard timing. The short bar under the frame count tracks this shot. The longer ruler spans the whole film. Unmute to hear attached audio. Video clips stay muted. Written sound and voice cues are directions for production. Score previews timing and exports editable projects. It does not render a finished movie.
- **Review in place.** Draw on a frame, pin a comment to a line, or annotate a sound cue. Type `@04` to reference shot four. You can keep notes on the board or submit a batch to a linked conversation.
- **Compare takes.** When a proposal is available, replay the changed interval side by side. **Keep this take** saves a revision. **Discard** leaves the current cut intact.
- **Set defaults.** Lab previews layout settings for new projects. Apply them to the open board separately if you want to change it too.

## Optional chat connection

Score includes a [command-line interface](AGENT.md) for a local coding assistant. The assistant needs access to the same Score folder and library, and its host must supply a stable `CODEX_THREAD_ID`. The editor also works on its own.

In Score, select **Link to chat** and paste the one-time request into the intended conversation. The code expires after ten minutes. **Send all** queues saved comments for that conversation. If the assistant is idle, ask it to check Score. The local app does not start an AI session or call a model provider.

## Where your work lives

The default library is `Documents/Codex/Score Projects` under your home folder. Use `SCORE_DATA` to choose a different private directory for both the app and the CLI. Keep it outside the repository. Stop Score before backing up that directory.

**Project tools → Export project** saves the current storyboard and its media in a portable `.score.json` file. Importing creates a new board. Notes, chat links, revisions, proposed takes and Lab defaults stay in the local library. **Review footage, prompts, scripts and image metadata before sharing an export.**

Score is intended for a single user on their own computer. See [privacy and trust boundaries](SECURITY.md) before importing files or connecting an assistant.

## Development

The UI uses React. A Node server on `127.0.0.1` owns the SQLite library and media files. The CLI and browser share the same frame-based [film model](core/film.mjs). Run the following after installing dependencies.

```sh
npm run build
npm test
npm run test:browser
```

Browser tests use a local installation of Chrome or Playwright Chromium. If neither is available, install Chromium with `npx playwright install chromium`. To select a different Chrome executable, set `CHROME_PATH` to its absolute path. The checks use temporary libraries and a synthetic chat identity. Browser screenshots go into `checks/`.

## Credits and license

Score grew out of a prototype built with [Clap](https://github.com/lyrad9/aimotion/tree/c6ad0332026e8103c6f97ab35a9b121c35daf1c3/clap). The [MIT license](LICENSE) retains the upstream notice for Daryl Ngako and AISANCE. [Third-party notices](NOTICES.md) cover the bundled dependencies, icons and fonts.
