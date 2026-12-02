/**
 * Übernimmt den Markdown-Export des Claude-Dokuments "tippdichfit - Technisches Konzept" nach docs/konzept.md.
 * Diagramme gehen beim Export verloren; sie werden durch die Mermaid-Fassungen aus docs/diagramme ersetzt.
 *
 *   npx tsx scripts/sync-konzept.ts <export.md>
 */
import { readFileSync, writeFileSync } from 'node:fs';

const DIAGRAMS: Array<{ marker: RegExp; file: string; note?: string }> = [
  {
    marker: /^&#91;embedded content: Ports.*$/m,
    file: 'docs/diagramme/architektur.mmd',
    note: '`bootstrap.ts` (Composition Root) erzeugt alle Adapter und verdrahtet sie mit den Use Cases.',
  },
  {
    marker: /^&#91;embedded content: Umsetzungsphasen.*$/m,
    file: 'docs/diagramme/umsetzungsphasen.mmd',
  },
];

const HEADER =
  '<!-- Repo-Fassung des Claude-Dokuments "tippdichfit - Technisches Konzept" ' +
  '(https://claude.ai/artifact/HdSnFfMjnXn2ftJBHgvJYp). Beide Fassungen werden gemeinsam aktuell gehalten; ' +
  'Aktualisieren mit scripts/sync-konzept.ts. -->\n\n';

const source = process.argv[2];
if (!source) {
  console.error('Aufruf: npx tsx scripts/sync-konzept.ts <export.md>');
  process.exit(1);
}
let md = readFileSync(source, 'utf8');
for (const d of DIAGRAMS) {
  const mermaid = '```mermaid\n' + readFileSync(d.file, 'utf8').trimEnd() + '\n```';
  md = md.replace(d.marker, d.note ? `${mermaid}\n\n${d.note}` : mermaid);
}
if (/[\u2013\u2014]/.test(md)) console.warn('Achtung: Gedankenstriche im Konzept gefunden.');
writeFileSync('docs/konzept.md', HEADER + md);
console.log('docs/konzept.md aktualisiert.');
