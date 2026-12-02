import { useEffect, useState } from 'preact/hooks';
import type { Store } from '../application';

/** Bindet den framework-neutralen Store an Preact. Ein Framework-Wechsel ersetzt nur diese Datei und `ui/`. */
export function useStore<T>(store: Store<T>): T {
  const [state, setState] = useState(store.get());
  useEffect(() => {
    setState(store.get());
    const unsubscribe = store.subscribe(setState);
    return () => {
      unsubscribe();
    };
  }, [store]);
  return state;
}
