import { prisma } from './client';
import { Book, Prisma } from '@prisma/client';

export class BookRepository {
  static async findById(id: string, userId: string): Promise<Book | null> {
    // All queries scoped to userId (security.md rule 1)
    return prisma.book.findFirst({ where: { id, userId } });
  }

  static async findManyByUserId(userId: string): Promise<Book[]> {
    return prisma.book.findMany({ where: { userId } });
  }

  static async countForUser(userId: string): Promise<number> {
    return prisma.book.count({ where: { userId } });
  }

  // Counts source images uploaded by this user this calendar month, across all
  // their books, for the "IMAGES THIS MONTH" usage stat.
  static async countImagesThisMonth(userId: string): Promise<number> {
    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);
    return prisma.sourceImage.count({
      where: {
        book: { userId },
        createdAt: { gte: startOfMonth },
      },
    });
  }

  static async create(data: Prisma.BookUncheckedCreateInput): Promise<Book> {
    return prisma.book.create({ data });
  }

  static async update(id: string, userId: string, data: Prisma.BookUpdateInput): Promise<Book> {
    // Single atomic statement scoped to the owner, so ownership is checked and
    // the row is updated in one query (no check-then-act race).
    const result = await prisma.book.updateMany({
      where: { id, userId },
      data,
    });
    if (result.count === 0) {
      throw new Error('Book not found or unauthorized');
    }
    return prisma.book.findFirstOrThrow({ where: { id, userId } });
  }

  static async delete(id: string, userId: string): Promise<void> {
    // Atomic owner-scoped delete; cascade covers sections, images, etc. (R28).
    const result = await prisma.book.deleteMany({ where: { id, userId } });
    if (result.count === 0) {
      throw new Error('Book not found or unauthorized');
    }
  }
}
