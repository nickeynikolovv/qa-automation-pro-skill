// @if mfa
import { test, expect } from '@playwright/test';
import { base32Decode, totp } from '@auth/totp';

// RFC 6238 appendix B test vectors (SHA-1, 8 digits). The secret is ASCII "12345678901234567890".
const RFC_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
const VECTORS = [
  { seconds: 59, code: '94287082' },
  { seconds: 1111111109, code: '07081804' },
  { seconds: 1234567890, code: '89005924' },
  { seconds: 20000000000, code: '65353130' },
];

test.describe('TOTP generator', () => {
  for (const { seconds, code } of VECTORS) {
    test(`matches RFC 6238 at T=${seconds}`, () => {
      expect(totp(RFC_SECRET, { timestamp: seconds * 1000, digits: 8 })).toBe(code);
    });
  }

  test('decodes base32 regardless of case, spaces and padding', () => {
    expect(base32Decode('gezd gnbv gy3t qojq===').toString()).toBe('1234567890');
  });

  test('rejects a secret that is not base32', () => {
    expect(() => totp('not-base32!')).toThrow(/Invalid base32/);
  });
});
// @endif
