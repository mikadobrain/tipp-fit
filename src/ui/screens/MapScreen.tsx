import { useState } from 'preact/hooks';
import {
  isUnlocked,
  nextLessonIndex,
  starsOf,
  themeOf,
  type AppFacade,
  type AppState,
} from '../../application';
import { COMPANIONS } from '../companions';
import { MascotSay } from '../components/Mascot';
import { SaveDialog } from '../components/SaveDialog';
import { ShareDialog } from '../components/ShareDialog';
import { ThemePicker } from '../components/ThemePicker';
import { Stars } from '../components/Stars';

interface Props {
  app: AppFacade;
  state: AppState;
}

export function MapScreen({ app, state }: Props) {
  const [saving, setSaving] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [picking, setPicking] = useState(false);
  const { profile, progress } = state;
  if (!profile || !progress) return null;
  const next = nextLessonIndex(app.course, progress);
  const theme = themeOf(profile);
  const companion = COMPANIONS[theme];
  const firstVisit = Object.keys(progress.lessons).length === 0;

  return (
    <main class="screen map">
      <header class="topbar">
        <button class="profile-chip" onClick={() => app.showProfiles()} title="Profil wechseln">
          <span class="avatar">{profile.avatar}</span>
          {profile.name}
        </button>
        <div class="topbar-actions">
          <button onClick={() => setPicking(true)}>Begleiter</button>
          <button onClick={() => setSaving(true)}>Fortschritt sichern</button>
          <button onClick={() => setSharing(true)}>Teilen</button>
        </div>
      </header>

      <nav class="map-actions" aria-label="Weitere Übungen">
        <button class="primary" onClick={() => app.openTraining()}>
          Fit-Training
        </button>
        <button class="primary" onClick={() => app.openGames()}>
          Spiele
        </button>
        <button onClick={() => app.startWarmup()}>Aufwärmen</button>
        <button onClick={() => app.openStats()}>Statistik</button>
        <button onClick={() => void app.openTexts()}>Elternbereich</button>
      </nav>

      <MascotSay>
        {firstVisit
          ? `Hallo ${profile.name}! Ich bin ${companion.name}. Die leuchtende Lektion ist als Nächstes dran.`
          : 'Wähle eine Lektion. Die leuchtende ist als Nächstes dran.'}
      </MascotSay>

      {app.course.worlds.map((world, w) => {
        const worldOpen = world.lessons.some((l) => isUnlocked(app.course, progress, l.index));
        return (
          <section key={world.id} class={`world ${worldOpen ? '' : 'locked'}`}>
            <h2>
              <span class="world-no">Welt {w + 1}</span> {world.name}
            </h2>
            <ol class="lessons">
              {world.lessons.map((lesson, i) => {
                const open = isUnlocked(app.course, progress, lesson.index);
                const stars = starsOf(progress, lesson.index);
                const keys = lesson.newKeys
                  .filter((k) => k !== ' ')
                  .map((k) => (k === '\n' ? '⏎' : k))
                  .join(' ')
                  .toUpperCase();
                return (
                  <li key={lesson.id}>
                    <button
                      class={`lesson-dot ${lesson.boss ? 'boss' : ''} ${lesson.index === next ? 'next' : ''}`}
                      disabled={!open}
                      onClick={() => app.startLesson(lesson.index)}
                      aria-label={`${lesson.boss ? 'Abschlussprüfung' : `Lektion ${i + 1}`}${open ? '' : ', noch gesperrt'}`}
                    >
                      <span class="dot-label">{lesson.boss ? '🏆' : i + 1}</span>
                      <span class="dot-keys">{lesson.boss ? 'Prüfung' : keys}</span>
                    </button>
                    <Stars count={stars} />
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      {picking && (
        <div class="overlay" role="dialog" aria-modal="true" aria-label="Begleiter wählen">
          <div class="overlay-card theme-dialog">
            <ThemePicker
              value={theme}
              onChange={(t) => void app.setTheme(t)}
              legend="Wer begleitet dich?"
            />
            <div class="actions">
              <button class="primary" onClick={() => setPicking(false)}>
                Fertig
              </button>
            </div>
          </div>
        </div>
      )}

      {saving && (
        <SaveDialog app={app} profileName={profile.name} onClose={() => setSaving(false)} />
      )}
      {sharing && (
        <ShareDialog app={app} profileName={profile.name} onClose={() => setSharing(false)} />
      )}
    </main>
  );
}
