/** Bits schreiben und lesen, höchstwertiges Bit zuerst; für kompakte Spielstand-Links. */
export class BitWriter {
  private readonly out: number[] = [];
  private acc = 0;
  private filled = 0;

  /** Schreibt `value` (ganzzahlig, 0 bis 2^bits - 1) mit `bits` Bits; zu große Werte werden gekappt. */
  write(value: number, bits: number): void {
    const max = 2 ** bits - 1;
    const v = Number.isFinite(value) ? Math.max(0, Math.min(max, Math.round(value))) : 0;
    for (let i = bits - 1; i >= 0; i--) {
      this.acc = (this.acc << 1) | (Math.floor(v / 2 ** i) % 2);
      this.filled++;
      if (this.filled === 8) {
        this.out.push(this.acc);
        this.acc = 0;
        this.filled = 0;
      }
    }
  }

  writeBool(value: boolean): void {
    this.write(value ? 1 : 0, 1);
  }

  /** Bytes mit Länge davor (`lengthBits` Bits). */
  writeBytes(bytes: Uint8Array, lengthBits: number): void {
    const n = Math.min(bytes.length, 2 ** lengthBits - 1);
    this.write(n, lengthBits);
    for (let i = 0; i < n; i++) this.write(bytes[i] as number, 8);
  }

  /** Alle Bytes; das letzte wird mit Nullen aufgefüllt. */
  bytes(): Uint8Array {
    const out = [...this.out];
    if (this.filled > 0) out.push(this.acc << (8 - this.filled));
    return Uint8Array.from(out);
  }
}

export class BitReader {
  private pos = 0;

  constructor(private readonly data: Uint8Array) {}

  /** Liest `bits` Bits; wirft, wenn die Daten zu Ende sind. */
  read(bits: number): number {
    let v = 0;
    for (let i = 0; i < bits; i++) {
      const byte = this.data[this.pos >> 3];
      if (byte === undefined) throw new RangeError('Daten zu kurz');
      v = v * 2 + ((byte >> (7 - (this.pos & 7))) & 1);
      this.pos++;
    }
    return v;
  }

  readBool(): boolean {
    return this.read(1) === 1;
  }

  readBytes(lengthBits: number): Uint8Array {
    const n = this.read(lengthBits);
    const out = new Uint8Array(n);
    for (let i = 0; i < n; i++) out[i] = this.read(8);
    return out;
  }
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Base64 für Adressen (RFC 4648, Abschnitt 5), ohne Auffüllzeichen. */
export function toBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] as number;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(n >> 18) & 63];
    out += B64[(n >> 12) & 63];
    if (b !== undefined) out += B64[(n >> 6) & 63];
    if (c !== undefined) out += B64[n & 63];
  }
  return out;
}

/** Null bei Zeichen außerhalb des Alphabets oder unmöglicher Länge. */
export function fromBase64Url(text: string): Uint8Array | null {
  if (text.length % 4 === 1) return null;
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  for (const ch of text) {
    const v = B64.indexOf(ch);
    if (v < 0) return null;
    acc = (acc << 6) | v;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((acc >> bits) & 0xff);
    }
  }
  return Uint8Array.from(out);
}
