import {
  decodeFullState,
  encodeFullState,
  fullStateProgress,
  fullStateSummary,
  layoutCharset,
  type FullStateError,
} from '../domain/codec/full-state';
import type { Course } from '../domain/course/types';
import { lessonTempo } from '../domain/games/tempo';
import type { KeyboardLayout } from '../domain/layout/types';
import { mergeProgress } from '../domain/progress/progress';
import {
  PROFILE_SCHEMA,
  type Id,
  type Meta,
  type Profile,
  type Progress,
} from '../domain/progress/types';
import { speedAnimal, type SpeedAnimal } from '../domain/scoring/scoring';
import { KEY_STATS_SCHEMA, type KeyStats } from '../domain/stats/stats';
import type { KeyStatsRepository, ProfileRepository, ProgressRepository } from '../ports';

/** Tempo-Tier als Zeichen für den geteilten Text. */
const ANIMAL_EMOJI: Record<SpeedAnimal['id'], string> = {
  snail: '🐌',
  turtle: '🐢',
  rabbit: '🐰',
  horse: '🐴',
  cheetah: '🐆',
};

/**
 * Text zum öffentlichen Teilen: Sterne, Lektionen, Tempo-Tier. Ohne Namen und ohne Spielstand;
 * den Link zur Startseite hängt die UI an.
 */
export function publicPost(course: Course, progress: Progress): string {
  const results = Object.values(progress.lessons);
  const stars = results.reduce((sum, l) => sum + l.stars, 0);
  const done = results.filter((l) => l.stars > 0).length;
  if (done === 0) {
    return 'Ich lerne jetzt Zehn-Finger-Tippen mit tipp-fit! Probier es auch aus:';
  }
  const total = course.worlds.reduce((sum, w) => sum + w.lessons.length, 0);
  const cpm = lessonTempo(results);
  const tempo =
    cpm !== null
      ? ` Mein Tempo: ${speedAnimal(cpm).name} ${ANIMAL_EMOJI[speedAnimal(cpm).id]} (${Math.round(cpm)} Anschläge pro Minute).`
      : '';
  const lessons = done === 1 ? '1 Lektion' : `${done} von ${total} Lektionen`;
  const starWord = stars === 1 ? '1 Stern' : `${stars} Sterne`;
  return `Ich lerne Zehn-Finger-Tippen mit tipp-fit! Schon ${starWord} und ${lessons} geschafft.${tempo} Probier es auch aus:`;
}

export type FullImportResult = { ok: true; merged: boolean } | { ok: false; error: FullStateError };

export interface PendingFullView {
  code: string;
  summary: ReturnType<typeof fullStateSummary> | null;
  error: FullStateError | null;
}

interface TransferContext {
  course: Course;
  layout: KeyboardLayout;
  profiles: ProfileRepository;
  progress: ProgressRepository;
  stats: KeyStatsRepository;
  deviceId: string;
  meta: (schema: number) => Meta;
  emptyProgress: (profileId: Id) => Progress;
}

/**
 * Ganzer Spielstand per Link (`#s=...`): erzeugen für das aktive Profil und auf einem anderen
 * Gerät übernehmen. Dieselben Merge-Regeln wie bei der Sicherung: Sterne und Bestwerte mit dem
 * Maximum, Profil und Statistik nach Zeitstempel.
 */
export function createLinkTransfer(ctx: TransferContext) {
  const charset = layoutCharset(ctx.layout);

  return {
    code(profile: Profile, progress: Progress, stats: KeyStats | null, now: number): string {
      return encodeFullState(
        {
          exportedAt: now,
          courseVersion: ctx.course.version,
          profile: {
            id: profile.id,
            name: profile.name,
            avatar: profile.avatar,
            mode: profile.mode,
            settings: profile.settings,
          },
          lessons: progress.lessons,
          ...(progress.games ? { games: progress.games } : {}),
          stats: stats
            ? {
                strokes: stats.strokes,
                keys: stats.keys,
                pairs: stats.pairs,
                errorKinds: stats.errorKinds,
                targetStreaks: stats.targetStreaks,
              }
            : null,
        },
        charset,
      );
    },

    preview(code: string): PendingFullView {
      const decoded = decodeFullState(code, charset);
      return decoded.ok
        ? { code, summary: fullStateSummary(decoded.state), error: null }
        : { code, summary: null, error: decoded.error };
    },

    /** Legt das Profil an oder führt es mit dem gleichen Profil auf diesem Gerät zusammen. */
    async importCode(code: string): Promise<FullImportResult & { profileId?: Id }> {
      const decoded = decodeFullState(code, charset);
      if (!decoded.ok) return decoded;
      const { state } = decoded;
      const at = state.exportedAt;
      const local = (await ctx.profiles.list()).find(
        (p) => state.profile.id !== null && p.id === state.profile.id,
      );
      const base = ctx.meta(PROFILE_SCHEMA);
      const fromLink: Profile = {
        ...base,
        id: local?.id ?? state.profile.id ?? base.id,
        updatedAt: at,
        name: state.profile.name || 'Ich',
        avatar: state.profile.avatar || '🦊',
        mode: state.profile.mode,
        layoutId: ctx.layout.id,
        settings: state.profile.settings,
      };
      const alive = local && local.deletedAt === undefined ? local : undefined;
      const profile = alive && alive.updatedAt >= at ? alive : fromLink;
      if (profile !== alive) await ctx.profiles.save(profile);

      const ownProgress = alive ? await ctx.progress.get(profile.id) : null;
      const progress = mergeProgress(
        ownProgress ?? ctx.emptyProgress(profile.id),
        fullStateProgress(state),
      );
      await ctx.progress.save(progress);

      if (state.stats) {
        const ownStats = alive ? await ctx.stats.get(profile.id).catch(() => null) : null;
        if (!ownStats || ownStats.updatedAt < at) {
          const meta = ownStats ?? ctx.meta(KEY_STATS_SCHEMA);
          await ctx.stats.save({
            ...meta,
            schema: KEY_STATS_SCHEMA,
            updatedAt: at,
            deviceId: ctx.deviceId,
            profileId: profile.id,
            ...state.stats,
          });
        }
      }
      return { ok: true, merged: alive !== undefined, profileId: profile.id };
    },
  };
}
