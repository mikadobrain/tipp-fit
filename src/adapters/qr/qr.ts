import type { QrEncoder } from '../../ports';

/** Die Fabrikfunktion von qrcode-generator, nur der genutzte Teil. */
export type QrFactory = (
  typeNumber: 0,
  level: 'L' | 'M' | 'Q' | 'H',
) => {
  addData(data: string, mode?: 'Byte' | 'Alphanumeric'): void;
  make(): void;
  getModuleCount(): number;
  isDark(row: number, col: number): boolean;
};

/**
 * QR-Code über qrcode-generator (Konzept, Abschnitt 3: `QrRenderer`), erst bei Bedarf geladen.
 * Fehlerkorrektur M: hält einen gefalteten oder leicht verschmierten Ausdruck aus.
 */
export function createQrEncoder(load: () => Promise<QrFactory>): QrEncoder {
  return {
    async encode(text) {
      const qrcode = await load();
      const qr = qrcode(0, 'M');
      qr.addData(text, 'Byte');
      qr.make();
      const size = qr.getModuleCount();
      return Array.from({ length: size }, (_, r) =>
        Array.from({ length: size }, (_, c) => qr.isDark(r, c)),
      );
    },
  };
}
