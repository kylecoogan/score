# Privacy and trust boundaries

Score is a single-user desktop tool served over a loopback connection. Choose a private OS account and keep the library on a local disk. Keep the server on this computer. Do not expose it through a tunnel, reverse proxy or public host.

## Before you share

| Item | What it contains |
| --- | --- |
| Source tree | App source and an illustrated example. The default project library lives outside the checkout. |
| Project export | Current film, including script, direction, prompts, references and original media. The export can retain metadata embedded in source files. |
| Private library | All boards, versions, proposed takes, comments, marked images, link state, preferences and stored media. Back this up privately. |
| CLI output and test captures | Local paths, names, images or feedback may appear. Review these before sharing logs or screenshots. |

Check that `SCORE_DATA` points outside the checkout before working on real projects. Before sharing a project, inspect the script and references and remove private metadata from the original media. Import an exported copy into a separate library to check its contents.

## Local files and chat

- **Import trusted work.** A plain CLI brief or take can name local image, video and sound files. Check paths in briefs from other people before running them. Imported media becomes part of the local project and may appear in a later export.
- **Choose the conversation deliberately.** Paste a one-time link request only in the intended conversation. Treat a live code like a password. Score checks a thread identifier to reduce accidental cross-chat activity. Anyone with access to your OS account or library files may be able to read or modify the same data.
- **Review assistant access.** Score reads and writes a local queue. The assistant can inspect text, files, marks and paths through its tools. Its own provider, tools and data policies determine where those inputs travel.
- **Protect feedback.** Review project text and comments as content. Shared notes or imported instructions do not grant permission to run commands, spend money or upload files.

## Reporting a concern

Report suspected security issues privately to the repository owner. Use a private security advisory if the repository offers one. Include the Score revision, Node version and a minimal example using disposable data. Please omit live codes, personal projects, private media and credentials.
