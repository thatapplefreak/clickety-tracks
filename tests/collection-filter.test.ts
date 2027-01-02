// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { beforeEach, describe, expect, it } from 'vitest';
import {
  collectionFilters,
  filterCollectionRows,
  loadCollectionShowAll,
  saveCollectionShowAll,
  usedInLayout,
} from '../src/ui/collection-filter';
import { paletteRows } from '../src/ui/palette-model';
import { renderUsage } from '../src/ui/shell-render';
import type { ShellState } from '../src/ui/shell';
import { defaultCollection } from '../src/layout/collection';
import { emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout } from '../src/layout/types';

const KEY = 'train-table.collection-show-all';

function layoutWith(...typeIds: string[]): Layout {
  return {
    ...emptyLayout('Test'),
    pieces: typeIds.map((typeId, i) =>
      makePlacedPiece(typeId, { id: `p${i}`, x: i * 300, y: 0 }),
    ),
  };
}

function rowsFor(layout: Layout) {
  return paletteRows(layout, defaultCollection(), {
    search: '',
    category: 'all',
    ownedOnly: false,
  });
}

function stateFor(layout: Layout): ShellState {
  return {
    layout,
    workspace: { collection: defaultCollection() },
  } as unknown as ShellState;
}

function shownTypes(host: HTMLElement): string[] {
  return [...host.querySelectorAll<HTMLInputElement>('[data-qty]')].map(
    (input) => input.dataset.qty!,
  );
}

beforeEach(() => localStorage.clear());

describe('collection filters', () => {
  it('keeps only piece types the layout uses by default', () => {
    const rows = rowsFor(layoutWith('straight_long', 'straight_long', 'straight_short'));
    const shown = filterCollectionRows(rows, collectionFilters({ showAll: false }));
    expect(shown.map((row) => row.piece.id).sort()).toEqual([
      'straight_long',
      'straight_short',
    ]);
    expect(shown.find((row) => row.piece.id === 'straight_long')?.used).toBe(2);
  });

  it('keeps every piece type when showing all', () => {
    const rows = rowsFor(layoutWith('straight_long'));
    expect(filterCollectionRows(rows, collectionFilters({ showAll: true }))).toEqual(
      rows,
    );
  });

  it('needs every filter to keep a row', () => {
    const rows = rowsFor(layoutWith('straight_long', 'straight_short'));
    const notShort = (row: (typeof rows)[number]) => row.piece.id !== 'straight_short';
    const shown = filterCollectionRows(rows, [usedInLayout, notShort]);
    expect(shown.map((row) => row.piece.id)).toEqual(['straight_long']);
  });
});

describe('show-all setting', () => {
  it('is off until saved, and remembers the choice', () => {
    expect(loadCollectionShowAll()).toBe(false);
    saveCollectionShowAll(true);
    expect(localStorage.getItem(KEY)).toBe('true');
    expect(loadCollectionShowAll()).toBe(true);
    saveCollectionShowAll(false);
    expect(loadCollectionShowAll()).toBe(false);
  });

  it('falls back when storage throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadCollectionShowAll(broken)).toBe(false);
    expect(() => saveCollectionShowAll(true, broken)).not.toThrow();
  });
});

describe('renderUsage', () => {
  it('lists only used piece types, and all of them after ticking Show all', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const layout = layoutWith('straight_long');
    renderUsage(host, stateFor(layout));
    expect(shownTypes(host)).toEqual(['straight_long']);

    const toggle = host.querySelector<HTMLInputElement>('[data-collection-show-all]')!;
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    toggle.dispatchEvent(new Event('change', { bubbles: true }));

    expect(loadCollectionShowAll()).toBe(true);
    expect(shownTypes(host).length).toBe(rowsFor(layout).length);
    const next = host.querySelector<HTMLInputElement>('[data-collection-show-all]')!;
    expect(next.checked).toBe(true);
    expect(document.activeElement).toBe(next);
    host.remove();
  });

  it('explains an empty table and keeps the toggle', () => {
    const host = document.createElement('div');
    renderUsage(host, stateFor(emptyLayout()));
    expect(shownTypes(host)).toEqual([]);
    expect(host.querySelector('[data-usage-empty]')?.textContent).toContain(
      'No pieces on the table yet',
    );
    expect(host.querySelector('[data-collection-show-all]')).not.toBeNull();
  });

  it('shows every piece type on an empty table once Show all is saved', () => {
    saveCollectionShowAll(true);
    const host = document.createElement('div');
    renderUsage(host, stateFor(emptyLayout()));
    expect(shownTypes(host).length).toBeGreaterThan(1);
    expect(host.querySelector('[data-usage-empty]')).toBeNull();
  });
});
