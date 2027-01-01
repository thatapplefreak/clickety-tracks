// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { worldConnector } from '../geometry/pose';
import type { PlacedPiece, TableSize } from '../layout/types';
import { TrackBuilder, connectorDef, unusedExit, type BuilderIds } from './builder';
import { buildOval, finishMotif, type BuiltMotif, type Cursor } from './motifs';
import type { Inventory } from './types';

/** One piece of a run. `enter` and `exit` are only needed when a piece has a choice. */
interface Step {
  typeId: string;
  flipped?: boolean;
  enter?: string;
  exit?: string;
}

type SetBuilder = (
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId: string,
) => BuiltMotif | null;

const LARGE: Step = { typeId: 'curve_large' };
const SMALL: Step = { typeId: 'curve_small' };

/**
 * Builders for layouts printed on common set boxes, keyed by classic set id.
 * Each one uses exactly the pieces its `CLASSIC_SETS` entry asks for.
 */
export const SET_BUILDERS: Record<string, SetBuilder> = {
  'short-oval': (inventory, table, ids, templateId) =>
    buildOval(
      inventory,
      table,
      ids,
      'curve_large',
      ['straight_4in'],
      ['straight_4in'],
      'Short oval',
      templateId,
    ),
  'grand-oval': (inventory, table, ids, templateId) => {
    const side = ['straight_8in', 'straight_8in', 'straight_8in', 'straight_8in'];
    return buildOval(
      inventory,
      table,
      ids,
      'curve_large',
      side,
      side,
      'Grand oval',
      templateId,
    );
  },
  'rounded-loop': buildRoundedLoop,
  'bridge-loop': (inventory, table, ids, templateId) =>
    buildOval(
      inventory,
      table,
      ids,
      'curve_large',
      ['bridge_arch'],
      ['straight_long'],
      'Bridge loop',
      templateId,
    ),
  'engine-shed-loop': buildEngineShedLoop,
  'shortcut-loop': buildShortcutLoop,
  'compact-figure-eight': (inventory, table, ids, templateId) =>
    buildCrossingEight(
      inventory,
      table,
      ids,
      'straight_2in',
      repeat(SMALL, 6),
      'Compact figure eight',
      templateId,
    ),
  'mixed-figure-eight': (inventory, table, ids, templateId) =>
    buildCrossingEight(
      inventory,
      table,
      ids,
      'straight_6in',
      [SMALL, LARGE, SMALL, LARGE, { typeId: 'straight_2in' }, SMALL, SMALL],
      'Mixed-curve figure eight',
      templateId,
    ),
  'over-under-eight': buildOverUnderEight,
};

/** Large and small curves in alternating pairs. The two halves mirror, so it closes. */
function buildRoundedLoop(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId: string,
): BuiltMotif | null {
  const builder = new TrackBuilder(inventory, ids);
  const first = builder.placeFirst('curve_large');
  if (!first) return null;
  const rest = [LARGE, SMALL, SMALL, LARGE, LARGE, SMALL, SMALL];
  if (!lay(builder, { piece: first, exitId: 'b' }, rest)) return null;
  return finishMotif(builder, inventory, table, 'Rounded loop', templateId);
}

/** Oval whose switch leads outward to an engine shed. */
function buildEngineShedLoop(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId: string,
): BuiltMotif | null {
  const builder = new TrackBuilder(inventory, ids);
  const first = builder.placeFirst('switch_left');
  if (!first) return null;
  // The switch turns left, so the loop turns right to keep the shed outside it.
  const right: Step = { typeId: 'curve_large', flipped: true };
  const loop = [...repeat(right, 4), { typeId: 'straight_6in' }, ...repeat(right, 4)];
  const shed = [{ typeId: 'straight_4in' }, { typeId: 'engine_shed_track', enter: 'a' }];
  if (!lay(builder, { piece: first, exitId: 'main' }, loop)) return null;
  if (!lay(builder, { piece: first, exitId: 'diverge' }, shed)) return null;
  return finishMotif(builder, inventory, table, 'Engine shed loop', templateId);
}

/** Oval with two short switches and an S-shaped shortcut across the middle. */
function buildShortcutLoop(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId: string,
): BuiltMotif | null {
  const builder = new TrackBuilder(inventory, ids);
  const first = builder.placeFirst('switch_left_short');
  if (!first) return null;
  const second = lay(builder, { piece: first, exitId: 'main' }, [
    ...repeat(LARGE, 4),
    { typeId: 'switch_left_short', enter: 'stem', exit: 'main' },
  ]);
  if (!second) return null;
  if (!lay(builder, second, repeat(LARGE, 4))) return null;
  // Both branches end in pegs, so a socket-to-socket adapter joins them.
  const near = lay(builder, { piece: first, exitId: 'diverge' }, [
    SMALL,
    SMALL,
    { typeId: 'adapter_female_female' },
  ]);
  if (!near) return null;
  const nearPieces = builder.pieces.slice(-3);
  const far = lay(builder, { piece: second.piece, exitId: 'diverge' }, [SMALL, SMALL]);
  if (!far) return null;
  const farPieces = builder.pieces.slice(-2);
  spreadGap(near, nearPieces, far, farPieces);
  return finishMotif(builder, inventory, table, 'Shortcut loop', templateId);
}

/** Flat figure eight: two mirrored lobes, each leaving and re-entering a crossing. */
function buildCrossingEight(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  arm: string,
  lobe: Step[],
  name: string,
  templateId: string,
): BuiltMotif | null {
  const builder = new TrackBuilder(inventory, ids);
  const crossing = builder.placeFirst('crossing');
  if (!crossing) return null;
  const run = [{ typeId: arm }, ...lobe, { typeId: arm }];
  const mirrored = run.map((step) => ({ ...step, flipped: true }));
  if (!lay(builder, { piece: crossing, exitId: 'e' }, run)) return null;
  if (!lay(builder, { piece: crossing, exitId: 'w' }, mirrored)) return null;
  return finishMotif(builder, inventory, table, name, templateId);
}

/** Figure eight that climbs over itself on a bridge instead of using a crossing. */
function buildOverUnderEight(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId: string,
): BuiltMotif | null {
  const builder = new TrackBuilder(inventory, ids);
  const first = builder.placeFirst('ramp_ascending');
  if (!first) return null;
  const left = { ...LARGE };
  const right = { ...LARGE, flipped: true };
  const lobe = (curve: Step): Step[] => [
    ...repeat(curve, 4),
    { typeId: 'straight_short' },
    ...repeat(curve, 2),
  ];
  const laid = lay(builder, { piece: first, exitId: 'b' }, [
    { typeId: 'bridge_arch' },
    { typeId: 'ramp_ascending', flipped: true, enter: 'a', exit: 'b' },
    ...lobe(left),
    { typeId: 'straight_long' },
    { typeId: 'straight_long' },
    ...lobe(right).reverse(),
  ]);
  if (!laid) return null;
  return finishMotif(builder, inventory, table, 'Over-under figure eight', templateId);
}

/** Lay pieces end to end. Returns the open end, or null when a piece does not fit. */
function lay(builder: TrackBuilder, start: Cursor, steps: Step[]): Cursor | null {
  let cursor = start;
  for (const step of steps) {
    const laid = builder.attachMated(
      step.typeId,
      cursor.piece,
      cursor.exitId,
      step.enter,
      step.flipped,
    );
    if (!laid) return null;
    cursor = { piece: laid.piece, exitId: exitOf(builder, laid.piece, step.exit) };
  }
  return cursor;
}

/**
 * Share the gap between two runs evenly over their joints, as real joints do.
 * Both runs are listed outward from a fixed piece.
 */
function spreadGap(
  near: Cursor,
  nearPieces: PlacedPiece[],
  far: Cursor,
  farPieces: PlacedPiece[],
): void {
  const from = openEnd(near);
  const to = openEnd(far);
  if (!from || !to) return;
  const joints = nearPieces.length + farPieces.length + 1;
  const stepX = (to.x - from.x) / joints;
  const stepY = (to.y - from.y) / joints;
  nearPieces.forEach((piece, index) => {
    piece.x += stepX * (index + 1);
    piece.y += stepY * (index + 1);
  });
  farPieces.forEach((piece, index) => {
    piece.x -= stepX * (index + 1);
    piece.y -= stepY * (index + 1);
  });
}

function openEnd(cursor: Cursor): { x: number; y: number } | null {
  const connector = connectorDef(cursor.piece, cursor.exitId);
  return connector ? worldConnector(cursor.piece, connector).position : null;
}

/** The last piece of a loop joins at both ends and leaves no exit. */
function exitOf(builder: TrackBuilder, piece: PlacedPiece, preferred?: string): string {
  const through = preferred ?? geometryOf(piece).routes[0]?.to;
  return unusedExit(builder, piece, through) ?? '';
}

function repeat(step: Step, count: number): Step[] {
  return Array.from({ length: count }, () => step);
}
