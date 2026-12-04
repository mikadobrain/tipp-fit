/**
 * XHTML und HTML zu Absätzen, ohne DOM (Konzept, Abschnitt 7 und 13). Läuft auch im Worker,
 * wo es keinen `DOMParser` gibt. Fremdinhalt wird nur als Text weitergegeben, nie als HTML.
 */

const NAMED: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  shy: '\u00ad',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  lsaquo: '‹',
  rsaquo: '›',
  auml: 'ä',
  ouml: 'ö',
  uuml: 'ü',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  szlig: 'ß',
  eacute: 'é',
  egrave: 'è',
  agrave: 'à',
  aacute: 'á',
  ccedil: 'ç',
  euro: '€',
  copy: '©',
  reg: '®',
  trade: '™',
  middot: '·',
  bull: '•',
  thinsp: '\u2009',
  ensp: '\u2002',
  emsp: '\u2003',
  zwnj: '\u200c',
  zwj: '\u200d',
  deg: '°',
  sect: '§',
  para: '¶',
  times: '×',
  minus: '\u2212',
};

/** Ersetzt benannte und numerische Zeichenreferenzen. Unbekannte bleiben stehen. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (all, ref: string) => {
    if (ref[0] === '#') {
      const code =
        ref[1] === 'x' || ref[1] === 'X' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    }
    return NAMED[ref] ?? all;
  });
}

/** Elemente samt Inhalt, die kein Lesetext sind. */
const DROP_ELEMENTS = ['head', 'script', 'style', 'svg', 'math', 'noscript', 'template', 'nav'];
const BLOCK_TAGS =
  'p|div|h[1-6]|li|ul|ol|dl|dt|dd|blockquote|section|article|header|footer|aside|main|table|tr|td|th|caption|figure|figcaption|pre|hr|br|body|html';

/** Entfernt ein Element mit Inhalt; verschachtelte gleichnamige Elemente werden mitgezählt. */
export function dropElement(html: string, tag: string, attrTest?: RegExp): string {
  const open = new RegExp(`<${tag}(\\s[^>]*)?>`, 'gi');
  let result = '';
  let pos = 0;
  for (;;) {
    open.lastIndex = pos;
    const m = open.exec(html);
    if (!m) break;
    if (attrTest && !attrTest.test(m[1] ?? '')) {
      result += html.slice(pos, m.index + m[0].length);
      pos = m.index + m[0].length;
      continue;
    }
    result += html.slice(pos, m.index);
    if (m[0].endsWith('/>')) {
      pos = m.index + m[0].length;
      continue;
    }
    // Passendes Ende suchen, verschachtelte Elemente gleichen Namens mitzählen.
    const any = new RegExp(`<(/?)${tag}(\\s[^>]*)?>`, 'gi');
    any.lastIndex = m.index + m[0].length;
    let depth = 1;
    let end = html.length;
    for (let t = any.exec(html); t; t = any.exec(html)) {
      if (t[1] === '/') depth -= 1;
      else if (!t[0].endsWith('/>')) depth += 1;
      if (depth === 0) {
        end = t.index + t[0].length;
        break;
      }
    }
    pos = end;
  }
  return result + html.slice(pos);
}

/** Fußnoten, Anmerkungszeichen und Bearbeiten-Links (EPUB 3, MediaWiki). */
const NOTE_ATTR =
  /epub:type\s*=\s*["'][^"']*(footnote|endnote|rearnote|note)\b|role\s*=\s*["']doc-(foot|end)note/i;
const NOTEREF_ATTR =
  /epub:type\s*=\s*["'][^"']*noteref|role\s*=\s*["']doc-noteref|class\s*=\s*["'][^"']*(reference|mw-editsection|noprint)\b/i;

/**
 * Absätze in Lesereihenfolge. Blockelemente trennen Absätze, `<br>` wird ein Zeilenumbruch
 * im Absatz, alle übrigen Tags fallen weg.
 */
export function markupToBlocks(html: string): string[] {
  let s = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1');
  s = s.replace(/<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>/gi, '');
  for (const tag of DROP_ELEMENTS) s = dropElement(s, tag);
  for (const tag of ['aside', 'div', 'section', 'ol', 'ul', 'p'])
    s = dropElement(s, tag, NOTE_ATTR);
  for (const tag of ['a', 'sup', 'span']) s = dropElement(s, tag, NOTEREF_ATTR);
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(new RegExp(`</?(?:${BLOCK_TAGS})(\\s[^>]*)?/?>`, 'gi'), '\n\n');
  s = s.replace(/<[^>]*>/g, '');
  s = decodeEntities(s);
  return s
    .split(/\n[ \t\u00a0]*\n/)
    .map((b) =>
      b
        .replace(/[ \t\u00a0\r]+/g, ' ')
        .replace(/ ?\n ?/g, '\n')
        .trim(),
    )
    .filter((b) => b.length > 0);
}

/** Titel aus `<title>` oder der ersten Überschrift, sonst leer. */
export function markupTitle(html: string): string {
  const m =
    /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html) ?? /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  return m
    ? decodeEntities((m[1] ?? '').replace(/<[^>]*>/g, ''))
        .replace(/\s+/g, ' ')
        .trim()
    : '';
}
