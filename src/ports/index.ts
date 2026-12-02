import type { KeyStroke } from '../domain/engine/engine';
import type { Id, Profile, Progress } from '../domain/progress/types';
import type { KeyStats } from '../domain/stats/stats';
import type { TextSegment } from '../domain/text/segments';
import type { TextSource } from '../domain/text/sources';

/**
 * Ports: alles, was der Kern von außen braucht. Implementierungen liegen in `src/adapters`.
 * Repositories sind immer asynchron, damit später ein Remote-Adapter ohne Signaturänderung passt.
 */
export interface ProfileRepository {
  list(): Promise<Profile[]>;
  save(profile: Profile): Promise<void>;
  /** Setzt einen Tombstone (`deletedAt`), löscht nicht physisch. */
  remove(id: Id, now: number): Promise<void>;
}

export interface ProgressRepository {
  get(profileId: Id): Promise<Progress | null>;
  save(progress: Progress): Promise<void>;
}

export interface KeyStatsRepository {
  get(profileId: Id): Promise<KeyStats | null>;
  save(stats: KeyStats): Promise<void>;
}

/** Eigene Texte: Quellen mit ihren Segmenten (Konzept, Abschnitt 7 und 8). */
export interface TextLibraryRepository {
  listSources(): Promise<TextSource[]>;
  saveSource(source: TextSource, segments: readonly TextSegment[]): Promise<void>;
  updateSource(source: TextSource): Promise<void>;
  /** Löscht Quelle und Segmente; eigene Texte sind keine synchronisierten Fortschrittsdaten. */
  removeSource(id: Id): Promise<void>;
  segmentsOf(sourceIds: readonly Id[]): Promise<TextSegment[]>;
}

export interface Clock {
  /** Wanduhrzeit in ms seit Epoch, für Zeitstempel in Datensätzen. */
  now(): number;
}

export interface Entropy {
  randomUint32(): number;
}

export interface StoragePersistence {
  /** Bittet den Browser, die Daten nicht bei Speicherknappheit zu löschen. */
  requestPersistent(): Promise<boolean>;
}

export interface KeyInputHandlers {
  onStroke(stroke: KeyStroke): void;
  onBackspace(t: number): void;
  onCapsLock(active: boolean): void;
  /** Esc gedrückt; nur Bildschirme, die einen Abbruch anbieten, setzen das. */
  onEscape?(): void;
}

/** Treibender Adapter: liefert normalisierte Tastenanschläge. */
export interface KeyInput {
  attach(handlers: KeyInputHandlers): () => void;
}
