'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CLOSE_DRAWERS_EVENT, OPEN_UPLOAD_NOTES_EVENT } from '../drawer-events';

type BookImage = {
  id: string;
  format: string;
  status: string;
  imageOrder: number | null;
  createdAt: string;
  url: string | null;
};

type CompileState =
  | { kind: 'idle' }
  | { kind: 'starting' }
  | { kind: 'compiling'; jobStatus: string }
  | { kind: 'done'; url: string }
  | { kind: 'failed'; message: string };

const STATUS_LABELS: Record<string, string> = {
  UPLOADED: 'Uploaded',
  ACCEPTED: 'Ready',
  TRANSCRIBED: 'Transcribed',
  QUALITY_FAILED: 'Quality issue',
  FAILED: 'Failed',
};

const NEEDS_ATTENTION = new Set(['QUALITY_FAILED', 'FAILED']);

const POLL_INTERVAL_MS = 2_000;
const MAX_POLL_ATTEMPTS = 90;

function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
    </svg>
  );
}

// Polls an EXPORT job until it settles, reporting each status back. Aborts when
// the signal fires (e.g. the user navigated away mid-compile).
async function waitForExport(
  jobId: string,
  signal: AbortSignal,
  onStatus: (status: string) => void
): Promise<string> {
  for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const response = await fetch(`/api/jobs/${jobId}`, { signal });
    const body = (await response.json()) as {
      status?: string;
      error?: string | null;
      url?: string;
    };
    if (body.status === 'SUCCEEDED' && body.url) return body.url;
    if (body.status === 'FAILED') {
      throw new Error(body.error ?? 'The compile failed. Please try again.');
    }
    onStatus(body.status ?? 'RUNNING');
  }
  throw new Error('The compile is taking too long. Please try again.');
}

export default function BookView({
  bookId,
  bookTitle,
}: {
  bookId: string;
  bookTitle: string;
}) {
  const router = useRouter();
  const [images, setImages] = useState<BookImage[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reorderSaving, setReorderSaving] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [compile, setCompile] = useState<CompileState>({ kind: 'idle' });
  const abortRef = useRef<AbortController | null>(null);

  // Initial load lives in the effect; state is only written from promise
  // callbacks, never synchronously inside the effect body.
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/books/${bookId}/images`)
      .then(async (response) => {
        if (!response.ok) {
          throw new Error('Could not load your notes. Please try again.');
        }
        return (await response.json()) as { images: BookImage[] };
      })
      .then((data) => {
        if (cancelled) return;
        setImages(data.images);
        setError(null);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError('Could not load your notes. Please try again.');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId]);

  // Any in-flight compile is abandoned when this view unmounts.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Reload used from event handlers (retry, failed reorder); handlers may set
  // loading synchronously, so this never runs inside an effect.
  const reloadImages = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/books/${bookId}/images`);
      if (!response.ok) {
        throw new Error('Could not load your notes. Please try again.');
      }
      const data = (await response.json()) as { images: BookImage[] };
      setImages(data.images);
    } catch {
      setError('Could not load your notes. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [bookId]);

  const persistOrder = useCallback(
    async (ordered: BookImage[]) => {
      setReorderSaving(true);
      try {
        const response = await fetch(`/api/books/${bookId}/images/reorder`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ order: ordered.map((image) => image.id) }),
        });
        if (!response.ok) {
          throw new Error('Could not save the new page order. Please try again.');
        }
      } catch {
        void reloadImages();
      } finally {
        setReorderSaving(false);
      }
    },
    [bookId, reloadImages]
  );

  const moveImage = useCallback(
    (fromIndex: number, toIndex: number) => {
      if (!images) return;
      if (toIndex < 0 || toIndex >= images.length || fromIndex === toIndex) return;
      const next = [...images];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      setImages(next);
      void persistOrder(next);
    },
    [images, persistOrder]
  );

  const handleDrop = (targetId: string) => {
    if (!images || !draggingId) return;
    const fromIndex = images.findIndex((image) => image.id === draggingId);
    const toIndex = images.findIndex((image) => image.id === targetId);
    setDraggingId(null);
    if (fromIndex === -1 || toIndex === -1) return;
    moveImage(fromIndex, toIndex);
  };

  // Deletes one page: row and object are removed together on the server; the
  // list renumbers itself so imageOrder stays contiguous (R5).
  const removeImage = useCallback(
    async (imageId: string) => {
      if (deletingId) return;
      setDeletingId(imageId);
      setDeleteError(null);
      try {
        const response = await fetch(`/api/books/${bookId}/images/${imageId}`, {
          method: 'DELETE',
        });
        if (!response.ok) {
          throw new Error('Could not remove this note. Please try again.');
        }
        const next = (images ?? []).filter((image) => image.id !== imageId);
        setImages(next);
        setConfirmingId(null);
        if (next.length > 0) {
          void persistOrder(next);
        }
      } catch {
        setDeleteError('Could not remove this note. Please try again.');
        setConfirmingId(null);
      } finally {
        setDeletingId(null);
      }
    },
    [bookId, deletingId, images, persistOrder]
  );

  const startCompile = useCallback(async () => {
    if (compile.kind === 'compiling' || compile.kind === 'starting') return;
    setCompile({ kind: 'starting' });
    abortRef.current?.abort();
    abortRef.current = new AbortController();
    try {
      const response = await fetch(`/api/books/${bookId}/export`, { method: 'POST' });
      const body = (await response.json()) as { jobId?: string; status?: string; message?: string };
      if (!response.ok || !body.jobId) {
        setCompile({
          kind: 'failed',
          message: body.message ?? 'Could not start the compile. Please try again.',
        });
        return;
      }
      setCompile({ kind: 'compiling', jobStatus: body.status ?? 'QUEUED' });
      const url = await waitForExport(
        body.jobId,
        abortRef.current.signal,
        (status) => setCompile({ kind: 'compiling', jobStatus: status })
      );
      setCompile({ kind: 'done', url });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setCompile({
        kind: 'failed',
        message:
          error instanceof Error
            ? error.message
            : 'Could not reach the server. Check your connection and retry.',
      });
    }
  }, [bookId, compile.kind]);

  const handleAddNotes = () => {
    window.dispatchEvent(new CustomEvent(CLOSE_DRAWERS_EVENT));
    window.dispatchEvent(new CustomEvent(OPEN_UPLOAD_NOTES_EVENT, { detail: { bookId } }));
  };

  const goHome = () => {
    window.dispatchEvent(new CustomEvent(CLOSE_DRAWERS_EVENT));
    router.push('/dashboard');
  };

  const compileBusy = compile.kind === 'starting' || compile.kind === 'compiling';
  const compileLabel =
    compile.kind === 'compiling'
      ? `Compiling — ${compile.jobStatus.toLowerCase()}…`
      : compile.kind === 'starting'
        ? 'Starting…'
        : 'Compile book';

  return (
    <div className="h-full flex flex-col">
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex flex-col gap-1.5">
          <button
            type="button"
            aria-label="Back to My Books"
            onClick={goHome}
            className="group self-start flex items-center gap-1.5 py-2 pr-3 pl-2 rounded-xl text-sm font-semibold text-[var(--color-roles-on-surface-variant)] hover:text-[var(--color-roles-primary)] hover:bg-[var(--color-roles-surface-container)] transition-colors"
          >
            <svg className="w-5 h-5 transition-transform group-hover:-translate-x-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5 3 12m0 0 7.5-7.5M3 12h18" />
            </svg>
            Back to My Books
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[var(--color-roles-on-surface)] truncate">
              {bookTitle}
            </h1>
            <p className="text-xs text-[var(--color-roles-on-surface-variant)]">
              {images ? `${images.length} page${images.length === 1 ? '' : 's'}` : 'Loading…'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleAddNotes}
            className="px-3.5 h-10 flex items-center gap-1.5 rounded-xl text-sm font-semibold text-[var(--color-roles-on-surface)] border border-[var(--color-roles-outline-variant)] hover:bg-[var(--color-roles-surface-container)] transition-colors"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
            </svg>
            Upload
          </button>
          <button
            type="button"
            onClick={() => void startCompile()}
            disabled={compileBusy || !images || images.length === 0}
            className="px-4 h-10 flex items-center gap-2 rounded-xl text-sm font-bold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {compileBusy && <Spinner className="w-4 h-4" />}
            {compileLabel}
          </button>
        </div>
      </div>

      {compile.kind === 'done' && (
        <div className="shrink-0 mt-4 rounded-2xl border border-[var(--color-roles-primary-fixed-dim)] bg-[var(--color-roles-primary-container)] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-[var(--color-roles-on-primary-container)]">
              Your book is compiled
            </p>
            <p className="text-xs text-[var(--color-roles-on-primary-container)]">
              The PDF link stays valid for an hour.
            </p>
          </div>
          <a
            href={compile.url}
            target="_blank"
            rel="noreferrer"
            className="px-4 h-10 flex items-center gap-2 rounded-xl text-sm font-bold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] hover:opacity-90 transition-opacity"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
            </svg>
            Download PDF
          </a>
        </div>
      )}

      {compile.kind === 'failed' && (
        <div role="alert" className="shrink-0 mt-4 rounded-2xl bg-[var(--color-roles-error-container)] border border-[var(--color-roles-error)] px-4 py-3">
          <p className="text-sm font-bold text-[var(--color-roles-on-error-container)]">
            {compile.message}
          </p>
          <button
            type="button"
            onClick={() => void startCompile()}
            className="mt-2 text-xs font-bold text-[var(--color-roles-on-error-container)] underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto mt-5">
        {error && (
          <div role="alert" className="rounded-2xl bg-[var(--color-roles-error-container)] px-4 py-3 text-sm font-semibold text-[var(--color-roles-on-error-container)] flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => {
                setLoading(true);
                void reloadImages();
              }}
              className="shrink-0 font-bold underline underline-offset-2"
            >
              Retry
            </button>
          </div>
        )}

        {loading && (
          <div className="py-16 flex flex-col items-center justify-center text-center">
            <Spinner className="w-6 h-6 text-[var(--color-roles-primary)]" />
            <p className="mt-3 text-sm font-semibold text-[var(--color-roles-on-surface)]">
              Loading your notes…
            </p>
          </div>
        )}

        {!loading && !error && images && images.length === 0 && (
          <div className="py-16 flex flex-col items-center justify-center text-center">
            <span className="w-12 h-12 rounded-2xl flex items-center justify-center bg-[var(--color-roles-surface-container)] text-[var(--color-roles-on-surface-variant)]">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
              </svg>
            </span>
            <p className="mt-3 text-sm font-bold text-[var(--color-roles-on-surface)]">
              No notes in this book yet
            </p>
            <p className="mt-1 text-xs text-[var(--color-roles-on-surface-variant)]">
              Upload photos of your handwritten notes to get started.
            </p>
            <button
              type="button"
              onClick={handleAddNotes}
              className="mt-4 px-5 h-11 flex items-center justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] hover:opacity-90 transition-opacity"
            >
              Upload notes
            </button>
          </div>
        )}

        {!loading && !error && images && images.length > 0 && (
          <div>
            <p className="text-xs font-semibold text-[var(--color-roles-on-surface-variant)] mb-3">
              Drag pages to rearrange, or use the arrows. {reorderSaving && 'Saving order…'}
            </p>
            {deleteError && (
              <div role="alert" className="mb-3 rounded-xl bg-[var(--color-roles-error-container)] px-4 py-3 text-sm font-semibold text-[var(--color-roles-on-error-container)]">
                {deleteError}
              </div>
            )}
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3" aria-label="Book pages">
              {images.map((image, index) => {
                const needsAttention = NEEDS_ATTENTION.has(image.status);
                return (
                  <li
                    key={image.id}
                    draggable={!reorderSaving}
                    onDragStart={() => setDraggingId(image.id)}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.currentTarget.classList.add('border-[var(--color-roles-primary)]');
                    }}
                    onDragLeave={(event) => {
                      event.currentTarget.classList.remove('border-[var(--color-roles-primary)]');
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      event.currentTarget.classList.remove('border-[var(--color-roles-primary)]');
                      handleDrop(image.id);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                    }}
                    className={`relative rounded-2xl border bg-[var(--color-roles-surface-container-low)] p-3 transition-colors ${
                      draggingId === image.id
                        ? 'opacity-50 border-[var(--color-roles-primary-fixed-dim)]'
                        : 'border-[var(--color-roles-outline-variant)]'
                    }`}
                  >
                    <span className="absolute top-2 left-2 z-10 flex items-center justify-center w-6 h-6 rounded-full bg-[var(--color-roles-primary)] text-[var(--color-roles-on-primary)] text-xs font-bold">
                      {index + 1}
                    </span>

                    {confirmingId === image.id ? (
                      <div className="absolute inset-x-0 bottom-0 z-20 rounded-b-2xl bg-[var(--color-roles-error-container)] px-2 py-2 flex items-center justify-between gap-1">
                        <span className="text-[10px] font-bold text-[var(--color-roles-on-error-container)]">
                          Delete page {index + 1}?
                        </span>
                        <span className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={deletingId !== null}
                            onClick={() => void removeImage(image.id)}
                            className="px-2 h-7 rounded-lg text-[10px] font-bold text-[var(--color-roles-on-error)] bg-[var(--color-roles-error)] hover:opacity-90 transition-opacity disabled:opacity-50"
                          >
                            {deletingId === image.id ? 'Deleting…' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmingId(null)}
                            className="px-2 h-7 rounded-lg text-[10px] font-bold text-[var(--color-roles-on-error-container)] hover:opacity-80 transition-opacity"
                          >
                            Cancel
                          </button>
                        </span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Delete page ${index + 1}`}
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmingId((prev) => (prev === image.id ? null : image.id));
                        }}
                        className="absolute top-2 right-2 z-10 p-1.5 rounded-lg bg-[var(--color-roles-surface)] text-[var(--color-roles-on-surface-variant)] hover:text-[var(--color-roles-error)] hover:bg-[var(--color-roles-error-container)] transition-colors"
                      >
                        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                        </svg>
                      </button>
                    )}

                    {image.url ? (
                      <a href={image.url} target="_blank" rel="noreferrer" aria-label={`Open page ${index + 1}`} className="block">
                        <img
                          src={image.url}
                          alt={`Page ${index + 1}`}
                          loading="lazy"
                          draggable={false}
                          className="w-full aspect-[3/4] object-cover rounded-xl bg-[var(--color-roles-surface-container)]"
                        />
                      </a>
                    ) : (
                      <span className="w-full aspect-[3/4] rounded-xl flex items-center justify-center bg-[var(--color-roles-surface-container)] text-[var(--color-roles-on-surface-variant)] text-[10px] font-bold">
                        {image.format.toUpperCase()}
                      </span>
                    )}

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          needsAttention
                            ? 'bg-[var(--color-roles-error-container)] text-[var(--color-roles-on-error-container)]'
                            : 'bg-[var(--color-roles-primary-container)] text-[var(--color-roles-on-primary-container)]'
                        }`}
                      >
                        {STATUS_LABELS[image.status] ?? image.status}
                      </span>
                      <span className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Move page ${index + 1} up`}
                          disabled={index === 0 || reorderSaving}
                          onClick={() => moveImage(index, index - 1)}
                          className="p-1.5 rounded-lg text-[var(--color-roles-on-surface-variant)] hover:bg-[var(--color-roles-surface-container)] hover:text-[var(--color-roles-primary)] transition-colors disabled:opacity-40"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 15.75 7.5-7.5 7.5 7.5" />
                          </svg>
                        </button>
                        <button
                          type="button"
                          aria-label={`Move page ${index + 1} down`}
                          disabled={index === images.length - 1 || reorderSaving}
                          onClick={() => moveImage(index, index + 1)}
                          className="p-1.5 rounded-lg text-[var(--color-roles-on-surface-variant)] hover:bg-[var(--color-roles-surface-container)] hover:text-[var(--color-roles-primary)] transition-colors disabled:opacity-40"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
                          </svg>
                        </button>
                      </span>
                    </div>

                    {needsAttention && (
                      <p className="mt-2 text-[11px] font-semibold text-[var(--color-roles-error)]">
                        {image.status === 'QUALITY_FAILED'
                          ? 'Failed quality check — re-upload with better lighting.'
                          : 'Failed to process — re-upload this page.'}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
