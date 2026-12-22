// Contrastes WCAG AA des variables de src/index.css, dans les deux modes de couleur (normal et daltonien).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync('src/index.css', 'utf8')
const read = (selector: string) => {
  const block = css.slice(css.indexOf(selector)).split('}')[0]
  return Object.fromEntries([...block.matchAll(/--c-([a-z-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]))
}
const normal = read(':root {')
const modes = { normal, daltonien: { ...normal, ...read(":root[data-colors='daltonien']") } }

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe.each(Object.entries(modes))('contrastes, couleurs « %s »', (_name, c) => {
  const TEXT: [string, string][] = [
    ...['page', 'surface', 'tint', 'stripe', 'accent-soft'].flatMap((bg) => [['ink', bg], ['muted', bg], ['accent-ink', bg]] as [string, string][]),
    ['accent-contrast', 'accent'], ['mention', 'surface'], ['mention', 'page'], ['button-ink', 'button'], ['nav-ink', 'nav'], ['nav-muted', 'nav'], ['nav-ink', 'nav-hover'], ['accent-contrast', 'accent-hover'],
    ...['ok', 'warn', 'danger', 'info'].flatMap((t) => [[`${t}-on`, `${t}-bg`], [t, 'surface'], [t, 'stripe'], [t, 'page']] as [string, string][]),
  ]
  it.each(TEXT)('texte %s sur %s : 4,5:1 au moins', (fg, bg) => expect(ratio(c[fg], c[bg])).toBeGreaterThanOrEqual(4.5))

  const SHAPES: [string, string][] = [['control', 'surface'], ['control', 'page'], ['nav-muted', 'nav'], ['brand-orange', 'nav'], ...['ok', 'warn', 'danger', 'info'].map((t) => [`${t}-line`, 'surface'] as [string, string]), ['chart', 'surface'], ['chart-now', 'surface']]
  it.each(SHAPES)('contour %s sur %s : 3:1 au moins', (fg, bg) => expect(ratio(c[fg], c[bg])).toBeGreaterThanOrEqual(3))
})
