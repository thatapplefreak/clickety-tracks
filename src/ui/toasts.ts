// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el } from '../editor/dom';

export type ToastKind = 'info' | 'error' | 'warn';

export class ToastHost {
  constructor(private readonly root: HTMLElement) {}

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
    this.root.append(toast);
    const timer = window.setTimeout(() => toast.remove(), ms);
    toast.addEventListener('click', () => {
      window.clearTimeout(timer);
      toast.remove();
    });
  }
}
