import type { Stars } from '../scoring/scoring';
import { decodeBits, encodeBits, normalizeCrockford } from './base32';

/**
 * Zaubercode (Konzept, Abschnitt 9):
 * 4 Bit Formatversion | 4 Bit Kursversion | 32 x 2 Bit Sterne | 8 Bit CRC-8 = 80 Bit = 16 Zeichen.
 */
export const CODE_FORMAT_VERSION = 1;
export const CODE_SLOTS = 32;
export const CODE_LENGTH = 16;

export interface ProgressCodeData {
  courseVersion: number;
  /** Sterne je Lektionsindex 0..31. */
  stars: Stars[];
}

export type DecodeError = 'length' | 'characters' | 'checksum' | 'version';

/** CRC-8 mit Polynom 0x07: erkennt jeden Fehler in einem einzelnen Zeichen. */
export function crc8(bytes: readonly number[]): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte & 0xff;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x80 ? ((crc << 1) ^ 0x07) & 0xff : (crc << 1) & 0xff;
    }
  }
  return crc;
}

function payloadBytes(payload: bigint): number[] {
  const bytes: number[] = [];
  for (let i = 8; i >= 0; i--) bytes.push(Number((payload >> BigInt(i * 8)) & 0xffn));
  return bytes;
}

export function encodeProgressCode(data: ProgressCodeData): string {
  if (data.courseVersion < 0 || data.courseVersion > 15) {
    throw new Error('Kursversion passt nicht in 4 Bit');
  }
  let stars = 0n;
  for (let i = 0; i < CODE_SLOTS; i++) {
    const s = BigInt(Math.max(0, Math.min(3, data.stars[i] ?? 0)));
    stars |= s << BigInt(i * 2);
  }
  const payload =
    (BigInt(CODE_FORMAT_VERSION) << 68n) | (BigInt(data.courseVersion) << 64n) | stars;
  const full = (payload << 8n) | BigInt(crc8(payloadBytes(payload)));
  return encodeBits(full, CODE_LENGTH);
}

export function decodeProgressCode(
  input: string,
): { ok: true; data: ProgressCodeData } | { ok: false; error: DecodeError } {
  const normalized = normalizeCrockford(input);
  if (normalized.length !== CODE_LENGTH) return { ok: false, error: 'length' };
  const full = decodeBits(normalized);
  if (full === null) return { ok: false, error: 'characters' };

  const payload = full >> 8n;
  const crc = Number(full & 0xffn);
  if (crc8(payloadBytes(payload)) !== crc) return { ok: false, error: 'checksum' };

  const format = Number((payload >> 68n) & 0xfn);
  if (format !== CODE_FORMAT_VERSION) return { ok: false, error: 'version' };

  const courseVersion = Number((payload >> 64n) & 0xfn);
  const stars: Stars[] = [];
  for (let i = 0; i < CODE_SLOTS; i++) {
    stars.push(Number((payload >> BigInt(i * 2)) & 3n) as Stars);
  }
  return { ok: true, data: { courseVersion, stars } };
}

/** Anzeige in Vierergruppen: K7FM-QX2P-9TRA-B4HD. */
export function formatCode(code: string): string {
  return code.match(/.{1,4}/g)?.join('-') ?? code;
}
