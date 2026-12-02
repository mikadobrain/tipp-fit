# tipp-fit: Hinweise für die Arbeit am Code

- Vor jedem Commit `npm run check` (Typecheck, Lint, Format, Architekturregeln, Tests) und `npm run build`.
- Schichten: `domain` → nur domain; `ports` → domain; `application` → domain, ports; `ui` → nur `src/application` (Index) und Preact; `adapters` → ports, domain, Bibliotheken. Verdrahtung nur in `src/bootstrap.ts`.
- Lektions-`index` in `content/courses/*.json` nie ändern (Zaubercode). Neue Lektionen anhängen, bei Umbau `version` erhöhen.
- Oberflächentexte auf Deutsch, kindgerecht, kurz. Keine Gedankenstriche (Halbgeviert- oder Geviertstrich), nur den Bindestrich "-".
- Keine Daten an Server, keine Drittanbieter-Skripte, Fonts selbst gehostet (CSP in `public/_headers`).
- Das technische Konzept liegt in `docs/konzept.md` und als Claude-Dokument. Jede Änderung an Architektur, Kurs, Datenmodell oder Plan in beiden Fassungen nachziehen (Export des Dokuments, dann `npx tsx scripts/sync-konzept.ts <export.md>`).
