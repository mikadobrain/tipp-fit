import type { KeyStroke } from '../domain/engine/engine';
import type { Id, Profile, Progress } from '../domain/progress/types';
import type { KeyStats } from '../domain/stats/stats';
import type { ExtractResult } from '../domain/text/document';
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

/** Eine Datei, wie der Import sie bekommt; die Bytes liest die UI. */
export interface ImportFile {
  name: string;
  type: string;
  bytes: ArrayBuffer;
}

/**
 * Format-Adapter (Konzept, Abschnitt 7): liefert Absätze in Lesereihenfolge. Läuft mit Zeitlimit;
 * ein Abbruch über `signal` beendet die Arbeit, die Oberfläche bleibt bedienbar.
 */
export interface TextExtractor {
  extract(file: ImportFile, signal?: AbortSignal): Promise<ExtractResult>;
}

/** Weblinks ohne Backend: nur Seiten, die Abruf aus dem Browser erlauben (MediaWiki). */
export interface UrlFetcher {
  /** Ob die Adresse unterstützt wird, ohne etwas abzurufen. */
  supports(url: string): boolean;
  fetch(url: string, signal?: AbortSignal): Promise<ExtractResult>;
}

/** Zerlegt Text in Segmente; im Browser in einem Worker, damit große Bücher nicht ruckeln. */
export interface TextSegmenter {
  segment(text: string, sourceId: string, signal?: AbortSignal): Promise<TextSegment[]>;
}

/** QR-Code als Modulmatrix; die UI zeichnet sie selbst. */
export interface QrEncoder {
  encode(text: string): Promise<boolean[][]>;
}
