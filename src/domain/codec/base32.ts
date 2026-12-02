/** Crockford-Base32: ohne I, L, O, U, damit nichts verwechselt wird. */
export const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Bringt eine Eingabe in kanonische Form: Großbuchstaben, O→0, I/L→1, Trenner weg. */
export function normalizeCrockford(input: string): string {
  return input
    .toUpperCase()
    .replace(/[\s\-_.]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

export function encodeBits(value: bigint, chars: number): string {
  let out = '';
  let v = value;
  for (let i = 0; i < chars; i++) {
    out = CROCKFORD_ALPHABET[Number(v & 31n)] + out;
    v >>= 5n;
  }
  return out;
}

/** Liefert null bei Zeichen außerhalb des Alphabets. */
export function decodeBits(input: string): bigint | null {
  let v = 0n;
  for (const ch of input) {
    const digit = CROCKFORD_ALPHABET.indexOf(ch);
    if (digit < 0) return null;
    v = (v << 5n) | BigInt(digit);
  }
  return v;
}
