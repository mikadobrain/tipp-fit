import { readFileSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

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

export default defineConfig({
  plugins: [preact()],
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
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
