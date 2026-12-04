import { readFileSync } from 'node:fs';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { EPUB_LIMITS, extractEpub } from '../../src/adapters/extract-epub/epub';
import { createPdfExtractor, type PdfJsModule } from '../../src/adapters/extract-pdf/pdf';
import { documentText, type ExtractResult } from '../../src/domain/text/document';
import { normalizeText, paragraphs } from '../../src/domain/text/normalize';

const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
const expected = (name: string) =>
  fixture(name).toString('utf8').trim().split('\n').filter(Boolean);

/** Absätze, wie sie nach der Normalisierung in die Segmentierung gehen. */
function readable(result: ExtractResult): string[] {
  if (!result.ok) throw new Error(`Import fehlgeschlagen: ${result.error}`);
  return paragraphs(normalizeText(documentText(result.doc, 1_000_000).text));
}

const loadPdfJs = async () =>
  (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJsModule;

const toArrayBuffer = (b: Uint8Array) =>
  b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

describe('Golden Files', () => {
  it('PDF ergibt genau den erwarteten Text', async () => {
    const extractor = createPdfExtractor(loadPdfJs, 1_000_000);
    const bytes = toArrayBuffer(fixture('flinn.pdf'));
    const result = await extractor.extract({ name: 'flinn.pdf', type: 'application/pdf', bytes });
    expect(readable(result)).toEqual(expected('flinn.expected.txt'));
    expect(result.ok && result.doc.title).toBe('Flinn und Mira');
  });

  it('EPUB ergibt genau den erwarteten Text', () => {
    const result = extractEpub(new Uint8Array(fixture('okti.epub')), 'okti.epub');
    expect(readable(result)).toEqual(expected('okti.expected.txt'));
    expect(result.ok && result.doc.title).toBe('Okti & das Riff');
  });

  it('erkennt Kopierschutz, kaputte Dateien und ZIP-Bomben', async () => {
    const container = '<container><rootfiles><rootfile full-path="c.opf"/></rootfiles></container>';
    const drm = zipSync({
      mimetype: strToU8('application/epub+zip'),
      'META-INF/container.xml': strToU8(container),
      'META-INF/encryption.xml': strToU8(
        '<encryption><EncryptedData><EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#aes128-cbc"/></EncryptedData></encryption>',
      ),
    });
    expect(extractEpub(drm, 'x.epub')).toEqual({ ok: false, error: 'encrypted' });

    // Nur verschleierte Schriften: kein Kopierschutz, aber hier auch kein Text.
    const fonts = zipSync({
      'META-INF/container.xml': strToU8(container),
      'META-INF/encryption.xml': strToU8(
        '<encryption><EncryptionMethod Algorithm="http://www.idpf.org/2008/embedding"/></encryption>',
      ),
      'c.opf': strToU8('<package><manifest/><spine/></package>'),
    });
    expect(extractEpub(fonts, 'x.epub')).toEqual({ ok: false, error: 'noText' });

    expect(extractEpub(strToU8('kein zip'), 'x.epub')).toEqual({ ok: false, error: 'broken' });

    const bomb = zipSync({ 'a.xhtml': new Uint8Array(EPUB_LIMITS.maxRatio * 2000) });
    expect(extractEpub(bomb, 'x.epub')).toEqual({ ok: false, error: 'tooLarge' });

    const extractor = createPdfExtractor(loadPdfJs, 1_000_000);
    const broken = await extractor.extract({
      name: 'x.pdf',
      type: 'application/pdf',
      bytes: toArrayBuffer(strToU8('%PDF-1.4 kaputt')),
    });
    expect(broken).toEqual({ ok: false, error: 'broken' });
  });
});
