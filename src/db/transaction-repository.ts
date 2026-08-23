import { prisma } from './client';
import { Transaction, Prisma } from '@prisma/client';

export class TransactionRepository {
  static async create(
    data: Prisma.TransactionUncheckedCreateInput
  ): Promise<Transaction> {
    return prisma.transaction.create({ data });
  }

  // Idempotency lookup by provider reference (security.md rule 6): the same
  // charge must never write two ledger rows or grant twice.
  static async findByReference(reference: string): Promise<Transaction | null> {
    return prisma.transaction.findFirst({ where: { reference } });
  }
}
