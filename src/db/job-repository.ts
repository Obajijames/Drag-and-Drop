import { prisma } from './client';
import { Job, JobType } from '@prisma/client';

export class JobRepository {
  // TRANSCRIBE jobs are per image (PRD section 6, database-schema.md rule 5).
  // The row marks the enqueue; the worker picks up QUEUED jobs and drives
  // status through RUNNING/SUCCEEDED/FAILED so the front end sees live state.
  static async enqueueTranscribe(data: {
    userId: string;
    bookId: string;
    sourceImageId: string;
  }): Promise<Job> {
    return prisma.job.create({
      data: {
        userId: data.userId,
        bookId: data.bookId,
        sourceImageId: data.sourceImageId,
        type: 'TRANSCRIBE',
        status: 'QUEUED',
      },
    });
  }

  // EXPORT is the whole-book PDF (ai-pipeline.md rule 12, PRD section 6): no
  // sourceImageId. The worker compiles the book's pages and stores the PDF.
  static async enqueueExport(data: {
    userId: string;
    bookId: string;
  }): Promise<Job> {
    return prisma.job.create({
      data: {
        userId: data.userId,
        bookId: data.bookId,
        type: 'EXPORT',
        status: 'QUEUED',
      },
    });
  }

  // Worker helpers ---------------------------------------------------------

  static async findQueuedByType(type: JobType, take = 10): Promise<Job[]> {
    return prisma.job.findMany({
      where: { type, status: 'QUEUED' },
      orderBy: [{ createdAt: 'asc' }],
      take,
    });
  }

  static async markRunning(id: string): Promise<void> {
    await prisma.job.update({
      where: { id },
      data: { status: 'RUNNING', attempts: { increment: 1 } },
    });
  }

  static async markSucceeded(id: string): Promise<void> {
    await prisma.job.update({
      where: { id },
      data: { status: 'SUCCEEDED', error: null },
    });
  }

  static async markFailed(id: string, error: string): Promise<void> {
    await prisma.job.update({
      where: { id },
      data: { status: 'FAILED', error },
    });
  }

  // Owner-scoped lookup for status polling (security.md rule 1).
  static async findByIdScoped(id: string, userId: string): Promise<Job | null> {
    return prisma.job.findFirst({ where: { id, userId } });
  }
}
