import type { ExtractResult } from '../../domain/text/document';
import type { TextSegment } from '../../domain/text/segments';
import type { ImportFile, TextExtractor, TextSegmenter } from '../../ports';
import type { WorkerRequest, WorkerResponse } from './protocol';

/** Minimal das, was der Bridge an einem Worker braucht; im Test ein Ersatz ohne Thread. */
export interface WorkerLike {
  postMessage(message: WorkerRequest, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: { data: WorkerResponse }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

/** Hängt ein Auftrag länger, wird der Worker beendet und beim nächsten Mal neu gestartet. */
export const WORKER_TIMEOUT_MS = 90_000;

export class WorkerStopped extends Error {
  constructor(readonly reason: 'timeout' | 'aborted' | 'failed') {
    super(`Import-Worker beendet: ${reason}`);
  }
}

/** Ein Auftrag ohne Nummer; die vergibt die Brücke. */
type Request = WorkerRequest extends infer R
  ? R extends WorkerRequest
    ? Omit<R, 'id'>
    : never
  : never;

type Pending = {
  resolve: (r: WorkerResponse) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

/**
 * Brücke zum Import-Worker: ein Worker für alle Aufträge, mit Zeitlimit und Abbruch.
 * Ein hängender Parser blockiert so nie die Oberfläche (Konzept, Abschnitt 13).
 */
export function createWorkerBridge(makeWorker: () => WorkerLike, timeoutMs = WORKER_TIMEOUT_MS) {
  let worker: WorkerLike | null = null;
  let nextId = 1;
  const pending = new Map<number, Pending>();

  const stop = (reason: WorkerStopped['reason']) => {
    worker?.terminate();
    worker = null;
    for (const p of pending.values()) {
      clearTimeout(p.timer);
      p.reject(new WorkerStopped(reason));
    }
    pending.clear();
  };

  const ensure = (): WorkerLike => {
    if (worker) return worker;
    const w = makeWorker();
    w.onmessage = (event) => {
      const p = pending.get(event.data.id);
      if (!p) return;
      clearTimeout(p.timer);
      pending.delete(event.data.id);
      p.resolve(event.data);
    };
    w.onerror = () => stop('failed');
    worker = w;
    return w;
  };

  function call(
    request: Request,
    transfer: Transferable[],
    signal?: AbortSignal,
  ): Promise<WorkerResponse> {
    if (signal?.aborted) return Promise.reject(new WorkerStopped('aborted'));
    const id = nextId++;
    const w = ensure();
    return new Promise<WorkerResponse>((resolve, reject) => {
      const timer = setTimeout(() => stop('timeout'), timeoutMs);
      pending.set(id, { resolve, reject, timer });
      signal?.addEventListener('abort', () => stop('aborted'), { once: true });
      w.postMessage({ ...request, id } as WorkerRequest, transfer);
    });
  }

  const epub: TextExtractor = {
    async extract(file: ImportFile, signal?: AbortSignal): Promise<ExtractResult> {
      const bytes = file.bytes.slice(0);
      try {
        const response = await call({ kind: 'epub', name: file.name, bytes }, [bytes], signal);
        return response.kind === 'epub' ? response.result : { ok: false, error: 'broken' };
      } catch (error) {
        const reason = error instanceof WorkerStopped ? error.reason : 'failed';
        return { ok: false, error: reason === 'failed' ? 'broken' : 'timeout' };
      }
    },
  };

  const segmenter: TextSegmenter = {
    async segment(text, sourceId, signal): Promise<TextSegment[]> {
      const response = await call({ kind: 'segment', text, sourceId }, [], signal);
      if (response.kind !== 'segment') throw new Error('Segmentierung im Worker fehlgeschlagen');
      return response.segments;
    },
  };

  return { epub, segmenter, stop: () => stop('aborted') };
}
