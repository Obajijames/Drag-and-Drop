'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { OPEN_UPLOAD_NOTES_EVENT, CLOSE_DRAWERS_EVENT } from './drawer-events';

type BookOption = { id: string; title: string };

type UploadNotesDrawerProps = {
  books: BookOption[];
  imagesThisMonth: number;
  bookImageCounts: Record<string, number>;
  limits: { imagesPerMonth: number; perBookCap: number };
  batchCeiling: number;
  maxFileSizeBytes: number;
};

type ClientFormat = 'JPEG' | 'PNG' | 'HEIC' | null;

type PendingStatus =
  | { kind: 'queued' }
  | { kind: 'uploading'; progress: number }
  | { kind: 'done'; sourceImageId: string }
  | { kind: 'failed'; message: string };

type PendingFile = {
  id: string;
  uploadId: string;
  file: File;
  name: string;
  size: number;
  previewUrl: string | null;
  clientFormat: Exclude<ClientFormat, null>;
  status: PendingStatus;
};

type RejectedFile = { id: string; name: string; reason: string };

type UploadResponse = {
  status: number;
  body: {
    message?: string;
    results?: { uploadId?: string; ok?: boolean; sourceImageId?: string; message?: string }[];
  } | null;
};

function sniffFormat(bytes: Uint8Array): ClientFormat {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'JPEG';
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (pngSignature.every((byte, i) => bytes[i] === byte)) return 'PNG';
  const ascii = (offset: number, length: number) =>
    String.fromCharCode(...bytes.slice(offset, offset + length));
  if (ascii(4, 4) === 'ftyp') {
    const brand = ascii(8, 4).toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) {
      return 'HEIC';
    }
  }
  return null;
}

async function sniffFile(file: File): Promise<ClientFormat> {
  try {
    const bytes = await file.slice(0, 16).arrayBuffer();
    return sniffFormat(new Uint8Array(bytes));
  } catch {
    return null;
  }
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Per-image XHR so progress is truthful per image (R6). A failed image is
// isolated; the rest of the batch continues (uploads-and-storage.md rule 8).
function uploadFile(
  bookId: string,
  uploadId: string,
  file: File,
  onProgress: (percent: number) => void,
  activeXhrs: Set<XMLHttpRequest>
): Promise<UploadResponse> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    activeXhrs.add(xhr);
    xhr.open('POST', '/api/upload');
    const formData = new FormData();
    formData.append('bookId', bookId);
    formData.append('uploadIds', uploadId);
    formData.append('files', file);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      let body: UploadResponse['body'] = null;
      try {
        body = JSON.parse(xhr.responseText) as UploadResponse['body'];
      } catch {
        body = null;
      }
      activeXhrs.delete(xhr);
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => {
      activeXhrs.delete(xhr);
      resolve({ status: 0, body: null });
    };
    xhr.onabort = () => {
      activeXhrs.delete(xhr);
      resolve({ status: 0, body: null });
    };
    xhr.send(formData);
  });
}

export function UploadNotesButton({
  className,
  'aria-label': ariaLabel,
  bookId,
  disabled = false,
  children,
}: {
  className?: string;
  'aria-label'?: string;
  bookId?: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      disabled={disabled}
      className={className}
      onClick={() => {
        if (!disabled && bookId) {
          // Kill any drawer already open before this click takes over.
          window.dispatchEvent(new CustomEvent(CLOSE_DRAWERS_EVENT));
          window.dispatchEvent(
            new CustomEvent(OPEN_UPLOAD_NOTES_EVENT, { detail: { bookId } })
          );
        }
      }}
    >
      {children}
    </button>
  );
}

function UploadIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5m-13.5-9L12 3m0 0 4.5 4.5M12 3v13.5" />
    </svg>
  );
}

function Spinner({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg className={`${className} animate-spin`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v4a4 4 0 0 0-4 4H4z" />
    </svg>
  );
}

export default function UploadNotesDrawer({
  books,
  imagesThisMonth,
  bookImageCounts,
  limits,
  batchCeiling,
  maxFileSizeBytes,
}: UploadNotesDrawerProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<'pick' | 'upload'>('pick');
  // Target book is fixed by whichever Upload button opened the drawer. The user
  // never picks a book here.
  const [bookId, setBookId] = useState<string | null>(null);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [rejected, setRejected] = useState<RejectedFile[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [blockedMessage, setBlockedMessage] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<PendingFile[]>([]);
  const activeXhrsRef = useRef<Set<XMLHttpRequest>>(new Set());
  const uploadGenerationRef = useRef(0);

  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  // Aborts every in-flight upload so a killed session never keeps posting
  // images to a book the user has navigated away from.
  const abortActiveUploads = useCallback(() => {
    activeXhrsRef.current.forEach((xhr) => xhr.abort());
    activeXhrsRef.current.clear();
  }, []);

  const targetBook = bookId
    ? books.find((book) => book.id === bookId) ?? null
    : null;

  const remainingThisMonth = Math.max(0, limits.imagesPerMonth - imagesThisMonth);
  const remainingInBook = targetBook
    ? Math.max(0, limits.perBookCap - (bookImageCounts[targetBook.id] ?? 0))
    : 0;
  const remainingForBatch = Math.min(remainingThisMonth, remainingInBook);
  const overMonthly = files.length > remainingThisMonth;
  const overBookCap = files.length > remainingInBook;
  const overBatchCeiling = files.length > batchCeiling;
  const blockedByCount = overMonthly || overBookCap || overBatchCeiling;

  const doneCount = files.filter((f) => f.status.kind === 'done').length;
  const failedCount = files.filter((f) => f.status.kind === 'failed').length;
  const processedCount = doneCount + failedCount;
  const overallPercent = files.length === 0 ? 0 : Math.round((processedCount / files.length) * 100);
  const activeUpload = files.find((f) => f.status.kind === 'uploading');
  const uploadingPercent =
    activeUpload?.status.kind === 'uploading' ? activeUpload.status.progress : 0;

  const allDone = files.length > 0 && processedCount === files.length && failedCount === 0;
  const idleWithFailures = files.length > 0 && !isUploading && failedCount > 0;

  const resetSelection = useCallback(() => {
    setStep('pick');
    setFiles([]);
    setRejected([]);
    setBlockedMessage(null);
    setDragging(false);
    setIsUploading(false);
  }, []);

  // Tears down the current session: cancels uploads, wipes state, closes.
  const killSession = useCallback(() => {
    uploadGenerationRef.current += 1;
    abortActiveUploads();
    resetSelection();
    setOpen(false);
  }, [abortActiveUploads, resetSelection]);

  useEffect(() => {
    const onOpen = (event: Event) => {
      const detail = (event as CustomEvent<{ bookId?: string }>).detail;
      if (!detail?.bookId) return;
      // A new Upload Notes click wins over any open session: kill in-flight
      // uploads for the previous book, wipe its state, then reopen retargeted.
      uploadGenerationRef.current += 1;
      abortActiveUploads();
      resetSelection();
      setBookId(detail.bookId);
      setOpen(true);
    };
    window.addEventListener(OPEN_UPLOAD_NOTES_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_UPLOAD_NOTES_EVENT, onOpen);
  }, [abortActiveUploads, resetSelection]);

  // Only one drawer on screen at a time: a close-drawers event (fired by any
  // drawer-opening click or view navigation) kills this session so the latest
  // drawer never renders behind one already open.
  useEffect(() => {
    const onClose = () => killSession();
    window.addEventListener(CLOSE_DRAWERS_EVENT, onClose);
    return () => window.removeEventListener(CLOSE_DRAWERS_EVENT, onClose);
  }, [killSession]);

  useEffect(() => {
    if (!open) return;
    dialogRef.current?.focus();
  }, [open, step]);

  // Object URLs must be released; HEIC files have no preview and never get one.
  useEffect(() => {
    const activeXhrs = activeXhrsRef.current;
    return () => {
      activeXhrs.forEach((xhr) => xhr.abort());
      activeXhrs.clear();
      filesRef.current.forEach((file) => {
        if (file.previewUrl) URL.revokeObjectURL(file.previewUrl);
      });
    };
  }, []);

  const addFiles = async (list: FileList | File[]) => {
    const incoming = Array.from(list);
    const accepted: PendingFile[] = [];
    const bad: RejectedFile[] = [];
    for (const file of incoming) {
      const format = await sniffFile(file);
      if (!format) {
        bad.push({
          id: crypto.randomUUID(),
          name: file.name,
          reason: 'Only JPEG, PNG, and HEIC images are supported.',
        });
        continue;
      }
      if (file.size > maxFileSizeBytes) {
        bad.push({
          id: crypto.randomUUID(),
          name: file.name,
          reason: `Over the ${formatFileSize(maxFileSizeBytes)} limit. Compress it and try again.`,
        });
        continue;
      }
      if (filesRef.current.some((f) => f.name === file.name && f.file.size === file.size)) {
        continue;
      }
      const previewUrl = format === 'HEIC' ? null : URL.createObjectURL(file);
      accepted.push({
        id: crypto.randomUUID(),
        uploadId: crypto.randomUUID(),
        file,
        name: file.name,
        size: file.size,
        previewUrl,
        clientFormat: format,
        status: { kind: 'queued' },
      });
    }
    setFiles((prev) => [...prev, ...accepted]);
    setRejected((prev) => [...prev, ...bad]);
    if (inputRef.current) inputRef.current.value = '';
  };

  const removeFile = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const updateFileStatus = (id: string, status: PendingStatus) => {
    setFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, status } : f))
    );
  };

  const startUpload = useCallback(
    async (targetIds: string[]) => {
      if (!bookId) return;
      const generation = uploadGenerationRef.current;
      setIsUploading(true);
      setBlockedMessage(null);
      for (const id of targetIds) {
        // The session was killed (new book clicked, drawer closed): stop
        // before touching state or posting anything further.
        if (uploadGenerationRef.current !== generation) return;
        const entry = filesRef.current.find((f) => f.id === id);
        if (!entry) continue;
        updateFileStatus(id, { kind: 'uploading', progress: 0 });
        const response = await uploadFile(
          bookId,
          entry.uploadId,
          entry.file,
          (percent) => updateFileStatus(id, { kind: 'uploading', progress: percent }),
          activeXhrsRef.current
        );
        if (uploadGenerationRef.current !== generation) return;
        if (response.status === 0) {
          updateFileStatus(id, {
            kind: 'failed',
            message: 'Could not reach the server. Check your connection and retry.',
          });
          continue;
        }
        if (response.status === 403) {
          // Blocked responses render verbatim (R31): what happened, way forward.
          const message = response.body?.message ?? 'This upload is not allowed on your current plan.';
          setBlockedMessage(message);
          updateFileStatus(id, { kind: 'failed', message });
          continue;
        }
        const result = response.body?.results?.[0];
        if (response.status === 200 && result?.ok && result.sourceImageId) {
          updateFileStatus(id, { kind: 'done', sourceImageId: result.sourceImageId });
        } else {
          updateFileStatus(id, {
            kind: 'failed',
            message:
              result?.message ??
              response.body?.message ??
              'Your image could not be uploaded. Please try again.',
          });
        }
      }
      if (uploadGenerationRef.current !== generation) return;
      setIsUploading(false);
      router.refresh();
    },
    [bookId, router]
  );

  const handleContinue = () => {
    if (!targetBook || files.length === 0 || blockedByCount || isUploading) return;
    setStep('upload');
    void startUpload(filesRef.current.filter((f) => f.status.kind === 'queued').map((f) => f.id));
  };

  const handleRetry = (id: string) => {
    if (isUploading) return;
    updateFileStatus(id, { kind: 'queued' });
    void startUpload([id]);
  };

  const handleClose = () => {
    uploadGenerationRef.current += 1;
    abortActiveUploads();
    setOpen(false);
    resetSelection();
  };

  const handleViewNotes = () => {
    if (!bookId) return;
    killSession();
    window.dispatchEvent(new CustomEvent('notestobook:close-drawers'));
    window.dispatchEvent(new CustomEvent('notestobook:open-book', { detail: { bookId } }));
  };

  return (
    <>
      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="upload-notes-title"
          tabIndex={-1}
          className="drawer-panel fixed inset-y-0 right-0 z-50 w-full sm:w-96 flex flex-col bg-[var(--color-roles-surface)] border-l border-[var(--color-roles-outline-variant)] shadow-[var(--effect-hard-shadow)] focus:outline-none"
        >
          <div className="shrink-0 flex items-start justify-between gap-4 px-6 pt-6 pb-4">
            <div>
              <h2 id="upload-notes-title" className="text-lg font-bold text-[var(--color-roles-on-surface)]">
                Upload notes
              </h2>
              <p className="mt-1 text-sm text-[var(--color-roles-on-surface-variant)]">
                {step === 'pick'
                  ? 'Add photos of your handwritten notes. AI will transcribe and organize them.'
                  : isUploading
                    ? 'Uploading your notes — this usually takes a few seconds.'
                    : 'Your notes are being prepared for transcription.'}
              </p>
            </div>
            <button
              type="button"
              aria-label="Close"
              disabled={isUploading}
              onClick={handleClose}
              className="p-1.5 rounded-full text-[var(--color-roles-on-surface-variant)] hover:bg-[var(--color-roles-surface-container)] transition-colors disabled:opacity-50"
            >
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6">
            {blockedMessage && (
              <div role="alert" className="flex items-start gap-2 rounded-xl bg-[var(--color-roles-error-container)] px-4 py-3 text-sm font-semibold text-[var(--color-roles-on-error-container)]">
                <svg className="w-5 h-5 shrink-0" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                </svg>
                {blockedMessage}
              </div>
            )}

            {step === 'pick' && (
              <div>
                {targetBook && (
                  <div className="rounded-2xl border border-[var(--color-roles-primary-fixed-dim)] bg-[var(--color-roles-primary-container)] p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-roles-on-primary-container)]">
                      Uploading to
                    </p>
                    <p className="mt-1 truncate text-sm font-bold text-[var(--color-roles-on-primary-container)]">
                      {targetBook.title}
                    </p>
                    <p className="mt-1 text-xs text-[var(--color-roles-on-primary-container)]">
                      {(bookImageCounts[targetBook.id] ?? 0)} of {limits.perBookCap} images used · {imagesThisMonth} of {limits.imagesPerMonth} this month
                    </p>
                  </div>
                )}

                <div className="mt-6">
                  <p className="text-sm font-semibold text-[var(--color-roles-on-surface)]">
                    Add photos
                  </p>
                  <label
                    htmlFor="upload-notes-input"
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragging(true);
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragging(false);
                      if (e.dataTransfer.files.length > 0) void addFiles(e.dataTransfer.files);
                    }}
                    className={`mt-3 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-[var(--color-roles-primary)] ${
                      dragging
                        ? 'border-[var(--color-roles-primary)] bg-[var(--color-roles-primary-container)]'
                        : 'border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface-container-low)]'
                    }`}
                  >
                    <UploadIcon className="w-8 h-8 text-[var(--color-roles-primary)]" />
                    <p className="mt-3 text-sm font-semibold text-[var(--color-roles-on-surface)]">
                      Tap to choose or drag photos here
                    </p>
                    <p className="mt-1 text-xs text-[var(--color-roles-on-surface-variant)]">
                      JPEG, PNG, or HEIC · up to {formatFileSize(maxFileSizeBytes)} each · max {batchCeiling} per batch
                    </p>
                    <input
                      ref={inputRef}
                      id="upload-notes-input"
                      type="file"
                      accept=".jpg,.jpeg,.png,.heic,image/jpeg,image/png,image/heic"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        if (e.target.files && e.target.files.length > 0) {
                          void addFiles(e.target.files);
                        }
                      }}
                    />
                  </label>
                </div>

                {rejected.length > 0 && (
                  <ul className="mt-4 space-y-2" aria-label="Rejected files">
                    {rejected.map((item) => (
                      <li key={item.id} className="flex items-start gap-2 text-sm text-[var(--color-roles-error)]">
                        <svg className="w-4 h-4 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126ZM12 15.75h.007v.008H12v-.008Z" />
                        </svg>
                        <span>
                          <span className="font-semibold">{item.name}</span> — {item.reason}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                {files.length > 0 && (
                  <div className="mt-4">
                    <p className="text-sm font-semibold text-[var(--color-roles-on-surface)]">
                      {files.length} {files.length === 1 ? 'photo' : 'photos'} ready
                    </p>
                    {blockedByCount && (
                      <p role="alert" className="mt-2 text-sm font-semibold text-[var(--color-roles-error)]">
                        {overBatchCeiling
                          ? `A batch can have at most ${batchCeiling} images.`
                          : `You have ${remainingThisMonth} image${remainingThisMonth === 1 ? '' : 's'} left this month and ${remainingInBook} left in this book. Add at most ${remainingForBatch} more.`}
                      </p>
                    )}
                    <ul className="mt-3 space-y-2" aria-label="Selected photos">
                      {files.map((file) => (
                        <li key={file.id} className="flex items-center gap-3 rounded-xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface-container-low)] p-3">
                          {file.previewUrl ? (
                            <img src={file.previewUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-[var(--color-roles-surface-container)]" />
                          ) : (
                            <span className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center bg-[var(--color-roles-primary-container)] text-[var(--color-roles-on-primary-container)] text-[10px] font-bold">
                              HEIC
                            </span>
                          )}
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-semibold text-[var(--color-roles-on-surface)] truncate">{file.name}</span>
                            <span className="block text-xs text-[var(--color-roles-on-surface-variant)]">{formatFileSize(file.size)}</span>
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${file.name}`}
                            onClick={() => removeFile(file.id)}
                            className="p-1.5 rounded-full text-[var(--color-roles-on-surface-variant)] hover:bg-[var(--color-roles-surface-container)] hover:text-[var(--color-roles-error)] transition-colors"
                          >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="mt-6 flex justify-end gap-3">
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-5 h-11 flex items-center justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-surface)] border border-[var(--color-roles-outline-variant)] hover:bg-[var(--color-roles-surface-container)] transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!targetBook || files.length === 0 || blockedByCount || isUploading}
                    onClick={handleContinue}
                    className="px-5 h-11 flex items-center justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {files.length === 0
                      ? 'Upload photos'
                      : `Upload ${files.length} ${files.length === 1 ? 'photo' : 'photos'}`}
                  </button>
                </div>
              </div>
            )}

            {step === 'upload' && (
              <div>
                {allDone ? (
                  <div className="rounded-2xl border border-[var(--color-roles-primary-fixed-dim)] bg-[var(--color-roles-primary-container)] p-4">
                    <div className="flex items-center gap-3">
                      <span className="flex items-center justify-center w-9 h-9 rounded-full bg-[var(--color-roles-primary)] text-[var(--color-roles-on-primary)] shrink-0">
                        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                      </span>
                      <div>
                        <p className="text-sm font-bold text-[var(--color-roles-on-primary-container)]">
                          All {files.length} {files.length === 1 ? 'photo' : 'photos'} uploaded
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--color-roles-on-primary-container)]">
                          Added to “{targetBook?.title}”.
                        </p>
                      </div>
                    </div>
                    <div className="mt-4 border-t border-[var(--color-roles-primary-fixed-dim)] pt-3">
                      <p className="text-xs font-bold uppercase tracking-wide text-[var(--color-roles-on-primary-container)]">
                        What happens next
                      </p>
                      <ul className="mt-2 space-y-1.5 text-xs text-[var(--color-roles-on-primary-container)]">
                        <li>· AI is transcribing your notes and grouping them into chapters.</li>
                        <li>· Open the book to review the notes and fix anything AI flagged.</li>
                        <li>· Export a study-ready PDF when you are done.</li>
                      </ul>
                    </div>
                  </div>
                ) : idleWithFailures ? (
                  <div className="rounded-2xl bg-[var(--color-roles-error-container)] px-4 py-3 text-sm font-semibold text-[var(--color-roles-on-error-container)]">
                    {doneCount} of {files.length} uploaded. {failedCount} {failedCount === 1 ? 'image needs' : 'images need'} attention — fix them below or retry.
                  </div>
                ) : (
                  <div className="rounded-2xl bg-[var(--color-roles-surface-container-low)] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-[var(--color-roles-on-surface)] flex items-center gap-2">
                        <Spinner className="w-4 h-4 text-[var(--color-roles-primary)]" />
                        Uploading {doneCount + failedCount + 1} of {files.length}
                      </p>
                      <span className="text-xs font-semibold text-[var(--color-roles-on-surface-variant)]">{overallPercent}%</span>
                    </div>
                    <div className="mt-2 h-2 rounded-full bg-[var(--color-roles-surface-container)] overflow-hidden" role="progressbar" aria-valuenow={overallPercent} aria-valuemin={0} aria-valuemax={100} aria-label="Batch upload progress">
                      <div className="h-full rounded-full bg-[var(--color-roles-primary)] transition-all duration-300" style={{ width: `${overallPercent}%` }} />
                    </div>
                    <p className="mt-2 text-xs text-[var(--color-roles-on-surface-variant)]">
                      Keep this drawer open — the upload finishes on its own.
                    </p>
                  </div>
                )}

                <ul className="mt-4 space-y-2" aria-label="Upload status">
                  {files.map((file) => (
                    <li key={file.id} className="rounded-xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface-container-low)] p-3">
                      <div className="flex items-center gap-3">
                        {file.previewUrl ? (
                          <img src={file.previewUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-[var(--color-roles-surface-container)]" />
                        ) : (
                          <span className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center bg-[var(--color-roles-primary-container)] text-[var(--color-roles-on-primary-container)] text-[10px] font-bold">
                            HEIC
                          </span>
                        )}
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-semibold text-[var(--color-roles-on-surface)] truncate">{file.name}</span>
                          <span className="block text-xs text-[var(--color-roles-on-surface-variant)]">{formatFileSize(file.size)}</span>
                        </span>
                        {file.status.kind === 'queued' && (
                          <span className="shrink-0 flex items-center gap-1.5 rounded-full bg-[var(--color-roles-surface-container)] px-2.5 py-1 text-xs font-semibold text-[var(--color-roles-on-surface-variant)]">
                            <Spinner className="w-3 h-3" />
                            Queued
                          </span>
                        )}
                        {file.status.kind === 'uploading' && (
                          <span className="shrink-0 flex items-center gap-1.5 rounded-full bg-[var(--color-roles-primary-container)] px-2.5 py-1 text-xs font-semibold text-[var(--color-roles-on-primary-container)]">
                            <Spinner className="w-3 h-3" />
                            {file.status.progress}%
                          </span>
                        )}
                        {file.status.kind === 'done' && (
                          <span className="shrink-0 rounded-full bg-[var(--color-roles-primary-container)] px-2.5 py-1 text-xs font-semibold text-[var(--color-roles-on-primary-container)]">
                            Uploaded
                          </span>
                        )}
                        {file.status.kind === 'failed' && (
                          <button
                            type="button"
                            onClick={() => handleRetry(file.id)}
                            disabled={isUploading}
                            className="shrink-0 rounded-full bg-[var(--color-roles-error-container)] px-2.5 py-1 text-xs font-semibold text-[var(--color-roles-on-error-container)] hover:opacity-90 transition-opacity disabled:opacity-50"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                      {file.status.kind === 'uploading' && (
                        <div className="mt-2 h-1.5 rounded-full bg-[var(--color-roles-surface-container)] overflow-hidden">
                          <div className="h-full rounded-full bg-[var(--color-roles-primary)] transition-all duration-300" style={{ width: `${file.status.progress}%` }} />
                        </div>
                      )}
                      {file.status.kind === 'failed' && (
                        <p className="mt-2 text-xs font-semibold text-[var(--color-roles-error)]">{file.status.message}</p>
                      )}
                    </li>
                  ))}
                </ul>

                <div className="mt-6 flex justify-end gap-3">
                  {isUploading ? (
                    <button
                      type="button"
                      disabled
                      className="px-5 h-11 flex items-center gap-2 justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] opacity-60 cursor-not-allowed"
                    >
                      <Spinner className="w-4 h-4" />
                      Uploading {uploadingPercent}%
                    </button>
                  ) : allDone ? (
                    <>
                      <button
                        type="button"
                        onClick={handleClose}
                        className="px-5 h-11 flex items-center justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-surface)] border border-[var(--color-roles-outline-variant)] hover:bg-[var(--color-roles-surface-container)] transition-colors"
                      >
                        Done
                      </button>
                      <button
                        type="button"
                        onClick={handleViewNotes}
                        className="px-5 h-11 flex items-center justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] hover:opacity-90 transition-opacity"
                      >
                        View notes
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleClose}
                        className="px-5 h-11 flex items-center justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-surface)] border border-[var(--color-roles-outline-variant)] hover:bg-[var(--color-roles-surface-container)] transition-colors"
                      >
                        Done
                      </button>
                      {failedCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            void startUpload(
                              filesRef.current.filter((f) => f.status.kind === 'failed').map((f) => f.id)
                            )
                          }
                          className="px-5 h-11 flex items-center justify-center rounded-xl text-sm font-bold text-[var(--color-roles-on-primary)] bg-[var(--color-roles-primary)] hover:opacity-90 transition-opacity"
                        >
                          Retry {failedCount}
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
