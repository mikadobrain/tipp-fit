import type { AppFacade, KeyInput } from '../application';
import { useStore } from './binding';
import { LessonScreen } from './screens/LessonScreen';
import { MapScreen } from './screens/MapScreen';
import { ProfilesScreen } from './screens/ProfilesScreen';
import { ResultScreen } from './screens/ResultScreen';

interface Props {
  app: AppFacade;
  keyInput: KeyInput;
}

export function App({ app, keyInput }: Props) {
  const state = useStore(app.store);

  return (
    <div class="app">
      {state.notice && (
        <div class="notice" role="alert">
          <span>{state.notice}</span>
          <button class="link" onClick={() => app.dismissNotice()}>
            Ok
          </button>
        </div>
      )}
      {state.screen === 'loading' && <p class="loading">Lade …</p>}
      {state.screen === 'profiles' && <ProfilesScreen app={app} state={state} />}
      {state.screen === 'map' && <MapScreen app={app} state={state} />}
      {state.screen === 'lesson' && state.lesson && (
        <LessonScreen app={app} lesson={state.lesson} keyInput={keyInput} />
      )}
      {state.screen === 'result' && state.result && (
        <ResultScreen app={app} result={state.result} />
      )}
    </div>
  );
}
