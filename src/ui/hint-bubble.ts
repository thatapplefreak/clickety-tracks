// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el } from '../editor/dom';
import './hint-bubble.css';

/**
 * Kept apart from the other UI settings, so that older saved settings load unchanged
 * and dismissing the hint never rewrites them.
 */
export const HINT_DISMISSED_KEY = 'train-table.hint-dismissed';

export function loadHintDismissed(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    return (storage ?? globalThis.localStorage).getItem(HINT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveHintDismissed(
  dismissed: boolean,
  storage?: Pick<Storage, 'setItem' | 'removeItem'>,
): void {
  try {
    const store = storage ?? globalThis.localStorage;
    if (dismissed) store.setItem(HINT_DISMISSED_KEY, '1');
    else store.removeItem(HINT_DISMISSED_KEY);
  } catch {
    // Storage is blocked or full: the hint stays hidden for this session only.
  }
}

/**
 * The navigation hint over the table. It goes away for good once the user pans or
 * zooms, or closes it. Turning hints on again in the settings brings it back.
 */
export class HintBubble {
  readonly close: HTMLButtonElement;
  private dismissedNow: boolean;

  constructor(
    private readonly changed: () => void,
    private readonly storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  ) {
    this.dismissedNow = loadHintDismissed(storage);
    this.close = el('button', {
      type: 'button',
      class: 'hint-close',
      'data-action': 'dismiss-hint',
      'aria-label': 'Dismiss navigation hint',
      title: 'Dismiss hint',
    });
    this.close.append(el('span', { 'aria-hidden': 'true' }, '×'));
    this.close.addEventListener('click', () => this.dismiss());
  }

  get dismissed(): boolean {
    return this.dismissedNow;
  }

  dismiss(): void {
    this.set(true);
  }

  restore(): void {
    this.set(false);
  }

  private set(dismissed: boolean): void {
    if (this.dismissedNow === dismissed) return;
    this.dismissedNow = dismissed;
    saveHintDismissed(dismissed, this.storage);
    this.changed();
  }
}
