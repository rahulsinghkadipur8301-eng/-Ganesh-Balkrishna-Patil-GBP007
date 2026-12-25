import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** Generate a 160-bit Base32 secret compatible with Google Authenticator. */
export function generateTotpSecret(bytes = 20): string {
  return base32Encode(randomBytes(bytes));
}

/** Build a standard otpauth:// URI for Google Authenticator QR enrollment. */
export function buildOtpAuthUri(
  secret: string,
  accountLabel: string,
  issuer = 'GBP007',
): string {
  const safeIssuer = encodeURIComponent(issuer);
  const safeLabel = encodeURIComponent(`${issuer}:${accountLabel}`);
  return `otpauth://totp/${safeLabel}?secret=${encodeURIComponent(secret)}&issuer=${safeIssuer}&algorithm=SHA1&digits=6&period=30`;
}

/** Compute a 6-digit RFC 6238 HOTP/TOTP code for a given 30-second counter step. */
export function generateTotpAtStep(secretBase32: string, step: number): string {
  const key = base32Decode(secretBase32);
  if (key.length === 0) {
    throw new Error('Invalid TOTP secret');
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step), 0);
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export interface TotpVerifyResult {
  valid: boolean;
  matchedStep: number | null;
}

/**
 * Verify a 6-digit Google Authenticator code with ±window 30-second steps
 * and strict replay protection against lastUsedStep.
 */
export function verifyTotpCode(
  secretBase32: string,
  codeInput: string,
  options: { nowMs?: number; window?: number; lastUsedStep?: number } = {},
): TotpVerifyResult {
  const code = String(codeInput || '').replace(/\s+/g, '');
  if (!/^\d{6}$/.test(code)) {
    return { valid: false, matchedStep: null };
  }
  const key = base32Decode(secretBase32);
  if (key.length === 0) {
    return { valid: false, matchedStep: null };
  }
  const nowMs = options.nowMs ?? Date.now();
  const window = options.window ?? 1;
  const currentStep = Math.floor(nowMs / 30_000);
  const codeBuf = Buffer.from(code, 'utf8');

  let matchedStep: number | null = null;
  for (let offset = -window; offset <= window; offset++) {
    const step = currentStep + offset;
    if (step < 0) continue;
    const expected = generateTotpAtStep(secretBase32, step);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (timingSafeEqual(codeBuf, expectedBuf)) {
      if (options.lastUsedStep !== undefined && step <= options.lastUsedStep) {
        return { valid: false, matchedStep: null };
      }
      matchedStep = step;
    }
  }
  return { valid: matchedStep !== null, matchedStep };
}

/** Generate human-readable one-time recovery codes (XXXX-XXXX). */
export function generateRecoveryCodes(count = 8): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = base32Encode(randomBytes(5)).slice(0, 8);
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }
  return codes;
}

export function normalizeRecoveryCode(input: string): string {
  return String(input || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
}
