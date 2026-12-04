import type { Progress } from '../progress/types';
import { clampTempo, lessonTempo, START_TEMPO, startTempo } from './tempo';
import type { GameId, GameRecord } from './types';

/** Stand eines Spiels; neue Profile starten bei der Schnecke. */
export function gameRecordOf(progress: Progress | null, game: GameId): GameRecord {
  return (
    progress?.games?.[game] ?? { cpm: START_TEMPO, best: START_TEMPO, plays: 0, lastPlayedAt: 0 }
  );
}

/** Tempo, mit dem die nächste Runde startet: gespeichertes Tempo, angehoben auf das Lektionstempo. */
export function gameStartTempo(progress: Progress | null, game: GameId): number {
  const record = gameRecordOf(progress, game);
  return startTempo(record.cpm, lessonTempo(Object.values(progress?.lessons ?? {})));
}

/** Ergebnis einer Runde übernehmen: nächstes Starttempo und Bestwert. */
export function recordGame(
  progress: Progress,
  game: GameId,
  result: { nextCpm: number; reachedCpm: number },
  now: number,
): Progress {
  const before = gameRecordOf(progress, game);
  const record: GameRecord = {
    cpm: clampTempo(result.nextCpm),
    best: Math.max(before.best, clampTempo(result.reachedCpm)),
    plays: before.plays + 1,
    lastPlayedAt: now,
  };
  return { ...progress, games: { ...progress.games, [game]: record }, updatedAt: now };
}

/** Zusammenführen wie bei Lektionen: je Wert das Maximum, idempotent. */
export function mergeGames(
  a: Progress['games'],
  b: Progress['games'],
): Progress['games'] | undefined {
  if (!a && !b) return undefined;
  const result: NonNullable<Progress['games']> = { ...a };
  for (const [key, theirs] of Object.entries(b ?? {}) as [GameId, GameRecord][]) {
    const ours = result[key];
    result[key] = ours
      ? {
          cpm: Math.max(ours.cpm, theirs.cpm),
          best: Math.max(ours.best, theirs.best),
          plays: Math.max(ours.plays, theirs.plays),
          lastPlayedAt: Math.max(ours.lastPlayedAt, theirs.lastPlayedAt),
        }
      : { ...theirs };
  }
  return result;
}
