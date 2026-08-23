import { prisma } from './client';
import { EmailVerification, Prisma } from '@prisma/client';

// Temporary email-verification codes. A row exists only while a code is live:
// it is created on signup/resend, replaced after the cooldown, and deleted when
// the code is used or expires, so the table never holds stale codes (R26).

export class EmailVerificationRepository {
  // Returns the active row for a user. An expired row is deleted on the way
  // out, so an expired code disappears from the table and the caller can tell
  // the user their code has expired rather than "no code found".
  static async findForUser(
    userId: string
  ): Promise<{ row: EmailVerification | null; expired: boolean }> {
    const row = await prisma.emailVerification.findUnique({ where: { userId } });
    if (!row) return { row: null, expired: false };
    if (row.expires <= new Date()) {
      await prisma.emailVerification.delete({ where: { id: row.id } });
      return { row: null, expired: true };
    }
    return { row, expired: false };
  }

  static async incrementAttempts(id: string): Promise<EmailVerification> {
    return prisma.emailVerification.update({
      where: { id },
      data: { attempts: { increment: 1 } },
    });
  }

  // Deletes the row once the code is used (or abandoned). Used codes disappear.
  static async deleteForUser(userId: string): Promise<void> {
    await prisma.emailVerification.deleteMany({ where: { userId } });
  }

  // Atomically issues a new code only when the resend cooldown allows: either
  // no row exists yet, or the last code was sent before minSentAt. Concurrent
  // resends can never each issue a code — exactly one wins (the other sees the
  // fresh row via the unique userId). Returns 1 when issued, 0 when blocked.
  static async issueIfAllowed(data: {
    userId: string;
    codeHash: string;
    expires: Date;
    sentAt: Date;
    minSentAt: Date;
  }): Promise<number> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.emailVerification.updateMany({
        where: {
          userId: data.userId,
          sentAt: { lte: data.minSentAt },
        },
        data: {
          codeHash: data.codeHash,
          expires: data.expires,
          sentAt: data.sentAt,
          attempts: 0,
        },
      });
      if (updated.count === 1) return 1;

      const existing = await tx.emailVerification.findUnique({
        where: { userId: data.userId },
      });
      if (existing) return 0;

      try {
        await tx.emailVerification.create({
          data: {
            userId: data.userId,
            codeHash: data.codeHash,
            expires: data.expires,
            sentAt: data.sentAt,
          },
        });
        return 1;
      } catch (error) {
        // A concurrent resend created the row first (unique userId): not ours.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
          return 0;
        }
        throw error;
      }
    });
  }
}
