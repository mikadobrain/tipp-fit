import { useState } from 'preact/hooks';
import {
  isUnlocked,
  nextLessonIndex,
  starsOf,
  type AppFacade,
  type AppState,
} from '../../application';
import { MASCOT } from '../avatars';
import { SaveDialog } from '../components/SaveDialog';
import { Stars } from '../components/Stars';

interface Props {
  app: AppFacade;
  state: AppState;
}

export function MapScreen({ app, state }: Props) {
  const [saving, setSaving] = useState(false);
  const { profile, progress } = state;
  if (!profile || !progress) return null;
  const next = nextLessonIndex(app.course, progress);

  return (
    <main class="screen map">
      <header class="topbar">
        <button class="profile-chip" onClick={() => app.showProfiles()} title="Profil wechseln">
          <span class="avatar">{profile.avatar}</span>
          {profile.name}
        </button>
        <button onClick={() => setSaving(true)}>Fortschritt sichern</button>
      </header>

      <nav class="map-actions" aria-label="Weitere Übungen">
        <button class="primary" onClick={() => app.openTraining()}>
          Fit-Training
        </button>
        <button onClick={() => app.startWarmup()}>Aufwärmen</button>
        <button onClick={() => app.openStats()}>Statistik</button>
        <button onClick={() => void app.openTexts()}>Eigene Texte</button>
      </nav>

      <p class="mascot-line">
        <span class="mascot" aria-hidden="true">
          {MASCOT}
        </span>
        Wähle eine Lektion. Die leuchtende ist als Nächstes dran.
      </p>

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

      {saving && (
        <SaveDialog app={app} profileName={profile.name} onClose={() => setSaving(false)} />
      )}
    </main>
  );
}
