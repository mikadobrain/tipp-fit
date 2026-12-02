import { locateChar, type KeyboardLayout } from '../../application';

interface Props {
  layout: KeyboardLayout;
  /** Nächstes Zeichen, dessen Taste hervorgehoben wird. */
  nextChar: string | null;
  /** Bereits gelernte Zeichen; alle anderen Tasten werden blass. */
  known: ReadonlySet<string>;
  /** Neue Tasten dieser Lektion. */
  fresh: ReadonlySet<string>;
}

/** Virtuelle Tastatur aus der Layout-Datei, jede Taste in der Farbe ihres Fingers. */
export function Keyboard({ layout, nextChar, known, fresh }: Props) {
  const target = nextChar !== null ? locateChar(layout, nextChar) : undefined;
  const needsShift = target?.level === 'shift';
  const shiftCode =
    needsShift && target?.key.finger?.startsWith('L')
      ? 'ShiftRight'
      : needsShift
        ? 'ShiftLeft'
        : null;

  return (
    <div class="keyboard" aria-hidden="true">
      {layout.rows.map((row, r) => (
        <div class="kb-row" key={r}>
          {row.map((key) => {
            const char = key.base;
            const isTarget = target?.key.code === key.code || key.code === shiftCode;
            const isKnown = char !== undefined && known.has(char);
            const classes = [
              'key',
              key.finger ? `f-${key.finger}` : 'f-none',
              isKnown || isTarget ? 'known' : 'unknown',
              char !== undefined && fresh.has(char) ? 'fresh' : '',
              key.bump ? 'bump' : '',
              isTarget ? 'target' : '',
              key.code === 'Space' ? 'space' : '',
            ].join(' ');
            // Buchstaben groß beschriften wie auf echten Tasten; "ß" bleibt "ß" (nicht "SS").
            const label =
              key.label ??
              (char === undefined || char === ' '
                ? ''
                : key.shift === char.toUpperCase()
                  ? key.shift
                  : char);
            return (
              <div
                key={key.code}
                class={classes}
                style={{ flexGrow: key.width ?? 1, flexBasis: 0 }}
              >
                {label}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
