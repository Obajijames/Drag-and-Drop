import { prisma } from './client';
import { SourceImage, Prisma } from '@prisma/client';

export class SourceImageRepository {
  // All queries scoped to the owning user (security.md rule 1).
  static async countForBook(bookId: string, userId: string): Promise<number> {
    return prisma.sourceImage.count({ where: { book: { id: bookId, userId } } });
  }

  // Idempotency lookup for a retried upload (uploads-and-storage.md rule 9).
  static async findByUploadId(
    uploadId: string,
    userId: string
  ): Promise<SourceImage | null> {
    return prisma.sourceImage.findFirst({
      where: { uploadId, book: { userId } },
    });
  }

  static async create(
    data: Prisma.SourceImageUncheckedCreateInput
  ): Promise<SourceImage> {
    return prisma.sourceImage.create({ data });
  }

  static async findByBookId(
    bookId: string,
    userId: string
  ): Promise<SourceImage[]> {
    return prisma.sourceImage.findMany({
      where: { book: { id: bookId, userId } },
      orderBy: { imageOrder: 'asc' },
    });
  }

  // Rewrites page order for a whole book from an ordered id list. Every id is
  // re-checked against ownership inside the transaction, so a mixed-in foreign
  // id is skipped rather than trusted (security.md rule 1).
  static async reorder(
    bookId: string,
    userId: string,
    orderedIds: string[]
  ): Promise<void> {
    await prisma.$transaction(
      orderedIds.map((id, index) =>
        prisma.sourceImage.updateMany({
          where: { id, book: { id: bookId, userId } },
          data: { imageOrder: index + 1 },
        })
      )
    );
  }

  // Atomic owner-scoped delete of a single image row. The caller deletes the
  // R2 object in the same operation so rows and objects stay in parity
  // (uploads-and-storage.md rule 11).
  static async delete(id: string, userId: string): Promise<void> {
    const result = await prisma.sourceImage.deleteMany({
      where: { id, book: { userId } },
    });
    if (result.count === 0) {
      throw new Error('Image not found or unauthorized');
    }
  }

  // Owner-scoped lookup so a delete or read can fetch the storage key without
  // trusting a client-supplied id alone (security.md rule 1).
  static async findByIdScoped(
    id: string,
    bookId: string,
    userId: string
  ): Promise<SourceImage | null> {
    return prisma.sourceImage.findFirst({
      where: { id, book: { id: bookId, userId } },
    });
  }

  // One query for every book's image count, keyed by book id, for upload-cap
  // displays across the dashboard.
  static async countByBook(userId: string): Promise<Record<string, number>> {
    const rows = await prisma.sourceImage.groupBy({
      by: ['bookId'],
      where: { book: { userId } },
      _count: { _all: true },
    });
    return Object.fromEntries(
      rows.map((row) => [row.bookId, row._count._all])
    );
  }
}
