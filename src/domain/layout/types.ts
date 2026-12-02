/** Finger nach Hand und Nummer: 2 = Zeigefinger ... 5 = kleiner Finger, T = Daumen. */
export type Finger = 'L5' | 'L4' | 'L3' | 'L2' | 'T' | 'R2' | 'R3' | 'R4' | 'R5';

export const FINGER_NAMES: Record<Finger, string> = {
  L5: 'linker kleiner Finger',
  L4: 'linker Ringfinger',
  L3: 'linker Mittelfinger',
  L2: 'linker Zeigefinger',
  T: 'Daumen',
  R2: 'rechter Zeigefinger',
  R3: 'rechter Mittelfinger',
  R4: 'rechter Ringfinger',
  R5: 'rechter kleiner Finger',
};

/** Für Sätze wie "mit dem linken Zeigefinger". */
export const FINGER_NAMES_DATIVE: Record<Finger, string> = {
  L5: 'linken kleinen Finger',
  L4: 'linken Ringfinger',
  L3: 'linken Mittelfinger',
  L2: 'linken Zeigefinger',
  T: 'Daumen',
  R2: 'rechten Zeigefinger',
  R3: 'rechten Mittelfinger',
  R4: 'rechten Ringfinger',
  R5: 'rechten kleinen Finger',
};

export interface KeyDef {
  /** `KeyboardEvent.code`, z.B. "KeyY" für das deutsche Z. */
  code: string;
  /** Zeichen ohne Modifier. Fehlt bei reinen Funktionstasten. */
  base?: string;
  shift?: string;
  /** AltGr (Windows) bzw. Wahltaste (Mac). */
  altgr?: string;
  /** Beschriftung für Funktionstasten wie Shift oder Enter. */
  label?: string;
  finger?: Finger;
  /** Breite in Tasteneinheiten, 1 = Standardtaste. */
  width?: number;
  /** Taste der Grundstellung. */
  home?: boolean;
  /** Tastmarke (F und J). */
  bump?: boolean;
}

export interface KeyboardLayout {
  id: string;
  name: string;
  /** Reihen von oben (Zahlenreihe) nach unten (Leertaste). */
  rows: KeyDef[][];
}

export interface KeyLocation {
  key: KeyDef;
  /** Welche Ebene das Zeichen erzeugt. */
  level: 'base' | 'shift' | 'altgr';
}

/** Findet die Taste, die ein Zeichen erzeugt. */
export function locateChar(layout: KeyboardLayout, char: string): KeyLocation | undefined {
  for (const row of layout.rows) {
    for (const key of row) {
      if (key.base === char) return { key, level: 'base' };
    }
  }
  for (const row of layout.rows) {
    for (const key of row) {
      if (key.shift === char) return { key, level: 'shift' };
      if (key.altgr === char) return { key, level: 'altgr' };
    }
  }
  return undefined;
}

/** Hand, die eine Taste anschlägt; Daumen zählt als keine Seite. */
export function handOf(finger: Finger): 'L' | 'R' | null {
  if (finger === 'T') return null;
  return finger.startsWith('L') ? 'L' : 'R';
}
