import { prisma } from './client';
import { PasswordReset, Prisma } from '@prisma/client';

export class PasswordResetRepository {
  // Issues a reset code only when the user has no active code sent within the
  // cooldown. A new code replaces any prior one (the unique userId makes that
  // replacement atomic), and a concurrent request that races to insert the same
  // row loses the unique constraint and is treated as already-issued. Returns
  // the number of codes issued (0 or 1).
  static async issueIfAllowed(
    userId: string,
    data: { codeHash: string; expires: Date; sentAt: Date; minSentAt: Date }
  ): Promise<number> {
    try {
      return await prisma.$transaction(async (tx) => {
        const recent = await tx.passwordReset.findFirst({ where: { userId } });
        if (recent && !recent.consumed && recent.sentAt > data.minSentAt) {
          return 0;
        }
        await tx.passwordReset.deleteMany({ where: { userId } });
        await tx.passwordReset.create({
          data: {
            userId,
            codeHash: data.codeHash,
            expires: data.expires,
            sentAt: data.sentAt,
          },
        });
        return 1;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return 0;
      }
      throw error;
    }
  }

  static async findActive(userId: string): Promise<PasswordReset | null> {
    return prisma.passwordReset.findFirst({
      where: { userId, consumed: false },
    });
  }

  static async incrementAttempts(id: string): Promise<PasswordReset> {
    return prisma.passwordReset.update({
      where: { id },
      data: { attempts: { increment: 1 } },
    });
  }

  static async clear(userId: string): Promise<void> {
    await prisma.passwordReset.deleteMany({ where: { userId } });
  }

  // Atomically consumes the code and updates the password. Only one concurrent
  // request can win the "consumed: false" guard, so a replayed or double-
  // submitted reset changes the password exactly once.
  static async consumeAndSetPassword(
    resetId: string,
    userId: string,
    passwordHash: string
  ): Promise<boolean> {
    return prisma.$transaction(async (tx) => {
      const result = await tx.passwordReset.updateMany({
        where: { id: resetId, userId, consumed: false },
        data: { consumed: true },
      });
      if (result.count !== 1) {
        return false;
      }
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
      });
      return true;
    });
  }
}
