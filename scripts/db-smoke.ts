import 'dotenv/config';
import { createHash } from 'node:crypto';
import { prisma } from '../src/db/client';
import { UserRepository } from '../src/db/user-repository';
import { PasswordResetRepository } from '../src/db/password-reset-repository';

const email = `reset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`;
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const codeA = '111111';
const codeB = '222222';
const makeData = (code: string) => ({
  codeHash: hash(code),
  expires: new Date(Date.now() + 900000),
  sentAt: new Date(),
  minSentAt: new Date(Date.now() - 60000),
});

async function main() {
  const user = await UserRepository.create({ name: 'Reset Test', email, passwordHash: 'old-hash' });

  const parallelIssues = await Promise.allSettled([
    PasswordResetRepository.issueIfAllowed(user.id, makeData(codeA)),
    PasswordResetRepository.issueIfAllowed(user.id, makeData(codeB)),
  ]);
  const won = parallelIssues.filter((r) => r.status === 'fulfilled' && r.value === 1).length;
  console.log('parallel issues won by exactly one:', won);
  if (won !== 1) throw new Error(`expected exactly 1 issuance, got ${won}`);

  const activeCount = await prisma.passwordReset.count({ where: { userId: user.id, consumed: false } });
  console.log('active reset rows:', activeCount);
  if (activeCount !== 1) throw new Error('expected exactly 1 active reset row');

  const again = await PasswordResetRepository.issueIfAllowed(user.id, makeData(codeA));
  console.log('re-issue within cooldown (expect 0):', again);
  if (again !== 0) throw new Error('expected 0');

  await prisma.passwordReset.update({ where: { userId: user.id }, data: { sentAt: new Date(Date.now() - 120000) } });
  const later = await PasswordResetRepository.issueIfAllowed(user.id, makeData(codeB));
  console.log('re-issue after cooldown (expect 1):', later);
  if (later !== 1) throw new Error('expected 1');

  const active = await PasswordResetRepository.findActive(user.id);
  if (!active) throw new Error('no active reset');
  const consumeResults = await Promise.allSettled([
    PasswordResetRepository.consumeAndSetPassword(active.id, user.id, 'new-hash-1'),
    PasswordResetRepository.consumeAndSetPassword(active.id, user.id, 'new-hash-2'),
  ]);
  const consumed = consumeResults.filter((r) => r.status === 'fulfilled' && r.value === true).length;
  console.log('parallel consumes won by exactly one:', consumed);
  if (consumed !== 1) throw new Error(`expected exactly 1 consume, got ${consumed}`);

  const finalUser = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  console.log('password updated:', finalUser.passwordHash);
  if (finalUser.passwordHash !== 'new-hash-1' && finalUser.passwordHash !== 'new-hash-2') {
    throw new Error('password not updated');
  }

  const replay = await PasswordResetRepository.findActive(user.id);
  console.log('replay findActive (expect null):', replay);
  if (replay) throw new Error('replay should find no active reset');

  await prisma.user.delete({ where: { id: user.id } });
  console.log('cleaned up');
}

main()
  .then(() => console.log('SMOKE PASS'))
  .catch(async (err) => {
    console.error('SMOKE FAIL:', err);
    await prisma.user.deleteMany({ where: { email } }).catch(() => undefined);
    process.exit(1);
  });
