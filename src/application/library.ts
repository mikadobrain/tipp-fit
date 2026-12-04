import type { Course } from '../domain/course/types';
import type { KeyboardLayout } from '../domain/layout/types';
import type { Meta, Profile } from '../domain/progress/types';
import {
  detectFormat,
  documentText,
  textBlocks,
  type ExtractError,
  type ImportFormat,
  type RawDocument,
} from '../domain/text/document';
import { segmentText, type TextSegment } from '../domain/text/segments';
import { TEXT_SOURCE_SCHEMA, type TextSource } from '../domain/text/sources';
import type {
  ImportFile,
  TextExtractor,
  TextLibraryRepository,
  TextSegmenter,
  UrlFetcher,
} from '../ports';

/** Obergrenze für den Text einer Quelle (Zeichen); längere Bücher werden gekürzt. */
export const MAX_TEXT_CHARS = 2_000_000;
/** Obergrenze für hochgeladene Dateien (Konzept, Abschnitt 7). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Ein Import, der länger braucht, wird abgebrochen. */
export const IMPORT_TIMEOUT_MS = 120_000;

export type TextImportError = 'empty' | 'tooLarge' | 'nothingUsable' | ExtractError;

export type TextImportResult =
  | { ok: true; title: string; words: number; sentences: number; truncated: boolean }
  | { ok: false; error: TextImportError };

export interface LibraryDeps {
  course: Course;
  layout: KeyboardLayout;
  texts: TextLibraryRepository;
  extractors?: Partial<Record<ImportFormat, TextExtractor>>;
  fetcher?: UrlFetcher;
  segmenter?: TextSegmenter;
}

interface LibraryContext {
  deps: LibraryDeps;
  meta: (schema: number) => Meta;
  activeProfile: () => Profile | null;
  /** Nach dem Speichern: eigene Segmente neu laden, Speicher-Freigabe anfragen. */
  afterSave: () => Promise<void>;
}

/**
 * Eigene Texte importieren (Konzept, Abschnitt 7): Datei oder Weblink -> Rohtext -> Normalisierung
 * und Segmente -> IndexedDB. Ein Import zur Zeit; er lässt sich abbrechen und hat ein Zeitlimit.
 */
export function createLibrary(ctx: LibraryContext) {
  const { deps } = ctx;
  let running: AbortController | null = null;

  async function segments(
    text: string,
    sourceId: string,
    signal: AbortSignal,
  ): Promise<TextSegment[]> {
    if (deps.segmenter) return deps.segmenter.segment(text, sourceId, signal);
    return segmentText(text, deps.course, deps.layout, { sourceId, source: 'own' });
  }

  /** Läuft `work` mit Zeitlimit und Abbruch; ein Fehler darin wird zu `timeout` bzw. `broken`. */
  async function guarded(
    work: (signal: AbortSignal) => Promise<TextImportResult>,
  ): Promise<TextImportResult> {
    running?.abort();
    const controller = new AbortController();
    running = controller;
    const timer = setTimeout(() => controller.abort(), IMPORT_TIMEOUT_MS);
    try {
      return await work(controller.signal);
    } catch {
      return { ok: false, error: controller.signal.aborted ? 'timeout' : 'broken' };
    } finally {
      clearTimeout(timer);
      if (running === controller) running = null;
    }
  }

  async function saveDocument(
    doc: RawDocument,
    kind: TextSource['kind'],
    origin: string | null,
    signal: AbortSignal,
  ): Promise<TextImportResult> {
    const profile = ctx.activeProfile();
    if (!profile) return { ok: false, error: 'empty' };
    const { text, truncated } = documentText(doc, MAX_TEXT_CHARS);
    if (text.trim().length === 0) return { ok: false, error: 'empty' };
    const title = doc.title.trim().slice(0, 80) || 'Eigener Text';
    const source: TextSource = {
      ...ctx.meta(TEXT_SOURCE_SCHEMA),
      title,
      kind,
      ...(origin ? { origin } : {}),
      profileIds: [profile.id],
      enabled: true,
      wordCount: 0,
      sentenceCount: 0,
    };
    const parts = await segments(text, source.id, signal);
    if (signal.aborted) return { ok: false, error: 'timeout' };
    if (parts.length === 0) return { ok: false, error: 'nothingUsable' };
    const words = parts.filter((p) => p.kind === 'word').length;
    const sentences = parts.length - words;
    await deps.texts.saveSource({ ...source, wordCount: words, sentenceCount: sentences }, parts);
    await ctx.afterSave();
    return { ok: true, title, words, sentences, truncated };
  }

  return {
    /** Eingefügter Text. */
    importText(title: string, text: string): Promise<TextImportResult> {
      if (text.trim().length === 0) return Promise.resolve({ ok: false, error: 'empty' });
      if (text.length > MAX_TEXT_CHARS) return Promise.resolve({ ok: false, error: 'tooLarge' });
      const doc: RawDocument = { title: title.trim() || 'Eigener Text', blocks: textBlocks(text) };
      return guarded((signal) => saveDocument(doc, 'paste', null, signal));
    },

    /** Datei: TXT, Markdown, PDF oder EPUB; das Format entscheiden die ersten Bytes. */
    importFile(file: ImportFile): Promise<TextImportResult> {
      if (file.bytes.byteLength === 0) return Promise.resolve({ ok: false, error: 'empty' });
      if (file.bytes.byteLength > MAX_FILE_BYTES) {
        return Promise.resolve({ ok: false, error: 'tooLarge' });
      }
      const head = new Uint8Array(file.bytes.slice(0, 512));
      const format = detectFormat(file.name, file.type, head);
      const extractor = format ? deps.extractors?.[format] : undefined;
      if (!format || !extractor) return Promise.resolve({ ok: false, error: 'unsupported' });
      return guarded(async (signal) => {
        const result = await extractor.extract(file, signal);
        if (!result.ok) return result;
        return saveDocument(result.doc, format, file.name, signal);
      });
    },

    /** Ob ein Weblink unterstützt wird (für die Anzeige, bevor etwas geladen wird). */
    supportsUrl(url: string): boolean {
      return deps.fetcher?.supports(url) ?? false;
    },

    /** Weblink (nur MediaWiki-Seiten, siehe `adapters/fetch`). */
    importUrl(url: string): Promise<TextImportResult> {
      const fetcher = deps.fetcher;
      if (!fetcher || !fetcher.supports(url)) {
        return Promise.resolve({ ok: false, error: 'notAllowed' });
      }
      return guarded(async (signal) => {
        const result = await fetcher.fetch(url, signal);
        if (!result.ok) return result;
        return saveDocument(result.doc, 'web', url.trim(), signal);
      });
    },

    /** Bricht den laufenden Import ab; er endet mit `timeout`. */
    cancelImport(): void {
      running?.abort();
    },
  };
}
