import {
  markdownToText,
  textBlocks,
  titleFromFileName,
  type ExtractResult,
} from '../../domain/text/document';
import type { ImportFile, TextExtractor } from '../../ports';

/** Text aus Bytes: UTF-8, sonst Windows-1252 (ältere Windows-Dateien mit Umlauten). */
export function decodeText(bytes: ArrayBuffer | Uint8Array): string {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    text = new TextDecoder('windows-1252').decode(data);
  }
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** TXT und Markdown (Konzept, Abschnitt 7: `PlainTextExtractor`). */
export function createPlainTextExtractor(kind: 'txt' | 'md'): TextExtractor {
  return {
    extract(file: ImportFile): Promise<ExtractResult> {
      const raw = decodeText(file.bytes);
      const text = kind === 'md' ? markdownToText(raw) : raw;
      const blocks = textBlocks(text);
      return Promise.resolve(
        blocks.length > 0
          ? { ok: true, doc: { title: titleFromFileName(file.name), blocks } }
          : { ok: false, error: 'noText' },
      );
    },
  };
}
