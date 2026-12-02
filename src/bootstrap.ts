/**
 * Composition Root: der einzige Ort, der Adapter erzeugt und mit den Use Cases verdrahtet.
 * Ein Technologiewechsel (z.B. IndexedDB statt localStorage) ändert nur diese Datei.
 */
import courseJson from '../content/courses/de-kids.json';
import layoutJson from '../content/layouts/de-qwertz.json';
import corpusJson from '../content/corpus/words.de.json';
import sentencesJson from '../content/corpus/sentences.de.json';
import { createApp, type AppFacade, type KeyInput } from './application';
import { browserEntropy, browserPersistence, systemClock } from './adapters/entropy/browser';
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

/** Liest einen Zaubercode aus `#p=...` und entfernt ihn aus der Adresszeile. */
function takeCodeFromHash(): string | null {
  const match = /^#p=([0-9A-Za-z-]+)$/.exec(window.location.hash);
  if (!match) return null;
  history.replaceState(null, '', window.location.pathname + window.location.search);
  return match[1] ?? null;
}

export function bootstrap(): Wiring {
  const course = courseJson as Course;
  const errors = validateCourse(course);
  if (errors.length > 0) console.error('Kursdatei fehlerhaft:', errors);

  const storage = window.localStorage;
  const db = openTippFitDb();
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
    initialCode: takeCodeFromHash(),
  });
  return { app, keyInput: createDomKeyInput(window) };
}
