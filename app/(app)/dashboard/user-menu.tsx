'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { logout } from '@/src/actions/auth';
import { OPEN_BILLING_EVENT } from './billing-modal';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function UserMenu({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const onMouseDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;

      const items = Array.from(
        menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
      );
      if (items.length === 0) return;
      event.preventDefault();

      const currentIndex = items.indexOf(document.activeElement as HTMLElement);
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const nextIndex =
        currentIndex === -1
          ? delta === 1
            ? 0
            : items.length - 1
          : (currentIndex + delta + items.length) % items.length;
      items[nextIndex].focus();
    };

    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const itemClass = 'flex w-full items-center px-4 py-2.5 text-sm transition-colors';

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${name}'s account menu`}
        title={name}
        className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--color-roles-surface-container)] text-[var(--color-roles-on-primary-container)] text-sm font-semibold select-none cursor-pointer"
      >
        {getInitials(name)}
      </button>

      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Account menu"
          className="absolute right-0 top-full mt-2 w-56 rounded-2xl border border-[var(--color-roles-outline-variant)] bg-[var(--color-roles-surface-container)] shadow-[var(--effect-soft-shadow)] overflow-hidden py-1 z-30"
        >
          <div className="px-4 py-[calc(var(--spacing-collection-medium-spacing)*1.75)] bg-[var(--color-roles-primary-container)] border-b border-[var(--color-roles-outline-variant)]">
            <p className="text-sm font-semibold text-[var(--color-roles-on-primary-container)] truncate">
              {name}
            </p>
          </div>
          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`${itemClass} text-[var(--color-roles-on-surface)] hover:bg-[var(--color-roles-primary-container)] hover:text-[var(--color-roles-on-primary-container)]`}
          >
            My Profile
          </Link>
          <hr className="border-[var(--color-roles-primary-container)]" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new CustomEvent(OPEN_BILLING_EVENT));
            }}
            className={`${itemClass} text-left text-[var(--color-roles-on-surface)] hover:bg-[var(--color-roles-primary-container)] hover:text-[var(--color-roles-on-primary-container)] cursor-pointer`}
          >
            Billing
          </button>
          <hr className="border-[var(--color-roles-primary-container)]" />
          <Link
            href="/settings"
            role="menuitem"
            onClick={() => setOpen(false)}
            className={`${itemClass} text-[var(--color-roles-on-surface)] hover:bg-[var(--color-roles-primary-container)] hover:text-[var(--color-roles-on-primary-container)]`}
          >
            Settings
          </Link>
          <hr className="border-[var(--color-roles-primary-container)]" />
          <form action={logout}>
            <button
              type="submit"
              role="menuitem"
              className={`${itemClass} text-[var(--color-roles-error)] hover:bg-[var(--color-roles-error-container)]`}
            >
              Sign Out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
