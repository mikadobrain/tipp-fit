import { titleFromFileName, type ExtractResult } from '../../domain/text/document';
import type { ImportFile, TextExtractor } from '../../ports';
import { pagesToBlocks, type PdfTextItem } from './layout';

/**
 * PDF über pdf.js (Konzept, Abschnitt 7: `PdfJsExtractor`). pdf.js parst in seinem eigenen
 * Worker; hier werden nur die Textstücke je Seite eingesammelt. Geladen wird pdf.js erst beim
 * ersten PDF-Import.
 */

/** Der Teil von pdf.js, den der Adapter braucht (Browser- und Node-Build passen beide). */
export interface PdfJsModule {
  getDocument(src: {
    data: Uint8Array;
    stopAtErrors?: boolean;
    disableFontFace?: boolean;
    useSystemFonts?: boolean;
    isOffscreenCanvasSupported?: boolean;
    verbosity?: number;
  }): {
    promise: Promise<PdfDocument>;
    destroy(): Promise<void>;
  };
}

interface PdfDocument {
  numPages: number;
  getPage(n: number): Promise<{
    getTextContent(): Promise<{ items: unknown[] }>;
    cleanup(): unknown;
  }>;
  getMetadata(): Promise<{ info?: unknown }>;
}

/** Titel aus Office-Programmen, die nichts über den Inhalt sagen. */
const GENERIC_TITLE = /^\s*(untitled|unbenannt|ohne titel|microsoft word|document|dokument)\b/i;

/** Höchstens so viele Seiten; ein dickes Buch reicht für viele Wochen Übung. */
export const MAX_PDF_PAGES = 1500;

function toItem(raw: unknown): PdfTextItem | null {
  if (typeof raw !== 'object' || raw === null || !('str' in raw)) return null;
  const it = raw as { str: string; transform: number[]; width: number; height: number };
  const [a = 1, b = 0, , d = 1, x = 0, y = 0] = it.transform;
  return {
    str: it.str,
    x,
    y,
    width: it.width,
    height: it.height > 0 ? it.height : Math.hypot(a, b) || Math.abs(d),
  };
}

function errorOf(error: unknown): 'encrypted' | 'broken' {
  const name = (error as { name?: string } | null)?.name ?? '';
  return name === 'PasswordException' ? 'encrypted' : 'broken';
}

export function createPdfExtractor(
  load: () => Promise<PdfJsModule>,
  maxChars: number,
): TextExtractor {
  return {
    async extract(file: ImportFile, signal?: AbortSignal): Promise<ExtractResult> {
      const pdfjs = await load();
      const task = pdfjs.getDocument({
        data: new Uint8Array(file.bytes.slice(0)),
        stopAtErrors: false,
        disableFontFace: true,
        useSystemFonts: false,
        isOffscreenCanvasSupported: false,
        verbosity: 0,
      });
      const abort = () => void task.destroy();
      signal?.addEventListener('abort', abort, { once: true });
      try {
        const doc = await task.promise;
        const pages: PdfTextItem[][] = [];
        let chars = 0;
        const count = Math.min(doc.numPages, MAX_PDF_PAGES);
        for (let n = 1; n <= count && chars < maxChars; n++) {
          if (signal?.aborted) return { ok: false, error: 'timeout' };
          const page = await doc.getPage(n);
          const content = await page.getTextContent();
          const items = content.items.map(toItem).filter((i): i is PdfTextItem => i !== null);
          for (const item of items) chars += item.str.length;
          pages.push(items);
          page.cleanup();
        }
        const meta = await doc.getMetadata().catch(() => ({ info: undefined }));
        const blocks = pagesToBlocks(pages);
        if (blocks.join('').replace(/\s/g, '').length < 20) return { ok: false, error: 'noText' };
        const infoTitle = (meta.info as { Title?: unknown } | undefined)?.Title;
        const title =
          typeof infoTitle === 'string' &&
          infoTitle.trim().length > 2 &&
          !GENERIC_TITLE.test(infoTitle)
            ? infoTitle.trim()
            : titleFromFileName(file.name);
        return { ok: true, doc: { title, blocks } };
      } catch (error) {
        if (signal?.aborted) return { ok: false, error: 'timeout' };
        return { ok: false, error: errorOf(error) };
      } finally {
        signal?.removeEventListener('abort', abort);
        // Gibt Speicher und den pdf.js-Worker-Teil für dieses Dokument frei.
        void task.destroy().catch(() => undefined);
      }
    },
  };
}
