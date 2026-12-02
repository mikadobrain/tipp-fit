export type Phase = 'intro' | 'drill' | 'mix' | 'pseudo' | 'words' | 'test';

export const PHASE_LABELS: Record<Phase, string> = {
  intro: 'Kennenlernen',
  drill: 'Fingerübung',
  mix: 'Mischübung',
  pseudo: 'Fantasiewörter',
  words: 'Wörter',
  test: 'Prüfung',
};

export interface Lesson {
  id: string;
  /** Stabiler Index über den ganzen Kurs; bestimmt die Position im Zaubercode. Nie ändern. */
  index: number;
  newKeys: string[];
  phases: Phase[];
  boss?: boolean;
}

export interface World {
  id: string;
  name: string;
  /** Zieltempo für Kinder in Anschlägen pro Minute. */
  targetCpm: number;
  lessons: Lesson[];
}

export interface StarRule {
  minAccuracy: number;
  /** Faktor auf das Zieltempo der Welt; 0 = Tempo egal. */
  speedFactor: number;
}

export interface Course {
  id: string;
  version: number;
  layoutId: string;
  /** Regeln für 1, 2 und 3 Sterne, in dieser Reihenfolge. */
  stars: [StarRule, StarRule, StarRule];
  /** Zielgröße der Übungstexte je Phase in Zeichen. */
  lengths: Record<Exclude<Phase, 'intro'>, number> & { boss: number };
  /** Gewichtung neuer Tasten (alpha). */
  newKeyWeight: number;
  /** Mindestzahl verschiedener echter Wörter, bevor die Phase "Wörter" läuft. */
  minWords: number;
  /** Ab dieser Lektion ist die Umschalttaste bekannt; davor wird kleingeschrieben. */
  shiftLessonIndex: number;
  worlds: World[];
}
