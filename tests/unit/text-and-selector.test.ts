import { describe, expect, it } from 'vitest';
import { modernizeSpelling, normalizeText } from '../../src/domain/text/normalize';
import {
  buildCharIndex,
  isUsableSentence,
  minLessonFor,
  pairsOf,
  rerateSegment,
  segmentText,
} from '../../src/domain/text/segments';
import { lessonRank } from '../../src/domain/course/course';
import { eligibleCandidates, occurrences, selectUnits } from '../../src/domain/selection/selector';
import { sfc32 } from '../../src/domain/random/random';
import { course, layout } from '../helpers';

describe('Normalisierung', () => {
  it('ersetzt typografische Zeichen durch Tastaturzeichen', () => {
    const raw = ['\u201EHallo\u201C', '\u2013', 'Ende\u2026', '\uFB01x'].join(' ');
    expect(normalizeText(raw)).toBe('"Hallo" - Ende... fix');
  });

  it('modernisiert alte Schreibweisen, lässt richtige stehen', () => {
    expect(modernizeSpelling('Ich weiß, daß er muß.')).toBe('Ich weiß, dass er muss.');
    expect(modernizeSpelling('Die Thür ist groß.')).toBe('Die Tür ist groß.');
  });

  it('fügt Silbentrennung am Zeilenende zusammen', () => {
    expect(normalizeText('Mär-\nchen')).toBe('Märchen');
  });
});

describe('Segmente', () => {
  const index = buildCharIndex(course);

  it('bestimmt die früheste Lektion je Text', () => {
    expect(minLessonFor(index, 'fj')).toBe(0);
    expect(minLessonFor(index, 'das')).toBe(3);
    expect(minLessonFor(index, 'Das')).toBe(course.shiftLessonIndex);
    // Werte sind Ränge in der Kursreihenfolge: Enter (Index 28) steht in Welt 3 vor der Prüfung.
    expect(minLessonFor(index, 'mit')).toBe(lessonRank(course, 15));
    expect(lessonRank(course, 15)).toBe(16);
    expect(minLessonFor(index, 'Preis: 5 €')).toBeGreaterThan(9000);
  });

  it('bewertet gespeicherte Segmente nach einer Kursänderung neu', () => {
    const [word] = segmentText('Mit', course, layout, { sourceId: 'x', source: 'own' });
    const stale = { ...word!, minLesson: 15, minLessonLower: 15 };
    const fresh = rerateSegment(stale, index, layout);
    expect(fresh.minLessonLower).toBe(16);
    expect(rerateSegment(fresh, index, layout)).toBe(fresh);
  });

  it('erkennt Buchstabenpaare ohne Leerzeichen', () => {
    expect(pairsOf('Die Eis').sort()).toEqual(['di', 'ei', 'ie', 'is']);
  });

  it('akzeptiert nur ordentliche Sätze', () => {
    expect(isUsableSentence('Der Hund läuft in den Wald.')).toBe(true);
    expect(isUsableSentence('der Hund läuft in den Wald.')).toBe(false);
    expect(isUsableSentence('Zu kurz.')).toBe(false);
    expect(isUsableSentence('Er sagte "hallo.')).toBe(false);
  });

  it('zerlegt eigenen Text in Wörter mit Häufigkeit und Sätze', () => {
    const text =
      'Die Katze schläft. Die Katze träumt vom Garten.\n\nDer Hund bellt laut im Garten.';
    const segments = segmentText(text, course, layout, { sourceId: 'x', source: 'own' });
    const katze = segments.find((s) => s.kind === 'word' && s.text === 'Katze');
    expect(katze?.frequency).toBe(2);
    expect(segments.filter((s) => s.kind === 'sentence').map((s) => s.text)).toEqual([
      'Die Katze schläft.',
      'Die Katze träumt vom Garten.',
      'Der Hund bellt laut im Garten.',
    ]);
    expect(segments.every((s) => s.difficulty >= 0 && s.difficulty <= 1)).toBe(true);
  });
});

describe('Didaktischer Selektor', () => {
  const segments = segmentText(
    'Der Riese rief laut. Die Feier ist hier. Sie liest die Seite. Ein Tier rennt weit fort.',
    course,
    layout,
    { sourceId: 'own', source: 'own' },
  );

  it('zählt Vorkommen von Zeichen und Paaren', () => {
    expect(occurrences('Riese', 'ie')).toBe(1);
    expect(occurrences('Riese', 'e')).toBe(2);
  });

  it('schreibt vor der Umschalttaste klein und filtert nach Lernstand', () => {
    const before = eligibleCandidates(segments, 'word', 11, false, { min: 2, max: 6 });
    expect(before.every((c) => c.text === c.text.toLowerCase())).toBe(true);
    expect(before.some((c) => c.text === 'riese')).toBe(true);
    const tooEarly = eligibleCandidates(segments, 'word', 3, false, { min: 2, max: 6 });
    expect(tooEarly.some((c) => c.text === 'riese')).toBe(false);
  });

  it('bevorzugt Wörter mit den Zielen', () => {
    const candidates = eligibleCandidates(segments, 'word', 11, false, { min: 2, max: 8 });
    const picks = selectUnits(
      {
        candidates,
        targets: new Map([['ie', 6]]),
        preferredDifficulty: 0.4,
        ownShare: 1,
        targetLength: 30,
        weights: course.selector,
        recent: [],
      },
      sfc32(1),
    );
    const withTarget = picks.filter((w) => w.includes('ie')).length;
    expect(withTarget / picks.length).toBeGreaterThan(0.5);
  });

  it('nutzt eigene Texte nach Mischquote und fällt sonst auf den Grundwortschatz zurück', () => {
    const own = eligibleCandidates(segments, 'word', 11, false, { min: 2, max: 8 });
    const builtin = [
      { text: 'fass', difficulty: 0.2, frequency: 10, pairs: [], source: 'builtin' as const },
    ];
    const pick = (ownShare: number) =>
      selectUnits(
        {
          candidates: [...own, ...builtin],
          targets: new Map(),
          preferredDifficulty: 0.3,
          ownShare,
          targetLength: 30,
          weights: course.selector,
          recent: [],
        },
        sfc32(5),
      );
    expect(pick(1).includes('fass')).toBe(false);
    expect(pick(0).every((w) => w === 'fass')).toBe(true);
  });
});
