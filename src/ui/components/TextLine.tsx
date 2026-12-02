interface Props {
  text: string;
  pos: number;
  /** Position, an der gerade ein Fehler passiert ist. */
  errorAt: number | null;
  errorPositions: readonly number[];
  /** Anzahl Anschläge; startet die Wackel-Animation bei jedem Fehler neu. */
  tick: number;
  /** Aktuellen Buchstaben hervorheben. Aus: nur Getipptes grau, der Rest in Textfarbe. */
  highlight?: boolean;
}

const BEFORE = 16;
const AFTER = 28;

function Char({ ch, cls }: { ch: string; cls: string }) {
  return <span class={`ch ${cls} ${ch === ' ' ? 'sp' : ''}`}>{ch === ' ' ? ' ' : ch}</span>;
}

/**
 * Laufende Textzeile: Das aktuelle Zeichen steht immer in der Mitte,
 * der Text wandert nach links. So bleibt der Blick an einer Stelle.
 */
export function TextLine({ text, pos, errorAt, errorPositions, tick, highlight = true }: Props) {
  const done = [];
  for (let i = Math.max(0, pos - BEFORE); i < pos; i++) {
    done.push(
      <Char
        key={i}
        ch={text[i] as string}
        cls={errorPositions.includes(i) ? 'done had-error' : 'done'}
      />,
    );
  }
  const todo = [];
  for (let i = pos + 1; i < Math.min(text.length, pos + AFTER); i++) {
    todo.push(<Char key={i} ch={text[i] as string} cls="todo" />);
  }
  const current = text[pos];
  const shown = current === ' ' ? (highlight ? '␣' : ' ') : current;
  return (
    <div class={highlight ? 'textline' : 'textline plain'}>
      <div class="tl-left">{done}</div>
      <div class="tl-right">
        {current !== undefined && (
          <span
            key={`c${pos}-${errorAt === pos ? tick : 0}`}
            class={`ch current ${errorAt === pos ? 'shake' : ''}`}
          >
            {shown}
          </span>
        )}
        {todo}
      </div>
    </div>
  );
}
