/**
 * Baut content/corpus/sentences.de.json aus gemeinfreien Texten (Project Gutenberg).
 *
 *   npx tsx scripts/build-sentences.ts <quelle.txt> [<quelle.txt> ...]
 *
 * Schritte: Gutenberg-Rahmen entfernen, normalisieren, alte Rechtschreibung modernisieren,
 * in Sätze zerlegen, kindgerecht filtern, Dubletten entfernen, nach Länge ausgewogen auswählen.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { modernizeSpelling, normalizeText, paragraphs } from '../src/domain/text/normalize';
import { isUsableSentence, sentencesOf, wordsOf } from '../src/domain/text/segments';

/** Wörter, die in Sätzen für Kinder von 8 bis 12 nicht vorkommen sollen. */
const BLOCKLIST = new Set(
  [
    'tot',
    'tote',
    'toten',
    'totes',
    'töten',
    'tötete',
    'töteten',
    'getötet',
    'tod',
    'todes',
    'blut',
    'blutig',
    'blutige',
    'blutigen',
    'mord',
    'mörder',
    'morden',
    'ermorden',
    'ermordet',
    'umbringen',
    'umgebracht',
    'brachte',
    'leiche',
    'leichen',
    'galgen',
    'henker',
    'hinrichten',
    'schlachten',
    'geschlachtet',
    'erstechen',
    'erstach',
    'erstochen',
    'verbrannt',
    'verbrennen',
    'sterben',
    'starb',
    'starben',
    'gestorben',
    'erhängen',
    'erhängt',
    'gift',
    'vergiftet',
    'kopf',
    'köpfe',
    'abhauen',
    'abgehauen',
    'fressen',
    'fraß',
    'gefressen',
    'teufel',
    'hölle',
    'schlagen',
    'schlug',
    'geschlagen',
    'prügel',
    'peitsche',
    'wein',
    'betrunken',
    'rausch',
    'heiraten',
    'heiratete',
    'braut',
    'bräutigam',
    'hochzeit',
    'nackt',
    'küsste',
    'kuss',
  ].map((w) => w.toLowerCase()),
);

/**
 * Wörter mit langem Einzelvokal vor ß sind auch heute richtig (groß, Fuß).
 * Andere ß nach einzelnem Vokal sind fast immer alte Schreibung (muß, Fluß) -> Satz verwerfen.
 */
const LONG_VOWEL_SZ = new Set([
  'groß',
  'große',
  'großen',
  'großer',
  'großes',
  'größer',
  'größte',
  'größten',
  'fuß',
  'füße',
  'füßen',
  'gruß',
  'grüße',
  'grüßen',
  'grüßte',
  'begrüßen',
  'begrüßte',
  'spaß',
  'maß',
  'straße',
  'straßen',
  'aß',
  'saß',
  'saßen',
  'fraß',
  'vergaß',
  'soße',
  'schoß',
  'stoß',
  'stoßen',
  'stieß',
  'kloß',
  'bloß',
  'süß',
  'süße',
  'süßen',
  'süßes',
  'maße',
  'gemäß',
  'blöße',
  'büßen',
  'büßte',
  'spießen',
  'fließen',
]);

function hasOldSz(words: readonly string[]): boolean {
  return words.some(
    (w) => /[^aeiouäöü][aeiouäöü]ß/iu.test(w) && !LONG_VOWEL_SZ.has(w.toLowerCase()),
  );
}

/** Plattdeutsche Märchen (z.B. Hase und Igel) erkennen und auslassen. */
const DIALECT = new Set([
  'de',
  'un',
  'dat',
  'wat',
  'nich',
  'ick',
  'ik',
  'uut',
  'hadd',
  'harr',
  'wöör',
  'wedder',
  'üm',
  'he',
  'sik',
  'mi',
  'di',
  'wi',
  'op',
  'up',
  'kümmt',
  'seggt',
  'sä',
  'syn',
  'syner',
  'fru',
  'een',
  'twee',
]);

function stripGutenbergFrame(text: string): string {
  const start = text.search(/\*\*\* ?START OF (?:THE|THIS) PROJECT GUTENBERG/i);
  const end = text.search(/\*\*\* ?END OF (?:THE|THIS) PROJECT GUTENBERG/i);
  const body = text.slice(start >= 0 ? text.indexOf('\n', start) : 0, end >= 0 ? end : undefined);
  return body
    .replace(/\[Illustration[^\]]*\]/g, '')
    .replace(/\[[^\]]{0,80}\]/g, '')
    .replace(/~/g, '')
    .replace(/_/g, '');
}

function wantSentence(s: string): boolean {
  if (!isUsableSentence(s, { minLength: 18, maxLength: 100 })) return false;
  const words = wordsOf(s);
  if (words.length < 4 || words.length > 16) return false;
  if (words.some((w) => BLOCKLIST.has(w.toLowerCase()))) return false;
  if (words.some((w) => w.length > 16)) return false;
  // Überschriften und Abkürzungsketten
  if (/\b\p{Lu}{3,}\b/u.test(s) || /\b[IVX]+\.\s/.test(s)) return false;
  if (hasOldSz(words)) return false;
  if (words.some((w) => DIALECT.has(w.toLowerCase()))) return false;
  if (s.includes('--') || s.includes("'s ")) return false;
  if (/\bth\p{L}/iu.test(s)) return false;
  // Seltene Zeichen, die erst ganz spät oder nie geübt werden
  if (/[0-9§$%&/()=+*#<>|~@€]/.test(s)) return false;
  return true;
}

function main() {
  const files = process.argv.slice(2);
  if (files.length === 0) {
    console.error('Aufruf: npx tsx scripts/build-sentences.ts <quelle.txt> [...]');
    process.exit(1);
  }
  const sources: { file: string; sentences: number }[] = [];
  const seen = new Set<string>();
  const all: string[] = [];

  for (const file of files) {
    const raw = readFileSync(file, 'utf8');
    const text = modernizeSpelling(normalizeText(stripGutenbergFrame(raw)));
    let count = 0;
    for (const paragraph of paragraphs(text)) {
      for (const sentence of sentencesOf(paragraph)) {
        const s = sentence.replace(/\s+/g, ' ').trim();
        const key = s.toLowerCase();
        if (seen.has(key) || !wantSentence(s)) continue;
        seen.add(key);
        all.push(s);
        count++;
      }
    }
    sources.push({ file: basename(file), sentences: count });
  }

  // Ausgewogen nach Länge: kurze Sätze bevorzugt, aber alle Längen vertreten.
  const buckets = new Map<number, string[]>();
  for (const s of all) {
    const bucket = Math.min(4, Math.floor(s.length / 20));
    buckets.set(bucket, [...(buckets.get(bucket) ?? []), s]);
  }
  const limits = [600, 600, 500, 300, 200];
  const sentences = [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([bucket, list]) => list.slice(0, limits[bucket] ?? 100));

  const output = {
    source:
      'Gemeinfreie Texte von Project Gutenberg, Schreibweise modernisiert und für Kinder gefiltert: ' +
      sources.map((s) => `${s.file} (${s.sentences} Sätze)`).join(', '),
    sentences,
  };
  writeFileSync('content/corpus/sentences.de.json', JSON.stringify(output, null, 1) + '\n');
  console.log(`${sentences.length} Sätze geschrieben (${all.length} geeignet).`);
}

main();
