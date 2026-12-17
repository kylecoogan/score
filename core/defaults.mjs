// Durable Score design tokens. No project, session or playback state belongs here.
export const schema = 'score-design/1'
export const groups = [
  [
    'Score layout',
    [
      [
        'lead',
        'First row under the drawings',
        'beat',
        [
          ['beat', 'Purpose first'],
          ['voice', 'Script first'],
          ['motion', 'Action first'],
        ],
      ],
      ['column', 'Minimum shot width', 164, 144, 288, 4, 'px'],
      ['gutter', 'Gap between drawings', 18, 8, 36, 2, 'px'],
      ['padding', 'Space around a line', 6, 3, 14, 1, 'px'],
      ['arc', 'Height of the story arc', 67, 58, 115, 3, 'px'],
    ],
  ],
  [
    'Drawing conventions',
    [
      [
        'art',
        'Empty frame stock',
        'ink',
        [
          ['ink', 'Paper'],
          ['print', 'Graphite'],
          ['blue', 'Blueprint'],
        ],
      ],
      ['weight', 'Camera stroke', 3, 2, 7, 1, 'px'],
      ['wash', 'Intensity shading', 20, 0, 55, 5, '%'],
      ['pin', 'Comment marker', 22, 18, 32, 2, 'px'],
    ],
  ],
  [
    'Reading checks',
    [
      ['wpm', 'Speaking rate', 150, 80, 220, 5, 'wpm'],
      ['breath', 'Pause after a line', 0, 0, 0.8, 0.1, 's'],
      ['hold', 'Minimum shot duration', 1, 0.5, 3, 0.1, 's'],
      ['length', 'Target words per direction', 20, 6, 40, 1, 'words'],
    ],
  ],
  [
    'Typography & timing',
    [
      ['body', 'Direction text', 13, 12, 18, 1, 'px'],
      ['line', 'Script size', 16, 14, 23, 1, 'px'],
      [
        'font',
        'Script lettering',
        'serif',
        [
          ['serif', 'Italic serif'],
          ['sans', 'Sans serif'],
          ['mono', 'Monospace'],
        ],
      ],
      ['track', 'Filmstrip height', 32, 26, 60, 2, 'px'],
      ['step', 'Trim increment', 0.1, 0.05, 0.5, 0.05, 's'],
    ],
  ],
]
const specs = groups.flatMap(([, items]) => items)
export const defaults = Object.freeze(Object.fromEntries(specs.map(([k, , d]) => [k, d])))
export function constants(input = {}) {
  const values = { ...defaults }
  for (const [k, , , low, high, step] of specs) {
    const v = input?.[k]
    if (Array.isArray(low)) {
      if (low.some(([choice]) => v === choice)) values[k] = v
    } else if (Number.isFinite(v))
      values[k] = Number(
        Math.min(high, Math.max(low, low + Math.round((v - low) / step) * step)).toFixed(2),
      )
  }
  return values
}
export const record = (c) => ({ schema, constants: constants(c) })
export function parseRecord(o) {
  if (
    !o ||
    o.schema !== schema ||
    !o.constants ||
    Object.keys(defaults).some((k) => o.constants[k] !== constants(o.constants)[k])
  )
    throw Error('Choose a complete Score constants file with valid values.')
  return constants(o.constants)
}
export const mismatch = (a, b) => Object.keys(defaults).filter((k) => a[k] !== b[k])
const words = (s) => (s || '').match(/[\p{L}\p{N}]+(?:[’'‐-][\p{L}\p{N}]+)*/gu)?.length || 0
export function readingTime(p, design) {
  const length = words(p.data.voice)
  if (!length) return 0
  return Math.ceil(((60 * length) / design.wpm + design.breath - 1e-7) * 10) / 10
}
export function cueWarning(p, k, c) {
  if (k === 'voice') {
    const t = readingTime(p, c)
    if (t > p.data.span) return 'Needs about ' + t + 's'
  } else if (k === 'duration' && p.data.span < c.hold) return 'Below ' + c.hold + 's'
  else if (['beat', 'motion', 'transition'].includes(k) && words(p.data[k]) > c.length)
    return words(p.data[k]) + ' words · aim for ' + c.length
  return ''
}
