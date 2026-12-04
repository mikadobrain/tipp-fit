import { textBlocks, type ExtractResult } from '../../domain/text/document';
import { dropElement, markupToBlocks } from '../../domain/text/markup';
import type { UrlFetcher } from '../../ports';

/**
 * Weblinks ohne Backend (Konzept, Abschnitt 7): Die MediaWiki-API erlaubt anonyme Abrufe von
 * jeder Herkunft mit `origin=*`. Nur diese Wikis sind erlaubt; dieselbe Liste steht in der
 * Content Security Policy (`public/_headers`, connect-src).
 */
export const MEDIAWIKI_SITES: readonly {
  host: RegExp;
  api: (host: string) => string;
  name: string;
}[] = [
  {
    name: 'Wikipedia',
    host: /^([a-z-]+\.)(m\.)?wikipedia\.org$/,
    api: (h) => `https://${h.replace('.m.', '.')}/w/api.php`,
  },
  {
    name: 'Wikisource',
    host: /^([a-z-]+\.)(m\.)?wikisource\.org$/,
    api: (h) => `https://${h.replace('.m.', '.')}/w/api.php`,
  },
  {
    name: 'Wikibooks',
    host: /^([a-z-]+\.)(m\.)?wikibooks\.org$/,
    api: (h) => `https://${h.replace('.m.', '.')}/w/api.php`,
  },
  { name: 'Klexikon', host: /^klexikon\.zum\.de$/, api: () => 'https://klexikon.zum.de/api.php' },
  {
    name: 'MiniKlexikon',
    host: /^miniklexikon\.zum\.de$/,
    api: () => 'https://miniklexikon.zum.de/api.php',
  },
];

/** Abschnitte am Ende eines Artikels, die kein Lesetext sind. */
const SKIP_SECTIONS =
  /^(einzelnachweise|weblinks|literatur|siehe auch|anmerkungen|quellen|quellenangaben|fußnoten|references|external links|see also|notes|further reading)$/i;

export interface ArticleRef {
  api: string;
  title: string;
  site: string;
}

/** Adresse zu API und Seitentitel; null, wenn es kein erlaubtes Wiki ist. */
export function parseArticleUrl(input: string): ArticleRef | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const site = MEDIAWIKI_SITES.find((s) => s.host.test(url.hostname));
  if (!site) return null;
  let title = url.searchParams.get('title') ?? '';
  if (!title) {
    const m =
      /^\/(?:wiki|index\.php)\/(.+)$/.exec(url.pathname) ?? /^\/([^/]+)$/.exec(url.pathname);
    title = m?.[1] ?? '';
    try {
      title = decodeURIComponent(title);
    } catch {
      return null;
    }
  }
  title = title.replace(/_/g, ' ').trim();
  if (!title || title === 'index.php' || /^(spezial|special|datei|file):/i.test(title)) return null;
  return { api: site.api(url.hostname), title, site: site.name };
}

/** Text aus `prop=extracts` (Format "wiki"): Überschriften und Anhänge entfernen. */
export function extractBlocks(extract: string): string[] {
  const out: string[] = [];
  let skipping = false;
  for (const line of extract.replace(/\r\n?/g, '\n').split('\n')) {
    const heading = /^(={2,6})\s*(.*?)\s*\1\s*$/.exec(line);
    if (heading) {
      const level = (heading[1] as string).length;
      if (level === 2) skipping = SKIP_SECTIONS.test(heading[2] ?? '');
      out.push('');
      continue;
    }
    if (!skipping) out.push(line);
  }
  return textBlocks(out.join('\n'));
}

/** HTML aus `action=parse`: Bilder, Tabellen, Navigation und Anhänge entfernen. */
export function parsedHtmlBlocks(html: string): string[] {
  let s = html;
  for (const tag of ['figure', 'table', 'style', 'gallery']) s = dropElement(s, tag);
  s = dropElement(s, 'ul', /class\s*=\s*["'][^"']*gallery/i);
  s = dropElement(
    s,
    'div',
    /class\s*=\s*["'][^"']*(thumb|toc|navbox|hatnote|metadata|mw-references)/i,
  );
  // Ab der ersten Überschrift wie "Einzelnachweise" folgt nur noch Anhang.
  for (const m of s.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)) {
    const text = (m[1] ?? '').replace(/<[^>]*>/g, '').trim();
    if (SKIP_SECTIONS.test(text)) {
      s = s.slice(0, m.index);
      break;
    }
  }
  return markupToBlocks(s);
}

type Fetch = (
  url: string,
  init?: { signal?: AbortSignal },
) => Promise<{
  ok: boolean;
  json(): Promise<unknown>;
}>;

function apiUrl(api: string, params: Record<string, string>): string {
  const query = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params });
  return `${api}?${query.toString()}`;
}

export function createMediaWikiFetcher(fetchFn: Fetch): UrlFetcher {
  const get = async (url: string, signal?: AbortSignal): Promise<unknown> => {
    const response = await fetchFn(url, signal ? { signal } : undefined);
    if (!response.ok) throw new Error(`HTTP-Fehler bei ${url}`);
    return response.json();
  };

  return {
    supports: (url) => parseArticleUrl(url) !== null,

    async fetch(url, signal): Promise<ExtractResult> {
      const ref = parseArticleUrl(url);
      if (!ref) return { ok: false, error: 'notAllowed' };
      try {
        const query = (await get(
          apiUrl(ref.api, {
            action: 'query',
            redirects: '1',
            prop: 'extracts',
            explaintext: '1',
            exsectionformat: 'wiki',
            titles: ref.title,
          }),
          signal,
        )) as { query?: { pages?: { title?: string; missing?: boolean; extract?: string }[] } };
        const page = query.query?.pages?.[0];
        if (!page || page.missing) return { ok: false, error: 'notFound' };
        const title = page.title ?? ref.title;
        const fromExtract = page.extract ? extractBlocks(page.extract) : [];
        if (fromExtract.length > 0) return { ok: true, doc: { title, blocks: fromExtract } };

        // Manche Wikis haben keine Textauszüge (z.B. Klexikon): dann das HTML der Seite.
        const parsed = (await get(
          apiUrl(ref.api, { action: 'parse', redirects: '1', prop: 'text', page: title }),
          signal,
        )) as { parse?: { title?: string; text?: string }; error?: unknown };
        if (!parsed.parse?.text) return { ok: false, error: 'notFound' };
        const blocks = parsedHtmlBlocks(parsed.parse.text);
        return blocks.length > 0
          ? { ok: true, doc: { title: parsed.parse.title ?? title, blocks } }
          : { ok: false, error: 'noText' };
      } catch {
        return { ok: false, error: signal?.aborted ? 'timeout' : 'network' };
      }
    },
  };
}
