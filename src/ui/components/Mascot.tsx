import type { ComponentChildren } from 'preact';

export type Mood = 'neutral' | 'cheer' | 'oops';

/** Begleiter des aktuellen Aussehens. Das Bild setzt das Theme-CSS. */
export function Mascot({ mood = 'neutral' }: { mood?: Mood }) {
  return <span class="mascot-figure" data-mood={mood} aria-hidden="true" />;
}

/** Begleiter mit Sprechblase. */
export function MascotSay({ mood, children }: { mood?: Mood; children: ComponentChildren }) {
  return (
    <div class="mascot-say">
      <Mascot mood={mood} />
      <p class="speech">{children}</p>
    </div>
  );
}
