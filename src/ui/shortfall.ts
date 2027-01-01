// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { el } from '../editor/dom';
import type { PaletteRow } from './palette-model';

export const SHORTFALL_KEY = 'clickety-tracks.shortfall-minimized';

/** How many pieces the layout uses beyond what is owned. */
export function shortfallCount(rows: Pick<PaletteRow, 'used' | 'owned'>[]): number {
  return rows.reduce((sum, row) => sum + Math.max(0, row.used - row.owned), 0);
}

function loadMinimized(): boolean {
  try {
    return localStorage.getItem(SHORTFALL_KEY) === '1';
  } catch {
    return false;
  }
}

function saveMinimized(minimized: boolean): void {
  try {
    localStorage.setItem(SHORTFALL_KEY, minimized ? '1' : '0');
  } catch {
    // Without storage the choice lasts until the page closes.
  }
}

/** Returns a function that draws the overuse warning into the status line. */
export function shortfallWarning(status: HTMLElement): (rows: PaletteRow[]) => void {
  let minimized = loadMinimized();
  let count = 0;
  const text = el('span');
  // One button for both states, so it keeps the focus when pressed.
  const toggle = el('button', { type: 'button', 'data-shortfall-toggle': '' });

  // Screen readers announce writes to the status line, so write only what changed.
  const write = (node: HTMLElement, value: string): void => {
    if (node.textContent !== value) node.textContent = value;
  };

  // A list too long for its box scrolls, so the keyboard must be able to reach it.
  const updateScroll = (): void => {
    if (text.scrollHeight > text.clientHeight) {
      text.tabIndex = 0;
      text.setAttribute('role', 'group');
      text.setAttribute('aria-label', 'Pieces used beyond what you own');
    } else {
      for (const name of ['tabindex', 'role', 'aria-label']) text.removeAttribute(name);
    }
  };
  if (typeof ResizeObserver !== 'undefined')
    new ResizeObserver(updateScroll).observe(text);

  const drawToggle = (): void => {
    const pieces = `${count} ${count === 1 ? 'piece' : 'pieces'} short`;
    text.hidden = minimized;
    status.toggleAttribute('data-minimized', minimized);
    write(toggle, minimized ? `${count} short` : '−');
    toggle.setAttribute('aria-expanded', String(!minimized));
    toggle.setAttribute(
      'aria-label',
      minimized
        ? `Show the 'using more than you own' warning, ${pieces}`
        : "Minimize the 'using more than you own' warning",
    );
  };

  toggle.addEventListener('click', () => {
    minimized = !minimized;
    saveMinimized(minimized);
    drawToggle();
  });

  return (rows) => {
    count = shortfallCount(rows);
    const list = rows.map((row) => `${row.piece.shortName} ${row.used}/${row.owned}`);
    write(text, `Using more than you own: ${list.join(', ')}`);
    drawToggle();
    // Any other message replaces these nodes.
    if (toggle.parentElement !== status) status.replaceChildren(text, toggle);
    status.dataset.kind = 'overuse';
    updateScroll();
  };
}
