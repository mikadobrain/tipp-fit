import { describe, expect, it } from 'vitest';
import {
  createLocalProfileRepository,
  createLocalProgressRepository,
} from '../../src/adapters/storage-local/local-repositories';
import type { Profile, Progress } from '../../src/domain/progress/types';
import type { ProfileRepository, ProgressRepository } from '../../src/ports';
import { memoryStorage } from '../helpers';

/**
 * Contract-Tests: Jede Implementierung der Repository-Ports muss diese Suite bestehen.
 * Ein neuer Adapter (IndexedDB, Remote) wird einfach unten in die Liste eingetragen.
 */
const implementations: Array<{
  name: string;
  make: () => { profiles: ProfileRepository; progress: ProgressRepository };
}> = [
  {
    name: 'localStorage',
    make: () => {
      const storage = memoryStorage();
      return {
        profiles: createLocalProfileRepository(storage),
        progress: createLocalProgressRepository(storage),
      };
    },
  },
];

const profile = (id: string, name = 'Mia'): Profile => ({
  id,
  schema: 1,
  updatedAt: 1,
  deviceId: 'd',
  name,
  avatar: '🦊',
  mode: 'kid',
  layoutId: 'de-qwertz',
  settings: { errorMode: 'block', sound: false },
});

const progress = (profileId: string): Progress => ({
  id: `pr-${profileId}`,
  schema: 1,
  updatedAt: 1,
  deviceId: 'd',
  profileId,
  courseId: 'de-kids',
  courseVersion: 1,
  lessons: {
    0: { lessonIndex: 0, stars: 2, bestAccuracy: 0.95, bestCpm: 33, attempts: 1, lastPlayedAt: 1 },
  },
});

describe.each(implementations)('Repository-Vertrag: $name', ({ make }) => {
  it('speichert, listet und ersetzt Profile', async () => {
    const { profiles } = make();
    expect(await profiles.list()).toEqual([]);
    await profiles.save(profile('a'));
    await profiles.save(profile('b'));
    await profiles.save(profile('a', 'Mia B.'));
    const list = await profiles.list();
    expect(list).toHaveLength(2);
    expect(list.find((p) => p.id === 'a')?.name).toBe('Mia B.');
  });

  it('löscht Profile per Tombstone', async () => {
    const { profiles } = make();
    await profiles.save(profile('a'));
    await profiles.remove('a', 99);
    const [removed] = await profiles.list();
    expect(removed?.deletedAt).toBe(99);
  });

  it('speichert Fortschritt je Profil', async () => {
    const { progress: repo } = make();
    expect(await repo.get('a')).toBeNull();
    await repo.save(progress('a'));
    expect(await repo.get('a')).toEqual(progress('a'));
    expect(await repo.get('b')).toBeNull();
  });
});
