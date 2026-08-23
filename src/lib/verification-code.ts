import 'server-only';
import { createHash, randomBytes } from 'node:crypto';

// Verification codes are derived from crypto.randomBytes(32), giving a
// uniformly distributed 6-digit code a user can type from an email.
export function generateVerificationCode(): string {
  const bytes = randomBytes(32);
  const code = (BigInt('0x' + bytes.toString('hex')) % BigInt(1000000)).toString(10);
  return code.padStart(6, '0');
}

// Only the hash is stored so a database leak never exposes active codes.
export function hashVerificationCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

export function isVerificationCodeFormat(code: string): boolean {
  return /^\d{6}$/.test(code);
}
