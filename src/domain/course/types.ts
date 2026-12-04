/** Phasen einer Lektion. */
export type LessonPhase = 'intro' | 'drill' | 'mix' | 'pseudo' | 'words' | 'sentences' | 'test';
/** Alle Phasen, inklusive Fit-Training und Aufwärmen. */
export type Phase = LessonPhase | 'measure' | 'final' | 'warmup';

/** Platzhalter in `newKeys` für die Umschalttaste (Großbuchstaben). */
export const SHIFT_KEY = 'Shift';
/** Die Enter-Taste; im Text ein Zeilenumbruch, gesetzt nur an Wort- oder Satzgrenzen. */
export const ENTER = '\n';

export const PHASE_LABELS: Record<Phase, string> = {
  intro: 'Kennenlernen',
  drill: 'Fingerübung',
  mix: 'Mischübung',
  pseudo: 'Fantasiewörter',
  words: 'Wörter',
  sentences: 'Sätze',
  test: 'Prüfung',
  measure: 'Messlauf',
  final: 'Abschlusslauf',
  warmup: 'Aufwärmen',
};

export interface Lesson {
  id: string;
  /** Stabiler Index über den ganzen Kurs; bestimmt die Position im Zaubercode. Nie ändern. */
  index: number;
  newKeys: string[];
  phases: LessonPhase[];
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

export interface SelectorWeights {
  target: number;
  fit: number;
  familiar: number;
  repeat: number;
  /** Temperatur der Softmax-Ziehung: klein = streng nach Bewertung, groß = zufälliger. */
  temperature: number;
}

export interface Course {
  id: string;
  version: number;
  layoutId: string;
  /** Regeln für 1, 2 und 3 Sterne, in dieser Reihenfolge. */
  stars: [StarRule, StarRule, StarRule];
  /** Zielgröße der Übungstexte je Phase in Zeichen. */
  lengths: Record<Exclude<LessonPhase, 'intro'>, number> & { boss: number };
  /** Gewichtung neuer Tasten (alpha). */
  newKeyWeight: number;
  /** Mindestzahl verschiedener echter Wörter, bevor die Phase "Wörter" läuft. */
  minWords: number;
  /** Mindestzahl echter Sätze, sonst werden Sätze aus Wörtern gebaut. */
  minSentences: number;
  /** Index der Lektion mit der Umschalttaste; ab ihrem Rang wird großgeschrieben. */
  shiftLessonIndex: number;
  /** Gewichte des didaktischen Selektors (Konzept, Abschnitt 5). */
  selector: SelectorWeights;
  worlds: World[];
}
