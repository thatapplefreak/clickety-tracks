// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { PaletteRow } from './palette-model';
import './collection-filter.css';

/**
 * Which rows the inspector's "My collection" table shows. Each filter keeps a
 * row or drops it, and a row shows only when every filter keeps it. Later
 * filters (such as piece packs turned on or off) can be added to the list.
 */
export type CollectionRowFilter = (row: PaletteRow) => boolean;

export interface CollectionView {
  /** Show every piece type, not only the ones on the table. */
  showAll: boolean;
}

/** Keeps piece types the current layout uses. */
export const usedInLayout: CollectionRowFilter = (row) => row.used > 0;

export function collectionFilters(view: CollectionView): CollectionRowFilter[] {
  const filters: CollectionRowFilter[] = [];
  if (!view.showAll) filters.push(usedInLayout);
  return filters;
}

export function filterCollectionRows(
  rows: PaletteRow[],
  filters: CollectionRowFilter[],
): PaletteRow[] {
  return rows.filter((row) => filters.every((keep) => keep(row)));
}

// Its own key, so it loads and saves apart from the other settings.
const SHOW_ALL_KEY = 'train-table.collection-show-all';

export function loadCollectionShowAll(storage?: Pick<Storage, 'getItem'>): boolean {
  try {
    return (storage ?? globalThis.localStorage).getItem(SHOW_ALL_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveCollectionShowAll(
  showAll: boolean,
  storage?: Pick<Storage, 'setItem'>,
): void {
  try {
    (storage ?? globalThis.localStorage).setItem(SHOW_ALL_KEY, String(showAll));
  } catch {
    // Storage is blocked or full: the choice lasts for this session only.
  }
}
