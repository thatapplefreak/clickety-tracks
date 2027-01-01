// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { rebuildConnections } from '../layout/connections';
import { unusedConnectors } from '../layout/graph';
import type { Layout, TableSize } from '../layout/types';
import { centerLayout, closeOpenEnds, type BuilderIds } from './builder';
import { countOf, usedCounts } from './inventory';
import { buildOval, type BuiltMotif } from './motifs';
import type { Inventory } from './types';
import { layoutIsValid } from './validate';

/**
 * Bounded repair and packing pass.
 * Closes near-miss layouts and, when requested, grows a loop with unused straights.
 */
export function repairAndPack(
  motifs: BuiltMotif[],
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  deadline: number,
  pack: boolean,
): BuiltMotif[] {
  const out: BuiltMotif[] = [];
  for (const motif of motifs) {
    // Out of time: skip the repair, but keep the layout. The caller validates it.
    if (Date.now() > deadline) {
      out.push(motif);
      continue;
    }
    const repaired = repairLayout(motif.layout, inventory);
    if (repaired) out.push({ ...motif, layout: repaired });
  }
  if (pack && Date.now() <= deadline) {
    const packed = packUnusedStraights(inventory, table, ids, deadline);
    if (packed) out.push(packed);
  }
  return out;
}

export function repairLayout(layout: Layout, inventory: Inventory): Layout | null {
  let next = {
    ...layout,
    connections:
      layout.connections.length > 0
        ? layout.connections
        : rebuildConnections(layout.pieces),
  };
  if (unusedConnectors(next).length > 0) {
    next = closeOpenEnds(next);
    next = centerLayout(next);
  }
  return layoutIsValid(next, inventory) ? next : null;
}

function packUnusedStraights(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  deadline: number,
): BuiltMotif | null {
  if (countOf(inventory, 'curve_large') < 8) return null;
  const side: string[] = [];
  const budget = { ...inventory };
  budget.curve_large = (budget.curve_large ?? 0) - 8;
  for (const typeId of [
    'straight_long',
    'straight_medium',
    'straight_short',
    'straight_mini',
    'straight_half',
  ]) {
    while ((budget[typeId] ?? 0) >= 2 && side.length < 8 && Date.now() <= deadline) {
      const trial = [...side, typeId];
      const motif = buildOval(
        inventory,
        table,
        ids,
        'curve_large',
        trial,
        trial,
        'Packed collection',
      );
      if (!motif) break;
      side.push(typeId);
      budget[typeId] = (budget[typeId] ?? 0) - 2;
    }
  }
  if (side.length === 0) return null;
  const packed = buildOval(
    inventory,
    table,
    ids,
    'curve_large',
    side,
    side,
    'Packed collection',
  );
  if (!packed) return null;
  void usedCounts;
  return packed;
}
