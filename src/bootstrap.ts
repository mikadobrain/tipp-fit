/**
 * Composition Root: der einzige Ort, der Adapter erzeugt und mit den Use Cases verdrahtet.
 * Ein Technologiewechsel (z.B. IndexedDB statt localStorage) ändert nur diese Datei.
 */
import courseJson from '../content/courses/de-kids.json';
import layoutJson from '../content/layouts/de-qwertz.json';
import corpusJson from '../content/corpus/words.de.json';
import sentencesJson from '../content/corpus/sentences.de.json';
import { createApp, MAX_TEXT_CHARS, type AppFacade, type KeyInput } from './application';
import { browserEntropy, browserPersistence, systemClock } from './adapters/entropy/browser';
import { createPdfExtractor, type PdfJsModule } from './adapters/extract-pdf/pdf';
import { createPlainTextExtractor } from './adapters/extract-text/plain';
import { createMediaWikiFetcher } from './adapters/fetch/mediawiki';
import { createQrEncoder, type QrFactory } from './adapters/qr/qr';
import { createWorkerBridge, type WorkerLike } from './adapters/worker-bridge/bridge';
import { createDomKeyInput } from './adapters/input/dom-keyboard';
import {
  createIdbKeyStatsRepository,
  createIdbTextLibrary,
  openTippFitDb,
} from './adapters/storage-idb/idb-repositories';
import {
  createLocalProfileRepository,
  createLocalProgressRepository,
  loadOrCreateDeviceId,
} from './adapters/storage-local/local-repositories';
import { validateCourse } from './domain/course/course';
import type { Course } from './domain/course/types';
import type { KeyboardLayout } from './domain/layout/types';

export interface Wiring {
  app: AppFacade;
  keyInput: KeyInput;
}

/**
 * Liest einen Spielstand aus der Adresse und entfernt ihn aus der Adresszeile:
 * `#p=...` Zaubercode (nur Sterne), `#s=...` ganzer Spielstand mit Statistik.
 * Der Teil nach `#` geht nie an den Server.
 */
function takeLinkFromHash(): { code: string | null; full: string | null } {
  const stars = /^#p=([0-9A-Za-z-]+)$/.exec(window.location.hash);
  const full = /^#s=([0-9A-Za-z_-]+)$/.exec(window.location.hash);
  if (!stars && !full) return { code: null, full: null };
  history.replaceState(null, '', window.location.pathname + window.location.search);
  return { code: stars?.[1] ?? null, full: full?.[1] ?? null };
}

/** pdf.js und sein Worker laden erst beim ersten PDF (Konzept, Abschnitt 3: Bundle-Strategie). */
async function loadPdfJs(): Promise<PdfJsModule> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs as unknown as PdfJsModule;
}

export function bootstrap(): Wiring {
  const course = courseJson as Course;
  const errors = validateCourse(course);
  if (errors.length > 0) console.error('Kursdatei fehlerhaft:', errors);

  const link = takeLinkFromHash();
  const storage = window.localStorage;
  const db = openTippFitDb();
  const importWorker = createWorkerBridge(
    () =>
      new Worker(new URL('./workers/import.worker.ts', import.meta.url), {
        type: 'module',
      }) as unknown as WorkerLike,
  );
  const app = createApp({
    course,
    layout: layoutJson as KeyboardLayout,
    words: corpusJson.words,
    sentences: sentencesJson.sentences,
    profiles: createLocalProfileRepository(storage),
    progress: createLocalProgressRepository(storage),
    stats: createIdbKeyStatsRepository(db),
    texts: createIdbTextLibrary(db),
    clock: systemClock,
    entropy: browserEntropy,
    persistence: browserPersistence,
    deviceId: loadOrCreateDeviceId(storage, () => browserEntropy.randomUint32()),
    initialCode: link.code,
    initialFullCode: link.full,
    extractors: {
      txt: createPlainTextExtractor('txt'),
      md: createPlainTextExtractor('md'),
      pdf: createPdfExtractor(loadPdfJs, MAX_TEXT_CHARS),
      epub: importWorker.epub,
    },
    segmenter: importWorker.segmenter,
    fetcher: createMediaWikiFetcher((url, init) => fetch(url, init)),
    qr: createQrEncoder(async () => (await import('qrcode-generator')).default as QrFactory),
  });
  return { app, keyInput: createDomKeyInput(window) };
}
