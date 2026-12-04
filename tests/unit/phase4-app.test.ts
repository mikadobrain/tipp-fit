import { describe, expect, it } from 'vitest';
import { createPlainTextExtractor } from '../../src/adapters/extract-text/plain';
import { createQrEncoder, type QrFactory } from '../../src/adapters/qr/qr';
import type { AppFacade } from '../../src/application';
import { BACKUP_FORMAT, mergeBackup, parseBackup } from '../../src/domain/backup/backup';
import type { UrlFetcher } from '../../src/ports';
import { makeTestApp, playLesson } from '../app-helpers';

const file = (name: string, text: string) => {
  const bytes = new TextEncoder().encode(text);
  return { name, type: '', bytes: bytes.buffer.slice(0) as ArrayBuffer };
};

const STORY =
  'Der Fuchs lief durch den Wald. Er fand einen roten Apfel unter dem Baum. Dann ging er nach Hause und schlief ein.';

const fakeFetcher: UrlFetcher = {
  supports: (url) => url.startsWith('https://de.wikipedia.org/wiki/'),
  fetch: async (url) =>
    url.endsWith('/Fuchs')
      ? { ok: true, doc: { title: 'Fuchs', blocks: [STORY] } }
      : { ok: false, error: 'notFound' },
};

async function appWithProfile(extra = {}) {
  const app = makeTestApp({
    extra: {
      extractors: { txt: createPlainTextExtractor('txt'), md: createPlainTextExtractor('md') },
      fetcher: fakeFetcher,
      ...extra,
    },
  });
  await app.init();
  await app.createProfile('Mia', '🦊');
  return app;
}

describe('Import im Elternbereich', () => {
  it('liest Dateien je nach Format und meldet Unbekanntes', async () => {
    const app = await appWithProfile();
    const txt = await app.importFile(file('Wald.txt', STORY));
    expect(txt).toMatchObject({ ok: true, title: 'Wald', truncated: false });
    const md = await app.importFile(file('notiz.md', `# Notiz\n\n${STORY}`));
    expect(md.ok).toBe(true);
    expect(app.store.get().sources.map((s) => [s.title, s.kind, s.origin])).toEqual([
      ['Wald', 'txt', 'Wald.txt'],
      ['notiz', 'md', 'notiz.md'],
    ]);
    // PDF ohne verdrahteten Adapter: nicht verfügbar, statt falsch gelesen.
    expect(await app.importFile(file('buch.pdf', '%PDF-1.4'))).toEqual({
      ok: false,
      error: 'unsupported',
    });
    expect(await app.importFile(file('leer.txt', ''))).toEqual({ ok: false, error: 'empty' });
  });

  it('lädt nur erlaubte Weblinks', async () => {
    const app = await appWithProfile();
    expect(app.supportsUrl('https://example.com/x')).toBe(false);
    expect(await app.importUrl('https://example.com/x')).toEqual({
      ok: false,
      error: 'notAllowed',
    });
    expect(await app.importUrl('https://de.wikipedia.org/wiki/Gibtsnicht')).toEqual({
      ok: false,
      error: 'notFound',
    });
    const ok = await app.importUrl('https://de.wikipedia.org/wiki/Fuchs');
    expect(ok).toMatchObject({ ok: true, title: 'Fuchs' });
    expect(app.store.get().sources[0]).toMatchObject({
      kind: 'web',
      origin: 'https://de.wikipedia.org/wiki/Fuchs',
    });
  });

  it('bricht einen hängenden Import ab', async () => {
    let release: (() => void) | null = null;
    const app = await appWithProfile({
      extractors: {
        txt: {
          extract: (_f: unknown, signal?: AbortSignal) =>
            new Promise((resolve) => {
              release = () => resolve({ ok: false, error: 'broken' });
              signal?.addEventListener('abort', () => resolve({ ok: false, error: 'timeout' }));
            }),
        },
      },
    });
    const pending = app.importFile(file('x.txt', 'abc'));
    app.cancelImport();
    expect(await pending).toEqual({ ok: false, error: 'timeout' });
    expect(release).not.toBeNull();
  });
});

describe('Sicherung', () => {
  async function trainedApp(): Promise<AppFacade> {
    const app = await appWithProfile();
    app.startLesson(0);
    playLesson(app, 250);
    await app.importFile(file('Wald.txt', STORY));
    return app;
  }

  it('nimmt Fortschritt, Statistik und auf Wunsch Texte auf ein anderes Gerät mit', async () => {
    const source = await trainedApp();
    // Statistik wird im Hintergrund gespeichert; kurz warten, bis IndexedDB fertig ist.
    await new Promise((r) => setTimeout(r, 20));
    const plain = await source.exportBackup(false);
    const full = await source.exportBackup(true);
    expect(plain.fileName).toMatch(/^tippdichfit-mia-\d{4}-\d{2}-\d{2}\.json$/);
    expect(JSON.parse(plain.json)).toMatchObject({ format: BACKUP_FORMAT, schema: 1 });
    expect(JSON.parse(plain.json).segments).toBeUndefined();
    expect(JSON.parse(full.json).segments.length).toBeGreaterThan(5);

    const target = makeTestApp({ deviceId: 'tablet' });
    await target.init();
    const result = await target.importBackup(full.json);
    expect(result).toMatchObject({ ok: true, profiles: 1, progress: 1, stats: 1, sources: 1 });
    const profile = target.store.get().profiles[0]!;
    await target.selectProfile(profile.id);
    expect(target.store.get().progress?.lessons[0]?.stars).toBeGreaterThan(0);
    expect(target.store.get().sources).toHaveLength(1);
    target.openStats();
    expect(target.store.get().stats?.strokes).toBeGreaterThan(0);

    // Zweimal einlesen ändert nichts.
    expect(await target.importBackup(full.json)).toMatchObject({
      ok: true,
      profiles: 0,
      progress: 0,
      stats: 0,
      sources: 0,
    });
  });

  it('lehnt fremde Dateien ab und überspringt kaputte Einträge', async () => {
    expect(parseBackup('kein json')).toEqual({ ok: false, error: 'json' });
    expect(parseBackup('{"format":"anders"}')).toEqual({ ok: false, error: 'format' });
    expect(parseBackup(JSON.stringify({ format: BACKUP_FORMAT, schema: 99 }))).toEqual({
      ok: false,
      error: 'schema',
    });
    const parsed = parseBackup(
      JSON.stringify({
        format: BACKUP_FORMAT,
        schema: 1,
        profiles: [{ id: 'x' }, 'unsinn'],
        progress: [],
      }),
    );
    expect(parsed).toMatchObject({ ok: true, dropped: 2 });
  });

  it('führt nach updatedAt und Maximum zusammen, unabhängig von der Reihenfolge', () => {
    const profile = (updatedAt: number, name: string) => ({
      id: 'p1',
      schema: 1,
      updatedAt,
      deviceId: 'd',
      name,
      avatar: '🦊',
      mode: 'kid' as const,
      layoutId: 'de-qwertz',
      settings: { errorMode: 'block' as const, sound: false },
    });
    const progress = (stars: 1 | 2 | 3, updatedAt: number) => ({
      id: 'g1',
      schema: 1,
      updatedAt,
      deviceId: 'd',
      profileId: 'p1',
      courseId: 'de-kids',
      courseVersion: 2,
      lessons: {
        0: { lessonIndex: 0, stars, bestAccuracy: 1, bestCpm: 50, attempts: 1, lastPlayedAt: 1 },
      },
    });
    const backup = {
      format: BACKUP_FORMAT,
      schema: 1,
      exportedAt: 0,
      courseId: 'de-kids',
      courseVersion: 2,
      profiles: [profile(5, 'Mia neu')],
      progress: [progress(1, 5)],
      stats: [],
      sources: [],
    } as const;
    const local = {
      profiles: [profile(9, 'Mia')],
      progress: new Map([['p1', progress(3, 9)]]),
      stats: new Map(),
      sources: [],
    };
    const changes = mergeBackup(local, {
      ...backup,
      profiles: [...backup.profiles],
      progress: [...backup.progress],
      stats: [],
      sources: [],
    });
    expect(changes.profiles).toEqual([]); // lokales Profil ist neuer
    expect(changes.progress).toEqual([]); // 3 Sterne bleiben 3 Sterne
  });
});

describe('Fortschrittskarte', () => {
  it('fasst Sterne je Welt zusammen und liefert einen QR-Code', async () => {
    const fakeQr: QrFactory = () => ({
      addData: () => undefined,
      make: () => undefined,
      getModuleCount: () => 21,
      isDark: (r, c) => (r + c) % 2 === 0,
    });
    const app = await appWithProfile({ qr: createQrEncoder(async () => fakeQr) });
    app.startLesson(0);
    playLesson(app, 250);
    const card = app.progressCard()!;
    expect(card.name).toBe('Mia');
    expect(card.code).toHaveLength(16);
    expect(card.worlds).toHaveLength(app.course.worlds.length);
    expect(card.worlds[2]?.lessons).toBe(4); // Welt 3 mit Enter
    expect(card.stars).toBe(card.worlds[0]?.stars);
    expect(card.stars).toBeGreaterThan(0);
    const qr = await app.qrMatrix('https://tipp-fit.pages.dev/#p=' + card.code);
    expect(qr).toHaveLength(21);
    app.openCard();
    expect(app.store.get().screen).toBe('card');
  });
});
