import 'dotenv/config';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma, DB_POOL_CONFIG } from '../src/db/client';
import { UserRepository } from '../src/db/user-repository';
import { EmailVerificationRepository } from '../src/db/email-verification-repository';

const hash = (s: string) => createHash('sha256').update(s).digest('hex');
const email = `signup-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@test.local`;
const passwordHash = 'fake-bcrypt-hash';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function main() {
  // 1. Pool settings resolve from env with the documented default of 10.
  const expectedPoolMax = parseInt(process.env.PGPOOL_MAX_CONNECTIONS ?? '', 10) || 10;
  console.log('resolved pool config:', JSON.stringify(DB_POOL_CONFIG));
  assert(
    DB_POOL_CONFIG.poolMax === expectedPoolMax,
    `poolMax ${DB_POOL_CONFIG.poolMax} != env-resolved ${expectedPoolMax}`
  );
  assert(expectedPoolMax === 10, `expected default pool of 10, got ${expectedPoolMax}`);

  // 2. Concurrent same-email signups create exactly one account. The email
  // unique constraint is the only concurrency guard, so all losers must fail
  // with P2002 and leave no partial rows behind.
  const attempts = 8;
  const concurrent = await Promise.allSettled(
    Array.from({ length: attempts }, () =>
      UserRepository.createWithVerificationCode(
        { name: 'Signup Test', email, passwordHash },
        {
          codeHash: hash(`winner-${Math.random()}`),
          expires: new Date(Date.now() + 15 * 60 * 1000),
          sentAt: new Date(),
        }
      )
    )
  );
  const fulfilled = concurrent.filter((r) => r.status === 'fulfilled').length;
  const rejected = concurrent.filter((r) => r.status === 'rejected');
  console.log(`concurrent signups: ${fulfilled} fulfilled, ${rejected.length} rejected`);
  assert(fulfilled === 1, `expected exactly 1 account created, got ${fulfilled}`);
  assert(rejected.length === attempts - 1, `expected ${attempts - 1} rejections, got ${rejected.length}`);
  for (const r of rejected) {
    assert(
      r.reason instanceof Prisma.PrismaClientKnownRequestError && r.reason.code === 'P2002',
      'rejected signup should fail with P2002 (unique email)'
    );
  }

  // 3. Exactly one account row carrying exactly one pending verification row.
  const users = await prisma.user.findMany({ where: { email } });
  console.log('account rows for email:', users.length);
  assert(users.length === 1, `expected 1 user row, got ${users.length}`);
  const winner = users[0];
  assert(winner.emailVerified === null, 'fresh account should be unverified');
  const verificationRows = await prisma.emailVerification.findMany({
    where: { userId: winner.id },
  });
  console.log('pending verification rows:', verificationRows.length);
  assert(
    verificationRows.length === 1,
    `expected exactly 1 pending verification row, got ${verificationRows.length}`
  );
  assert(
    !!verificationRows[0].codeHash && !!verificationRows[0].expires && !!verificationRows[0].sentAt,
    'verification code should carry hash, expiry and sentAt'
  );
  assert(winner.passwordHash === passwordHash, 'winner password hash should match the create call');

  // 4. A retried signup (double-submit after success) changes nothing.
  const originalCode = (
    await prisma.emailVerification.findUniqueOrThrow({ where: { userId: winner.id } })
  ).codeHash;
  const retry = await UserRepository.createWithVerificationCode(
    { name: 'Signup Test', email, passwordHash: 'other-hash' },
    {
      codeHash: hash('retry-code'),
      expires: new Date(Date.now() + 15 * 60 * 1000),
      sentAt: new Date(),
    }
  )
    .then(() => 'succeeded')
    .catch((e: unknown) =>
      e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002'
        ? 'P2002'
        : 'other'
    );
  console.log('retried signup result:', retry);
  assert(retry === 'P2002', `retried signup should be rejected with P2002, got ${retry}`);
  const afterRetry = await prisma.user.findUniqueOrThrow({ where: { id: winner.id } });
  const afterRetryCode = (
    await prisma.emailVerification.findUniqueOrThrow({ where: { userId: winner.id } })
  ).codeHash;
  assert(afterRetryCode === originalCode, 'retry must not replace the verification code');
  assert(afterRetry.passwordHash === passwordHash, 'retry must not touch the existing password');
  assert((await prisma.user.count({ where: { email } })) === 1, 'retry must not add a second account');

  // 5. Verification-code resends within the cooldown are blocked atomically.
  const codeA = hash('111111');
  const codeB = hash('222222');
  const resendData = {
    expires: new Date(Date.now() + 15 * 60 * 1000),
    sentAt: new Date(),
    minSentAt: new Date(Date.now() - 60 * 1000),
  };
  const resends = await Promise.allSettled([
    EmailVerificationRepository.issueIfAllowed({ userId: winner.id, codeHash: codeA, ...resendData }),
    EmailVerificationRepository.issueIfAllowed({ userId: winner.id, codeHash: codeB, ...resendData }),
  ]);
  const issuedWithinCooldown = resends.filter((r) => r.status === 'fulfilled' && r.value === 1).length;
  console.log('within-cooldown resends issued:', issuedWithinCooldown);
  assert(issuedWithinCooldown === 0, 'within cooldown no resend should issue');
  const afterCooldownBlockCode = (
    await prisma.emailVerification.findUniqueOrThrow({ where: { userId: winner.id } })
  ).codeHash;
  assert(
    afterCooldownBlockCode === originalCode,
    'cooldown must preserve the original code'
  );

  // 6. After the cooldown has elapsed, a resend replaces the code exactly once.
  await prisma.emailVerification.update({
    where: { userId: winner.id },
    data: { sentAt: new Date(Date.now() - 120 * 1000) },
  });
  const issuedAfterCooldown = await EmailVerificationRepository.issueIfAllowed({
    userId: winner.id,
    codeHash: codeB,
    expires: new Date(Date.now() + 15 * 60 * 1000),
    sentAt: new Date(),
    minSentAt: new Date(Date.now() - 60 * 1000),
  });
  console.log('post-cooldown resend issued:', issuedAfterCooldown);
  assert(issuedAfterCooldown === 1, `expected 1 resend after cooldown, got ${issuedAfterCooldown}`);
  const replacedCode = (
    await prisma.emailVerification.findUniqueOrThrow({ where: { userId: winner.id } })
  ).codeHash;
  assert(replacedCode === codeB, 'post-cooldown resend should replace the code');

  await prisma.passwordReset.deleteMany({ where: { userId: winner.id } }).catch(() => undefined);
  await prisma.user.delete({ where: { id: winner.id } });
  console.log('cleaned up');
}

main()
  .then(() => console.log('SMOKE PASS'))
  .catch(async (err) => {
    console.error('SMOKE FAIL:', err);
    await prisma.user.deleteMany({ where: { email } }).catch(() => undefined);
    process.exit(1);
  });
