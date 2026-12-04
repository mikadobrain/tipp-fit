import 'fake-indexeddb/auto';
import {
  createIdbKeyStatsRepository,
  createIdbTextLibrary,
  openTippFitDb,
} from '../src/adapters/storage-idb/idb-repositories';
import {
  createLocalProfileRepository,
  createLocalProgressRepository,
} from '../src/adapters/storage-local/local-repositories';
import { createApp, type AppDeps, type AppFacade } from '../src/application';
import { course, layout, memoryStorage, sentences, stroke, words } from './helpers';

let dbCounter = 0;

/** App mit In-Memory-Speicher und fake-indexeddb; `extra` ergänzt oder ersetzt Abhängigkeiten. */
export function makeTestApp(
  options: {
    storage?: ReturnType<typeof memoryStorage>;
    dbName?: string;
    deviceId?: string;
    extra?: Partial<AppDeps>;
  } = {},
): AppFacade {
  let t = 1_000_000;
  let r = 7;
  const db = openTippFitDb(options.dbName ?? `helper-${dbCounter++}`);
  const storage = options.storage ?? memoryStorage();
  return createApp({
    course,
    layout,
    words,
    sentences,
    stats: createIdbKeyStatsRepository(db),
    texts: createIdbTextLibrary(db),
    profiles: createLocalProfileRepository(storage),
    progress: createLocalProgressRepository(storage),
    clock: { now: () => (t += 1000) },
    entropy: { randomUint32: () => (r = (r * 1103515245 + 12345) >>> 0) },
    persistence: { requestPersistent: async () => true },
    deviceId: options.deviceId ?? 'test-device',
    initialCode: null,
    ...options.extra,
  });
}

/** Tippt die laufende Übung fehlerfrei mit `stepMs` zwischen den Anschlägen. */
export function playLesson(app: AppFacade, stepMs: number) {
  let t = 0;
  let guard = 0;
  while (app.store.get().screen === 'lesson' && guard++ < 5000) {
    const lesson = app.store.get().lesson!;
    if (lesson.phaseDone) {
      app.stroke(stroke(' ', (t += stepMs)));
      continue;
    }
    const char = lesson.engine.target[lesson.engine.pos] as string;
    app.stroke(stroke(char, (t += stepMs)));
  }
}
