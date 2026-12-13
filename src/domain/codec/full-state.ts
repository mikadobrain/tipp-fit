import { GAME_IDS, type GameRecord } from '../games/types';
import type { KeyboardLayout } from '../layout/types';
import {
  THEMES,
  type LessonResult,
  type Profile,
  type ProfileSettings,
  type Progress,
} from '../progress/types';
import type { Stars } from '../scoring/scoring';
import { weaknesses, type KeyStat, type KeyStats, type PairStat } from '../stats/stats';
import { CROCKFORD_ALPHABET } from './base32';
import { BitReader, BitWriter, fromBase64Url, toBase64Url } from './bits';
import { crc8 } from './progress-code';

/**
 * Ganzer Spielstand im Link (`#s=...`, Konzept, Abschnitt 9): Profil, Sterne und Bestwerte,
 * Wiederholungsplan, Spielstände und die Tastenstatistik, gerundet. Ziel: unter 1000 Zeichen,
 * damit der Link in Mail, Messenger und QR-Code passt. Wegfallen: Verwechslungen, seltene
 * Buchstabenpaare (höchstens MAX_PAIRS), Nachkommastellen.
 */
export const FULL_STATE_FORMAT = 1;
export const MAX_PAIRS = 40;
const MAX_STREAKS = 15;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface FullState {
  /** Zeitpunkt des Links in ms; gerundet auf Sekunden. */
  exportedAt: number;
  courseVersion: number;
  profile: Pick<Profile, 'name' | 'avatar' | 'mode' | 'settings'> & { id: string | null };
  lessons: Record<number, LessonResult>;
  games?: Partial<Record<(typeof GAME_IDS)[number], GameRecord>>;
  stats: Pick<KeyStats, 'strokes' | 'keys' | 'pairs' | 'errorKinds' | 'targetStreaks'> | null;
}

export type FullStateError = 'characters' | 'checksum' | 'version' | 'charset' | 'broken';

/**
 * Alle Zeichen des Layouts, nach Codepunkt sortiert: Die Statistik verweist per Position darauf.
 * Eine Prüfsumme im Link stellt sicher, dass beide Seiten dieselbe Liste haben.
 */
export function layoutCharset(layout: KeyboardLayout): string[] {
  const chars = new Set<string>();
  for (const row of layout.rows) {
    for (const key of row) {
      for (const c of [key.base, key.shift, key.altgr]) {
        if (c !== undefined && [...c].length === 1) chars.add(c);
      }
    }
  }
  return [...chars].sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0));
}

const charsetHash = (charset: readonly string[]) =>
  crc8([...new TextEncoder().encode(charset.join(''))]);
const indexBits = (charset: readonly string[]) => Math.max(1, Math.ceil(Math.log2(charset.length)));

// Quantisierung: Zählwerte logarithmisch, Fehlerquote über die Wurzel (fein bei kleinen Werten),
// Reaktionszeit logarithmisch zwischen 40 ms und 4 s.
const logQ = (n: number, scale: number) => scale * Math.log2(1 + Math.max(0, n));
const logD = (q: number, scale: number) => Math.round(2 ** (q / scale) - 1);
const sqrtQ = (x: number, bits: number) => Math.sqrt(Math.max(0, Math.min(1, x))) * (2 ** bits - 1);
const sqrtD = (q: number, bits: number) => Math.round((q / (2 ** bits - 1)) ** 2 * 10_000) / 10_000;
const LAT_MIN = 40;
const LAT_SPAN = Math.log(4000 / LAT_MIN);
const latQ = (ms: number) =>
  ms <= 0 ? 0 : 1 + Math.max(0, Math.min(62, Math.round((Math.log(ms / LAT_MIN) / LAT_SPAN) * 62)));
const latD = (q: number) =>
  q === 0 ? 0 : Math.round(LAT_MIN * Math.exp(((q - 1) / 62) * LAT_SPAN));

const ERROR_KINDS = ['swap', 'mirror', 'neighbor', 'sameFinger', 'other'] as const;

/** Paare, die mitkommen: zuerst die schwachen, dann die meistgeübten. */
function pairsToKeep(stats: FullState['stats'], charset: readonly string[]): string[] {
  if (!stats) return [];
  const usable = (p: string) => [...p].length === 2 && [...p].every((c) => charset.includes(c));
  const weak = weaknesses(stats as KeyStats)
    .filter((w) => w.kind === 'pair')
    .map((w) => w.target);
  const busy = Object.entries(stats.pairs)
    .sort((a, b) => b[1].attempts - a[1].attempts)
    .map(([p]) => p);
  return [...new Set([...weak, ...busy])].filter(usable).slice(0, MAX_PAIRS);
}

function writeText(w: BitWriter, text: string, lengthBits: number) {
  w.writeBytes(new TextEncoder().encode(text), lengthBits);
}

export function encodeFullState(state: FullState, charset: readonly string[]): string {
  const w = new BitWriter();
  const now = state.exportedAt;
  const daysAgo = (t: number) => (t > 0 ? Math.floor((now - t) / DAY_MS) : 255);
  w.write(FULL_STATE_FORMAT, 4);
  w.write(state.courseVersion, 4);
  w.write(charsetHash(charset), 8);
  w.write(Math.floor(now / 1000), 32);

  // Profil
  const id = state.profile.id;
  const idOk =
    id !== null && id.length === 26 && [...id].every((c) => CROCKFORD_ALPHABET.includes(c));
  w.writeBool(idOk);
  if (idOk) for (const c of id) w.write(CROCKFORD_ALPHABET.indexOf(c), 5);
  writeText(w, state.profile.name.slice(0, 40), 6);
  writeText(w, state.profile.avatar, 5);
  const s = state.profile.settings;
  w.write(s.theme ? THEMES.indexOf(s.theme) + 1 : 0, 2);
  w.writeBool(state.profile.mode === 'adult');
  w.writeBool(s.errorMode === 'flow');
  w.writeBool(s.sound);
  w.write(s.highlightCurrent === undefined ? 0 : s.highlightCurrent ? 1 : 2, 2);
  w.write(s.scrollLine === undefined ? 0 : s.scrollLine ? 1 : 2, 2);

  // Lektionen
  for (let i = 0; i < 32; i++) w.writeBool(state.lessons[i] !== undefined);
  for (let i = 0; i < 32; i++) {
    const l = state.lessons[i];
    if (!l) continue;
    w.write(l.stars, 2);
    w.write(l.bestCpm, 8);
    w.write(l.bestAccuracy * 127, 7);
    w.write(logQ(l.attempts, 4), 5);
    w.write(l.box ?? 7, 3);
    w.writeBool(l.dueAt !== undefined);
    if (l.dueAt !== undefined) w.write(Math.max(0, Math.round((l.dueAt - now) / DAY_MS)), 6);
    w.write(daysAgo(l.lastPlayedAt), 8);
  }

  // Spiele
  for (const game of GAME_IDS) {
    const g = state.games?.[game];
    w.writeBool(g !== undefined);
    if (!g) continue;
    w.write(g.cpm / 5, 6);
    w.write(g.best / 5, 6);
    w.write(logQ(g.plays, 6), 6);
    w.write(daysAgo(g.lastPlayedAt), 8);
  }

  // Statistik
  const st = state.stats;
  w.writeBool(st !== null);
  if (st) {
    const ib = indexBits(charset);
    w.write(logQ(st.strokes, 10), 8);
    for (const kind of ERROR_KINDS) w.write(logQ(st.errorKinds[kind] ?? 0, 5), 6);
    for (const c of charset) w.writeBool(st.keys[c] !== undefined);
    for (const c of charset) {
      const k = st.keys[c];
      if (!k) continue;
      w.write(logQ(k.hits, 6), 7);
      w.write(logQ(k.misses, 5), 6);
      w.write(sqrtQ(k.errorEma, 6), 6);
      w.write(latQ(k.latencyEma), 6);
    }
    const pairs = pairsToKeep(st, charset);
    w.write(pairs.length, 6);
    for (const p of pairs) {
      const [a, b] = [...p] as [string, string];
      const ps = st.pairs[p] as PairStat;
      w.write(charset.indexOf(a), ib);
      w.write(charset.indexOf(b), ib);
      w.write(logQ(ps.attempts, 5), 6);
      w.write(logQ(ps.misses, 4), 5);
      w.write(sqrtQ(ps.errorEma, 6), 6);
      w.write(latQ(ps.latencyEma), 6);
    }
    const streaks = Object.entries(st.targetStreaks)
      .filter(([t, n]) => n > 0 && [...t].length <= 2 && [...t].every((c) => charset.includes(c)))
      .slice(0, MAX_STREAKS);
    w.write(streaks.length, 4);
    for (const [t, n] of streaks) {
      const chars = [...t];
      w.writeBool(chars.length === 2);
      for (const c of chars) w.write(charset.indexOf(c), ib);
      w.write(n, 4);
    }
  }

  const body = w.bytes();
  return toBase64Url(Uint8Array.from([...body, crc8([...body])]));
}

export function decodeFullState(
  code: string,
  charset: readonly string[],
): { ok: true; state: FullState } | { ok: false; error: FullStateError } {
  const raw = fromBase64Url(code.trim());
  if (!raw || raw.length < 2) return { ok: false, error: 'characters' };
  const body = raw.slice(0, -1);
  if (crc8([...body]) !== raw[raw.length - 1]) return { ok: false, error: 'checksum' };
  const r = new BitReader(body);
  try {
    if (r.read(4) !== FULL_STATE_FORMAT) return { ok: false, error: 'version' };
    const courseVersion = r.read(4);
    if (r.read(8) !== charsetHash(charset)) return { ok: false, error: 'charset' };
    const now = r.read(32) * 1000;
    const back = (days: number) => (days >= 255 ? 0 : now - days * DAY_MS);

    let id: string | null = null;
    if (r.readBool()) {
      id = '';
      for (let i = 0; i < 26; i++) id += CROCKFORD_ALPHABET[r.read(5)];
    }
    const decoder = new TextDecoder();
    const name = decoder.decode(r.readBytes(6));
    const avatar = decoder.decode(r.readBytes(5));
    const theme = r.read(2);
    const adult = r.readBool();
    const flow = r.readBool();
    const sound = r.readBool();
    const highlight = r.read(2);
    const scroll = r.read(2);
    const settings: ProfileSettings = { errorMode: flow ? 'flow' : 'block', sound };
    if (theme > 0 && THEMES[theme - 1]) settings.theme = THEMES[theme - 1];
    if (highlight > 0) settings.highlightCurrent = highlight === 1;
    if (scroll > 0) settings.scrollLine = scroll === 1;

    const present: number[] = [];
    for (let i = 0; i < 32; i++) if (r.readBool()) present.push(i);
    const lessons: Record<number, LessonResult> = {};
    for (const i of present) {
      const stars = r.read(2) as Stars;
      const bestCpm = r.read(8);
      const bestAccuracy = Math.round((r.read(7) / 127) * 1000) / 1000;
      const attempts = Math.max(1, logD(r.read(5), 4));
      const box = r.read(3);
      const due = r.readBool() ? now + r.read(6) * DAY_MS : undefined;
      const lastPlayedAt = back(r.read(8));
      lessons[i] = {
        lessonIndex: i,
        stars,
        bestCpm,
        bestAccuracy,
        attempts,
        lastPlayedAt,
        ...(box !== 7 ? { box } : {}),
        ...(due !== undefined ? { dueAt: due } : {}),
      };
    }

    const games: NonNullable<FullState['games']> = {};
    for (const game of GAME_IDS) {
      if (!r.readBool()) continue;
      games[game] = {
        cpm: r.read(6) * 5,
        best: r.read(6) * 5,
        plays: logD(r.read(6), 6),
        lastPlayedAt: back(r.read(8)),
      };
    }

    let stats: FullState['stats'] = null;
    if (r.readBool()) {
      const ib = indexBits(charset);
      const strokes = logD(r.read(8), 10);
      const errorKinds = {} as KeyStats['errorKinds'];
      for (const kind of ERROR_KINDS) errorKinds[kind] = logD(r.read(6), 5);
      const has = charset.map(() => r.readBool());
      const keys: Record<string, KeyStat> = {};
      charset.forEach((c, i) => {
        if (!has[i]) return;
        keys[c] = {
          hits: logD(r.read(7), 6),
          misses: logD(r.read(6), 5),
          errorEma: sqrtD(r.read(6), 6),
          latencyEma: latD(r.read(6)),
          confusions: {},
        };
      });
      const pairs: Record<string, PairStat> = {};
      const pairCount = r.read(6);
      for (let i = 0; i < pairCount; i++) {
        const p = `${charset[r.read(ib)] ?? ''}${charset[r.read(ib)] ?? ''}`;
        pairs[p] = {
          attempts: logD(r.read(6), 5),
          misses: logD(r.read(5), 4),
          errorEma: sqrtD(r.read(6), 6),
          latencyEma: latD(r.read(6)),
        };
      }
      const targetStreaks: Record<string, number> = {};
      const streakCount = r.read(4);
      for (let i = 0; i < streakCount; i++) {
        const two = r.readBool();
        let t = charset[r.read(ib)] ?? '';
        if (two) t += charset[r.read(ib)] ?? '';
        targetStreaks[t] = r.read(4);
      }
      stats = { strokes, keys, pairs, errorKinds, targetStreaks };
    }

    return {
      ok: true,
      state: {
        exportedAt: now,
        courseVersion,
        profile: { id, name, avatar, mode: adult ? 'adult' : 'kid', settings },
        lessons,
        ...(Object.keys(games).length > 0 ? { games } : {}),
        stats,
      },
    };
  } catch {
    return { ok: false, error: 'broken' };
  }
}

/** Kurzer Überblick für die Nachfrage vor dem Übernehmen. */
export function fullStateSummary(state: FullState): {
  name: string;
  avatar: string;
  stars: number;
  lessons: number;
  exportedAt: number;
} {
  const results = Object.values(state.lessons);
  return {
    name: state.profile.name,
    avatar: state.profile.avatar,
    stars: results.reduce((sum, l) => sum + l.stars, 0),
    lessons: results.filter((l) => l.stars > 0).length,
    exportedAt: state.exportedAt,
  };
}

/** Fortschritt aus einem Link als Teil-Fortschritt für `mergeProgress`. */
export function fullStateProgress(
  state: FullState,
): Pick<Progress, 'lessons' | 'updatedAt'> & Partial<Pick<Progress, 'games'>> {
  return {
    lessons: state.lessons,
    updatedAt: state.exportedAt,
    ...(state.games ? { games: state.games } : {}),
  };
}
