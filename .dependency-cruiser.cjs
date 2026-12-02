/**
 * Schichtregeln (siehe Konzept, Abschnitt 2):
 * Abhängigkeiten zeigen nur nach innen, Bibliotheken nur in Adaptern, UI und Composition Root.
 */
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'domain-nur-domain',
      comment: 'domain ist reines TypeScript und importiert nur domain (und statische Inhalte).',
      severity: 'error',
      from: { path: '^src/domain' },
      to: { pathNot: ['^src/domain', '^content/'] },
    },
    {
      name: 'ports-nur-domain',
      severity: 'error',
      from: { path: '^src/ports' },
      to: { pathNot: ['^src/ports', '^src/domain'] },
    },
    {
      name: 'application-ohne-technik',
      comment:
        'application kennt nur domain und ports, keine Adapter, keine UI, keine Bibliotheken.',
      severity: 'error',
      from: { path: '^src/application' },
      to: { pathNot: ['^src/application', '^src/domain', '^src/ports', '^content/'] },
    },
    {
      name: 'ui-nur-application',
      comment:
        'UI spricht nur mit application (AppFacade und re-exportierte Typen) und dem UI-Framework.',
      severity: 'error',
      from: { path: '^src/ui' },
      to: {
        pathNot: [
          '^src/ui',
          '^src/application',
          '^node_modules/preact',
          '^node_modules/@fontsource',
        ],
      },
    },
    {
      name: 'adapter-nicht-nach-aussen',
      comment: 'Adapter implementieren Ports und kennen weder UI noch application.',
      severity: 'error',
      from: { path: '^src/adapters' },
      to: { path: ['^src/ui', '^src/application'] },
    },
    {
      name: 'keine-zyklen',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
    },
  },
};
