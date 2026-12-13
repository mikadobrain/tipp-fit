import { useEffect, useState } from 'preact/hooks';
import type { AppFacade } from '../../application';

/** QR-Code als SVG aus der Modulmatrix; ein Pfad, damit der Druck scharf bleibt. */
export function QrSvg({
  modules,
  label,
  class: className = 'qr',
}: {
  modules: boolean[][];
  label: string;
  class?: string;
}) {
  const size = modules.length;
  const quiet = 4;
  let d = '';
  modules.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    }),
  );
  return (
    <svg
      class={className}
      viewBox={`0 0 ${size + 2 * quiet} ${size + 2 * quiet}`}
      role="img"
      aria-label={label}
      shape-rendering="crispEdges"
    >
      <rect width="100%" height="100%" fill="#fff" />
      <path d={d} fill="#000" />
    </svg>
  );
}

/** Lädt die Matrix für `text` über die App (QR-Bibliothek erst bei Bedarf). */
export function QrCode({
  app,
  text,
  label,
  class: className,
}: {
  app: AppFacade;
  text: string;
  label: string;
  class?: string;
}) {
  const [modules, setModules] = useState<boolean[][] | null>(null);
  useEffect(() => {
    let alive = true;
    setModules(null);
    if (text) void app.qrMatrix(text).then((m) => alive && setModules(m));
    return () => {
      alive = false;
    };
  }, [text]);
  if (!modules) return null;
  return <QrSvg modules={modules} label={label} {...(className ? { class: className } : {})} />;
}
