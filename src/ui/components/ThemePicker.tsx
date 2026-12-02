import { THEMES, type ThemeId } from '../../application';
import { COMPANIONS } from '../companions';

interface Props {
  value: ThemeId;
  onChange: (theme: ThemeId) => void;
  legend?: string;
}

/** Auswahl des Begleiters. Jede Karte zeigt ihr eigenes Aussehen. */
export function ThemePicker({ value, onChange, legend = 'Such dir einen Begleiter aus' }: Props) {
  return (
    <fieldset class="theme-pick">
      <legend>{legend}</legend>
      <div class="theme-cards">
        {THEMES.map((id) => {
          const c = COMPANIONS[id];
          return (
            <button
              type="button"
              key={id}
              class={id === value ? 'theme-card selected' : 'theme-card'}
              data-theme={id}
              aria-pressed={id === value}
              onClick={() => onChange(id)}
            >
              <span class="theme-figure" aria-hidden="true" />
              <span class="theme-text">
                <strong class="display">{c.name}</strong>
                <span>
                  {c.animal}, {c.place}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
