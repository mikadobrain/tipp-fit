import type { SpeedAnimal } from '../../application';

/** Tempo-Tier als Abzeichen; Bild kommt aus src/ui/theme/games/game-base.css. */
export function TempoBadge({ animal }: { animal: SpeedAnimal['id'] }) {
  return <span class="tempo-badge" data-animal={animal} aria-hidden="true" />;
}
