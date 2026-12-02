import type { KeyStroke } from '../domain/engine/engine';
import type { Id, Profile, Progress } from '../domain/progress/types';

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
}

/** Treibender Adapter: liefert normalisierte Tastenanschläge. */
export interface KeyInput {
  attach(handlers: KeyInputHandlers): () => void;
}
