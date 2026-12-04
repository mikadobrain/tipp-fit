import { mergeProgress } from '../progress/progress';
import type { Id, Meta, Profile, Progress } from '../progress/types';
import type { KeyStats } from '../stats/stats';
import type { TextSegment } from '../text/segments';
import type { TextSource } from '../text/sources';

/**
 * JSON-Export und -Import (Konzept, Abschnitt 9): alle Profile mit Fortschritt, Spielständen und
 * Tastenstatistik, Textquellen als Metadaten, auf Wunsch mit ihren Segmenten.
 */
export const BACKUP_FORMAT = 'tippdichfit-export';
export const BACKUP_SCHEMA = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  schema: number;
  exportedAt: number;
  courseId: string;
  courseVersion: number;
  profiles: Profile[];
  progress: Progress[];
  stats: KeyStats[];
  sources: TextSource[];
  /** Nur mit der Option "mit Texten". */
  segments?: TextSegment[];
}

export type BackupError = 'json' | 'format' | 'schema';

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const isNumRecord = (v: unknown) => isRec(v) && Object.values(v).every(isNum);

function isMeta(v: Rec): boolean {
  return (
    isStr(v.id) &&
    v.id.length > 0 &&
    isNum(v.schema) &&
    isNum(v.updatedAt) &&
    isStr(v.deviceId) &&
    (v.deletedAt === undefined || isNum(v.deletedAt))
  );
}

function isProfile(v: unknown): v is Profile {
  return (
    isRec(v) &&
    isMeta(v) &&
    isStr(v.name) &&
    isStr(v.avatar) &&
    (v.mode === 'kid' || v.mode === 'adult') &&
    isStr(v.layoutId) &&
    isRec(v.settings) &&
    (v.settings.errorMode === 'block' || v.settings.errorMode === 'flow')
  );
}

function isLessonResult(v: unknown): boolean {
  return (
    isRec(v) &&
    isNum(v.lessonIndex) &&
    isNum(v.stars) &&
    v.stars >= 0 &&
    v.stars <= 3 &&
    isNum(v.bestAccuracy) &&
    isNum(v.bestCpm) &&
    isNum(v.attempts) &&
    isNum(v.lastPlayedAt)
  );
}

function isProgress(v: unknown): v is Progress {
  if (!isRec(v) || !isMeta(v) || !isStr(v.profileId) || !isStr(v.courseId)) return false;
  if (!isNum(v.courseVersion) || !isRec(v.lessons)) return false;
  if (!Object.values(v.lessons).every(isLessonResult)) return false;
  if (v.games === undefined) return true;
  return (
    isRec(v.games) &&
    Object.values(v.games).every(
      (g) => isRec(g) && isNum(g.cpm) && isNum(g.best) && isNum(g.plays) && isNum(g.lastPlayedAt),
    )
  );
}

function isKeyStats(v: unknown): v is KeyStats {
  if (!isRec(v) || !isMeta(v) || !isStr(v.profileId) || !isNum(v.strokes)) return false;
  if (!isRec(v.keys) || !isRec(v.pairs) || !isNumRecord(v.errorKinds)) return false;
  if (!isNumRecord(v.targetStreaks)) return false;
  const keyOk = Object.values(v.keys).every(
    (k) =>
      isRec(k) &&
      isNum(k.hits) &&
      isNum(k.misses) &&
      isNum(k.errorEma) &&
      isNum(k.latencyEma) &&
      isNumRecord(k.confusions),
  );
  const pairOk = Object.values(v.pairs).every(
    (p) =>
      isRec(p) && isNum(p.attempts) && isNum(p.misses) && isNum(p.errorEma) && isNum(p.latencyEma),
  );
  return keyOk && pairOk;
}

const SOURCE_KINDS: readonly TextSource['kind'][] = ['paste', 'txt', 'md', 'pdf', 'epub', 'web'];

function isTextSource(v: unknown): v is TextSource {
  return (
    isRec(v) &&
    isMeta(v) &&
    isStr(v.title) &&
    SOURCE_KINDS.includes(v.kind as TextSource['kind']) &&
    (v.profileIds === 'all' || (Array.isArray(v.profileIds) && v.profileIds.every(isStr))) &&
    typeof v.enabled === 'boolean' &&
    isNum(v.wordCount) &&
    isNum(v.sentenceCount)
  );
}

function isSegment(v: unknown): v is TextSegment {
  return (
    isRec(v) &&
    isStr(v.id) &&
    isStr(v.sourceId) &&
    (v.source === 'own' || v.source === 'builtin') &&
    (v.kind === 'word' || v.kind === 'sentence') &&
    isStr(v.text) &&
    isNum(v.order) &&
    isNum(v.minLesson) &&
    isNum(v.minLessonLower) &&
    isNum(v.difficulty) &&
    Array.isArray(v.pairs) &&
    v.pairs.every(isStr) &&
    isNum(v.frequency)
  );
}

function valid<T>(list: unknown, test: (v: unknown) => v is T): { items: T[]; dropped: number } {
  if (!Array.isArray(list)) return { items: [], dropped: 0 };
  const items = list.filter(test);
  return { items, dropped: list.length - items.length };
}

/**
 * Prüft eine Exportdatei. Kaputte einzelne Datensätze werden übersprungen und gezählt, statt die
 * ganze Datei abzulehnen; ein falsches Format oder ein neueres Schema lehnt sie ab.
 */
export function parseBackup(
  json: string,
): { ok: true; backup: Backup; dropped: number } | { ok: false; error: BackupError } {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: 'json' };
  }
  if (!isRec(raw) || raw.format !== BACKUP_FORMAT) return { ok: false, error: 'format' };
  if (!isNum(raw.schema) || raw.schema > BACKUP_SCHEMA) return { ok: false, error: 'schema' };
  const profiles = valid(raw.profiles, isProfile);
  const progress = valid(raw.progress, isProgress);
  const stats = valid(raw.stats, isKeyStats);
  const sources = valid(raw.sources, isTextSource);
  const segments = raw.segments === undefined ? null : valid(raw.segments, isSegment);
  const backup: Backup = {
    format: BACKUP_FORMAT,
    schema: raw.schema,
    exportedAt: isNum(raw.exportedAt) ? raw.exportedAt : 0,
    courseId: isStr(raw.courseId) ? raw.courseId : '',
    courseVersion: isNum(raw.courseVersion) ? raw.courseVersion : 0,
    profiles: profiles.items,
    progress: progress.items,
    stats: stats.items,
    sources: sources.items,
    ...(segments ? { segments: segments.items } : {}),
  };
  const dropped =
    profiles.dropped +
    progress.dropped +
    stats.dropped +
    sources.dropped +
    (segments?.dropped ?? 0);
  return { ok: true, backup, dropped };
}

/** Der neuere Datensatz gewinnt (`updatedAt`); ein Tombstone ist ein ganz normaler Stand. */
function newer<T extends Meta>(ours: T | undefined, theirs: T): T | null {
  if (!ours) return theirs;
  return theirs.updatedAt > ours.updatedAt ? theirs : null;
}

export interface LocalData {
  profiles: readonly Profile[];
  progress: ReadonlyMap<Id, Progress>;
  stats: ReadonlyMap<Id, KeyStats>;
  sources: readonly TextSource[];
}

/** Was nach dem Zusammenführen gespeichert werden muss. Leer, wenn nichts neu ist. */
export interface BackupChanges {
  profiles: Profile[];
  progress: Progress[];
  stats: KeyStats[];
  /** Neue oder neuere Quellen; Segmente nur, wenn die Quelle hier noch fehlt. */
  sources: { source: TextSource; segments: TextSegment[] | null }[];
}

/**
 * Merge-Regeln (Konzept, Abschnitt 9): Profile, Statistik und Quellen nach `updatedAt`,
 * Fortschritt je Lektion und Spiel mit dem Maximum. Idempotent: Derselbe Import zweimal
 * ändert beim zweiten Mal nichts.
 */
export function mergeBackup(local: LocalData, backup: Backup): BackupChanges {
  const profiles: Profile[] = [];
  for (const theirs of backup.profiles) {
    const take = newer(
      local.profiles.find((p) => p.id === theirs.id),
      theirs,
    );
    if (take) profiles.push(take);
  }

  const known = new Set([...local.profiles.map((p) => p.id), ...backup.profiles.map((p) => p.id)]);
  const progress: Progress[] = [];
  for (const theirs of backup.progress) {
    if (!known.has(theirs.profileId)) continue;
    const ours = local.progress.get(theirs.profileId);
    if (!ours) {
      progress.push(theirs);
      continue;
    }
    const merged = mergeProgress(ours, theirs);
    if (JSON.stringify(merged) !== JSON.stringify(ours)) progress.push(merged);
  }

  const stats: KeyStats[] = [];
  for (const theirs of backup.stats) {
    if (!known.has(theirs.profileId)) continue;
    const take = newer(local.stats.get(theirs.profileId), theirs);
    if (take) stats.push(take);
  }

  const sources: BackupChanges['sources'] = [];
  for (const theirs of backup.sources) {
    const ours = local.sources.find((s) => s.id === theirs.id);
    const take = newer(ours, theirs);
    if (!take) continue;
    const segments =
      !ours && backup.segments ? backup.segments.filter((s) => s.sourceId === theirs.id) : null;
    // Ohne Texte und ohne lokale Quelle gibt es nichts zu üben: nur Metadaten wären eine leere Hülle.
    if (!ours && (!segments || segments.length === 0)) continue;
    sources.push({ source: take, segments });
  }
  return { profiles, progress, stats, sources };
}

/** Dateiname `tippdichfit-<name>-<datum>.json`; Name ohne Sonderzeichen. */
export function backupFileName(name: string, at: Date): string {
  const slug =
    name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/ß/g, 'ss')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'alle';
  const date = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  return `tippdichfit-${slug}-${date}.json`;
}
