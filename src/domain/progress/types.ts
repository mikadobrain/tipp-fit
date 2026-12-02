import type { GameId, GameRecord } from '../games/types';
import type { Stars } from '../scoring/scoring';

/** ULID: zeitlich sortierbar, ohne Server erzeugbar. */
export type Id = string;

/** Metadaten für Migrationen und spätere Synchronisation (Konzept, Abschnitt 8 und 10). */
export interface Meta {
  id: Id;
  schema: number;
  updatedAt: number;
  deviceId: string;
  /** Tombstone statt physischem Löschen. */
  deletedAt?: number;
}

export type ProfileMode = 'kid' | 'adult';

/** Aussehen mit Begleiter (Design: Waldlichtung, Korallenriff, Sternennacht). */
export type ThemeId = 'forest' | 'ocean' | 'night';
export const THEMES: readonly ThemeId[] = ['forest', 'ocean', 'night'];
export const DEFAULT_THEME: ThemeId = 'forest';

export interface ProfileSettings {
  errorMode: 'block' | 'flow';
  sound: boolean;
  /** Fehlt bei älteren Profilen, dann gilt DEFAULT_THEME. */
  theme?: ThemeId;
  /** Aktuellen Buchstaben in der Tippzeile hervorheben. Fehlt = an. */
  highlightCurrent?: boolean;
  /** Tippzeile läuft mit (aktuelles Zeichen in der Mitte). Aus: feste Zeile mit Umbruch. Fehlt = an. */
  scrollLine?: boolean;
}

export function themeOf(profile: Pick<Profile, 'settings'> | null | undefined): ThemeId {
  const theme = profile?.settings.theme;
  return theme && THEMES.includes(theme) ? theme : DEFAULT_THEME;
}

export function highlightOf(profile: Pick<Profile, 'settings'> | null | undefined): boolean {
  return profile?.settings.highlightCurrent !== false;
}

export function scrollLineOf(profile: Pick<Profile, 'settings'> | null | undefined): boolean {
  return profile?.settings.scrollLine !== false;
}

export interface Profile extends Meta {
  name: string;
  avatar: string;
  mode: ProfileMode;
  layoutId: string;
  settings: ProfileSettings;
}

export interface LessonResult {
  lessonIndex: number;
  stars: Stars;
  bestAccuracy: number;
  bestCpm: number;
  attempts: number;
  lastPlayedAt: number;
  /** Leitner-Fach 0..4 für den Wiederholungsplan. */
  box?: number;
  /** Ab wann die Lektion wieder fällig ist (ms seit Epoch). */
  dueAt?: number;
}

export interface Progress extends Meta {
  profileId: Id;
  courseId: string;
  courseVersion: number;
  /** Schlüssel = stabiler Lektionsindex. */
  lessons: Record<number, LessonResult>;
  /** Spielmodi; fehlt, solange nie gespielt wurde. */
  games?: Partial<Record<GameId, GameRecord>>;
}

export const PROFILE_SCHEMA = 1;
export const PROGRESS_SCHEMA = 1;
