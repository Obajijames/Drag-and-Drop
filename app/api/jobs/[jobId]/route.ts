import { CONFIG } from '@/src/config';
import { verifySession } from '@/src/lib/session';
import { JobRepository } from '@/src/db/job-repository';
import { exportKey, getSignedUrl } from '@/src/services/storage';

// Job status for the compile flow. A SUCCEEDED EXPORT job also hands back a
// short-lived signed URL to the compiled PDF; the export key is derived from
// the job id, so nothing extra needs storing (uploads-and-storage.md rule 5).
export async function GET(
  _request: Request,
  ctx: RouteContext<'/api/jobs/[jobId]'>
) {
  // Ritual step 1: resolve the authenticated user first.
  const session = await verifySession();
  if (!session) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Your session expired. Please sign in again.' },
      { status: 401 }
    );
  }

  const { jobId } = await ctx.params;

  // Ritual step 3: the job is fetched scoped to the session user.
  const job = await JobRepository.findByIdScoped(jobId, session.userId);
  if (!job) {
    return Response.json(
      { error: 'NOT_FOUND', message: 'Job not found.' },
      { status: 404 }
    );
  }

  if (job.status !== 'SUCCEEDED' || job.type !== 'EXPORT') {
    return Response.json({
      status: job.status,
      type: job.type,
      error: job.status === 'FAILED' ? job.error : null,
    });
  }

  const key = exportKey(job.userId, job.bookId, job.id);
  let url: string;
  try {
    url = await getSignedUrl(key, CONFIG.storage.signedUrlTtlSeconds);
  } catch (error) {
    console.error('Export signed URL generation failed', {
      jobId: job.id,
      bookId: job.bookId,
      error: error instanceof Error ? error.message : String(error),
    });
    return Response.json(
      { error: 'STORAGE_UNAVAILABLE', message: 'The compiled book is ready but the download link could not be prepared. Please try again in a moment.' },
      { status: 503 }
    );
  }

  return Response.json({ status: job.status, type: job.type, url });
}
