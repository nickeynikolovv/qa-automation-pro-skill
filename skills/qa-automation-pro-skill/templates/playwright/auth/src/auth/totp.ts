// @if mfa
import { createHash, createHmac } from 'node:crypto';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as untilNextCode } from 'node:timers/promises';
import { test } from '@playwright/test';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/** Decodes an RFC 4648 base32 secret, the format authenticator apps and QR codes use. */
export function base32Decode(secret: string): Buffer {
  const clean = secret.toUpperCase().replace(/[\s=-]/g, '');
  let bits = '';
  for (const char of clean) {
    const value = BASE32.indexOf(char);
    if (value === -1) throw new Error(`Invalid base32 character "${char}" in the TOTP secret.`);
    bits += value.toString(2).padStart(5, '0');
  }
  const bytes = bits.match(/.{8}/g) ?? [];
  return Buffer.from(bytes.map((byte) => parseInt(byte, 2)));
}

export type TotpOptions = {
  /** Unix time in milliseconds. Default: now. */
  timestamp?: number;
  period?: number;
  digits?: number;
  algorithm?: 'sha1' | 'sha256' | 'sha512';
};

/** RFC 6238 time-based one-time password, the code an authenticator app shows. */
export function totp(secret: string, options: TotpOptions = {}): string {
  const { timestamp = Date.now(), period = 30, digits = 6, algorithm = 'sha1' } = options;
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(timestamp / 1000 / period)));
  const hmac = createHmac(algorithm, base32Decode(secret)).update(counter).digest();
  const offset = (hmac.at(-1) ?? 0) & 0x0f;
  const binary = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 10 ** digits).padStart(digits, '0');
}

const PERIOD_MS = 30_000;
const AUTH_DIR = resolve(__dirname, '../../.auth');

/** Marks a code as used, for all workers. Returns false when another login already took it. */
function claimCode(account: string, step: number): boolean {
  mkdirSync(AUTH_DIR, { recursive: true });
  for (const file of readdirSync(AUTH_DIR)) {
    const used = /^totp-\w+-(\d+)$/.exec(file);
    if (used && Number(used[1]) < step - 10) rmSync(join(AUTH_DIR, file), { force: true }); // audit-ignore: deletes a file
  }
  try {
    writeFileSync(join(AUTH_DIR, `totp-${account}-${step}`), '', { flag: 'wx' });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
}

/**
 * A code that no other login of this account has used. Many sites accept each code only once, so when the current
 * one is taken this waits for the next (up to 30 s) and extends the test timeout by the same time.
 */
export async function freshTotp(secret: string): Promise<string> {
  const clean = secret.toUpperCase().replace(/[\s=-]/g, '');
  const account = createHash('sha256').update(clean).digest('hex').slice(0, 16);
  for (;;) {
    const now = Date.now();
    const step = Math.floor(now / PERIOD_MS);
    const left = (step + 1) * PERIOD_MS - now;
    // A code about to expire could arrive too late.
    if (left > 2_000 && claimCode(account, step)) return totp(secret, { timestamp: now });
    const { timeout } = test.info();
    if (timeout > 0) test.info().setTimeout(timeout + left); // audit-ignore: a longer limit, not a wait
    await untilNextCode(left + 100);
  }
}
// @endif
