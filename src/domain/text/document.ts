/**
 * Rohtext einer Quelle (Konzept, Abschnitt 7): Jeder Format-Adapter liefert Absätze in
 * Lesereihenfolge. Normalisierung und Segmentierung laufen danach für alle Formate gleich.
 */
export interface RawDocument {
  title: string;
  blocks: string[];
}

/**
 * Warum ein Import scheitert: Datei- und Formatfehler, Weblinks (nicht erlaubt, nicht gefunden,
 * Netz), Zeitlimit.
 */
export type ExtractError =
  | 'unsupported'
  | 'tooLarge'
  | 'encrypted'
  | 'noText'
  | 'broken'
  | 'timeout'
  | 'notAllowed'
  | 'notFound'
  | 'network';

export type ExtractResult = { ok: true; doc: RawDocument } | { ok: false; error: ExtractError };

/** Dateiformate, die der Import versteht. */
export type ImportFormat = 'txt' | 'md' | 'pdf' | 'epub';

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04]; // PK..

function startsWith(head: Uint8Array, magic: readonly number[]): boolean {
  return magic.every((b, i) => head[i] === b);
}

/** Sieht der Anfang nach Text aus? Keine Steuerzeichen außer Tab und Zeilenumbruch. */
function looksLikeText(head: Uint8Array): boolean {
  for (const b of head) {
    if (b === 0) return false;
    if (b < 0x09 || (b > 0x0d && b < 0x20 && b !== 0x1b)) return false;
  }
  return true;
}

/**
 * Format aus Dateiinhalt und Namen. Die ersten Bytes entscheiden vor der Endung, damit eine
 * umbenannte Datei nicht im falschen Parser landet. Null: nicht unterstützt.
 */
export function detectFormat(name: string, type: string, head: Uint8Array): ImportFormat | null {
  const lower = name.toLowerCase();
  if (startsWith(head, PDF_MAGIC)) return 'pdf';
  if (startsWith(head, ZIP_MAGIC)) {
    return lower.endsWith('.epub') || type === 'application/epub+zip' ? 'epub' : null;
  }
  if (!looksLikeText(head)) return null;
  if (/\.(md|markdown)$/.test(lower) || type === 'text/markdown') return 'md';
  return 'txt';
}

/** Titel aus dem Dateinamen: ohne Endung, Unterstriche als Leerzeichen. */
export function titleFromFileName(name: string): string {
  const base = name.replace(/\.[^.]{1,9}$/, '').replace(/[_]+/g, ' ');
  return base.trim() || 'Eigener Text';
}

/**
 * Text eines Dokuments für die Segmentierung: Absätze durch Leerzeilen getrennt. Ist er länger
 * als `maxChars`, endet er am letzten ganzen Absatz davor.
 */
export function documentText(
  doc: RawDocument,
  maxChars: number,
): { text: string; truncated: boolean } {
  const parts: string[] = [];
  let length = 0;
  for (const block of doc.blocks) {
    const b = block.trim();
    if (b.length === 0) continue;
    const add = b.length + (parts.length > 0 ? 2 : 0);
    if (length + add > maxChars) return { text: parts.join('\n\n'), truncated: true };
    parts.push(b);
    length += add;
  }
  return { text: parts.join('\n\n'), truncated: false };
}

/**
 * Markdown zu lesbarem Text: Überschriften- und Listenzeichen, Hervorhebungen, Links und Code
 * entfernen. Kein vollständiger Parser, aber genug für Notizen und README-Dateien.
 */
export function markdownToText(md: string): string {
  return md
    .replace(/^```[^\n]*\n[\s\S]*?^```\s*$/gm, '') // Codeblöcke
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '') // Bilder
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') // Links
    .replace(/^\s{0,3}#{1,6}\s+/gm, '') // Überschriften
    .replace(/^\s{0,3}>\s?/gm, '') // Zitate
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '') // Listen
    .replace(/^\s*(?:[-*_]\s*){3,}$/gm, '') // Trennlinien
    .replace(/`([^`]+)`/g, '$1')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(?<![\p{L}\d])([*_])(.+?)\1(?![\p{L}\d])/gu, '$2');
}

/** Absätze aus reinem Text (Leerzeilen trennen). */
export function textBlocks(text: string): string[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter((b) => b.length > 0);
}
