import { prisma } from './client';
import { Prisma } from '@prisma/client';

export class PaymentLogRepository {
  static async create(data: Prisma.PaymentLogCreateInput) {
    return prisma.paymentLog.create({ data });
  }

  static async findByReference(reference: string) {
    return prisma.paymentLog.findMany({
      where: { reference },
      orderBy: { createdAt: 'desc' }
    });
  }
}
