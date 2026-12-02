export type Listener<T> = (state: T) => void;

/** Framework-neutraler Zustandsspeicher; die UI bindet sich über `subscribe` an. */
export interface Store<T> {
  get(): T;
  set(next: T): void;
  update(fn: (state: T) => T): void;
  subscribe(listener: Listener<T>): () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<Listener<T>>();
  const set = (next: T) => {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener(state);
  };
  return {
    get: () => state,
    set,
    update: (fn) => set(fn(state)),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
