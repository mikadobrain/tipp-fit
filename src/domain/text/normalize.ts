/**
 * Normalisierung von Fremdtexten (Konzept, Abschnitt 7): typografische Zeichen auf Tastaturzeichen,
 * Leerraum vereinheitlichen, alte Rechtschreibung modernisieren.
 */
const REPLACEMENTS: ReadonlyArray<[RegExp, string]> = [
  [/[\u201E\u201C\u201D\u00BB\u00AB\u2033]/g, '"'],
  [/[\u201A\u2018\u2019\u203A\u2039\u2032\u0060\u00B4]/g, "'"],
  [/[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]/g, '-'],
  [/\u2026/g, '...'],
  [/\uFB01/g, 'fi'],
  [/\uFB02/g, 'fl'],
  [/\uFB00/g, 'ff'],
  [/\u00AD/g, ''],
  [/[\u00A0\u2007\u202F\u2009\u200A\u2002\u2003]/g, ' '],
  [/\u200B|\u200C|\u200D|\uFEFF/g, ''],
];

/** Häufige Schreibweisen vor 1996 bzw. 1901, die in gemeinfreien Texten vorkommen. */
const OLD_SPELLING: Readonly<Record<string, string>> = {
  daß: 'dass',
  muß: 'muss',
  mußt: 'musst',
  mußte: 'musste',
  mußten: 'mussten',
  laß: 'lass',
  läßt: 'lässt',
  faßte: 'fasste',
  paßte: 'passte',
  wußte: 'wusste',
  wußten: 'wussten',
  gewußt: 'gewusst',
  bißchen: 'bisschen',
  biß: 'biss',
  riß: 'riss',
  schloß: 'schloss',
  Schloß: 'Schloss',
  Fluß: 'Fluss',
  Kuß: 'Kuss',
  Nuß: 'Nuss',
  Schluß: 'Schluss',
  Schuß: 'Schuss',
  Roß: 'Ross',
  Faß: 'Fass',
  naß: 'nass',
  gewiß: 'gewiss',
  ißt: 'isst',
  Thür: 'Tür',
  Thüre: 'Tür',
  Thier: 'Tier',
  Thiere: 'Tiere',
  Theil: 'Teil',
  theilen: 'teilen',
  Noth: 'Not',
  roth: 'rot',
  rothe: 'rote',
  rothen: 'roten',
  Muth: 'Mut',
  that: 'tat',
  thaten: 'taten',
  thun: 'tun',
  thut: 'tut',
  Thal: 'Tal',
  Thurm: 'Turm',
  Thor: 'Tor',
  Thau: 'Tau',
  gieng: 'ging',
  giengen: 'gingen',
  hieng: 'hing',
  fieng: 'fing',
  giebt: 'gibt',
  seyn: 'sein',
  bey: 'bei',
  Brod: 'Brot',
};

const OLD_SPELLING_RE = new RegExp(
  `(?<![\\p{L}])(${Object.keys(OLD_SPELLING).join('|')})(?![\\p{L}])`,
  'gu',
);

export function normalizeText(raw: string): string {
  let text = raw.normalize('NFC');
  for (const [pattern, replacement] of REPLACEMENTS) text = text.replace(pattern, replacement);
  // Silbentrennung am Zeilenende zusammenführen: "Mär-\nchen" -> "Märchen"
  text = text.replace(/(\p{Ll})-\n\s*(\p{Ll})/gu, '$1$2');
  return text;
}

export function modernizeSpelling(text: string): string {
  return text.replace(OLD_SPELLING_RE, (word) => OLD_SPELLING[word] ?? word);
}

/** Leerraum innerhalb eines Absatzes zu einfachen Leerzeichen zusammenfassen. */
export function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** Zerlegt Text in Absätze (Leerzeilen trennen). */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map(collapseWhitespace)
    .filter((p) => p.length > 0);
}
