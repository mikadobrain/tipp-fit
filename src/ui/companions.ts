import type { ThemeId } from '../application';

/** Begleiter je Aussehen. Texte aus design/preview/index.html. */
export interface Companion {
  name: string;
  animal: string;
  place: string;
  /** Kurzbeschreibung für die Auswahl. */
  about: string;
  start: string;
  oops: string;
  cheer: string;
}

export const COMPANIONS: Record<ThemeId, Companion> = {
  forest: {
    name: 'Flinn',
    animal: 'Fuchs',
    place: 'Waldlichtung',
    about: 'Flink und neugierig.',
    start: 'Pfoten auf die Grundreihe! Die Zeigefinger fühlen die kleinen Huckel.',
    oops: 'Hoppla! Das passiert sogar Füchsen. Weiter geht es.',
    cheer: 'Juhu, das ging ja fuchsflink!',
  },
  ocean: {
    name: 'Okti',
    animal: 'Krake',
    place: 'Korallenriff',
    about: 'Geduldig und verträumt.',
    start: 'Ich habe acht Arme, du hast zehn Finger. Los geht es!',
    oops: 'Blubb. Kurz durchatmen, dann weiter.',
    cheer: 'Wellenstark! Das hat Spaß gemacht.',
  },
  night: {
    name: 'Uli',
    animal: 'Eule',
    place: 'Sternennacht',
    about: 'Klug und freundlich.',
    start: 'Schau auf den Text, nicht auf die Finger. Die finden den Weg allein.',
    oops: 'Huhu, kurz gestolpert. Langsam ist auch schnell.',
    cheer: 'Uhu! Das war richtig gut.',
  },
};
