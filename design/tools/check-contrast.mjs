#!/usr/bin/env node
/**
 * Prüft die Lesbarkeit aller Themes: Kontrast nach WCAG 2.2 und Abstand der Fingerfarben.
 * Aufruf: node design/tools/check-contrast.mjs   (Exit-Code 1, wenn eine Regel verletzt ist)
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../src/ui/theme/', import.meta.url);
const read = (rel) => readFileSync(fileURLToPath(new URL(rel, root)), 'utf8');

/** Liest alle Custom Properties aus einer CSS-Datei. */
function parseTokens(css) {
  const tokens = {};
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) tokens[m[1]] = m[2].trim();
  return tokens;
}

function resolve(tokens, name, depth = 0) {
  const value = tokens[name];
  if (value === undefined || depth > 8) return undefined;
  const ref = value.match(/^var\((--[\w-]+)\)$/);
  return ref ? resolve(tokens, ref[1], depth + 1) : value;
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

function luminance([r, g, b]) {
  const lin = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [l1, l2] = [luminance(hexToRgb(a)), luminance(hexToRgb(b))].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

/** CIE76-Abstand im Lab-Raum; ab etwa 20 gut unterscheidbar. */
function deltaE(a, b) {
  const lab = (hex) => {
    const [r, g, b2] = hexToRgb(hex).map((c) => {
      const s = c / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    const x = (r * 0.4124 + g * 0.3576 + b2 * 0.1805) / 0.95047;
    const y = r * 0.2126 + g * 0.7152 + b2 * 0.0722;
    const z = (r * 0.0193 + g * 0.1192 + b2 * 0.9505) / 1.08883;
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  };
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const FINGERS = ['--f-pinky', '--f-ring', '--f-middle', '--f-index-l', '--f-index-r', '--f-thumb'];

/** [Vordergrund, Hintergrund, Mindestkontrast, Beschreibung] */
const PAIRS = [
  ['--ink', '--bg', 4.5, 'Text auf Hintergrund'],
  ['--ink', '--card', 4.5, 'Text auf Karte'],
  ['--muted', '--card', 4.5, 'Nebentext auf Karte'],
  ['--muted', '--bg', 4.5, 'Nebentext auf Hintergrund'],
  ['--accent-ink', '--accent', 4.5, 'Haupt-Button'],
  ['--good', '--card', 3, 'Erfolgsfarbe (Symbole)'],
  ['--bad', '--card', 4.5, 'Fehlertext'],
  ['--focus', '--bg', 3, 'Fokusrahmen auf Hintergrund'],
  ['--focus', '--card', 3, 'Fokusrahmen auf Karte'],
  ['--tl-ink', '--tl-bg', 7, 'Übungstext'],
  ['--tl-current-ink', '--tl-current-bg', 7, 'Aktueller Buchstabe'],
  ['--tl-current-line', '--tl-current-bg', 3, 'Markierung aktueller Buchstabe'],
  ['--tl-done', '--tl-bg', 3, 'Schon getippt (bewusst blasser)'],
  ['--tl-error', '--tl-bg', 4.5, 'Fehler im Text'],
  ['--key-off-ink', '--key-off', 4.5, 'Sondertasten'],
  ['--key-target-ring', '--kb-frame', 3, 'Zieltaste auf Tastaturrahmen'],
  ['--key-target-ring', '--key-target-inner', 3, 'Zieltaste: äußerer gegen inneren Ring'],
  ...FINGERS.map((f) => ['--key-ink', f, 7, `Tastenbeschriftung auf ${f}`]),
];

const themes = { standard: {}, forest: {}, ocean: {}, night: {} };
const base = parseTokens(read('tokens.css'));
for (const name of Object.keys(themes)) {
  themes[name] =
    name === 'standard' ? base : { ...base, ...parseTokens(read(`themes/${name}.css`)) };
}

let failures = 0;
for (const [name, tokens] of Object.entries(themes)) {
  console.log(`\n${name}${name === 'standard' ? ' (bisheriges Aussehen, nur zur Info)' : ''}`);
  for (const [fg, bg, min, label] of PAIRS) {
    const a = resolve(tokens, fg);
    const b = resolve(tokens, bg);
    if (!a?.startsWith('#') || !b?.startsWith('#')) continue;
    const ratio = contrast(a, b);
    const ok = ratio >= min;
    if (!ok && name !== 'standard') failures++;
    console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${ratio.toFixed(2).padStart(5)} >= ${min}  ${label}`);
  }
  let minDelta = Infinity;
  let minPair = '';
  for (let i = 0; i < FINGERS.length; i++) {
    for (let j = i + 1; j < FINGERS.length; j++) {
      const d = deltaE(resolve(tokens, FINGERS[i]), resolve(tokens, FINGERS[j]));
      if (d < minDelta) [minDelta, minPair] = [d, `${FINGERS[i]} / ${FINGERS[j]}`];
    }
  }
  const ok = minDelta >= 20;
  if (!ok && name !== 'standard') failures++;
  console.log(
    `  ${ok ? 'ok  ' : 'FAIL'} ${minDelta.toFixed(1).padStart(5)} >= 20   Fingerfarben (${minPair})`,
  );
}

console.log(failures === 0 ? '\nAlles lesbar.' : `\n${failures} Regel(n) verletzt.`);
process.exit(failures === 0 ? 0 : 1);
