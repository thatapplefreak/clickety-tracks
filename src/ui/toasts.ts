// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el, isTypingTarget } from '../editor/dom';

export type ToastKind = 'info' | 'error' | 'warn';

/** True when Escape belongs to a dialog: an open modal, or the welcome card with focus. */
function inDialog(target: EventTarget | null): boolean {
  if (document.querySelector('dialog[open]')) return true;
  return target instanceof Element && target.closest('[role="dialog"]') !== null;
}

export class ToastHost {
  constructor(private readonly root: HTMLElement) {
    // Showing a toast leaves focus in place, so Escape removes the newest one from wherever focus is. The
    // event is left alone: Escape still stops placing a piece.
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.repeat || event.defaultPrevented) return;
      if (isTypingTarget(event.target) || inDialog(event.target)) return;
      this.root.lastElementChild?.remove();
    });
  }

  show(
    message: string,
    kind: ToastKind = 'info',
    ms = kind === 'error' ? 8000 : 4200,
  ): void {
    const toast = el('div', {
      class: `toast toast-${kind}`,
      role: kind === 'error' ? 'alert' : 'status',
    });
    toast.textContent = message;
    toast.append(el('button', { type: 'button', 'aria-label': 'Dismiss notification' }));
    this.root.append(toast);
    const timer = window.setTimeout(() => toast.remove(), ms);
    toast.addEventListener('click', () => {
      window.clearTimeout(timer);
      toast.remove();
    });
  }
}
