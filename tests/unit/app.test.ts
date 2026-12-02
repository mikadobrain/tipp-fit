import { describe, expect, it } from 'vitest';
import {
  createLocalProfileRepository,
  createLocalProgressRepository,
} from '../../src/adapters/storage-local/local-repositories';
import { createApp, type AppFacade } from '../../src/application';
import { decodeProgressCode } from '../../src/domain/codec/progress-code';
import { course, layout, memoryStorage, stroke, words } from '../helpers';

function makeApp(storage = memoryStorage(), initialCode: string | null = null) {
  let t = 1_000_000;
  let r = 7;
  return createApp({
    course,
    layout,
    words,
    profiles: createLocalProfileRepository(storage),
    progress: createLocalProgressRepository(storage),
    clock: { now: () => (t += 1000) },
    entropy: { randomUint32: () => (r = (r * 1103515245 + 12345) >>> 0) },
    persistence: { requestPersistent: async () => true },
    deviceId: 'test-device',
    initialCode,
  });
}

/** Tippt die ganze Lektion fehlerfrei mit `stepMs` zwischen den Anschlägen. */
function playLesson(app: AppFacade, stepMs: number) {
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

describe('Anwendung', () => {
  it('führt vom neuen Profil durch eine Lektion bis zum Ergebnis', async () => {
    const app = makeApp();
    await app.init();
    expect(app.store.get().screen).toBe('profiles');

    await app.createProfile('Mia', '🦊');
    expect(app.store.get().screen).toBe('map');

    app.startLesson(1);
    expect(app.store.get().screen).toBe('map'); // Lektion 2 ist noch gesperrt

    app.startLesson(0);
    expect(app.store.get().screen).toBe('lesson');
    playLesson(app, 300); // 200 Anschläge pro Minute

    const { screen, result, progress } = app.store.get();
    expect(screen).toBe('result');
    expect(result?.stars).toBe(3);
    expect(result?.accuracy).toBe(1);
    expect(result?.nextLessonIndex).toBe(1);
    expect(progress?.lessons[0]?.stars).toBe(3);

    const code = app.progressCode()!;
    const decoded = decodeProgressCode(code);
    expect(decoded.ok && decoded.data.stars[0]).toBe(3);
  });

  it('gibt bei zu vielen Fehlern keinen Stern', async () => {
    const app = makeApp();
    await app.init();
    await app.createProfile('Ben', '🐼');
    app.startLesson(0);
    let t = 0;
    let guard = 0;
    while (app.store.get().screen === 'lesson' && guard++ < 5000) {
      const lesson = app.store.get().lesson!;
      if (lesson.phaseDone) {
        app.stroke(stroke(' ', (t += 300)));
        continue;
      }
      app.stroke(stroke('ö', (t += 300))); // falsch
      app.stroke(stroke(lesson.engine.target[lesson.engine.pos] as string, (t += 300)));
    }
    expect(app.store.get().result?.stars).toBe(0);
    expect(app.store.get().result?.nextLessonIndex).toBeNull();
  });

  it('übernimmt einen Zaubercode als neues Profil und überlebt einen Neustart', async () => {
    const storage = memoryStorage();
    const source = makeApp(storage);
    await source.init();
    await source.createProfile('Mia', '🦊');
    source.startLesson(0);
    playLesson(source, 300);
    const code = source.progressCode()!;

    const other = makeApp(memoryStorage(), code);
    await other.init();
    expect(other.store.get().pendingCode).toBe(code);
    const result = await other.importCode(code, { newProfile: { name: 'Mia', avatar: '🦊' } });
    expect(result).toEqual({ ok: true });
    expect(other.store.get().progress?.lessons[0]?.stars).toBe(3);
    expect(other.store.get().pendingCode).toBeNull();

    const restarted = makeApp(storage);
    await restarted.init();
    expect(restarted.store.get().profiles).toHaveLength(1);
  });

  it('meldet Tippfehler im Zaubercode', async () => {
    const app = makeApp();
    await app.init();
    const result = await app.importCode('AAAA-AAAA-AAAA-AAAA', {
      newProfile: { name: 'X', avatar: '🦊' },
    });
    expect(result.ok).toBe(false);
    expect(app.store.get().profiles).toHaveLength(0);
  });
});
