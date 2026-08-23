import type { NextRequest } from 'next/server';
import { verifySession } from '@/src/lib/session';
import { readLocalObject } from '@/src/services/storage/local';

// Development-only object access for the local storage fallback. Real R2 URLs
// are signed and never route through here. Ownership is enforced from the
// storage key's userId segment (uploads-and-storage.md rule 5), never from the
// key alone.
export async function GET(request: NextRequest) {
  const session = await verifySession();
  if (!session) {
    return Response.json(
      { error: 'UNAUTHENTICATED', message: 'Your session expired. Please sign in again.' },
      { status: 401 }
    );
  }

  const key = request.nextUrl.searchParams.get('key');
  if (!key) {
    return Response.json({ error: 'INVALID_INPUT', message: 'Missing key.' }, { status: 400 });
  }

  const segments = key.split('/');
  if (segments[0] !== 'users' || segments[1] !== session.userId) {
    return Response.json(
      { error: 'FORBIDDEN', message: 'You do not have access to this note.' },
      { status: 403 }
    );
  }

  const object = await readLocalObject(key);
  if (!object) {
    return Response.json({ error: 'NOT_FOUND', message: 'Note not found.' }, { status: 404 });
  }

  return new Response(new Uint8Array(object.body), {
    headers: {
      'Content-Type': object.contentType,
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
