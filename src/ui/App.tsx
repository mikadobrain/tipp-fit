import { useEffect } from 'preact/hooks';
import { highlightOf, scrollLineOf, themeOf, type AppFacade, type KeyInput } from '../application';
import { useStore } from './binding';
import { CardScreen } from './screens/CardScreen';
import { GameResultScreen, GameScreen, GamesScreen } from './screens/GameScreens';
import { LessonScreen } from './screens/LessonScreen';
import { MapScreen } from './screens/MapScreen';
import { ProfilesScreen } from './screens/ProfilesScreen';
import { ResultScreen } from './screens/ResultScreen';
import { StatsScreen } from './screens/StatsScreen';
import { TextsScreen } from './screens/TextsScreen';
import { TrainingIntroScreen, TrainingResultScreen } from './screens/TrainingScreens';

interface Props {
  app: AppFacade;
  keyInput: KeyInput;
}

export function App({ app, keyInput }: Props) {
  const state = useStore(app.store);
  const theme = themeOf(state.profile);
  const highlight = highlightOf(state.profile);
  const scroll = scrollLineOf(state.profile);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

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
        <LessonScreen
          app={app}
          lesson={state.lesson}
          keyInput={keyInput}
          highlight={highlight}
          scroll={scroll}
        />
      )}
      {state.screen === 'result' && state.result && (
        <ResultScreen app={app} result={state.result} theme={theme} />
      )}
      {state.screen === 'training-intro' && state.trainingIntro && (
        <TrainingIntroScreen app={app} intro={state.trainingIntro} />
      )}
      {state.screen === 'training-result' && state.trainingResult && (
        <TrainingResultScreen app={app} result={state.trainingResult} />
      )}
      {state.screen === 'stats' && state.stats && <StatsScreen app={app} stats={state.stats} />}
      {state.screen === 'texts' && <TextsScreen app={app} state={state} />}
      {state.screen === 'games' && <GamesScreen app={app} state={state} />}
      {state.screen === 'card' && <CardScreen app={app} />}
      {state.screen === 'game' && state.game && (
        <GameScreen
          app={app}
          game={state.game}
          keyInput={keyInput}
          highlight={highlight}
          scroll={scroll}
        />
      )}
      {state.screen === 'game-result' && state.gameResult && (
        <GameResultScreen app={app} result={state.gameResult} />
      )}
      <footer class="site-footer no-print">
        <a href="/impressum.html">Impressum</a>
        <a href="/datenschutz.html">Datenschutz</a>
      </footer>
    </div>
  );
}
