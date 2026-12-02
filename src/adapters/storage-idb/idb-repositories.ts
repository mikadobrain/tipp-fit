import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Id } from '../../domain/progress/types';
import type { KeyStats } from '../../domain/stats/stats';
import type { TextSegment } from '../../domain/text/segments';
import type { TextSource } from '../../domain/text/sources';
import type { KeyStatsRepository, TextLibraryRepository } from '../../ports';

interface TippFitDB extends DBSchema {
  keyStats: { key: string; value: KeyStats };
  sources: { key: string; value: TextSource };
  segments: {
    key: string;
    value: TextSegment;
    indexes: { bySource: string };
  };
}

export const DB_NAME = 'tippfit';
const DB_VERSION = 1;

export type TippFitDatabase = IDBPDatabase<TippFitDB>;

/** Öffnet die Datenbank; in Tests liefert `fake-indexeddb` das globale `indexedDB`. */
export function openTippFitDb(name = DB_NAME): Promise<TippFitDatabase> {
  return openDB<TippFitDB>(name, DB_VERSION, {
    upgrade(db) {
      db.createObjectStore('keyStats', { keyPath: 'profileId' });
      db.createObjectStore('sources', { keyPath: 'id' });
      const segments = db.createObjectStore('segments', { keyPath: 'id' });
      segments.createIndex('bySource', 'sourceId');
    },
  });
}

export function createIdbKeyStatsRepository(
  db: Promise<IDBPDatabase<TippFitDB>>,
): KeyStatsRepository {
  return {
    async get(profileId) {
      return (await (await db).get('keyStats', profileId)) ?? null;
    },
    async save(stats) {
      await (await db).put('keyStats', stats);
    },
  };
}

export function createIdbTextLibrary(db: Promise<IDBPDatabase<TippFitDB>>): TextLibraryRepository {
  return {
    async listSources() {
      return (await db).getAll('sources');
    },
    async saveSource(source, segments) {
      const tx = (await db).transaction(['sources', 'segments'], 'readwrite');
      await tx.objectStore('sources').put(source);
      const store = tx.objectStore('segments');
      for (const segment of segments) await store.put(segment);
      await tx.done;
    },
    async updateSource(source) {
      await (await db).put('sources', source);
    },
    async removeSource(id: Id) {
      const tx = (await db).transaction(['sources', 'segments'], 'readwrite');
      await tx.objectStore('sources').delete(id);
      const index = tx.objectStore('segments').index('bySource');
      for (let cursor = await index.openCursor(id); cursor; cursor = await cursor.continue()) {
        await cursor.delete();
      }
      await tx.done;
    },
    async segmentsOf(sourceIds) {
      const index = (await db).transaction('segments').store.index('bySource');
      const result: TextSegment[] = [];
      for (const id of sourceIds) result.push(...(await index.getAll(id)));
      return result;
    },
  };
}
