import { describe, expect, it } from 'vitest';
import { decodeText } from '../../src/adapters/extract-text/plain';
import { pagesToBlocks, type PdfTextItem } from '../../src/adapters/extract-pdf/layout';
import { resolvePath } from '../../src/adapters/extract-epub/epub';
import {
  createMediaWikiFetcher,
  extractBlocks,
  parseArticleUrl,
  parsedHtmlBlocks,
} from '../../src/adapters/fetch/mediawiki';
import { createWorkerBridge, type WorkerLike } from '../../src/adapters/worker-bridge/bridge';
import type { WorkerRequest, WorkerResponse } from '../../src/adapters/worker-bridge/protocol';
import {
  detectFormat,
  documentText,
  markdownToText,
  titleFromFileName,
} from '../../src/domain/text/document';
import { decodeEntities, markupToBlocks } from '../../src/domain/text/markup';
import { segmentText } from '../../src/domain/text/segments';
import { course, layout } from '../helpers';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('Dateiformate', () => {
  it('erkennt das Format am Inhalt vor der Endung', () => {
    expect(detectFormat('buch.txt', '', bytes('%PDF-1.7 ...'))).toBe('pdf');
    expect(detectFormat('buch.epub', '', new Uint8Array([0x50, 0x4b, 3, 4, 0]))).toBe('epub');
    expect(detectFormat('fotos.zip', '', new Uint8Array([0x50, 0x4b, 3, 4, 0]))).toBeNull();
    expect(detectFormat('notizen.md', '', bytes('# Titel'))).toBe('md');
    expect(detectFormat('brief', 'text/plain', bytes('Hallo'))).toBe('txt');
    expect(detectFormat('bild.txt', '', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1]))).toBeNull();
  });

  it('liest UTF-8 und alte Windows-Dateien mit Umlauten', () => {
    expect(decodeText(bytes('﻿Grüße'))).toBe('Grüße');
    expect(decodeText(new Uint8Array([0x47, 0x72, 0xfc, 0xdf, 0x65]))).toBe('Grüße');
  });

  it('macht aus Markdown lesbaren Text', () => {
    const md =
      '# Titel\n\nEin **fetter** und _schräger_ [Link](https://x.de).\n\n- Punkt eins\n- Punkt `zwei`\n\n```\ncode()\n```';
    expect(markdownToText(md).trim().split(/\n+/)).toEqual([
      'Titel',
      'Ein fetter und schräger Link.',
      'Punkt eins',
      'Punkt zwei',
    ]);
    expect(markdownToText('schnee_mann bleibt')).toBe('schnee_mann bleibt');
  });

  it('kürzt sehr lange Texte am letzten ganzen Absatz', () => {
    const doc = { title: 'x', blocks: ['aaaa', 'bbbb', 'cccc'] };
    expect(documentText(doc, 100)).toEqual({ text: 'aaaa\n\nbbbb\n\ncccc', truncated: false });
    expect(documentText(doc, 11)).toEqual({ text: 'aaaa\n\nbbbb', truncated: true });
    expect(titleFromFileName('Die_kleine_Hexe.pdf')).toBe('Die kleine Hexe');
  });
});

describe('XHTML ohne DOM', () => {
  it('trennt Absätze an Blockelementen und entfernt Fußnoten', () => {
    const html = `<html><head><title>T</title><script>alert(1)</script></head><body>
      <h1>Über&nbsp;uns</h1>
      <p>Erster <b>Satz</b>.<sup class="reference">[1]</sup> Zweiter&#8209;Satz &amp; mehr.</p>
      <div epub:type="footnote"><div><p>Fußnote</p></div></div>
      <p>Zeile 1<br/>Zeile 2</p>
      <ul><li>Punkt</li></ul>
    </body></html>`;
    expect(markupToBlocks(html)).toEqual([
      'Über uns'.replace(' ', ' '),
      'Erster Satz. Zweiter‑Satz & mehr.',
      'Zeile 1\nZeile 2',
      'Punkt',
    ]);
    expect(decodeEntities('&bdquo;Hallo&ldquo; &#x1F98A; &unbekannt;')).toBe(
      '„Hallo“ \u{1F98A} &unbekannt;',
    );
  });

  it('löst EPUB-Pfade relativ zur OPF-Datei auf', () => {
    expect(resolvePath('OEBPS/content.opf', 'Text/kapitel%202.xhtml#a')).toBe(
      'OEBPS/Text/kapitel 2.xhtml',
    );
    expect(resolvePath('a/b/c.opf', '../x.xhtml')).toBe('a/x.xhtml');
    expect(resolvePath('content.opf', 'x.xhtml')).toBe('x.xhtml');
  });
});

describe('PDF-Layout', () => {
  const line = (str: string, y: number, height = 10, x = 40): PdfTextItem => ({
    str,
    x,
    y,
    width: str.length * 5,
    height,
  });

  it('setzt Stücke einer Zeile zusammen und erkennt Absätze und Kopfzeilen', () => {
    const page = (n: number, body: PdfTextItem[]) => [
      line('Mein Buch', 800, 8),
      ...body,
      line(`Seite ${n}`, 30, 8),
    ];
    const pages = [
      page(1, [
        line('Der Hund', 700),
        { str: 'bellt.', x: 90, y: 700.4, width: 30, height: 10 },
        line('Ein neuer', 670),
        line('Absatz läuft', 656),
      ]),
      page(2, [line('weiter über die Seite.', 700), line('Ende.', 660)]),
    ];
    expect(pagesToBlocks(pages)).toEqual([
      'Der Hund bellt.',
      'Ein neuer\nAbsatz läuft\nweiter über die Seite.',
      'Ende.',
    ]);
  });
});

describe('MediaWiki', () => {
  it('erkennt erlaubte Wikis und den Seitentitel', () => {
    expect(parseArticleUrl('https://de.wikipedia.org/wiki/Rotfuchs')).toEqual({
      api: 'https://de.wikipedia.org/w/api.php',
      title: 'Rotfuchs',
      site: 'Wikipedia',
    });
    expect(parseArticleUrl('https://de.m.wikipedia.org/wiki/Gr%C3%BC%C3%9Fe_Gott')?.title).toBe(
      'Grüße Gott',
    );
    expect(parseArticleUrl('https://klexikon.zum.de/wiki/F%C3%BCchse')).toEqual({
      api: 'https://klexikon.zum.de/api.php',
      title: 'Füchse',
      site: 'Klexikon',
    });
    expect(
      parseArticleUrl('https://de.wikisource.org/w/index.php?title=Der_Froschk%C3%B6nig')?.title,
    ).toBe('Der Froschkönig');
    expect(parseArticleUrl('https://example.com/wiki/Fuchs')).toBeNull();
    expect(parseArticleUrl('https://de.wikipedia.org/wiki/Spezial:Suche')).toBeNull();
    expect(parseArticleUrl('kein link')).toBeNull();
  });

  it('nimmt nur Lesetext aus Auszug und HTML', () => {
    const extract =
      'Der Rotfuchs ist ein Raubtier.\n\n== Merkmale ==\nEr hat rotes Fell.\n\n=== Schwanz ===\nBuschig.\n\n== Weblinks ==\nCommons: Rotfuchs';
    expect(extractBlocks(extract)).toEqual([
      'Der Rotfuchs ist ein Raubtier.',
      'Er hat rotes Fell.',
      'Buschig.',
    ]);
    const html =
      '<div class="mw-parser-output"><figure><img/><figcaption>Bild</figcaption></figure><p>Füchse leben im Wald.</p><table><tr><td>Info</td></tr></table><h2>Einzelnachweise</h2><ol><li>Quelle</li></ol></div>';
    expect(parsedHtmlBlocks(html)).toEqual(['Füchse leben im Wald.']);
  });

  it('lädt über die API mit origin=* und fällt auf HTML zurück', async () => {
    const calls: string[] = [];
    const respond = (body: unknown, ok = true) =>
      Promise.resolve({ ok, json: () => Promise.resolve(body) });
    const fetcher = createMediaWikiFetcher((url) => {
      calls.push(url);
      if (url.includes('action=query') && url.includes('Leer')) {
        return respond({ query: { pages: [{ title: 'Leer', extract: '' }] } });
      }
      if (url.includes('action=query') && url.includes('Fehlt')) {
        return respond({ query: { pages: [{ title: 'Fehlt', missing: true }] } });
      }
      if (url.includes('action=parse')) {
        return respond({ parse: { title: 'Leer', text: '<p>Ein Satz aus dem HTML.</p>' } });
      }
      if (url.includes('Kaputt')) return respond({}, false);
      return respond({ query: { pages: [{ title: 'Fuchs', extract: 'Der Fuchs ist schlau.' }] } });
    });
    expect(await fetcher.fetch('https://de.wikipedia.org/wiki/Fuchs')).toEqual({
      ok: true,
      doc: { title: 'Fuchs', blocks: ['Der Fuchs ist schlau.'] },
    });
    expect(calls[0]).toContain('origin=*');
    expect(calls[0]).toContain('https://de.wikipedia.org/w/api.php?');
    expect(await fetcher.fetch('https://klexikon.zum.de/wiki/Leer')).toEqual({
      ok: true,
      doc: { title: 'Leer', blocks: ['Ein Satz aus dem HTML.'] },
    });
    expect(await fetcher.fetch('https://de.wikipedia.org/wiki/Fehlt')).toEqual({
      ok: false,
      error: 'notFound',
    });
    expect(await fetcher.fetch('https://de.wikipedia.org/wiki/Kaputt')).toEqual({
      ok: false,
      error: 'network',
    });
    expect(await fetcher.fetch('https://example.com/x')).toEqual({
      ok: false,
      error: 'notAllowed',
    });
  });
});

/** Worker-Ersatz im selben Thread; `hang` lässt Aufträge liegen. */
function fakeWorker(hang = false): WorkerLike & { terminated: boolean } {
  const w = {
    terminated: false,
    onmessage: null as WorkerLike['onmessage'],
    onerror: null as WorkerLike['onerror'],
    postMessage(message: WorkerRequest) {
      if (hang) return;
      const reply: WorkerResponse =
        message.kind === 'segment'
          ? {
              id: message.id,
              kind: 'segment',
              segments: segmentText(message.text, course, layout, {
                sourceId: message.sourceId,
                source: 'own',
              }),
            }
          : { id: message.id, kind: 'epub', result: { ok: false, error: 'noText' } };
      queueMicrotask(() => w.onmessage?.({ data: reply }));
    },
    terminate() {
      w.terminated = true;
    },
  };
  return w;
}

describe('Import-Worker', () => {
  it('segmentiert über die Brücke wie direkt', async () => {
    const bridge = createWorkerBridge(() => fakeWorker());
    const text = 'Der Hund läuft in den Wald. Die Katze schläft im Haus.';
    const viaWorker = await bridge.segmenter.segment(text, 's1');
    expect(viaWorker).toEqual(segmentText(text, course, layout, { sourceId: 's1', source: 'own' }));
  });

  it('beendet einen hängenden Worker nach dem Zeitlimit und startet neu', async () => {
    const workers: ReturnType<typeof fakeWorker>[] = [];
    let hang = true;
    const bridge = createWorkerBridge(() => {
      const w = fakeWorker(hang);
      workers.push(w);
      return w;
    }, 20);
    const file = { name: 'x.epub', type: '', bytes: new ArrayBuffer(4) };
    expect(await bridge.epub.extract(file)).toEqual({ ok: false, error: 'timeout' });
    expect(workers[0]?.terminated).toBe(true);
    hang = false;
    expect(await bridge.epub.extract(file)).toEqual({ ok: false, error: 'noText' });
    expect(workers).toHaveLength(2);

    const controller = new AbortController();
    hang = true;
    bridge.stop();
    const pending = bridge.epub.extract(file, controller.signal);
    controller.abort();
    expect(await pending).toEqual({ ok: false, error: 'timeout' });
  });
});
