import type { Id, Profile, Progress } from '../../domain/progress/types';
import type { ProfileRepository, ProgressRepository } from '../../ports';

/** Minimaler Ausschnitt aus der Web-Storage-API, damit Tests einen Ersatz einsetzen können. */
export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const PREFIX = 'tippfit:v1:';
const PROFILES_KEY = `${PREFIX}profiles`;
const progressKey = (profileId: Id) => `${PREFIX}progress:${profileId}`;

function readJson<T>(storage: KeyValueStorage, key: string, fallback: T): T {
  const raw = storage.getItem(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function createLocalProfileRepository(storage: KeyValueStorage): ProfileRepository {
  const readAll = () => readJson<Profile[]>(storage, PROFILES_KEY, []);
  const writeAll = (profiles: Profile[]) => storage.setItem(PROFILES_KEY, JSON.stringify(profiles));
  return {
    async list() {
      return readAll();
    },
    async save(profile) {
      const all = readAll().filter((p) => p.id !== profile.id);
      writeAll([...all, profile]);
    },
    async remove(id, now) {
      writeAll(readAll().map((p) => (p.id === id ? { ...p, deletedAt: now, updatedAt: now } : p)));
    },
  };
}

export function createLocalProgressRepository(storage: KeyValueStorage): ProgressRepository {
  return {
    async get(profileId) {
      return readJson<Progress | null>(storage, progressKey(profileId), null);
    },
    async save(progress) {
      storage.setItem(progressKey(progress.profileId), JSON.stringify(progress));
    },
  };
}

/** Einmal erzeugte, zufällige Geräte-ID für spätere Synchronisation. */
export function loadOrCreateDeviceId(storage: KeyValueStorage, randomUint32: () => number): string {
  const key = `${PREFIX}device`;
  const existing = storage.getItem(key);
  if (existing) return existing;
  const id = Array.from({ length: 4 }, () => randomUint32().toString(16).padStart(8, '0')).join('');
  storage.setItem(key, id);
  return id;
}
