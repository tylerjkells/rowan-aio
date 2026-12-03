import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'fs'

// The phone copies the desktop's palettes so a theme picked on the PC looks
// the same there. The desktop's values are the ones checked for contrast, so
// a colour changed on one side has to change on the other.

const THEMES = ['studio', 'rowan', 'slate', 'paper', 'notion', 'ios']
const COLOR = /^--(ink|bg|line|accent|on-|ok$|warn$|danger|knob)/

function palette(css: string, theme: string): Record<string, string> {
  const head = theme === 'studio' ? ':root {' : `:root[data-theme='${theme}'] {`
  const start = css.indexOf(head)
  assert.ok(start >= 0, `no ${theme} block`)
  const body = css.slice(start, css.indexOf('\n}', start))
  const out: Record<string, string> = {}
  for (const m of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) if (COLOR.test(m[1])) out[m[1]] = m[2].trim()
  return out
}

test('the phone themes use the desktop colours', () => {
  const desktop = readFileSync('src/renderer/src/styles.css', 'utf8')
  const phone = readFileSync('mobile/src/themes.css', 'utf8')
  for (const theme of THEMES) {
    assert.deepEqual(palette(phone, theme), palette(desktop, theme), `${theme} differs`)
  }
})
