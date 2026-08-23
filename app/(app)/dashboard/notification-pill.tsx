'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const DISMISS_AFTER_MS = 5_000;
const EDGE_PADDING = 8;

// A floating, draggable status pill (payment received, welcome to PRO, etc.).
// The user can move it with the grip on the left, close it with the X, and it
// auto-dismisses.
export default function NotificationPill({
  message,
  position = 'bottom',
}: {
  message: string;
  position?: 'top' | 'bottom';
}) {
  const [visible, setVisible] = useState(true);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const pillRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ offsetX: number; offsetY: number } | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setVisible(false), DISMISS_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const rect = pillRef.current?.getBoundingClientRect();
    if (!rect) return;
    dragRef.current = { offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!dragRef.current || !pillRef.current) return;
    const width = pillRef.current.offsetWidth;
    const height = pillRef.current.offsetHeight;
    const x = event.clientX - dragRef.current.offsetX;
    const y = event.clientY - dragRef.current.offsetY;
    setPos({
      x: Math.min(Math.max(EDGE_PADDING, x), window.innerWidth - width - EDGE_PADDING),
      y: Math.min(Math.max(EDGE_PADDING, y), window.innerHeight - height - EDGE_PADDING),
    });
  };

  const handlePointerEnd = useCallback((event: React.PointerEvent<HTMLButtonElement>) => {
    dragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  }, []);

  if (!visible) return null;

  return (
    <div
      ref={pillRef}
      role="status"
      aria-live="polite"
      className={`fixed z-[60] flex items-center gap-2.5 rounded-full border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface-container)] py-2.5 pl-2 pr-2 shadow-[var(--effect-soft-shadow)] ${
        pos
          ? ''
          : position === 'top'
            ? 'top-6 left-1/2 -translate-x-1/2'
            : 'bottom-6 left-1/2 -translate-x-1/2'
      }`}
      style={pos ? { left: pos.x, top: pos.y } : undefined}
    >
      <button
        type="button"
        aria-label="Move notification"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        className="cursor-grab active:cursor-grabbing touch-none p-1.5 rounded-full text-[var(--color-roles-on-surface)] hover:bg-[var(--color-roles-on-surface)]/10 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 15 12 18.75 15.75 15m-7.5-6L12 5.25 15.75 9" />
        </svg>
      </button>
      <p className="text-sm font-semibold text-[var(--color-roles-on-surface)]">
        {message}
      </p>
      <button
        type="button"
        aria-label="Close notification"
        onClick={() => setVisible(false)}
        className="p-1.5 rounded-full text-[var(--color-roles-on-surface)] hover:bg-[var(--color-roles-on-surface)]/10 transition-colors"
      >
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}
