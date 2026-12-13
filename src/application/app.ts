import { allLessons, allowedKeys, findLesson } from '../domain/course/course';
import { ENTER, SHIFT_KEY, type Course } from '../domain/course/types';
import {
  decodeProgressCode,
  encodeProgressCode,
  CODE_SLOTS,
  type DecodeError,
} from '../domain/codec/progress-code';
import {
  createEngine,
  reduce,
  type EngineState,
  type KeyStroke,
  type StrokeRecord,
} from '../domain/engine/engine';
import { computeMetrics, weakestKey } from '../domain/engine/metrics';
import type { Exercise } from '../domain/generation/generators';
import { buildLessonPlan, keyWeights } from '../domain/generation/lesson-plan';
import {
  beatPress,
  beatTick,
  createBeatGame,
  nextRoundCpm,
  type BeatGame,
  type BeatGameId,
} from '../domain/games/beat';
import { gameChars } from '../domain/games/chars';
import {
  createRace,
  raceStroke,
  raceSummary,
  type RaceGame,
  type RaceSummary,
} from '../domain/games/race';
import { gameRecordOf, gameStartTempo, recordGame } from '../domain/games/records';
import { GAME_RULES } from '../domain/games/tempo';
import type { GameId } from '../domain/games/types';
import type { KeyboardLayout } from '../domain/layout/types';
import {
  dueLessons,
  highestCompleted,
  highestUnlocked,
  isUnlocked,
  mergeProgress,
  recordAttempt,
  starsOf,
} from '../domain/progress/progress';
import {
  DEFAULT_THEME,
  PROFILE_SCHEMA,
  PROGRESS_SCHEMA,
  THEMES,
  themeOf,
  type Id,
  type LessonResult,
  type Profile,
  type ProfileSettings,
  type Progress,
  type ThemeId,
} from '../domain/progress/types';
import { makeUlid } from '../domain/progress/ulid';
import { sfc32 } from '../domain/random/random';
import { speedAnimal, starsFor, type SpeedAnimal, type Stars } from '../domain/scoring/scoring';
import {
  emptyKeyStats,
  updateStats,
  weaknesses,
  weaknessMap,
  type ErrorKind,
  type KeyStats,
  type Weakness,
} from '../domain/stats/stats';
import {
  buildCharIndex,
  rerateSegment,
  segmentSentenceList,
  segmentWordList,
  type TextSegment,
} from '../domain/text/segments';
import { withReturns } from '../domain/text/lines';
import { sourceAppliesTo, type TextSource } from '../domain/text/sources';
import {
  buildFreePlan,
  buildTrainingPlan,
  buildWarmup,
  chooseTargets,
  MIN_STROKES_FOR_TRAINING,
  MIN_WEAKNESS_SCORE,
  targetErrorRates,
  updateStreaks,
  type TrainingTarget,
} from '../domain/training/training';
import type {
  Clock,
  Entropy,
  ImportFile,
  KeyStatsRepository,
  ProfileRepository,
  ProgressRepository,
  QrEncoder,
  StoragePersistence,
  TextExtractor,
  TextLibraryRepository,
  TextSegmenter,
  UrlFetcher,
} from '../ports';
import type { ImportFormat } from '../domain/text/document';
import { createBackups, type BackupFile, type BackupImportResult } from './backup';
import { createLibrary, type TextImportResult } from './library';
import {
  createLinkTransfer,
  publicPost,
  type FullImportResult,
  type PendingFullView,
} from './share';
import { createStore, type Store } from './store';

/** Erwachsene bekommen ein höheres Zieltempo (Konzept, Abschnitt 4). */
const ADULT_SPEED_FACTOR = 1.5;
/** Standardanteil eigener Texte (entschieden, Konzept Abschnitt 7). */
export const DEFAULT_OWN_SHARE = 0.7;

export interface AppDeps {
  course: Course;
  layout: KeyboardLayout;
  words: readonly string[];
  sentences: readonly string[];
  profiles: ProfileRepository;
  progress: ProgressRepository;
  stats: KeyStatsRepository;
  texts: TextLibraryRepository;
  clock: Clock;
  entropy: Entropy;
  persistence: StoragePersistence;
  deviceId: string;
  /** Zaubercode aus dem Link (`#p=...`), falls vorhanden. */
  initialCode: string | null;
  /** Format-Adapter für den Datei-Import; fehlt einer, ist das Format nicht verfügbar. */
  extractors?: Partial<Record<ImportFormat, TextExtractor>>;
  /** Weblinks (MediaWiki); fehlt er, gibt es keinen Import per Link. */
  fetcher?: UrlFetcher;
  /** Segmentierung außerhalb des Haupt-Threads; ohne läuft sie direkt. */
  segmenter?: TextSegmenter;
  /** QR-Code für die Fortschrittskarte. */
  qr?: QrEncoder;
  /** Ganzer Spielstand aus dem Link (`#s=...`), falls vorhanden. */
  initialFullCode?: string | null;
}

export type Screen =
  | 'loading'
  | 'profiles'
  | 'map'
  | 'lesson'
  | 'result'
  | 'training-intro'
  | 'training-result'
  | 'stats'
  | 'texts'
  | 'games'
  | 'game'
  | 'game-result'
  | 'card';

export type SessionMode = 'lesson' | 'training' | 'warmup' | 'free';

/** Laufende Übungssitzung: Lektion, Fit-Training, Aufwärmen oder freies Training. */
export interface LessonView {
  mode: SessionMode;
  lessonIndex: number;
  title: string;
  worldName: string;
  /** Nummer der Lektion innerhalb ihrer Welt, ab 1 (0 bei Training). */
  lessonNumber: number;
  boss: boolean;
  newKeys: string[];
  targets: TrainingTarget[];
  exercises: Exercise[];
  phaseIndex: number;
  engine: EngineState;
  /** Phase fertig, wartet auf Leertaste oder Enter. */
  phaseDone: boolean;
  lastError: { index: number; typed: string } | null;
  capsLock: boolean;
  allStrokes: StrokeRecord[];
  seed: number;
  /** Fehlerquote je Ziel im Messlauf. */
  before: Record<string, number>;
}

export interface ResultView {
  lessonIndex: number;
  stars: Stars;
  previousStars: Stars;
  accuracy: number;
  cpm: number;
  targetCpm: number;
  animal: SpeedAnimal;
  weakestKey: string | null;
  nextLessonIndex: number | null;
}

export interface TrainingIntroView {
  ready: boolean;
  strokes: number;
  needed: number;
  targets: TrainingTarget[];
}

export interface TrainingResultView {
  mode: SessionMode;
  targets: { value: string; kind: TrainingTarget['kind']; before?: number; after?: number }[];
  accuracy: number;
  cpm: number;
  animal: SpeedAnimal;
}

/** Laufendes Spiel. Zeiten in ms, gleiche Zeitbasis wie die Anschläge. */
export type GameView =
  | { kind: 'beat'; id: BeatGameId; lessonIndex: number; beat: BeatGame }
  | { kind: 'race'; id: 'race'; lessonIndex: number; race: RaceGame };

export interface GameResultView {
  id: GameId;
  startCpm: number;
  /** Tempo der nächsten Runde. */
  nextCpm: number;
  /** Höchstes Tempo in dieser Runde (Takt-Spiele) bzw. gelaufenes Tempo (Wettlauf). */
  reachedCpm: number;
  best: number;
  newBest: boolean;
  animal: SpeedAnimal;
  hits: number;
  total: number;
  inWindow: number;
  perfect: number;
  wrong: number;
  race: RaceSummary | null;
}

export interface StatsView {
  strokes: number;
  keys: { key: string; attempts: number; errorRate: number; latency: number }[];
  weaknesses: Weakness[];
  errorKinds: Record<ErrorKind, number>;
}

export interface AppState {
  screen: Screen;
  profiles: Profile[];
  profile: Profile | null;
  progress: Progress | null;
  lesson: LessonView | null;
  result: ResultView | null;
  trainingIntro: TrainingIntroView | null;
  trainingResult: TrainingResultView | null;
  stats: StatsView | null;
  game: GameView | null;
  gameResult: GameResultView | null;
  sources: TextSource[];
  pendingCode: string | null;
  /** Ganzer Spielstand aus einem Link, wartet auf "Übernehmen". */
  pendingFull: PendingFullView | null;
  notice: string | null;
}

export type ImportTarget =
  { newProfile: { name: string; avatar: string; theme?: ThemeId } } | { profileId: Id };
export type ImportResult = { ok: true } | { ok: false; error: DecodeError };
export type { TextImportResult } from './library';
export type { BackupFile, BackupImportResult } from './backup';
export type { FullImportResult, PendingFullView } from './share';

/** Druckbare Fortschrittskarte (Konzept, Abschnitt 9). */
export interface ProgressCardView {
  name: string;
  avatar: string;
  theme: ThemeId;
  /** Zaubercode ohne Bindestriche. */
  code: string;
  worlds: { name: string; stars: number; maxStars: number; done: number; lessons: number }[];
  stars: number;
  maxStars: number;
  createdAt: number;
}

export interface AppFacade {
  readonly store: Store<AppState>;
  readonly course: Course;
  readonly layout: KeyboardLayout;
  init(): Promise<void>;
  createProfile(name: string, avatar: string, theme?: ThemeId): Promise<void>;
  setTheme(theme: ThemeId): Promise<void>;
  /** Markierung des aktuellen Buchstabens in der Tippzeile an- oder ausschalten. */
  setHighlight(on: boolean): Promise<void>;
  /** Mitlaufende Tippzeile an- oder ausschalten. Aus: feste Zeile, ggf. mit Enter am Zeilenende. */
  setScrollLine(on: boolean): Promise<void>;
  selectProfile(id: Id): Promise<void>;
  removeProfile(id: Id): Promise<void>;
  showProfiles(): void;
  showMap(): void;
  startLesson(lessonIndex: number): void;
  openTraining(): void;
  startTraining(): void;
  startWarmup(): void;
  stroke(stroke: KeyStroke): void;
  backspace(t: number): void;
  capsLock(active: boolean): void;
  nextPhase(): void;
  /** Bricht die laufende Übung ab und verwirft alle Daten daraus (Statistik, Ergebnis). */
  abortLesson(): void;
  retryLesson(): void;
  continueFromResult(): void;
  openStats(): void;
  openGames(): void;
  /** Startet ein Spiel; `t` in der Zeitbasis der Anschläge (performance.now()). */
  startGame(id: GameId, t: number): void;
  /** Bildtakt des Spiels: verpasste Ziele abschließen, neue planen. */
  gameTick(t: number): void;
  abortGame(): void;
  openTexts(): Promise<void>;
  importText(title: string, text: string): Promise<TextImportResult>;
  /** Datei-Import: TXT, Markdown, PDF, EPUB (Konzept, Abschnitt 7). */
  importFile(file: ImportFile): Promise<TextImportResult>;
  /** Ob ein Weblink unterstützt wird, ohne ihn abzurufen. */
  supportsUrl(url: string): boolean;
  importUrl(url: string): Promise<TextImportResult>;
  cancelImport(): void;
  /** JSON-Export aller Profile; mit `withTexts` auch die eigenen Texte. */
  exportBackup(withTexts: boolean): Promise<BackupFile>;
  importBackup(json: string): Promise<BackupImportResult>;
  /** Daten für die druckbare Fortschrittskarte des aktiven Profils. */
  progressCard(): ProgressCardView | null;
  openCard(): void;
  /** QR-Code als Modulmatrix; null, wenn kein QR-Adapter verdrahtet ist. */
  qrMatrix(text: string): Promise<boolean[][] | null>;
  /** Text zum öffentlichen Teilen (ohne Namen, ohne Spielstand); null ohne Profil. */
  publicPost(): string | null;
  /** Ganzer Spielstand des aktiven Profils für den Link `#s=...`. */
  fullStateCode(): string | null;
  /** Übernimmt den Spielstand aus dem Link, der beim Öffnen mitkam. */
  importFullState(): Promise<FullImportResult>;
  dismissPendingFull(): void;
  toggleSource(id: Id): Promise<void>;
  removeSource(id: Id): Promise<void>;
  progressCode(): string | null;
  importCode(code: string, target: ImportTarget): Promise<ImportResult>;
  dismissPendingCode(): void;
  dismissNotice(): void;
}

export function createApp(deps: AppDeps): AppFacade {
  const { course, layout } = deps;
  const store = createStore<AppState>({
    screen: 'loading',
    profiles: [],
    profile: null,
    progress: null,
    lesson: null,
    result: null,
    trainingIntro: null,
    trainingResult: null,
    stats: null,
    game: null,
    gameResult: null,
    sources: [],
    pendingCode: deps.initialCode,
    pendingFull: null,
    notice: null,
  });
  let persistenceRequested = false;
  /** Statistik des aktiven Profils; wird nach jeder Phase fortgeschrieben und gespeichert. */
  let keyStats: KeyStats | null = null;
  /** Statistik beim Start der laufenden Übung; ein Abbruch stellt diesen Stand wieder her. */
  let statsAtSessionStart: KeyStats | null = null;
  let ownSegments: TextSegment[] = [];
  const recentUnits: string[] = [];

  const builtinSegments: TextSegment[] = [
    ...segmentWordList(deps.words, course, layout, 'builtin-words'),
    ...segmentSentenceList(deps.sentences, course, layout, 'builtin-sentences'),
  ];

  const now = () => deps.clock.now();
  const newId = () => makeUlid(now(), () => deps.entropy.randomUint32());
  const meta = (schema: number) => ({
    id: newId(),
    schema,
    updatedAt: now(),
    deviceId: deps.deviceId,
  });

  const fail = (message: string) => (error: unknown) => {
    console.error(message, error);
    store.update((s) => ({ ...s, notice: message }));
  };

  const segments = () => [...builtinSegments, ...ownSegments];
  const ownShare = () => (ownSegments.length > 0 ? DEFAULT_OWN_SHARE : 0);

  function emptyProgress(profileId: Id): Progress {
    return {
      ...meta(PROGRESS_SCHEMA),
      profileId,
      courseId: course.id,
      courseVersion: course.version,
      lessons: {},
    };
  }

  async function loadProgress(profileId: Id): Promise<Progress> {
    return (await deps.progress.get(profileId)) ?? emptyProgress(profileId);
  }

  async function refreshProfiles(): Promise<Profile[]> {
    const profiles = (await deps.profiles.list()).filter((p) => p.deletedAt === undefined);
    store.update((s) => ({ ...s, profiles }));
    return profiles;
  }

  async function loadOwnSegments(profileId: Id): Promise<void> {
    const sources = (await deps.texts.listSources()).filter((s) => s.deletedAt === undefined);
    const active = sources.filter((s) => sourceAppliesTo(s, profileId)).map((s) => s.id);
    const stored = active.length > 0 ? await deps.texts.segmentsOf(active) : [];
    // Gespeicherte Werte stammen aus dem Importzeitpunkt; der Kurs kann sich seitdem geändert haben.
    const index = buildCharIndex(course);
    ownSegments = stored.map((segment) => rerateSegment(segment, index, layout));
    store.update((s) => ({ ...s, sources }));
  }

  function lessonOrder(): number[] {
    return allLessons(course).map((ref) => ref.lesson.index);
  }

  function targetCpmFor(profile: Profile, lessonIndex: number): number {
    const world = findLesson(course, lessonIndex)?.world;
    const base = world?.targetCpm ?? 30;
    return profile.mode === 'adult' ? Math.round(base * ADULT_SPEED_FACTOR) : base;
  }

  function newSession(
    mode: SessionMode,
    lessonIndex: number,
    exercises: Exercise[],
    profile: Profile,
    seed: number,
    extra: Partial<LessonView>,
  ): LessonView | null {
    const playable = exercises.filter((e) => e.text.length > 0);
    const first = playable[0];
    if (!first) return null;
    statsAtSessionStart = keyStats;
    return {
      mode,
      lessonIndex,
      title: '',
      worldName: '',
      lessonNumber: 0,
      boss: false,
      newKeys: [],
      targets: [],
      exercises: playable,
      phaseIndex: 0,
      engine: createEngine(
        targetText(first.text, profile, lessonIndex),
        profile.settings.errorMode,
      ),
      phaseDone: false,
      lastError: null,
      capsLock: false,
      allStrokes: [],
      seed,
      before: {},
      ...extra,
    };
  }

  function buildLessonView(lessonIndex: number, profile: Profile): LessonView | null {
    const ref = findLesson(course, lessonIndex);
    if (!ref) return null;
    const seed = deps.entropy.randomUint32();
    const exercises = buildLessonPlan(course, lessonIndex, segments(), sfc32(seed), {
      ownShare: ownShare(),
      weakness: weaknessMap(keyStats),
      recent: recentUnits,
    });
    const lessonNumber = ref.world.lessons.indexOf(ref.lesson) + 1;
    const boss = ref.lesson.boss === true;
    return newSession('lesson', lessonIndex, exercises, profile, seed, {
      title: boss ? 'Abschlussprüfung' : `Lektion ${lessonNumber}`,
      worldName: ref.world.name,
      lessonNumber,
      boss,
      newKeys: ref.lesson.newKeys.map((k) => (k === SHIFT_KEY ? '⇧' : k)),
    });
  }

  function ensureStats(profileId: Id): KeyStats {
    if (!keyStats || keyStats.profileId !== profileId) {
      keyStats = emptyKeyStats(meta(1), profileId);
    }
    return keyStats;
  }

  function saveStats() {
    if (keyStats) {
      deps.stats.save(keyStats).catch(fail('Statistik konnte nicht gespeichert werden.'));
    }
  }

  function requestPersistence() {
    if (persistenceRequested) return;
    persistenceRequested = true;
    deps.persistence.requestPersistent().catch(() => undefined);
  }

  function finishLesson(lesson: LessonView, engine: EngineState) {
    const { profile, progress } = store.get();
    if (!profile || !progress) return;
    const metrics = computeMetrics(engine.strokes);
    const targetCpm = targetCpmFor(profile, lesson.lessonIndex);
    const stars = starsFor(metrics.accuracy, metrics.cpm, targetCpm, course.stars);
    const previousStars = starsOf(progress, lesson.lessonIndex);
    const updated = recordAttempt(
      progress,
      { lessonIndex: lesson.lessonIndex, stars, accuracy: metrics.accuracy, cpm: metrics.cpm },
      now(),
    );
    const order = lessonOrder();
    const following = order[order.indexOf(lesson.lessonIndex) + 1];
    const nextLessonIndex =
      following !== undefined && isUnlocked(course, updated, following) ? following : null;

    store.update((s) => ({
      ...s,
      screen: 'result',
      progress: updated,
      lesson: null,
      result: {
        lessonIndex: lesson.lessonIndex,
        stars,
        previousStars,
        accuracy: metrics.accuracy,
        cpm: metrics.cpm,
        targetCpm,
        animal: speedAnimal(metrics.cpm),
        weakestKey: weakestKey(computeMetrics(lesson.allStrokes)),
        nextLessonIndex,
      },
    }));
    deps.progress.save(updated).catch(fail('Fortschritt konnte nicht gespeichert werden.'));
    saveStats();
    requestPersistence();
  }

  function finishTraining(lesson: LessonView, after: Record<string, number>) {
    const metrics = computeMetrics(lesson.allStrokes);
    if (keyStats && lesson.mode === 'training') keyStats = updateStreaks(keyStats, after, now());
    store.update((s) => ({
      ...s,
      screen: 'training-result',
      lesson: null,
      trainingResult: {
        mode: lesson.mode,
        targets: lesson.targets.map((t) => ({
          value: t.value,
          kind: t.kind,
          ...(lesson.before[t.value] !== undefined ? { before: lesson.before[t.value] } : {}),
          ...(after[t.value] !== undefined ? { after: after[t.value] } : {}),
        })),
        accuracy: metrics.accuracy,
        cpm: metrics.cpm,
        animal: speedAnimal(metrics.cpm),
      },
    }));
    saveStats();
    requestPersistence();
  }

  /** Nach jeder fertigen Phase: Statistik fortschreiben, Messlauf auswerten. */
  function onPhaseFinished(lesson: LessonView, engine: EngineState): LessonView {
    const { profile } = store.get();
    if (profile) {
      keyStats = updateStats(ensureStats(profile.id), layout, engine.target, engine.strokes, now());
    }
    const phase = lesson.exercises[lesson.phaseIndex]?.phase;
    if (phase === 'measure') {
      return { ...lesson, before: targetErrorRates(lesson.targets, engine.target, engine.strokes) };
    }
    return lesson;
  }

  /** Spiele nutzen die Tasten der höchsten geschafften Lektion. */
  function gameLessonIndex(): number | null {
    const { progress } = store.get();
    return progress ? highestCompleted(course, progress) : null;
  }

  function finishGame(view: GameView) {
    const { profile, progress } = store.get();
    if (!profile || !progress) return;
    const before = gameRecordOf(progress, view.id);
    let result: GameResultView;
    if (view.kind === 'beat') {
      const { beat } = view;
      result = {
        id: view.id,
        startCpm: beat.startCpm,
        nextCpm: nextRoundCpm(beat),
        reachedCpm: beat.maxCpm,
        best: Math.max(before.best, beat.maxCpm),
        newBest: beat.maxCpm > before.best,
        animal: speedAnimal(beat.maxCpm),
        hits: beat.hits,
        total: beat.targets.length,
        inWindow: beat.inWindow,
        perfect: beat.perfect,
        wrong: beat.wrong,
        race: null,
      };
    } else {
      const { race } = view;
      const summary = raceSummary(race);
      const promoted = summary.nextCpm > race.cpm;
      keyStats = updateStats(
        ensureStats(profile.id),
        layout,
        race.engine.target,
        race.engine.strokes,
        now(),
      );
      saveStats();
      result = {
        id: 'race',
        startCpm: race.cpm,
        nextCpm: summary.nextCpm,
        reachedCpm: promoted ? race.cpm : 0,
        best: promoted ? Math.max(before.best, race.cpm) : before.best,
        newBest: promoted && race.cpm > before.best,
        animal: speedAnimal(race.cpm),
        hits: race.engine.target.length,
        total: race.engine.target.length,
        inWindow: 0,
        perfect: 0,
        wrong: race.engine.strokes.filter((s) => !s.correct).length,
        race: summary,
      };
    }
    const updated = recordGame(
      progress,
      view.id,
      { nextCpm: result.nextCpm, reachedCpm: result.reachedCpm },
      now(),
    );
    store.update((s) => ({
      ...s,
      screen: 'game-result',
      progress: updated,
      game: null,
      gameResult: result,
    }));
    deps.progress.save(updated).catch(fail('Fortschritt konnte nicht gespeichert werden.'));
    requestPersistence();
  }

  function updateGame(view: GameView) {
    const finished = view.kind === 'beat' ? view.beat.finished : view.race.finishedAt !== null;
    if (finished) finishGame(view);
    else store.update((s) => ({ ...s, game: view }));
  }

  async function activate(profile: Profile) {
    const progress = await loadProgress(profile.id);
    keyStats = await deps.stats.get(profile.id).catch(() => null);
    await loadOwnSegments(profile.id).catch(fail('Eigene Texte konnten nicht geladen werden.'));
    store.update((s) => ({
      ...s,
      profile,
      progress,
      screen: 'map',
      lesson: null,
      result: null,
      trainingResult: null,
    }));
  }

  /**
   * Text, den die Engine erwartet: Bei fester Zeile und bekannter Enter-Taste
   * steht am Zeilenende Enter statt Leerzeichen.
   */
  function targetText(text: string, profile: Profile, lessonIndex: number): string {
    if (profile.settings.scrollLine !== false) return text;
    return allowedKeys(course, lessonIndex).has('\n') ? withReturns(text) : text;
  }

  /** Einstellungen des aktiven Profils ändern, sofort anzeigen und speichern. */
  async function saveSettings(patch: Partial<ProfileSettings>): Promise<void> {
    const current = store.get().profile;
    if (!current) return;
    const profile: Profile = {
      ...current,
      updatedAt: now(),
      settings: { ...current.settings, ...patch },
    };
    store.update((s) => ({
      ...s,
      profile,
      profiles: s.profiles.map((p) => (p.id === profile.id ? profile : p)),
    }));
    try {
      await deps.profiles.save(profile);
    } catch (error) {
      fail('Die Auswahl konnte nicht gespeichert werden.')(error);
    }
  }

  function trainingLessonIndex(): number {
    const { progress } = store.get();
    return progress ? highestUnlocked(course, progress) : 0;
  }

  function allowedForTraining(): Set<string> {
    return new Set(
      [...allowedKeys(course, trainingLessonIndex())].filter((k) => k !== SHIFT_KEY && k !== ENTER),
    );
  }

  const library = createLibrary({
    deps,
    meta,
    activeProfile: () => store.get().profile,
    async afterSave() {
      const { profile } = store.get();
      if (profile) await loadOwnSegments(profile.id);
      requestPersistence();
    },
  });
  const backups = createBackups(deps, now);
  const transfer = createLinkTransfer({
    course,
    layout,
    profiles: deps.profiles,
    progress: deps.progress,
    stats: deps.stats,
    deviceId: deps.deviceId,
    meta,
    emptyProgress,
  });
  if (deps.initialFullCode) {
    const pendingFull = transfer.preview(deps.initialFullCode);
    store.update((s) => ({ ...s, pendingFull }));
  }

  const facade: AppFacade = {
    store,
    course,
    layout,

    async init() {
      try {
        await refreshProfiles();
      } catch (error) {
        fail('Gespeicherte Profile konnten nicht geladen werden.')(error);
      }
      store.update((s) => ({ ...s, screen: 'profiles' }));
    },

    async createProfile(name, avatar, theme = DEFAULT_THEME) {
      const profile: Profile = {
        ...meta(PROFILE_SCHEMA),
        name: name.trim() || 'Ich',
        avatar,
        mode: 'kid',
        layoutId: layout.id,
        settings: { errorMode: 'block', sound: false, theme },
      };
      await deps.profiles.save(profile);
      await deps.progress.save(emptyProgress(profile.id));
      await refreshProfiles();
      await activate(profile);
    },

    async setTheme(theme) {
      if (!THEMES.includes(theme)) return;
      await saveSettings({ theme });
    },

    async setHighlight(on) {
      await saveSettings({ highlightCurrent: on });
    },

    async setScrollLine(on) {
      await saveSettings({ scrollLine: on });
    },

    async selectProfile(id) {
      const profile = store.get().profiles.find((p) => p.id === id);
      if (profile) await activate(profile);
    },

    async removeProfile(id) {
      await deps.profiles.remove(id, now());
      await refreshProfiles();
      store.update((s) => (s.profile?.id === id ? { ...s, profile: null, progress: null } : s));
    },

    showProfiles() {
      store.update((s) => ({ ...s, screen: 'profiles', lesson: null, result: null }));
    },

    showMap() {
      store.update((s) => ({
        ...s,
        screen: 'map',
        lesson: null,
        result: null,
        trainingIntro: null,
        trainingResult: null,
        stats: null,
        game: null,
        gameResult: null,
      }));
    },

    startLesson(lessonIndex) {
      const { profile, progress } = store.get();
      if (!profile || !progress || !isUnlocked(course, progress, lessonIndex)) return;
      const lesson = buildLessonView(lessonIndex, profile);
      if (lesson) store.update((s) => ({ ...s, screen: 'lesson', lesson, result: null }));
    },

    openTraining() {
      const { profile } = store.get();
      if (!profile) return;
      const stats = ensureStats(profile.id);
      const ready = stats.strokes >= MIN_STROKES_FOR_TRAINING;
      const targets = ready ? chooseTargets(stats, allowedForTraining()) : [];
      store.update((s) => ({
        ...s,
        screen: 'training-intro',
        trainingIntro: { ready, strokes: stats.strokes, needed: MIN_STROKES_FOR_TRAINING, targets },
      }));
    },

    startTraining() {
      const { profile, trainingIntro } = store.get();
      if (!profile) return;
      const stats = ensureStats(profile.id);
      const seed = deps.entropy.randomUint32();
      const lessonIndex = trainingLessonIndex();
      const targets = trainingIntro?.targets ?? [];
      const input = { course, lessonIndex, segments: segments(), stats, ownShare: ownShare() };
      const exercises =
        targets.length > 0
          ? buildTrainingPlan({ ...input, targets }, sfc32(seed))
          : buildFreePlan(input, sfc32(seed));
      const mode: SessionMode = targets.length > 0 ? 'training' : 'free';
      const session = newSession(mode, lessonIndex, exercises, profile, seed, {
        title: mode === 'training' ? 'Fit-Training' : 'Freies Training',
        targets,
      });
      if (session) store.update((s) => ({ ...s, screen: 'lesson', lesson: session }));
    },

    startWarmup() {
      const { profile, progress } = store.get();
      if (!profile || !progress) return;
      const stats = ensureStats(profile.id);
      const lessonIndex = trainingLessonIndex();
      const due = dueLessons(progress, now()).flatMap(
        (i) =>
          findLesson(course, i)?.lesson.newKeys.filter((k) => k !== ' ' && k !== SHIFT_KEY) ?? [],
      );
      const weak = weaknesses(stats)
        .slice(0, 3)
        .map((w) => w.target.toLowerCase());
      const seed = deps.entropy.randomUint32();
      const exercises = buildWarmup(
        {
          course,
          lessonIndex,
          segments: segments(),
          stats,
          ownShare: ownShare(),
          focus: [...new Set([...due, ...weak])],
        },
        sfc32(seed),
      );
      const session = newSession('warmup', lessonIndex, exercises, profile, seed, {
        title: 'Aufwärmen',
      });
      if (session) store.update((s) => ({ ...s, screen: 'lesson', lesson: session }));
    },

    stroke(stroke) {
      const { lesson, game } = store.get();
      if (game) {
        if (stroke.char === '\n') return;
        if (game.kind === 'beat')
          updateGame({ ...game, beat: beatPress(game.beat, stroke.char, stroke.t) });
        else updateGame({ ...game, race: raceStroke(game.race, stroke) });
        return;
      }
      if (!lesson) return;
      if (lesson.phaseDone) {
        if (stroke.char === ' ' || stroke.char === '\n') facade.nextPhase();
        return;
      }
      // Enter zählt nur, wo der Text es verlangt (feste Zeile mit Enter am Zeilenende).
      if (stroke.char === '\n' && lesson.engine.target[lesson.engine.pos] !== '\n') return;

      const [engine, effects] = reduce(lesson.engine, { type: 'stroke', stroke });
      const error = effects.find((e) => e.type === 'error');
      const finished = effects.some((e) => e.type === 'finished');
      const record = engine.strokes[engine.strokes.length - 1];
      let next: LessonView = {
        ...lesson,
        engine,
        lastError:
          error && error.type === 'error' ? { index: error.index, typed: error.typed } : null,
        allStrokes: record ? [...lesson.allStrokes, record] : lesson.allStrokes,
      };

      if (finished) next = onPhaseFinished(next, engine);
      const isLast = lesson.phaseIndex === lesson.exercises.length - 1;
      if (finished && isLast) {
        if (lesson.mode === 'lesson') finishLesson(next, engine);
        else finishTraining(next, targetErrorRates(next.targets, engine.target, engine.strokes));
        return;
      }
      store.update((s) => ({ ...s, lesson: { ...next, phaseDone: finished } }));
    },

    backspace(t) {
      const { lesson } = store.get();
      if (!lesson || lesson.phaseDone) return;
      const [engine] = reduce(lesson.engine, { type: 'backspace', t });
      store.update((s) => ({ ...s, lesson: { ...lesson, engine } }));
    },

    capsLock(active) {
      store.update((s) => (s.lesson ? { ...s, lesson: { ...s.lesson, capsLock: active } } : s));
    },

    nextPhase() {
      const { lesson, profile } = store.get();
      if (!lesson || !profile) return;
      const phaseIndex = lesson.phaseIndex + 1;
      const exercise = lesson.exercises[phaseIndex];
      if (!exercise) return;
      store.update((s) => ({
        ...s,
        lesson: {
          ...lesson,
          phaseIndex,
          engine: createEngine(
            targetText(exercise.text, profile, lesson.lessonIndex),
            profile.settings.errorMode,
          ),
          phaseDone: false,
          lastError: null,
        },
      }));
    },

    abortLesson() {
      // Abbruch verwirft alles aus dieser Übung: auch schon fortgeschriebene Phasen zählen nicht.
      if (store.get().lesson) keyStats = statsAtSessionStart;
      facade.showMap();
    },

    retryLesson() {
      const { result } = store.get();
      if (result) facade.startLesson(result.lessonIndex);
    },

    continueFromResult() {
      const { result } = store.get();
      if (result?.nextLessonIndex !== null && result?.nextLessonIndex !== undefined) {
        facade.startLesson(result.nextLessonIndex);
      } else {
        facade.showMap();
      }
    },

    openStats() {
      const { profile } = store.get();
      if (!profile) return;
      const stats = ensureStats(profile.id);
      const keys = Object.entries(stats.keys)
        .filter(([key]) => key !== ' ')
        .map(([key, k]) => ({
          key,
          attempts: k.hits + k.misses,
          errorRate: k.errorEma,
          latency: Math.round(k.latencyEma),
        }))
        .sort((a, b) => b.errorRate - a.errorRate || b.latency - a.latency);
      store.update((s) => ({
        ...s,
        screen: 'stats',
        stats: {
          strokes: stats.strokes,
          keys,
          weaknesses: weaknesses(stats)
            .filter((w) => w.score >= MIN_WEAKNESS_SCORE)
            .slice(0, 10),
          errorKinds: stats.errorKinds,
        },
      }));
    },

    openGames() {
      store.update((s) => ({ ...s, screen: 'games', game: null, gameResult: null }));
    },

    startGame(id, t) {
      const { profile, progress } = store.get();
      const lessonIndex = gameLessonIndex();
      if (!profile || !progress || lessonIndex === null) return;
      const cpm = gameStartTempo(progress, id);
      const rng = sfc32(deps.entropy.randomUint32());
      let view: GameView;
      if (id === 'race') {
        const stats = ensureStats(profile.id);
        const plan = buildFreePlan(
          { course, lessonIndex, segments: segments(), stats, ownShare: ownShare() },
          rng,
        );
        // Der Wettlauf läuft ohne Enter (Konzept, Abschnitt 11).
        const text = (plan[plan.length - 1]?.text ?? '').replaceAll('\n', ' ');
        if (text.length === 0) return;
        view = { kind: 'race', id, lessonIndex, race: createRace(text, cpm) };
      } else {
        const allowed = new Set(
          [...allowedKeys(course, lessonIndex)].filter((k) => k !== SHIFT_KEY && k !== ENTER),
        );
        const weights = keyWeights(allowed, [], course.newKeyWeight, weaknessMap(keyStats));
        const chars = gameChars(weights, GAME_RULES[id].roundLength, rng);
        if (chars.length === 0) return;
        view = { kind: 'beat', id, lessonIndex, beat: createBeatGame(id, chars, cpm, t) };
      }
      store.update((s) => ({ ...s, screen: 'game', game: view, gameResult: null }));
    },

    gameTick(t) {
      const { game } = store.get();
      if (!game || game.kind !== 'beat') return;
      const beat = beatTick(game.beat, t);
      if (beat !== game.beat) updateGame({ ...game, beat });
    },

    abortGame() {
      store.update((s) => ({ ...s, screen: 'games', game: null }));
    },

    async openTexts() {
      const { profile } = store.get();
      if (profile) {
        await loadOwnSegments(profile.id).catch(fail('Eigene Texte konnten nicht geladen werden.'));
      }
      store.update((s) => ({ ...s, screen: 'texts' }));
    },

    importText: (title, text) => library.importText(title, text),
    importFile: (file) => library.importFile(file),
    supportsUrl: (url) => library.supportsUrl(url),
    importUrl: (url) => library.importUrl(url),
    cancelImport: () => library.cancelImport(),

    exportBackup(withTexts) {
      return backups.exportBackup(withTexts, store.get().profile?.name ?? null);
    },

    async importBackup(json) {
      const result = await backups.importBackup(json);
      if (!result.ok) return result;
      const profiles = await refreshProfiles();
      const active = store.get().profile;
      const fresh = active ? profiles.find((p) => p.id === active.id) : undefined;
      if (fresh) await activate(fresh);
      else if (active) store.update((s) => ({ ...s, profile: null, progress: null }));
      requestPersistence();
      return result;
    },

    progressCard() {
      const { profile, progress } = store.get();
      if (!profile || !progress) return null;
      const worlds = course.worlds.map((world) => ({
        name: world.name,
        stars: world.lessons.reduce((sum, l) => sum + starsOf(progress, l.index), 0),
        maxStars: world.lessons.length * 3,
        done: world.lessons.filter((l) => starsOf(progress, l.index) > 0).length,
        lessons: world.lessons.length,
      }));
      return {
        name: profile.name,
        avatar: profile.avatar,
        theme: themeOf(profile),
        code: facade.progressCode() ?? '',
        worlds,
        stars: worlds.reduce((sum, w) => sum + w.stars, 0),
        maxStars: worlds.reduce((sum, w) => sum + w.maxStars, 0),
        createdAt: now(),
      };
    },

    openCard() {
      if (store.get().profile) store.update((s) => ({ ...s, screen: 'card' }));
    },

    async qrMatrix(text) {
      if (!deps.qr) return null;
      try {
        return await deps.qr.encode(text);
      } catch {
        return null;
      }
    },

    async toggleSource(id) {
      const { profile, sources } = store.get();
      const source = sources.find((s) => s.id === id);
      if (!source || !profile) return;
      await deps.texts.updateSource({ ...source, enabled: !source.enabled, updatedAt: now() });
      await loadOwnSegments(profile.id);
    },

    async removeSource(id) {
      const { profile } = store.get();
      await deps.texts.removeSource(id);
      if (profile) await loadOwnSegments(profile.id);
    },

    progressCode() {
      const { progress } = store.get();
      if (!progress) return null;
      const stars: Stars[] = [];
      for (let i = 0; i < CODE_SLOTS; i++) stars.push(starsOf(progress, i));
      return encodeProgressCode({ courseVersion: course.version, stars });
    },

    async importCode(code, target) {
      const decoded = decodeProgressCode(code);
      if (!decoded.ok) return decoded;
      const lessons: Record<number, LessonResult> = {};
      decoded.data.stars.forEach((stars, lessonIndex) => {
        if (stars > 0) {
          lessons[lessonIndex] = {
            lessonIndex,
            stars,
            bestAccuracy: 0,
            bestCpm: 0,
            attempts: 0,
            lastPlayedAt: now(),
          };
        }
      });

      let profileId: Id;
      if ('newProfile' in target) {
        await facade.createProfile(
          target.newProfile.name,
          target.newProfile.avatar,
          target.newProfile.theme,
        );
        const created = store.get().profile;
        if (!created) return { ok: false, error: 'version' };
        profileId = created.id;
      } else {
        profileId = target.profileId;
      }

      const merged = mergeProgress(await loadProgress(profileId), { lessons, updatedAt: now() });
      await deps.progress.save(merged);
      const profile = store.get().profiles.find((p) => p.id === profileId);
      store.update((s) => ({ ...s, pendingCode: null }));
      if (profile) await activate(profile);
      return { ok: true };
    },

    dismissPendingCode() {
      store.update((s) => ({ ...s, pendingCode: null }));
    },

    publicPost() {
      const { progress } = store.get();
      return progress ? publicPost(course, progress) : null;
    },

    fullStateCode() {
      const { profile, progress } = store.get();
      if (!profile || !progress) return null;
      return transfer.code(profile, progress, keyStats, now());
    },

    async importFullState() {
      const pending = store.get().pendingFull;
      if (!pending) return { ok: false, error: 'broken' };
      const result = await transfer.importCode(pending.code);
      if (!result.ok) return result;
      store.update((s) => ({ ...s, pendingFull: null }));
      const profiles = await refreshProfiles();
      const profile = profiles.find((p) => p.id === result.profileId);
      if (profile) await activate(profile);
      requestPersistence();
      return { ok: true, merged: result.merged };
    },

    dismissPendingFull() {
      store.update((s) => ({ ...s, pendingFull: null }));
    },

    dismissNotice() {
      store.update((s) => ({ ...s, notice: null }));
    },
  };
  return facade;
}
