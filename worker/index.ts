// Worker entry point. A long-running process that picks up QUEUED jobs and
// drives them to completion. Run with `npm run worker`. Heavy work (PDF
// assembly, transcription, structure) lives here, never in a request handler
// (AGENTS.md section 4).
//
// The polling loop is the MVP queue: it claims QUEUED EXPORT jobs, runs each to
// SUCCEEDED or FAILED, then moves on. A failed job stays FAILED for the user to
// retry; real retry-with-backoff lands when the pipeline queue is introduced.
import { JobRepository } from '../src/db/job-repository';
import { prisma } from '../src/db/client';
import { exportBookToPdf } from './export';

const POLL_INTERVAL_MS = Number(process.env.WORKER_POLL_INTERVAL_MS ?? 5000);
const BATCH_SIZE = Number(process.env.WORKER_BATCH_SIZE ?? 5);

let running = false;

async function processExportJob(jobId: string, userId: string, bookId: string) {
  // Status is written on every transition so the front end sees live progress
  // (R6): RUNNING before work, SUCCEEDED or FAILED after.
  await JobRepository.markRunning(jobId);
  try {
    await exportBookToPdf({ userId, bookId, exportId: jobId });
    await JobRepository.markSucceeded(jobId);
    console.log(`EXPORT job ${jobId} succeeded (book ${bookId})`);
  } catch (error) {
    // Log ids only, never note content (ai-pipeline.md rule 12). The message
    // itself is safe to surface: processors never throw with content.
    const message = error instanceof Error ? error.message : String(error);
    await JobRepository.markFailed(jobId, message);
    console.error(`EXPORT job ${jobId} failed (book ${bookId})`, { message });
  }
}

async function tick() {
  if (running) return;
  running = true;
  try {
    const jobs = await JobRepository.findQueuedByType('EXPORT', BATCH_SIZE);
    for (const job of jobs) {
      await processExportJob(job.id, job.userId, job.bookId);
    }
  } catch (error) {
    console.error('Worker tick failed', {
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    running = false;
  }
}

void tick();
const timer = setInterval(() => void tick(), POLL_INTERVAL_MS);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    clearInterval(timer);
    void prisma.$disconnect().finally(() => process.exit(0));
  });
}
