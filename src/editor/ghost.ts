// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { makePlacedPiece } from '../layout/piece';
import { applySnap, findSnap, overlapWarning, type SnapCandidate } from '../layout/snap';
import type { Layout, PlacedPiece } from '../layout/types';

/** Pointer position. `z` is the height of the joint aimed at, if the view knows it. */
export interface GhostTarget {
  x: number;
  y: number;
  z?: number;
}

export function ghostTarget(x: number, y: number, z?: number): GhostTarget {
  return z === undefined ? { x, y } : { x, y, z };
}

function snapGhost(
  layout: Layout,
  typeId: string,
  world: GhostTarget,
  previous: PlacedPiece | null,
): { moving: PlacedPiece; snap: SnapCandidate | null } {
  const moving = makePlacedPiece(typeId, {
    id: 'ghost',
    x: world.x,
    y: world.y,
    rotation: previous?.rotation ?? 0,
    flipped: previous?.flipped ?? false,
  });
  // The height only picks between joints. A piece that misses them all is on the table.
  const aimed = { ...moving, z: world.z ?? moving.z };
  return { moving, snap: findSnap(aimed, layout.pieces, layout.connections) };
}

export function ghostPose(
  layout: Layout,
  typeId: string,
  world: GhostTarget,
  previous: PlacedPiece | null,
): { ghost: PlacedPiece; snapOk: boolean; overlap: string | null } {
  const { moving, snap } = snapGhost(layout, typeId, world, previous);
  const ghost = snap ? applySnap(moving, snap) : moving;
  return {
    ghost,
    snapOk: Boolean(snap),
    overlap: overlapWarning(ghost, layout.pieces),
  };
}

/** Whether a new piece here would join a connector at height `z`. */
export function ghostSnapsAt(
  layout: Layout,
  typeId: string,
  world: { x: number; y: number; z: number },
  previous: PlacedPiece | null,
): boolean {
  const { snap } = snapGhost(layout, typeId, world, previous);
  return snap !== null && Math.abs(snap.target.z - world.z) < 1;
}
