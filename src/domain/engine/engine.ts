/** Ein normalisierter Tastenanschlag, wie ihn der Eingabe-Adapter liefert. */
export interface KeyStroke {
  /** Erzeugtes Zeichen, z.B. "Ä". */
  char: string;
  /** Physische Taste (`KeyboardEvent.code`), z.B. "Quote". */
  code: string;
  shiftSide: 'left' | 'right' | null;
  /** Millisekunden, monoton steigend. */
  t: number;
}

export interface StrokeRecord {
  index: number;
  expected: string;
  typed: string;
  correct: boolean;
  /** Zeit seit dem vorigen Anschlag in ms; 0 beim ersten Anschlag. */
  latency: number;
}

export type ErrorMode = 'block' | 'flow';
export type EngineStatus = 'ready' | 'running' | 'done';

export interface EngineState {
  target: string;
  pos: number;
  mode: ErrorMode;
  status: EngineStatus;
  strokes: StrokeRecord[];
  /** Positionen, an denen mindestens ein Fehler passiert ist. */
  errorPositions: number[];
  lastT: number | null;
}

export type EngineEvent = { type: 'stroke'; stroke: KeyStroke } | { type: 'backspace'; t: number };

export type Effect =
  | { type: 'correct'; index: number }
  | { type: 'error'; index: number; expected: string; typed: string }
  | { type: 'finished' };

export function createEngine(target: string, mode: ErrorMode = 'block'): EngineState {
  if (target.length === 0) throw new Error('Übungstext ist leer');
  return { target, pos: 0, mode, status: 'ready', strokes: [], errorPositions: [], lastT: null };
}

/** Reiner Reducer: kein DOM, keine Uhr, keine Seiteneffekte. */
export function reduce(state: EngineState, event: EngineEvent): [EngineState, Effect[]] {
  if (state.status === 'done') return [state, []];

  if (event.type === 'backspace') {
    if (state.mode === 'block' || state.pos === 0) return [state, []];
    return [{ ...state, pos: state.pos - 1, lastT: event.t }, []];
  }

  const { stroke } = event;
  const expected = state.target[state.pos] as string;
  const correct = stroke.char === expected;
  const latency = state.lastT === null ? 0 : Math.max(0, stroke.t - state.lastT);
  const record: StrokeRecord = {
    index: state.pos,
    expected,
    typed: stroke.char,
    correct,
    latency,
  };

  const strokes = [...state.strokes, record];
  const errorPositions =
    correct || state.errorPositions.includes(state.pos)
      ? state.errorPositions
      : [...state.errorPositions, state.pos];

  const advances = correct || state.mode === 'flow';
  const pos = advances ? state.pos + 1 : state.pos;
  const done = pos >= state.target.length;

  const effects: Effect[] = [
    correct
      ? { type: 'correct', index: state.pos }
      : { type: 'error', index: state.pos, expected, typed: stroke.char },
  ];
  if (done) effects.push({ type: 'finished' });

  return [
    {
      ...state,
      pos,
      strokes,
      errorPositions,
      status: done ? 'done' : 'running',
      lastT: stroke.t,
    },
    effects,
  ];
}
