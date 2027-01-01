import { describe, expect, it } from 'vitest';
import { placePiece } from '../src/commands/workspace';
import { findConnection, rebuildConnections } from '../src/layout/connections';
import { activeLayout, createWorkspace, emptyLayout } from '../src/layout/document';
import { makePlacedPiece } from '../src/layout/piece';
import {
  buildBridgeLayout,
  buildOverUnderLayout,
  buildTunnelLayout,
} from '../src/layout/samples';
import { validateLayout } from '../src/layout/validate';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../src/layout/types';
import { createTrainOnLayout } from '../src/train/follower';
import { trafficDelta } from '../src/train/traffic';
import { detectCrash } from '../src/train/wreck';

function workspaceOf(pieces: PlacedPiece[]): WorkspaceDocument {
  return createWorkspace({
    ...emptyLayout('Test'),
    pieces,
    connections: rebuildConnections(pieces),
  });
}

function joined(doc: WorkspaceDocument, id: string, connectorId: string): boolean {
  return Boolean(findConnection(activeLayout(doc).connections, id, connectorId));
}

const ramp = (pose: Partial<PlacedPiece> = {}) =>
  makePlacedPiece('ramp_ascending', { id: 'ramp', x: 0, y: 0, ...pose });

describe('multi-level checks', () => {
  const layoutOf = (pieces: PlacedPiece[]): Layout => activeLayout(workspaceOf(pieces));
  const mismatches = (layout: Layout) =>
    validateLayout(layout).filter((issue) => issue.code === 'gender_mismatch');

  it('compares end heights, not average piece heights, for gender mismatches', () => {
    const facing = { x: -216, y: 0, rotation: Math.PI };
    const low = makePlacedPiece('straight_long', { id: 'low', ...facing });
    expect(mismatches(layoutOf([ramp(), low]))).toHaveLength(1);
    const high = makePlacedPiece('straight_long', { id: 'high', ...facing, z: 64 });
    expect(mismatches(layoutOf([ramp(), high]))).toHaveLength(0);
  });

  it('does not stop a train for one on another level', () => {
    const layout = buildOverUnderLayout();
    const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;
    const base = { ...createTrainOnLayout(layout)!, routeId: 'through' };
    const low = { ...base, id: 'low', pieceId: 'lower', distanceMm: 60 };
    const high = { ...base, id: 'high', pieceId: bridge.id, distanceMm: 108 };
    expect(trafficDelta(layout, low, [high], 2)).toBe(2);
  });

  it('still stops and crashes trains that share a ramp', () => {
    const layout = layoutOf([ramp()]);
    const base = { ...createTrainOnLayout(layout)!, direction: 1 as const };
    const back = { ...base, id: 'back', distanceMm: 60 };
    const front = { ...base, id: 'front', distanceMm: 150 };
    expect(trafficDelta(layout, back, [front], 2)).toBe(0);
    const near = { ...front, distanceMm: 100 };
    expect(detectCrash(layout, [back, near])).not.toBeNull();
  });

  it('places a piece at the height its preview showed', () => {
    // Low and high open ends share one plan position.
    const doc = workspaceOf([
      makePlacedPiece('straight_long', { id: 'low', x: 0, y: 0 }),
      makePlacedPiece('straight_long', { id: 'high', x: 0, y: 0, z: 64 }),
    ]);
    const next = placePiece(doc, 'straight_long', 216, 0, 0, false, 64);
    const placed = activeLayout(next).pieces[2]!;
    expect(placed.z).toBe(64);
    expect(joined(next, 'high', 'b')).toBe(true);
  });

  it('keeps sample risers clear of the bridge deck', () => {
    for (const layout of [buildBridgeLayout(), buildTunnelLayout()]) {
      const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;
      const riser = layout.pieces.find((piece) => piece.typeId === 'riser_64')!;
      const upright = Math.abs(Math.sin(bridge.rotation)) > 0.5;
      const gap = upright
        ? Math.abs(riser.x - bridge.x) - 54
        : Math.abs(riser.y - bridge.y) - 20;
      expect(gap).toBeGreaterThanOrEqual(20);
    }
  });
});
