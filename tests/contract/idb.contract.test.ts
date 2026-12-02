import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  createIdbKeyStatsRepository,
  createIdbTextLibrary,
  openTippFitDb,
} from '../../src/adapters/storage-idb/idb-repositories';
import { emptyKeyStats } from '../../src/domain/stats/stats';
import { segmentText } from '../../src/domain/text/segments';
import type { TextSource } from '../../src/domain/text/sources';
import type { KeyStatsRepository, TextLibraryRepository } from '../../src/ports';
import { course, layout } from '../helpers';

/**
 * Contract-Tests für Statistik- und Text-Repositories. Ein weiterer Adapter
 * (z.B. Remote) wird hier in die Liste eingetragen und muss dieselben Tests bestehen.
 */
let n = 0;
const implementations: Array<{
  name: string;
  make: () => { stats: KeyStatsRepository; texts: TextLibraryRepository };
}> = [
  {
    name: 'IndexedDB',
    make: () => {
      const db = openTippFitDb(`contract-${n++}`);
      return { stats: createIdbKeyStatsRepository(db), texts: createIdbTextLibrary(db) };
    },
  },
];

const source = (id: string): TextSource => ({
  id,
  schema: 1,
  updatedAt: 1,
  deviceId: 'd',
  title: `Quelle ${id}`,
  kind: 'paste',
  profileIds: 'all',
  enabled: true,
  wordCount: 0,
  sentenceCount: 0,
});

describe.each(implementations)('Repository-Vertrag Statistik und Texte: $name', ({ make }) => {
  it('speichert Statistik je Profil', async () => {
    const { stats } = make();
    expect(await stats.get('p')).toBeNull();
    const s = emptyKeyStats({ id: 'x', schema: 1, updatedAt: 1, deviceId: 'd' }, 'p');
    await stats.save({ ...s, strokes: 5 });
    expect((await stats.get('p'))?.strokes).toBe(5);
  });

  it('speichert Quellen mit Segmenten und löscht sie vollständig', async () => {
    const { texts } = make();
    const a = segmentText('Die Ente schwimmt im See. Der Igel schläft.', course, layout, {
      sourceId: 'a',
      source: 'own',
    });
    const b = segmentText('Das Pferd frisst Heu im Stall.', course, layout, {
      sourceId: 'b',
      source: 'own',
    });
    await texts.saveSource(source('a'), a);
    await texts.saveSource(source('b'), b);
    expect((await texts.listSources()).map((s) => s.id).sort()).toEqual(['a', 'b']);
    expect(await texts.segmentsOf(['a'])).toHaveLength(a.length);

    await texts.updateSource({ ...source('a'), enabled: false });
    expect((await texts.listSources()).find((s) => s.id === 'a')?.enabled).toBe(false);

    await texts.removeSource('a');
    expect(await texts.segmentsOf(['a'])).toEqual([]);
    expect(await texts.segmentsOf(['b'])).toHaveLength(b.length);
  });
});
