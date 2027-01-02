// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el } from '../editor/dom';
import type { PaletteRow } from './palette-model';
import './shortfall.css';

/** Action the badge runs: open Inspect and show "Not enough owned" in Checks. */
export const SHOW_SHORTFALL_ACTION = 'show-shortfall';

/** How many pieces the layout uses beyond what is owned. */
export function shortfallCount(rows: Pick<PaletteRow, 'used' | 'owned'>[]): number {
  return rows.reduce((sum, row) => sum + Math.max(0, row.used - row.owned), 0);
}

/** Full wording of the badge, for screen readers and the hover tip. */
export function shortfallLabel(count: number): string {
  const pieces = `${count} ${count === 1 ? 'piece' : 'pieces'}`;
  return `${pieces} short: the layout uses more than you own. Show in Checks`;
}

export interface ShortfallBadge {
  element: HTMLButtonElement;
  draw(rows: Pick<PaletteRow, 'used' | 'owned'>[]): void;
}

/**
 * A compact "N short" badge for the top right of the table. It is a button,
 * so a click, a tap, Enter or Space all open the shortages in Checks.
 */
export function shortfallBadge(): ShortfallBadge {
  const element = el('button', {
    type: 'button',
    class: 'shortfall-badge',
    'data-action': SHOW_SHORTFALL_ACTION,
    'data-shortfall-badge': '',
    'aria-controls': 'inspect-panel',
    'aria-label': shortfallLabel(0),
    hidden: '',
  });
  const set = (name: string, value: string): void => {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  };
  return {
    element,
    draw(rows) {
      const count = shortfallCount(rows);
      element.hidden = count === 0;
      // Keep the last wording while hidden, so the button never lacks a name.
      if (count === 0) return;
      const text = `${count} short`;
      if (element.textContent !== text) element.textContent = text;
      set('aria-label', shortfallLabel(count));
      set('title', shortfallLabel(count));
    },
  };
}

/**
 * Opens the "Not enough owned" group in Checks, scrolls it into view and moves
 * focus to its heading. Returns false when there is no such group.
 */
export function revealShortfallGroup(root: ParentNode, smooth: boolean): boolean {
  const group = root.querySelector<HTMLDetailsElement>('[data-issue-group="shortfall"]');
  if (!group) return false;
  group.open = true;
  const summary = group.querySelector<HTMLElement>('summary');
  summary?.focus({ preventScroll: true });
  group.scrollIntoView?.({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  return true;
}
