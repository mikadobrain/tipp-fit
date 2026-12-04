import { strFromU8, unzipSync, type UnzipFileInfo } from 'fflate';
import { titleFromFileName, type ExtractResult } from '../../domain/text/document';
import { decodeEntities, markupToBlocks } from '../../domain/text/markup';

/**
 * EPUB ohne Reader (Konzept, Abschnitt 7): ZIP entpacken, `META-INF/container.xml` und OPF
 * lesen, XHTML in Spine-Reihenfolge zu Absätzen. Inhaltsverzeichnis, Bilder und Fußnoten fallen weg.
 * Ohne DOM, damit es im Worker läuft.
 */

/** Schutz gegen ZIP-Bomben (Konzept, Abschnitt 13). */
export const EPUB_LIMITS = {
  /** Summe der entpackten Text-Dateien in Bytes. */
  maxUnpacked: 40 * 1024 * 1024,
  /** Höchstes Verhältnis entpackt zu gepackt je Datei. */
  maxRatio: 100,
};

/** Font-Verschleierung ist kein DRM; alles andere in encryption.xml schon. */
const FONT_OBFUSCATION = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'];

const TEXT_FILE = /\.(xhtml|html|htm|xml|opf|ncx)$/i;

class LimitError extends Error {}

function attrs(tag: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    result[(m[1] as string).toLowerCase()] = decodeEntities(m[3] ?? m[4] ?? '');
  }
  return result;
}

function tags(xml: string, name: string): Record<string, string>[] {
  const re = new RegExp(`<(?:[\\w-]+:)?${name}\\b([^>]*)>`, 'gi');
  return [...xml.matchAll(re)].map((m) => attrs(m[1] ?? ''));
}

/** Pfad relativ zur OPF-Datei auflösen, `..` und Prozent-Kodierung inklusive. */
export function resolvePath(base: string, href: string): string {
  const clean = href.split('#')[0] ?? '';
  let decoded = clean;
  try {
    decoded = decodeURIComponent(clean);
  } catch {
    // ungültige Kodierung: so lassen
  }
  const parts = (base.includes('/') ? base.slice(0, base.lastIndexOf('/') + 1) : '') + decoded;
  const out: string[] = [];
  for (const part of parts.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

function isEncrypted(xml: string | undefined): boolean {
  if (!xml) return false;
  const methods = tags(xml, 'EncryptionMethod').map((a) => a.algorithm ?? '');
  return methods.some((m) => !FONT_OBFUSCATION.includes(m));
}

export function extractEpub(bytes: Uint8Array, fileName: string): ExtractResult {
  let files: Record<string, Uint8Array>;
  let unpacked = 0;
  try {
    files = unzipSync(bytes, {
      filter(file: UnzipFileInfo) {
        if (!TEXT_FILE.test(file.name)) return false;
        unpacked += file.originalSize;
        const ratio = file.size > 0 ? file.originalSize / file.size : 1;
        if (unpacked > EPUB_LIMITS.maxUnpacked || ratio > EPUB_LIMITS.maxRatio) {
          throw new LimitError(file.name);
        }
        return true;
      },
    });
  } catch (error) {
    return { ok: false, error: error instanceof LimitError ? 'tooLarge' : 'broken' };
  }
  const text = (path: string) => {
    const data = files[path];
    return data ? strFromU8(data) : undefined;
  };

  if (isEncrypted(text('META-INF/encryption.xml'))) return { ok: false, error: 'encrypted' };
  const container = text('META-INF/container.xml');
  const opfPath = container ? tags(container, 'rootfile')[0]?.['full-path'] : undefined;
  const opf = opfPath ? text(opfPath) : undefined;
  if (!opfPath || !opf) return { ok: false, error: 'broken' };

  const manifest = new Map<string, Record<string, string>>();
  for (const item of tags(opf, 'item')) if (item.id) manifest.set(item.id, item);
  const titleMatch = /<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i.exec(opf);
  const title = titleMatch
    ? decodeEntities((titleMatch[1] ?? '').replace(/<[^>]*>/g, '')).trim()
    : '';

  const blocks: string[] = [];
  for (const ref of tags(opf, 'itemref')) {
    if (ref.linear === 'no') continue;
    const item = ref.idref ? manifest.get(ref.idref) : undefined;
    if (!item?.href) continue;
    if ((item.properties ?? '').split(/\s+/).includes('nav')) continue;
    const type = item['media-type'] ?? '';
    if (type !== 'application/xhtml+xml' && type !== 'text/html') continue;
    const xhtml = text(resolvePath(opfPath, item.href));
    if (xhtml) blocks.push(...markupToBlocks(xhtml));
  }
  if (blocks.length === 0) return { ok: false, error: 'noText' };
  return { ok: true, doc: { title: title || titleFromFileName(fileName), blocks } };
}
