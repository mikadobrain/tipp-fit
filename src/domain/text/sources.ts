import type { Id, Meta } from '../progress/types';

/** Eigene Textquelle (Konzept, Abschnitt 7). Der Originaltext wird nicht gespeichert, nur Segmente. */
export interface TextSource extends Meta {
  title: string;
  kind: 'paste' | 'txt' | 'md' | 'pdf' | 'epub' | 'web';
  /** Woher der Text kam: Dateiname oder Adresse der Seite. Nur zur Anzeige. */
  origin?: string;
  /** Profile, für die die Quelle gilt; "all" = alle. */
  profileIds: Id[] | 'all';
  enabled: boolean;
  wordCount: number;
  sentenceCount: number;
}

export const TEXT_SOURCE_SCHEMA = 1;

export function sourceAppliesTo(source: TextSource, profileId: Id): boolean {
  return (
    source.deletedAt === undefined &&
    source.enabled &&
    (source.profileIds === 'all' || source.profileIds.includes(profileId))
  );
}
