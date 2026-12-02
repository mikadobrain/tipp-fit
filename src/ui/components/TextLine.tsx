import { useMemo } from 'preact/hooks';
import { lineAt, wrapLines } from '../../application';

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
  /** Zeile läuft mit. Aus: feste Zeile, die nach dem letzten Zeichen zur nächsten springt. */
  scroll?: boolean;
}

const BEFORE = 16;
const AFTER = 28;

function shownChar(ch: string): string {
  if (ch === '\n') return '↵';
  return ch === ' ' ? '\u00a0' : ch;
}

function Char({ ch, cls }: { ch: string; cls: string }) {
  return <span class={`ch ${cls} ${ch === ' ' ? 'sp' : ''}`}>{shownChar(ch)}</span>;
}

/**
 * Laufende Textzeile: Das aktuelle Zeichen steht immer in der Mitte,
 * der Text wandert nach links. So bleibt der Blick an einer Stelle.
 * Ohne Mitlaufen steht eine feste Zeile da, getippt wird von links nach rechts.
 */
export function TextLine({
  text,
  pos,
  errorAt,
  errorPositions,
  tick,
  highlight = true,
  scroll = true,
}: Props) {
  const lines = useMemo(() => (scroll ? [] : wrapLines(text)), [text, scroll]);
  const line = scroll ? undefined : lineAt(lines, pos);
  const from = line ? line.start : Math.max(0, pos - BEFORE);
  const to = line ? line.end : Math.min(text.length, pos + AFTER);

  const done = [];
  for (let i = from; i < Math.min(pos, to); i++) {
    done.push(
      <Char
        key={i}
        ch={text[i] as string}
        cls={errorPositions.includes(i) ? 'done had-error' : 'done'}
      />,
    );
  }
  const todo = [];
  for (let i = pos + 1; i < to; i++) {
    todo.push(<Char key={i} ch={text[i] as string} cls="todo" />);
  }
  const current = pos < to ? text[pos] : undefined;
  const shown = current === ' ' ? (highlight ? '␣' : '\u00a0') : current === '\n' ? '↵' : current;
  const currentEl = current !== undefined && (
    <span
      key={`c${pos}-${errorAt === pos ? tick : 0}`}
      class={`ch current ${errorAt === pos ? 'shake' : ''}`}
    >
      {shown}
    </span>
  );
  const cls = ['textline', highlight ? '' : 'plain', scroll ? '' : 'fixed'].join(' ').trim();

  if (!scroll) {
    return (
      <div class={cls}>
        <div class="tl-fixed">
          {done}
          {currentEl}
          {todo}
        </div>
      </div>
    );
  }
  return (
    <div class={cls}>
      <div class="tl-left">{done}</div>
      <div class="tl-right">
        {currentEl}
        {todo}
      </div>
    </div>
  );
}
