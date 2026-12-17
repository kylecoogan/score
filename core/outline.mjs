export function outline(script, duration) {
  const scenes = []
  let pending = null,
    n = 0
  for (const line of script
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)) {
    if (/^#+\s/.test(line)) {
      pending = line.replace(/^#+\s+/, '')
      continue
    }
    if (pending || !scenes.length) {
      scenes.push({ title: pending || 'Opening', shots: [] })
      pending = null
    }
    const split = line.indexOf('|')
    const title =
      split > 0
        ? line.slice(0, split).trim()
        : line
            .split(/\s+/)
            .slice(0, 5)
            .join(' ')
            .replace(/[.!?,]+$/, '')
            .slice(0, 76)
    scenes.at(-1).shots.push({
      title: title || 'Shot ' + ++n,
      duration,
      voice: split >= 0 ? line.slice(split + 1).trim() : line,
    })
  }
  return scenes.length
    ? scenes
    : [{ title: pending || 'Opening', shots: [{ title: 'First shot', duration }] }]
}
