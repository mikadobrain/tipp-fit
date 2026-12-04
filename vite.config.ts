import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vitest/config';
import preact from '@preact/preset-vite';
import { VitePWA } from 'vite-plugin-pwa';

/** Liest den globalen Block (`/*`) aus public/_headers, damit die Vorschau dieselben Header sendet wie Cloudflare. */
function headersFromCloudflareFile(): Record<string, string> {
  const headers: Record<string, string> = {};
  let inGlobalBlock = false;
  for (const line of readFileSync('public/_headers', 'utf8').split('\n')) {
    if (line.startsWith('#') || line.trim() === '') continue;
    if (!line.startsWith(' ')) {
      inGlobalBlock = line.trim() === '/*';
      continue;
    }
    if (!inGlobalBlock) continue;
    const sep = line.indexOf(':');
    if (sep > 0) headers[line.slice(0, sep).trim()] = line.slice(sep + 1).trim();
  }
  return headers;
}

/**
 * Schreibt dist/third-party-licenses.txt mit den Lizenztexten aller ausgelieferten Pakete
 * (Laufzeit-Abhängigkeiten und die Workbox-Teile im Service Worker).
 */
function thirdPartyLicenses(): Plugin {
  return {
    name: 'third-party-licenses',
    apply: 'build',
    closeBundle() {
      const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
        dependencies?: Record<string, string>;
      };
      const workbox = readdirSync('node_modules').filter(
        (d) => d.startsWith('workbox-') && !['workbox-build', 'workbox-cli'].includes(d),
      );
      const names = [...Object.keys(pkg.dependencies ?? {}), ...workbox].sort();
      const parts = names.map((name) => {
        const dir = join('node_modules', name);
        const meta = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
          version?: string;
          license?: string;
        };
        const file = readdirSync(dir).find((f) => /^(license|licence|copying)/i.test(f));
        const text = file
          ? readFileSync(join(dir, file), 'utf8').trim()
          : '(kein Lizenztext im Paket)';
        return `${name} ${meta.version ?? ''} (${meta.license ?? 'unbekannt'})\n\n${text}`;
      });
      if (existsSync('dist')) {
        writeFileSync(
          'dist/third-party-licenses.txt',
          `tipp-fit nutzt folgende Pakete Dritter:\n\n${parts.join('\n\n' + '='.repeat(72) + '\n\n')}\n`,
        );
      }
    },
  };
}

export default defineConfig({
  plugins: [
    preact(),
    VitePWA({
      registerType: 'autoUpdate',
      // Eigene Datei statt Inline-Skript, damit die Content Security Policy streng bleiben kann.
      injectRegister: 'script',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'tipp-fit',
        short_name: 'tipp-fit',
        description: 'Zehn-Finger-Tippen lernen, für Kinder gemacht.',
        lang: 'de',
        start_url: '/',
        display: 'standalone',
        background_color: '#f4f7fb',
        theme_color: '#2f6fde',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,json,txt}'],
        navigateFallback: '/index.html',
        // Rechtsseiten sind eigene HTML-Seiten und dürfen nicht auf die App umgeleitet werden.
        navigateFallbackDenylist: [/^\/(impressum|datenschutz)/],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // pdf.js ist groß und nur für den PDF-Import nötig: nicht vorab laden, beim ersten Mal cachen.
        globIgnores: ['**/assets/pdf-*.js', '**/assets/pdf.worker*'],
        runtimeCaching: [
          {
            urlPattern: /\/assets\/pdf[-.][^/]*\.m?js$/,
            handler: 'CacheFirst',
            options: { cacheName: 'pdfjs', expiration: { maxEntries: 8 } },
          },
        ],
      },
    }),
    thirdPartyLicenses(),
  ],
  server: {
    port: 5173,
    strictPort: true,
    // Im Docker-Container kommen Dateiänderungen vom Host nicht immer als Events an.
    watch: process.env.CHOKIDAR_USEPOLLING ? { usePolling: true, interval: 300 } : undefined,
  },
  preview: {
    port: 4173,
    strictPort: true,
    headers: headersFromCloudflareFile(),
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: true,
    rolldownOptions: {
      // Impressum und Datenschutz als eigene Seiten ohne JavaScript, damit sie immer erreichbar sind.
      input: {
        main: 'index.html',
        impressum: 'impressum.html',
        datenschutz: 'datenschutz.html',
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
