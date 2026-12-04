import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA,
  backupFileName,
  mergeBackup,
  parseBackup,
  type Backup,
  type BackupError,
} from '../domain/backup/backup';
import type { Course } from '../domain/course/types';
import type { Id, Progress } from '../domain/progress/types';
import type { KeyStats } from '../domain/stats/stats';
import type {
  KeyStatsRepository,
  ProfileRepository,
  ProgressRepository,
  TextLibraryRepository,
} from '../ports';

export interface BackupFile {
  fileName: string;
  json: string;
}

export type BackupImportResult =
  | {
      ok: true;
      profiles: number;
      progress: number;
      stats: number;
      sources: number;
      dropped: number;
    }
  | { ok: false; error: BackupError };

interface BackupDeps {
  course: Course;
  profiles: ProfileRepository;
  progress: ProgressRepository;
  stats: KeyStatsRepository;
  texts: TextLibraryRepository;
}

/**
 * JSON-Export und -Import aller Profile (Konzept, Abschnitt 9). Der Export enthält Fortschritt,
 * Spielstände und Tastenstatistik; eigene Texte nur auf Wunsch, sonst ihre Metadaten.
 */
export function createBackups(deps: BackupDeps, now: () => number) {
  async function local() {
    const profiles = await deps.profiles.list();
    const progress = new Map<Id, Progress>();
    const stats = new Map<Id, KeyStats>();
    for (const p of profiles) {
      const pr = await deps.progress.get(p.id);
      if (pr) progress.set(p.id, pr);
      const st = await deps.stats.get(p.id).catch(() => null);
      if (st) stats.set(p.id, st);
    }
    const sources = await deps.texts.listSources();
    return { profiles, progress, stats, sources };
  }

  return {
    async exportBackup(withTexts: boolean, activeName: string | null): Promise<BackupFile> {
      const data = await local();
      const live = data.profiles.filter((p) => p.deletedAt === undefined);
      const backup: Backup = {
        format: BACKUP_FORMAT,
        schema: BACKUP_SCHEMA,
        exportedAt: now(),
        courseId: deps.course.id,
        courseVersion: deps.course.version,
        profiles: data.profiles,
        progress: [...data.progress.values()],
        stats: [...data.stats.values()],
        sources: data.sources,
      };
      if (withTexts) {
        const ids = data.sources.filter((s) => s.deletedAt === undefined).map((s) => s.id);
        backup.segments = ids.length > 0 ? await deps.texts.segmentsOf(ids) : [];
      }
      const name = live.length === 1 ? (live[0]?.name ?? '') : live.length > 1 ? 'alle' : '';
      return {
        fileName: backupFileName(name || activeName || 'alle', new Date(now())),
        json: JSON.stringify(backup),
      };
    },

    async importBackup(json: string): Promise<BackupImportResult> {
      const parsed = parseBackup(json);
      if (!parsed.ok) return parsed;
      const changes = mergeBackup(await local(), parsed.backup);
      for (const profile of changes.profiles) await deps.profiles.save(profile);
      for (const progress of changes.progress) await deps.progress.save(progress);
      for (const stats of changes.stats) await deps.stats.save(stats);
      const known = new Set((await deps.texts.listSources()).map((s) => s.id));
      for (const { source, segments } of changes.sources) {
        if (source.deletedAt !== undefined) {
          if (known.has(source.id)) await deps.texts.removeSource(source.id);
        } else if (known.has(source.id)) {
          await deps.texts.updateSource(source);
        } else {
          await deps.texts.saveSource(source, segments ?? []);
        }
      }
      return {
        ok: true,
        profiles: changes.profiles.length,
        progress: changes.progress.length,
        stats: changes.stats.length,
        sources: changes.sources.length,
        dropped: parsed.dropped,
      };
    },
  };
}
