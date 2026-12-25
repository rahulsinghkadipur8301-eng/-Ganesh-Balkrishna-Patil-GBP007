import assert from 'node:assert/strict';
import test from 'node:test';
import {
  base32Decode,
  base32Encode,
  buildOtpAuthUri,
  generateRecoveryCodes,
  generateTotpAtStep,
  generateTotpSecret,
  normalizeRecoveryCode,
  verifyTotpCode,
} from './totp.ts';

test('base32 round-trip encodes and decodes RFC 4648 bytes accurately', () => {
  const secret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));
  assert.equal(secret, 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
  assert.equal(base32Decode(secret).toString('ascii'), '12345678901234567890');
});

test('generateTotpAtStep matches RFC 6238 SHA-1 test vector (truncated to 6 digits)', () => {
  // RFC 6238 test secret "12345678901234567890" at T = 59s (step = 1) -> 94287082 -> 287082
  const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
  assert.equal(generateTotpAtStep(secret, 1), '287082');
});

test('verifyTotpCode accepts current/adjacent window and rejects wrong or replayed codes', () => {
  const secret = generateTotpSecret();
  const nowMs = 1_750_000_000_000;
  const step = Math.floor(nowMs / 30_000);
  const currentCode = generateTotpAtStep(secret, step);
  const prevCode = generateTotpAtStep(secret, step - 1);
  const oldCode = generateTotpAtStep(secret, step - 3);

  const okCurrent = verifyTotpCode(secret, currentCode, { nowMs });
  assert.equal(okCurrent.valid, true);
  assert.equal(okCurrent.matchedStep, step);

  const okPrev = verifyTotpCode(secret, prevCode, { nowMs });
  assert.equal(okPrev.valid, true);
  assert.equal(okPrev.matchedStep, step - 1);

  assert.equal(verifyTotpCode(secret, oldCode, { nowMs }).valid, false);
  assert.equal(verifyTotpCode(secret, '000000', { nowMs }).valid, false);

  // Replay protection rejects codes at or before lastUsedStep
  assert.equal(
    verifyTotpCode(secret, currentCode, { nowMs, lastUsedStep: step }).valid,
    false,
  );
});

test('buildOtpAuthUri emits valid Google Authenticator otpauth URI', () => {
  const uri = buildOtpAuthUri('JBSWY3DPEHPK3PXP', 'admin@gbp007.office', 'GBP007');
  assert.ok(uri.startsWith('otpauth://totp/GBP007%3Aadmin%40gbp007.office?'));
  assert.ok(uri.includes('secret=JBSWY3DPEHPK3PXP'));
  assert.ok(uri.includes('issuer=GBP007'));
  assert.ok(uri.includes('digits=6'));
  assert.ok(uri.includes('period=30'));
});

test('generateRecoveryCodes emits 8 normalized 8-character codes', () => {
  const codes = generateRecoveryCodes(8);
  assert.equal(codes.length, 8);
  assert.equal(new Set(codes).size, 8);
  for (const c of codes) {
    assert.match(c, /^[A-Z2-7]{4}-[A-Z2-7]{4}$/);
    assert.equal(normalizeRecoveryCode(c).length, 8);
  }
});
