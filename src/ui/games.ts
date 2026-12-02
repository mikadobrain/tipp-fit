import type { GameId, SpeedAnimal } from '../application';

type AnimalId = SpeedAnimal['id'];

export interface GameText {
  title: string;
  about: string;
  /** Zähler in der Anzeigeleiste. */
  counter: string;
  /** Einheit des Tempos. */
  unit: string;
}

export const GAME_TEXT: Record<GameId, GameText> = {
  rally: {
    title: 'Ballwechsel',
    about: 'Buchstaben fliegen als Bälle heran. Triff sie in der Schlagzone.',
    counter: 'Ballwechsel',
    unit: 'Anschläge pro Minute',
  },
  band: {
    title: 'Tier-Kapelle',
    about: 'Noten fallen in der Spur ihres Fingers. Drück im Takt.',
    counter: 'Serie',
    unit: 'Schläge pro Minute',
  },
  race: {
    title: 'Wettlauf',
    about: 'Tipp Wörter und Sätze. Bleib neben dem Tempo-Tier.',
    counter: 'Im Windschatten',
    unit: 'Anschläge pro Minute',
  },
};

/** "bis zum Hasen" */
export const ANIMAL_DATIVE: Record<AnimalId, string> = {
  snail: 'zur Schnecke',
  turtle: 'zur Schildkröte',
  rabbit: 'zum Hasen',
  horse: 'zum Pferd',
  cheetah: 'zum Geparden',
};

/** "Lauf gegen den Hasen" */
export const ANIMAL_ACCUSATIVE: Record<AnimalId, string> = {
  snail: 'die Schnecke',
  turtle: 'die Schildkröte',
  rabbit: 'den Hasen',
  horse: 'das Pferd',
  cheetah: 'den Geparden',
};

/** "wartet der Hase" */
export const ANIMAL_NOMINATIVE: Record<AnimalId, string> = {
  snail: 'die Schnecke',
  turtle: 'die Schildkröte',
  rabbit: 'der Hase',
  horse: 'das Pferd',
  cheetah: 'der Gepard',
};

type FeedbackKind =
  'perfect' | 'good' | 'early' | 'late' | 'miss' | 'too-early' | 'faster' | 'slower';

export const FEEDBACK_TEXT: Record<'rally' | 'band', Record<FeedbackKind, string>> = {
  rally: {
    perfect: 'Perfekt!',
    good: 'Gut!',
    early: 'Etwas früh',
    late: 'Etwas spät',
    miss: 'Nächster Ball!',
    'too-early': 'Warte auf den Ball',
    faster: 'Schneller!',
    slower: 'Etwas langsamer',
  },
  band: {
    perfect: 'Genau im Takt!',
    good: 'Im Takt!',
    early: 'Etwas früh',
    late: 'Etwas spät',
    miss: 'Weiterspielen!',
    'too-early': 'Warte auf die Note',
    faster: 'Die Band wird schneller!',
    slower: 'Etwas ruhiger',
  },
};

export const FEEDBACK_CLASS: Record<FeedbackKind, string> = {
  perfect: 'is-perfect',
  good: 'is-good',
  early: 'is-early',
  late: 'is-late',
  miss: 'is-miss',
  'too-early': 'is-early',
  faster: 'is-perfect',
  slower: 'is-miss',
};
