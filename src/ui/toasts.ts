import { el } from '../editor/dom';

export type ToastKind = 'info' | 'error' | 'warn';

export class ToastHost {
  constructor(private readonly root: HTMLElement) {}

  show(message: string, kind: ToastKind = 'info', ms = 4200): void {
    const toast = el('div', {
      class: `toast toast-${kind}`,
      role: kind === 'error' ? 'alert' : 'status',
    });
    toast.textContent = message;
    this.root.append(toast);
    window.setTimeout(() => toast.remove(), ms);
  }
}
