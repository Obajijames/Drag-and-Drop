import { prisma } from './client';
import { User, Prisma } from '@prisma/client';

export class UserRepository {
  static async findById(id: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { id } });
  }

  static async findByEmail(email: string): Promise<User | null> {
    return prisma.user.findUnique({ where: { email } });
  }

  static async create(data: Prisma.UserCreateInput): Promise<User> {
    return prisma.user.create({ data });
  }

  // Creates the account and its pending verification-code row in one atomic
  // transaction, so a fresh account can never exist without a code (and a
  // duplicate email always aborts cleanly with P2002 from the unique index).
  // The code lives in EmailVerification, not on the User row.
  static async createWithVerificationCode(
    data: Prisma.UserCreateInput,
    verification: { codeHash: string; expires: Date; sentAt: Date }
  ): Promise<User> {
    return prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data });
      await tx.emailVerification.create({
        data: {
          userId: user.id,
          codeHash: verification.codeHash,
          expires: verification.expires,
          sentAt: verification.sentAt,
        },
      });
      return user;
    });
  }

  static async update(id: string, data: Prisma.UserUpdateInput): Promise<User> {
    return prisma.user.update({ where: { id }, data });
  }

  static async markEmailVerified(id: string): Promise<User> {
    return prisma.user.update({
      where: { id },
      data: { emailVerified: new Date() },
    });
  }

  static async delete(id: string): Promise<User> {
    // Note: cascade delete takes care of related entities (R29)
    return prisma.user.delete({ where: { id } });
  }
}
