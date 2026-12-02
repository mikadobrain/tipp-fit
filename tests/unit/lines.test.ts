import { describe, expect, it } from 'vitest';
import { lineAt, LINE_WIDTH, withReturns, wrapLines } from '../../src/domain/text/lines';

const texts = [
  'fff jjj fff jjj',
  'Es war einmal ein König, der hatte drei Töchter, die waren alle schön.',
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa bb cc',
  'ein zwei\ndrei vier fünf',
  'x '.repeat(40).trim(),
];

const slice = (t: string, r: { start: number; end: number }) => t.slice(r.start, r.end);

describe('feste Tippzeile', () => {
  it('deckt den Text lückenlos ab und hält die Breite ein', () => {
    for (const text of texts) {
      const lines = wrapLines(text);
      expect(lines.map((l) => slice(text, l)).join('')).toBe(text);
      for (const l of lines) {
        const content = slice(text, l).replace(/[ \n]$/, '');
        expect(content.length).toBeLessThanOrEqual(LINE_WIDTH);
        expect(l.end).toBeGreaterThan(l.start);
      }
    }
  });

  it('bricht an Wortgrenzen um, Leerzeichen am Ende gehört zur Zeile', () => {
    const text = 'Es war einmal ein König, der hatte drei Töchter, die waren alle schön.';
    const lines = wrapLines(text).map((l) => slice(text, l));
    expect(lines).toEqual([
      'Es war einmal ein König, der ',
      'hatte drei Töchter, die waren ',
      'alle schön.',
    ]);
  });

  it('trennt zu lange Wörter hart und folgt Enter im Text', () => {
    const long = wrapLines('a'.repeat(45));
    expect(long.map((l) => l.end - l.start)).toEqual([30, 15]);
    const text = 'ein zwei\ndrei';
    expect(wrapLines(text).map((l) => slice(text, l))).toEqual(['ein zwei\n', 'drei']);
  });

  it('setzt Enter ans Zeilenende, ohne den Umbruch zu verschieben', () => {
    for (const text of texts) {
      const returned = withReturns(text);
      expect(returned.length).toBe(text.length);
      expect(wrapLines(returned)).toEqual(wrapLines(text));
      const lines = wrapLines(returned);
      for (const l of lines.slice(0, -1)) {
        const last = returned[l.end - 1];
        if (text[l.end - 1] === ' ') expect(last).toBe('\n');
      }
      expect(returned.endsWith('\n')).toBe(false);
    }
  });

  it('findet die Zeile zur Position', () => {
    const text = 'Es war einmal ein König, der hatte drei Töchter';
    const lines = wrapLines(text);
    expect(lineAt(lines, 0)).toBe(lines[0]);
    expect(lineAt(lines, 29)).toBe(lines[1]);
    expect(lineAt(lines, text.length)).toBe(lines[lines.length - 1]);
  });
});
