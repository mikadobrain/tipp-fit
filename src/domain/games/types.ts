/** Spielmodi (Konzept, Abschnitt 5, Spielmodi). */
export type GameId = 'rally' | 'band' | 'race';
export const GAME_IDS: readonly GameId[] = ['rally', 'band', 'race'];

/** Stand je Spiel und Profil; liegt im Fortschritt. */
export interface GameRecord {
  /** Tempo, mit dem die nächste Runde startet (Anschläge pro Minute). */
  cpm: number;
  /** Höchstes erreichtes Tempo. */
  best: number;
  plays: number;
  lastPlayedAt: number;
}
