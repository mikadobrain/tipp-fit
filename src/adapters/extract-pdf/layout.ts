/**
 * Lesetext aus den Textstücken einer PDF (Konzept, Abschnitt 7): Zeilen über die y-Koordinaten,
 * Kopf- und Fußzeilen sowie Seitenzahlen entfernen, Absätze an großen Abständen trennen.
 * Ohne pdf.js, damit es sich mit erfundenen Stücken testen lässt.
 */

/** Ein Textstück; Koordinaten wie in der PDF (y wächst nach oben). */
export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Line {
  text: string;
  x: number;
  y: number;
  height: number;
}

/** Abstand, ab dem ein neuer Absatz beginnt: in üblichen Zeilenabständen ... */
const PARAGRAPH_GAP = 1.45;
/** ... oder in Schrifthöhen, falls eine Seite zu wenige Zeilen für einen Zeilenabstand hat. */
const PARAGRAPH_GAP_HEIGHTS = 2.2;
/** Kopf- und Fußzeilenbereich: so viele Zeilen oben und unten je Seite. */
const EDGE_LINES = 2;
const PAGE_NUMBER =
  /^(seite|page|s\.)?\s*[-–—([]?\s*\d{1,4}\s*[-–—)\]]?(\s*(von|of|\/)\s*\d{1,4})?$/i;

/** Unteres Quartil: der übliche Zeilenabstand, auch wenn viele Absätze auf der Seite stehen. */
function lowerQuartile(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 4)] as number;
}

/** Stücke zu Zeilen: gleiche Höhe auf der Seite, von links nach rechts. */
export function itemsToLines(items: readonly PdfTextItem[]): Line[] {
  const pieces = items.filter((i) => i.str.trim().length > 0);
  const sorted = [...pieces].sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: { y: number; height: number; items: PdfTextItem[] }[] = [];
  for (const item of sorted) {
    const h = item.height > 0 ? item.height : 10;
    const line = lines.find((l) => Math.abs(l.y - item.y) <= Math.max(l.height, h) * 0.5);
    if (line) {
      line.items.push(item);
      line.height = Math.max(line.height, h);
    } else {
      lines.push({ y: item.y, height: h, items: [item] });
    }
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((l) => {
      const row = l.items.sort((a, b) => a.x - b.x);
      let text = '';
      let end = -Infinity;
      for (const it of row) {
        const gap = it.x - end;
        if (
          text.length > 0 &&
          gap > l.height * 0.15 &&
          !text.endsWith(' ') &&
          !it.str.startsWith(' ')
        ) {
          text += ' ';
        }
        text += it.str;
        end = it.x + it.width;
      }
      return {
        text: text.replace(/\s+/g, ' ').trim(),
        x: row[0]?.x ?? 0,
        y: l.y,
        height: l.height,
      };
    })
    .filter((l) => l.text.length > 0);
}

/** Vergleichsform für wiederkehrende Zeilen: Zahlen gleich, Groß- und Kleinschreibung egal. */
const lineKey = (text: string) =>
  text.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();

/** Zeilen, die auf mehr als der Hälfte der Seiten oben oder unten gleich vorkommen. */
function runningLines(pages: readonly Line[][]): Set<string> {
  const counts = new Map<string, number>();
  for (const lines of pages) {
    const edge = new Set(
      [...lines.slice(0, EDGE_LINES), ...lines.slice(-EDGE_LINES)].map((l) => lineKey(l.text)),
    );
    for (const key of edge) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const min = Math.max(2, Math.floor(pages.length / 2) + 1);
  return new Set([...counts].filter(([, n]) => n >= min).map(([key]) => key));
}

const endsSentence = (text: string) => /[.!?:;"'»«)]$/.test(text);

/** Absätze in Lesereihenfolge über alle Seiten. */
export function pagesToBlocks(pages: readonly PdfTextItem[][]): string[] {
  const pageLines = pages.map(itemsToLines);
  const running = pages.length >= 2 ? runningLines(pageLines) : new Set<string>();
  const blocks: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length > 0) blocks.push(current.join('\n'));
    current = [];
  };

  for (const all of pageLines) {
    const lines = all.filter((l, i) => {
      const edge = i < EDGE_LINES || i >= all.length - EDGE_LINES;
      return !(edge && (running.has(lineKey(l.text)) || PAGE_NUMBER.test(l.text)));
    });
    const gaps: number[] = [];
    for (let i = 1; i < lines.length; i++) {
      gaps.push((lines[i - 1] as Line).y - (lines[i] as Line).y);
    }
    const step = lowerQuartile(gaps);
    lines.forEach((line, i) => {
      if (i > 0) {
        const prev = lines[i - 1] as Line;
        const gap = prev.y - line.y;
        const bigGap =
          (step > 0 && gap > step * PARAGRAPH_GAP) ||
          gap > Math.max(prev.height, line.height) * PARAGRAPH_GAP_HEIGHTS;
        const sizeChange =
          Math.abs(prev.height - line.height) > Math.min(prev.height, line.height) * 0.3;
        if (bigGap || sizeChange) flush();
      }
      current.push(line.text);
    });
    // Über den Seitenwechsel läuft ein Absatz weiter, solange der Satz nicht zu Ende ist.
    const last = current[current.length - 1];
    if (last !== undefined && endsSentence(last)) flush();
  }
  flush();
  return blocks;
}
