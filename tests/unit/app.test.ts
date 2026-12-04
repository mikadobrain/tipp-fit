import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  createIdbKeyStatsRepository,
  createIdbTextLibrary,
  openTippFitDb,
} from '../../src/adapters/storage-idb/idb-repositories';
import {
  createLocalProfileRepository,
  createLocalProgressRepository,
} from '../../src/adapters/storage-local/local-repositories';
import {
  createApp,
  highlightOf,
  scrollLineOf,
  themeOf,
  wrapLines,
  type AppFacade,
} from '../../src/application';
import { decodeProgressCode } from '../../src/domain/codec/progress-code';
import { gameStartTempo } from '../../src/domain/games/records';
import { START_TEMPO } from '../../src/domain/games/tempo';
import { course, layout, memoryStorage, sentences, stroke, words } from '../helpers';

let dbCounter = 0;

function makeApp(
  storage = memoryStorage(),
  initialCode: string | null = null,
  dbName?: string,
  appCourse = course,
) {
  let t = 1_000_000;
  let r = 7;
  const db = openTippFitDb(dbName ?? `test-${dbCounter++}`);
  return createApp({
    course: appCourse,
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
      app.stroke(stroke('ö', t + 300)); // falsch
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

  it('merkt sich den Begleiter je Profil, auch nach einem Neustart', async () => {
    const storage = memoryStorage();
    const app = makeApp(storage);
    await app.init();
    await app.createProfile('Mia', '🦊');
    expect(themeOf(app.store.get().profile)).toBe('forest');
    await app.setTheme('night');
    expect(themeOf(app.store.get().profile)).toBe('night');
    await app.createProfile('Ben', '🐼', 'ocean');

    const restarted = makeApp(storage);
    await restarted.init();
    const byName = Object.fromEntries(
      restarted.store.get().profiles.map((p) => [p.name, themeOf(p)]),
    );
    expect(byName).toEqual({ Mia: 'night', Ben: 'ocean' });
  });

  it('nimmt für alte Profile ohne Begleiter den Fuchs', () => {
    const settings = { errorMode: 'block' as const, sound: false };
    expect(themeOf({ settings })).toBe('forest');
    expect(themeOf(null)).toBe('forest');
  });

  it('merkt sich die Markierung des aktuellen Buchstabens je Profil, Standard ist an', async () => {
    const storage = memoryStorage();
    const app = makeApp(storage);
    await app.init();
    await app.createProfile('Mia', '🦊');
    expect(highlightOf(app.store.get().profile)).toBe(true);
    await app.setHighlight(false);
    expect(highlightOf(app.store.get().profile)).toBe(false);
    await app.createProfile('Ben', '🐼');

    const restarted = makeApp(storage);
    await restarted.init();
    const byName = Object.fromEntries(
      restarted.store.get().profiles.map((p) => [p.name, highlightOf(p)]),
    );
    expect(byName).toEqual({ Mia: false, Ben: true });
    expect(highlightOf({ settings: { errorMode: 'block', sound: false } })).toBe(true);
    expect(highlightOf(null)).toBe(true);
  });

  it('merkt sich die mitlaufende Zeile je Profil, Standard ist an', async () => {
    const storage = memoryStorage();
    const app = makeApp(storage);
    await app.init();
    await app.createProfile('Mia', '🦊');
    expect(scrollLineOf(app.store.get().profile)).toBe(true);
    await app.setScrollLine(false);
    const restarted = makeApp(storage);
    await restarted.init();
    expect(scrollLineOf(restarted.store.get().profiles[0])).toBe(false);
    expect(scrollLineOf(null)).toBe(true);
  });

  it('verlangt ohne bekannte Enter-Taste kein Enter am Zeilenende', async () => {
    const app = makeApp(memoryStorage());
    await app.init();
    await app.createProfile('Mia', '🦊');
    await app.setScrollLine(false);
    app.startLesson(0);
    expect(app.store.get().lesson?.engine.target).not.toContain('\n');
  });

  it('verlangt bei fester Zeile Enter am Zeilenende, sobald Enter bekannt ist', async () => {
    const withEnter = structuredClone(course);
    withEnter.worlds[0]!.lessons[0]!.newKeys.push('\n');
    const app = makeApp(memoryStorage(), null, undefined, withEnter);
    await app.init();
    await app.createProfile('Mia', '🦊');
    await app.setScrollLine(false);
    app.startLesson(0);
    const target = app.store.get().lesson!.engine.target;
    const lines = wrapLines(target);
    if (lines.length > 1) expect(target).toContain('\n');
    for (const l of lines.slice(0, -1)) expect(target[l.end - 1]).not.toBe(' ');
  });

  it('schaltet Spiele nach der ersten Lektion frei und merkt sich das Tempo', async () => {
    const storage = memoryStorage();
    const app = makeApp(storage);
    await app.init();
    await app.createProfile('Mia', '🦊');
    app.startGame('rally', 0);
    expect(app.store.get().screen).toBe('map');

    app.startLesson(0);
    playLesson(app, 200);
    app.openGames();
    // Starttempo kommt aus der Lektion (60 % davon), nicht von der Schnecke.
    const lessonCpm = app.store.get().progress!.lessons[0]!.bestCpm;
    const start = gameStartTempo(app.store.get().progress, 'rally');
    expect(start).toBe(Math.min(240, Math.round((lessonCpm * 0.6) / 5) * 5));
    expect(start).toBeGreaterThan(START_TEMPO);
    app.startGame('rally', 0);
    let game = app.store.get().game;
    expect(game?.kind).toBe('beat');
    if (game?.kind === 'beat') expect(game.beat.startCpm).toBe(start);

    // Jedes Ziel genau im Takt treffen.
    let guard = 0;
    while (app.store.get().screen === 'game' && guard++ < 1000) {
      const view = app.store.get().game;
      if (!view || view.kind !== 'beat') break;
      const target = view.beat.targets[view.beat.next];
      if (!target) {
        const last = view.beat.targets[view.beat.targets.length - 1];
        app.gameTick((last?.due ?? 0) + 50);
        continue;
      }
      app.gameTick(target.due - 1);
      app.stroke(stroke(target.char, target.due));
    }
    const result = app.store.get().gameResult;
    expect(app.store.get().screen).toBe('game-result');
    expect(result?.hits).toBe(30);
    expect(result?.nextCpm).toBeGreaterThan(start);
    expect(app.store.get().progress?.games?.rally?.cpm).toBe(result?.nextCpm);

    app.startGame('race', 0);
    game = app.store.get().game;
    expect(game?.kind).toBe('race');
    if (game?.kind === 'race') {
      let t = 0;
      for (const ch of game.race.engine.target) app.stroke(stroke(ch, (t += 600)));
    }
    expect(app.store.get().screen).toBe('game-result');
    expect(app.store.get().gameResult?.race).not.toBeNull();

    const restarted = makeApp(storage);
    await restarted.init();
    await restarted.selectProfile(app.store.get().profile?.id ?? '');
    expect(restarted.store.get().progress?.games?.rally?.best).toBe(result?.best);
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

  it('sammelt Statistik und führt durch das Fit-Training', async () => {
    const app = makeApp();
    await app.init();
    await app.createProfile('Lea', '🐸');
    for (let round = 0; round < 3; round++) {
      app.startLesson(0);
      playLesson(app, 300);
    }
    app.openTraining();
    const intro = app.store.get().trainingIntro!;
    expect(intro.strokes).toBeGreaterThan(0);
    app.startTraining();
    expect(app.store.get().screen).toBe('lesson');
    expect(app.store.get().lesson?.mode).toBe(
      intro.ready && intro.targets.length > 0 ? 'training' : 'free',
    );
    playLesson(app, 300);
    expect(app.store.get().screen).toBe('training-result');

    app.openStats();
    expect(app.store.get().stats?.strokes).toBeGreaterThan(intro.strokes);
  });

  it('übernimmt eigene Texte in die Lektionen', async () => {
    const app = makeApp();
    await app.init();
    await app.createProfile('Tom', '🐼');
    const result = await app.importText(
      'Mein Buch',
      'Dass alle das Glas halfen, sah ja jeder. Das Salz fall lassen. Kalk und Gas.',
      'paste',
    );
    expect(result.ok).toBe(true);
    expect(app.store.get().sources).toHaveLength(1);

    // Lektion 4 (a, ö) kennt asdfjklö: Wörter wie "das", "glas" fehlen noch (g), "falls" passt.
    const unlocked = { ...app.store.get().progress! };
    for (const i of [0, 1, 2, 3, 4]) {
      unlocked.lessons[i] = {
        lessonIndex: i,
        stars: 3,
        bestAccuracy: 1,
        bestCpm: 100,
        attempts: 1,
        lastPlayedAt: 0,
      };
    }
    app.store.update((s) => ({ ...s, progress: unlocked }));
    app.startLesson(5);
    const words = app.store.get().lesson!.exercises.filter((e) => e.phase === 'words');
    expect(words.length).toBeGreaterThan(0);

    await app.removeSource(app.store.get().sources[0]!.id);
    expect(app.store.get().sources).toHaveLength(0);
  });
  it('verwirft beim Abbruch alle Daten der laufenden Lektion', async () => {
    const app = makeApp();
    await app.init();
    await app.createProfile('Lia', '🐸');
    app.openStats();
    const strokesBefore = app.store.get().stats?.strokes ?? 0;

    app.startLesson(0);
    let t = 0;
    // erste Phase fertig tippen, dann in der zweiten ein paar Anschläge
    while (!app.store.get().lesson!.phaseDone) {
      const lesson = app.store.get().lesson!;
      app.stroke(stroke(lesson.engine.target[lesson.engine.pos] as string, (t += 300)));
    }
    app.nextPhase();
    const second = app.store.get().lesson!;
    app.stroke(stroke(second.engine.target[0] as string, (t += 300)));
    app.stroke(stroke('ö', t + 300));

    app.abortLesson();
    expect(app.store.get().screen).toBe('map');
    expect(app.store.get().lesson).toBeNull();
    expect(app.store.get().progress?.lessons[0]).toBeUndefined();
    app.openStats();
    expect(app.store.get().stats?.strokes ?? 0).toBe(strokesBefore);
  });
});
