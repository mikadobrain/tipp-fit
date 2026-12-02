import type { Clock, Entropy, StoragePersistence } from '../../ports';

export const browserEntropy: Entropy = {
  randomUint32() {
    return crypto.getRandomValues(new Uint32Array(1))[0] as number;
  },
};

export const systemClock: Clock = {
  now: () => Date.now(),
};

export const browserPersistence: StoragePersistence = {
  async requestPersistent() {
    if (!navigator.storage?.persist) return false;
    if (await navigator.storage.persisted()) return true;
    return navigator.storage.persist();
  },
};
