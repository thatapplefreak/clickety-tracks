// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { CATALOG, listPieceTypes } from '../catalog/catalog';
import type { PieceCategory, PieceType } from '../catalog/types';
import { quantityOf, usedCounts } from '../layout/collection';
import type { Collection, Layout } from '../layout/types';

export const PALETTE_CATEGORIES: { id: PieceCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'straight', label: 'Straights' },
  { id: 'curve', label: 'Curves' },
  { id: 'switch', label: 'Switches' },
  { id: 'crossing', label: 'Crossings' },
  { id: 'ramp', label: 'Ramps' },
  { id: 'adapter', label: 'Adapters' },
  { id: 'buffer', label: 'Buffers' },
  { id: 'bridge', label: 'Bridges' },
  { id: 'riser', label: 'Risers' },
  { id: 'turntable', label: 'Turntables' },
  { id: 'station', label: 'Stations' },
];

export interface PaletteQuery {
  search: string;
  category: PieceCategory | 'all';
  ownedOnly: boolean;
}

export interface PaletteRow {
  piece: PieceType;
  used: number;
  owned: number;
  over: boolean;
}

/** Lowercase text without accents, so that "zurich" finds "Zürich". */
export function foldText(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

export function paletteRows(
  layout: Layout,
  collection: Collection,
  query: PaletteQuery,
): PaletteRow[] {
  return rowsOf(listPieceTypes(), layout, collection, query);
}

function rowsOf(
  types: PieceType[],
  layout: Layout,
  collection: Collection,
  query: PaletteQuery,
): PaletteRow[] {
  const used = usedCounts(layout);
  const needle = foldText(query.search.trim());
  return types
    .filter((piece) => query.category === 'all' || piece.category === query.category)
    .filter((piece) => {
      if (!needle) return true;
      const hay = `${piece.name} ${piece.shortName} ${piece.aka ?? ''} ${piece.id}`;
      return foldText(hay).includes(needle);
    })
    .map((piece) => {
      const owned = quantityOf(collection, piece.id);
      const count = used[piece.id] ?? 0;
      return { piece, used: count, owned, over: count > owned };
    })
    .filter((row) => !query.ownedOnly || row.owned > 0);
}

export function overuseWarnings(layout: Layout, collection: Collection): PaletteRow[] {
  // A saved layout can still use a retired type.
  return rowsOf(CATALOG.pieceTypes, layout, collection, {
    search: '',
    category: 'all',
    ownedOnly: false,
  }).filter((row) => row.over);
}
