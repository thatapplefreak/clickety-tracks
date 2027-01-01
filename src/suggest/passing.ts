// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { rebuildConnections } from '../layout/connections';
import type { Layout, PlacedPiece, TableSize } from '../layout/types';
import {
  TrackBuilder,
  centerLayout,
  closeOpenEnds,
  unusedExit,
  type BuilderIds,
} from './builder';
import { countOf } from './inventory';
import type { Inventory } from './types';
import { layoutIsValid } from './validate';

interface BuiltMotif {
  name: string;
  templateId?: string;
  layout: Layout;
}

interface Cursor {
  piece: PlacedPiece;
  exitId: string;
}

/**
 * Closed oval with a passing siding. The siding leaves the first switch,
 * runs parallel, and rejoins through the second switch.
 */
export function buildPassingLoop(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId?: string,
): BuiltMotif | null {
  if (countOf(inventory, 'switch_left') < 2) return null;
  if (countOf(inventory, 'curve_large') < 8) return null;
  if (countOf(inventory, 'curve_small') < 4) return null;
  if (countOf(inventory, 'straight_medium') < 2) return null;
  if (countOf(inventory, 'straight_long') < 2) return null;

  const builder = new TrackBuilder(inventory, ids);
  const first = builder.placeFirst('switch_left', { x: 0, y: 0 });
  if (!first) return null;
  const mid = builder.attachMated('straight_medium', first, 'main');
  if (!mid) return null;
  const midExit = unusedExit(builder, mid.piece);
  if (!midExit) return null;
  const second = builder.attachMated('switch_left', mid.piece, midExit, 'stem');
  if (!second) return null;
  const secondMain = unusedExit(builder, second.piece, 'main');
  if (!secondMain) return null;

  let sidingPiece: PlacedPiece = first;
  let sidingExit = 'diverge';
  for (const typeId of [
    'straight_medium',
    'curve_small',
    'curve_small',
    'curve_small',
    'curve_small',
  ]) {
    const next = builder.attachConnector(typeId, sidingPiece, sidingExit, 'b');
    if (!next) return null;
    const exitId = unusedExit(builder, next.piece);
    if (!exitId) return null;
    sidingPiece = next.piece;
    sidingExit = exitId;
  }

  let cursor: Cursor = { piece: second.piece, exitId: secondMain };
  for (let i = 0; i < 4; i += 1) {
    const next = attachMain(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }
  for (const typeId of ['straight_long', 'straight_long']) {
    const next = attachMain(builder, cursor, typeId);
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 4; i += 1) {
    const next = attachMain(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }

  let layout = builder.finish('Passing loop', table);
  layout = { ...layout, connections: rebuildConnections(layout.pieces) };
  layout = closeOpenEnds(layout);
  layout = centerLayout(layout);
  if (!layoutIsValid(layout, inventory)) return null;
  const motif: BuiltMotif = { name: 'Passing loop', layout };
  if (templateId) motif.templateId = templateId;
  return motif;
}

function attachMain(
  builder: TrackBuilder,
  cursor: Cursor,
  typeId: string,
): Cursor | null {
  const attached = builder.attachMated(typeId, cursor.piece, cursor.exitId);
  if (!attached) return null;
  const exitId = unusedExit(builder, attached.piece) ?? '';
  return { piece: attached.piece, exitId };
}
