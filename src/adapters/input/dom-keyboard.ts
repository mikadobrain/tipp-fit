import type { KeyInput, KeyInputHandlers } from '../../ports';

/** Tasten, die kein Zeichen erzeugen und ignoriert werden. */
const IGNORED = new Set([
  'Shift',
  'Control',
  'Alt',
  'AltGraph',
  'Meta',
  'CapsLock',
  'Tab',
  'Escape',
  'Dead',
  'Unidentified',
  'Process',
]);

/**
 * Übersetzt DOM-Tastaturereignisse in normalisierte Anschläge (Konzept, Abschnitt 6).
 * Tote Tasten (^, ´, `) kommen erst ab Welt 7 vor; ihre Komposition folgt dann über `compositionend`.
 */
export function createDomKeyInput(target: Window = window): KeyInput {
  return {
    attach(handlers: KeyInputHandlers) {
      let shiftSide: 'left' | 'right' | null = null;
      let capsLock: boolean | null = null;

      const reportCapsLock = (event: KeyboardEvent) => {
        const active = event.getModifierState?.('CapsLock') ?? false;
        if (active !== capsLock) {
          capsLock = active;
          handlers.onCapsLock(active);
        }
      };

      const onKeyDown = (event: KeyboardEvent) => {
        if (event.ctrlKey || event.metaKey) return; // Browser-Kürzel nicht blockieren
        reportCapsLock(event);
        if (event.code === 'ShiftLeft') shiftSide = 'left';
        if (event.code === 'ShiftRight') shiftSide = 'right';
        if (event.repeat) {
          event.preventDefault();
          return;
        }
        if (event.key === 'Backspace') {
          event.preventDefault();
          handlers.onBackspace(event.timeStamp);
          return;
        }
        if (event.key === 'Escape' && handlers.onEscape) {
          event.preventDefault();
          handlers.onEscape();
          return;
        }
        if (IGNORED.has(event.key)) return;
        const char = event.key === 'Enter' ? '\n' : event.key;
        if ([...char].length !== 1) return; // Pfeiltasten, F-Tasten usw.
        event.preventDefault(); // Leertaste soll nicht scrollen
        handlers.onStroke({
          char,
          code: event.code,
          shiftSide: event.shiftKey ? shiftSide : null,
          t: event.timeStamp,
        });
      };

      const onKeyUp = (event: KeyboardEvent) => {
        reportCapsLock(event);
        if (event.code === 'ShiftLeft' || event.code === 'ShiftRight') shiftSide = null;
      };

      target.addEventListener('keydown', onKeyDown);
      target.addEventListener('keyup', onKeyUp);
      return () => {
        target.removeEventListener('keydown', onKeyDown);
        target.removeEventListener('keyup', onKeyUp);
      };
    },
  };
}
