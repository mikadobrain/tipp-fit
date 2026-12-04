import type { ExtractResult } from '../../domain/text/document';
import type { TextSegment } from '../../domain/text/segments';

/** Nachrichten zwischen `bridge.ts` und `src/workers/import.worker.ts`. */
export type WorkerRequest =
  | { id: number; kind: 'epub'; name: string; bytes: ArrayBuffer }
  | { id: number; kind: 'segment'; sourceId: string; text: string };

export type WorkerResponse =
  | { id: number; kind: 'epub'; result: ExtractResult }
  | { id: number; kind: 'segment'; segments: TextSegment[] }
  | { id: number; kind: 'error'; message: string };
