/** Eine Zeile der festen Tippzeile: `start` inklusive, `end` exklusive. */
export interface LineRange {
  start: number;
  end: number;
}

/** Höchstzahl Zeichen je Zeile, ohne das Leerzeichen oder Enter am Zeilenende. */
export const LINE_WIDTH = 30;

/**
 * Bricht einen Übungstext für die feste Tippzeile um: an Wortgrenzen, höchstens
 * `width` Zeichen je Zeile. Das Leerzeichen oder Enter am Ende gehört zur Zeile,
 * weil es noch getippt wird. Enter (`\n`) erzwingt einen Umbruch. Ein Wort, das
 * länger als eine Zeile ist, wird hart getrennt.
 */
export function wrapLines(text: string, width: number = LINE_WIDTH): LineRange[] {
  const lines: LineRange[] = [];
  let start = 0;
  while (start < text.length) {
    let end = start + width;
    const newline = text.indexOf('\n', start);
    if (newline !== -1 && newline <= end) {
      end = newline + 1;
    } else if (end >= text.length) {
      end = text.length;
    } else if (text[end] === ' ') {
      end += 1;
    } else {
      const space = text.lastIndexOf(' ', end - 1);
      if (space >= start) end = space + 1;
    }
    lines.push({ start, end });
    start = end;
  }
  return lines;
}

/** Zeile, in der eine Position liegt; hinter dem Text die letzte Zeile. */
export function lineAt(lines: readonly LineRange[], pos: number): LineRange | undefined {
  return lines.find((l) => pos >= l.start && pos < l.end) ?? lines[lines.length - 1];
}

/**
 * Ersetzt das Leerzeichen am Ende jeder Zeile (außer der letzten) durch Enter.
 * Der Umbruch bleibt dabei an derselben Stelle.
 */
export function withReturns(text: string, width: number = LINE_WIDTH): string {
  const chars = [...text];
  const lines = wrapLines(text, width);
  for (const line of lines.slice(0, -1)) {
    if (chars[line.end - 1] === ' ') chars[line.end - 1] = '\n';
  }
  return chars.join('');
}
