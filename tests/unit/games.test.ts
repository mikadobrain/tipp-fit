import { describe, expect, it } from 'vitest';
import {
  beatPress,
  beatTick,
  createBeatGame,
  gradeOf,
  intervalOf,
  travelOf,
  WINDOW_SHARE,
  type BeatGame,
} from '../../src/domain/games/beat';
import { gameChars } from '../../src/domain/games/chars';
import { createRace, raceStroke, raceSummary } from '../../src/domain/games/race';
import { gameRecordOf, mergeGames, recordGame } from '../../src/domain/games/records';
import { START_TEMPO, stepsToNextAnimal, TEMPO_MIN } from '../../src/domain/games/tempo';
import { sfc32 } from '../../src/domain/random/random';
import { stroke } from '../helpers';

/** Spielt alle Ziele mit einem festen Versatz (Anteil des Abstands) und tickt dazwischen. */
function play(state: BeatGame, offset: number, until = Infinity): BeatGame {
  let s = state;
  let guard = 0;
  while (!s.finished && s.next < until && guard++ < 10_000) {
    const target = s.targets[s.next];
    if (!target) {
      s = beatTick(s, (s.targets[s.targets.length - 1]?.due ?? 0) + 10);
      continue;
    }
    const t = target.due + offset * target.interval;
    s = beatTick(s, t - 1);
    s = beatPress(s, target.char, t);
  }
  return s;
}

describe('Takt-Spiele', () => {
  it('bewertet Treffer nach dem Abstand zum Sollzeitpunkt', () => {
    const i = intervalOf(60);
    expect(i).toBe(1000);
    expect(gradeOf(50, i)).toBe('perfect');
    expect(gradeOf(-300, i)).toBe('good');
    expect(gradeOf(-400, i)).toBe('early');
    expect(gradeOf(400, i)).toBe('late');
  });

  it('plant Ziele erst, wenn sie ins Bild fliegen', () => {
    const s = createBeatGame('rally', ['f', 'j', 'f'], 60, 0);
    expect(s.targets).toHaveLength(1);
    const first = s.targets[0]!;
    expect(travelOf(first, 600)).toBeCloseTo(1);
    const later = beatTick(s, 1600);
    expect(later.targets).toHaveLength(2);
    expect(later.targets[1]!.due - first.due).toBe(1000);
    expect(WINDOW_SHARE).toBeCloseTo(0.175);
  });

  it('wird nach einer Serie im Fenster schneller', () => {
    const chars = Array.from({ length: 30 }, (_, i) => (i % 2 ? 'f' : 'j'));
    const end = play(createBeatGame('rally', chars, 60, 0), 0.05);
    expect(end.finished).toBe(true);
    expect(end.hits).toBe(30);
    expect(end.perfect).toBe(30);
    expect(end.cpm).toBe(75); // drei Serien zu je 10
    expect(end.maxCpm).toBe(75);
  });

  it('nimmt nach drei verpassten Zielen das Tempo zurück und endet trotzdem', () => {
    let end = createBeatGame('band', ['f', 'j', 'f', 'j'], 60, 0);
    for (let t = 0; t < 20_000 && !end.finished; t += 100) end = beatTick(end, t);
    expect(end.finished).toBe(true);
    expect(end.misses).toBe(4);
    expect(end.cpm).toBe(55);
  });

  it('zählt falsche Tasten, ohne das Ziel abzuschließen', () => {
    const s = createBeatGame('rally', ['f', 'j'], 60, 0);
    const due = s.targets[0]!.due;
    const wrong = beatPress(s, 'k', due);
    expect(wrong.wrong).toBe(1);
    expect(wrong.next).toBe(0);
    const tooEarly = beatPress(s, 'f', due - 800);
    expect(tooEarly.next).toBe(0);
    expect(tooEarly.feedback?.kind).toBe('too-early');
    const hit = beatPress(s, 'f', due + 400);
    expect(hit.targets[0]!.result).toBe('late');
    expect(hit.series).toBe(0);
  });

  it('liefert ohne Änderung denselben Zustand (kein unnötiges Neuzeichnen)', () => {
    const s = createBeatGame('rally', ['f', 'j', 'f'], 60, 0);
    expect(beatTick(s, 10)).toBe(s);
  });

  it('erzeugt Zeichen nur aus den Gewichten, ohne Dreierfolgen', () => {
    const weights = new Map([
      ['f', 1],
      ['j', 1],
      [' ', 1],
    ]);
    const chars = gameChars(weights, 200, sfc32(5));
    expect(chars).toHaveLength(200);
    expect(new Set(chars)).toEqual(new Set(['f', 'j', ' ']));
    for (let i = 2; i < chars.length; i++) {
      expect(chars[i] === chars[i - 1] && chars[i] === chars[i - 2]).toBe(false);
    }
    expect(chars[0]).not.toBe(' ');
    expect(chars[chars.length - 1]).not.toBe(' ');
  });

  it('kennt den Weg zum nächsten Tempo-Tier', () => {
    expect(stepsToNextAnimal(25, 5)).toBe(3);
    expect(stepsToNextAnimal(75, 5)).toBe(1);
    expect(stepsToNextAnimal(200, 5)).toBeNull();
  });
});

describe('Wettlauf', () => {
  function runRace(text: string, cpm: number, typingCpm: number, errors = 0) {
    let race = createRace(text, cpm);
    const step = 60_000 / typingCpm;
    let t = 1000;
    for (let e = 0; e < errors; e++) race = raceStroke(race, stroke('#', t));
    for (const ch of text) {
      race = raceStroke(race, stroke(ch, t));
      t += step;
    }
    return race;
  }

  it('bleibt im Windschatten und wird beim nächsten Mal schneller', () => {
    const race = runRace('fjf jfj fjj ffj jjf fjf jfj', 60, 60);
    expect(race.finishedAt).not.toBeNull();
    const summary = raceSummary(race);
    expect(summary.inZone).toBeGreaterThan(0.9);
    expect(summary.nextCpm).toBe(70);
  });

  it('schneller als das Tier zählt auch, aber nur mit Genauigkeit', () => {
    const text = 'fjf jfj fjj ffj jjf fjf jfj';
    expect(raceSummary(runRace(text, 40, 120)).nextCpm).toBe(50);
    expect(raceSummary(runRace(text, 40, 120, 10)).nextCpm).toBe(40);
  });

  it('wird langsamer, wenn das Tier weit vorn ist', () => {
    const summary = raceSummary(runRace('fjf jfj fjj ffj jjf fjf jfj', 120, 40));
    expect(summary.behind).toBeGreaterThan(0.6);
    expect(summary.nextCpm).toBe(110);
  });
});

describe('Spielstand im Fortschritt', () => {
  const progress = {
    id: 'p',
    schema: 1,
    updatedAt: 0,
    deviceId: 'd',
    profileId: 'x',
    courseId: 'de-kids',
    courseVersion: 1,
    lessons: {},
  };

  it('startet bei der Schnecke und merkt sich Tempo und Bestwert', () => {
    expect(gameRecordOf(progress, 'rally').cpm).toBe(START_TEMPO);
    const a = recordGame(progress, 'rally', { nextCpm: 35, reachedCpm: 40 }, 5);
    expect(a.games?.rally).toEqual({ cpm: 35, best: 40, plays: 1, lastPlayedAt: 5 });
    const b = recordGame(a, 'rally', { nextCpm: 30, reachedCpm: 0 }, 6);
    expect(b.games?.rally?.best).toBe(40);
    expect(b.games?.rally?.cpm).toBe(30);
    expect(
      gameRecordOf(recordGame(progress, 'band', { nextCpm: 1, reachedCpm: 1 }, 1), 'band').cpm,
    ).toBe(TEMPO_MIN);
  });

  it('führt Spielstände idempotent zusammen', () => {
    const a = recordGame(progress, 'rally', { nextCpm: 35, reachedCpm: 40 }, 5).games;
    const b = recordGame(progress, 'race', { nextCpm: 50, reachedCpm: 50 }, 7).games;
    const ab = mergeGames(a, b);
    expect(mergeGames(ab, b)).toEqual(ab);
    expect(mergeGames(b, a)).toEqual(ab);
  });
});
