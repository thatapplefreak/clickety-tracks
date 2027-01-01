import { describe, expect, it } from 'vitest';
import { emptyCollection } from '../src/layout/collection';
import { rebuildConnections } from '../src/layout/connections';
import { emptyLayout } from '../src/layout/document';
import {
  isDescendingRamp,
  isSupported,
  levelMarks,
  pieceHeightMm,
} from '../src/layout/elevation';
import { makePlacedPiece } from '../src/layout/piece';
import {
  buildBridgeLayout,
  buildOverUnderLayout,
  buildTunnelLayout,
} from '../src/layout/samples';
import { worldConnectors } from '../src/geometry/pose';
import { geometryOf } from '../src/catalog/geometry';
import { updatePiece } from '../src/commands/workspace';
import { createWorkspace } from '../src/layout/document';
import { validateLayout } from '../src/layout/validate';
import { createTrainOnLayout, poseOnTrain } from '../src/train/follower';
import { detectCrash } from '../src/train/wreck';
import { gradeFactor } from '../src/train/traffic';
import type { Layout } from '../src/layout/types';

describe('round 5 elevation and validation', () => {
  it('joins a ramp to a bridge at the upper level', () => {
    const layout = buildBridgeLayout();
    const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;
    expect(pieceHeightMm(bridge)).toBeGreaterThan(50);
    expect(layout.connections.length).toBeGreaterThanOrEqual(2);
    const down = layout.pieces.find(
      (piece) => piece.typeId === 'ramp_ascending' && piece.flipped,
    )!;
    expect(pieceHeightMm(down)).toBeLessThan(40);
    expect(isSupported(layout, bridge)).toBe(true);
  });

  it('keeps an over-and-under crossing from counting as a crash', () => {
    const layout = buildOverUnderLayout();
    const lower = layout.pieces.find((piece) => piece.id === 'lower')!;
    const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;
    expect(pieceHeightMm(bridge) - pieceHeightMm(lower)).toBeGreaterThan(40);
    const lowTrain = {
      ...createTrainOnLayout(layout)!,
      id: 'low',
      pieceId: lower.id,
      routeId: 'through',
      distanceMm: 108,
      direction: 1 as const,
    };
    const highTrain = {
      ...createTrainOnLayout(layout)!,
      id: 'high',
      pieceId: bridge.id,
      routeId: 'through',
      distanceMm: 108,
      direction: 1 as const,
    };
    const lowPose = poseOnTrain(layout, lowTrain)!;
    const highPose = poseOnTrain(layout, highTrain)!;
    expect(Math.hypot(lowPose.x - highPose.x, lowPose.y - highPose.y)).toBeLessThan(20);
    expect(Math.abs(lowPose.z - highPose.z)).toBeGreaterThan(40);
    expect(detectCrash(layout, [lowTrain, highTrain])).toBeNull();
  });

  it('slows a climb and speeds a descent on the ramp sample', () => {
    const layout = buildBridgeLayout();
    const ramp = layout.pieces.find(
      (piece) => piece.typeId === 'ramp_ascending' && !piece.flipped,
    )!;
    const up = {
      ...createTrainOnLayout(layout)!,
      pieceId: ramp.id,
      routeId: 'through',
      distanceMm: 40,
      direction: 1 as const,
    };
    const down = { ...up, direction: -1 as const, distanceMm: 160 };
    expect(gradeFactor(layout, up)).toBeLessThan(1);
    expect(gradeFactor(layout, down)).toBeGreaterThan(1);
  });

  it('reports open ends, shortfalls, and off-table pieces with locations', () => {
    const piece = makePlacedPiece('straight_long', { id: 'solo', x: 0, y: 0 });
    const edge = makePlacedPiece('straight_short', { id: 'edge', x: 900, y: 0 });
    const layout: Layout = {
      ...emptyLayout('Check'),
      pieces: [piece, edge],
      connections: rebuildConnections([piece, edge]),
    };
    const collection = emptyCollection();
    const issues = validateLayout(layout, collection);
    expect(
      issues.some((issue) => issue.code === 'open_end' && issue.pieceId === 'solo'),
    ).toBe(true);
    expect(
      issues.some((issue) => issue.code === 'off_table' && issue.pieceId === 'edge'),
    ).toBe(true);
    expect(
      issues.some(
        (issue) => issue.code === 'shortfall' && issue.typeId === 'straight_long',
      ),
    ).toBe(true);
    expect(
      issues.every((issue) => Number.isFinite(issue.x) && Number.isFinite(issue.y)),
    ).toBe(true);
  });

  it('names the piece in a shortfall message instead of its type id', () => {
    const piece = makePlacedPiece('curve_large', { id: 'curve', x: 0, y: 0 });
    const layout: Layout = { ...emptyLayout('Short'), pieces: [piece], connections: [] };
    const shortfall = validateLayout(layout, emptyCollection()).find(
      (issue) => issue.code === 'shortfall',
    );
    expect(shortfall).toMatchObject({
      message: 'Large curve uses 1 but owns 0',
      typeId: 'curve_large',
      pieceId: 'curve',
    });
  });

  it('flags an elevated straight that has no riser support', () => {
    const piece = makePlacedPiece('straight_medium', { id: 'high', x: 0, y: 0, z: 64 });
    const layout: Layout = { ...emptyLayout('High'), pieces: [piece], connections: [] };
    expect(
      validateLayout(layout).some((issue) => issue.code === 'unsupported_elevated'),
    ).toBe(true);
  });

  it('does not treat a grade-separated overlap as an overlap', () => {
    const low = makePlacedPiece('straight_long', { id: 'low', x: 0, y: 0, z: 0 });
    const high = makePlacedPiece('straight_long', { id: 'high', x: 0, y: 0, z: 64 });
    const layout: Layout = {
      ...emptyLayout('Stack'),
      pieces: [low, high],
      connections: [],
    };
    expect(validateLayout(layout).some((issue) => issue.code === 'overlap')).toBe(false);
  });

  it('treats a flipped ramp as a descent with swapped end heights', () => {
    const layout = buildBridgeLayout();
    const down = layout.pieces.find((piece) => isDescendingRamp(piece))!;
    const ends = worldConnectors(down, geometryOf(down));
    const high = ends.find((connector) => connector.connectorId === 'a')!;
    const low = ends.find((connector) => connector.connectorId === 'b')!;
    expect(high.z).toBeGreaterThan(50);
    expect(low.z).toBeLessThan(8);
  });

  it('allows a placed ramp to flip into a descent', () => {
    const workspace = createWorkspace(buildBridgeLayout());
    const ramp = workspace.layouts[0]!.pieces.find(
      (piece) => piece.typeId === 'ramp_ascending' && !piece.flipped,
    )!;
    const next = updatePiece(workspace, ramp.id, { flipped: true });
    const flipped = next.layouts[0]!.pieces.find((piece) => piece.id === ramp.id)!;
    expect(flipped.flipped).toBe(true);
  });

  it('joins tunnel portals and keeps the overhead bridge grade-separated', () => {
    const layout = buildTunnelLayout();
    const tunnel = layout.pieces.find((piece) => piece.typeId === 'tunnel_straight')!;
    const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;
    expect(
      layout.pieces.filter((piece) => piece.typeId === 'tunnel_portal'),
    ).toHaveLength(2);
    expect(layout.connections.length).toBeGreaterThanOrEqual(4);
    expect(pieceHeightMm(bridge) - pieceHeightMm(tunnel)).toBeGreaterThan(40);
    expect(Math.hypot(bridge.x - tunnel.x, bridge.y - tunnel.y)).toBeLessThan(20);
    expect(validateLayout(layout).some((issue) => issue.code === 'overlap')).toBe(false);
  });

  it('reports level marks with height and riser support', () => {
    const layout = buildBridgeLayout();
    const marks = levelMarks(layout);
    const bridge = layout.pieces.find((piece) => piece.typeId === 'bridge_arch')!;
    const mark = marks.find((item) => item.pieceId === bridge.id)!;
    expect(mark.elevated).toBe(true);
    expect(mark.supported).toBe(true);
    expect(mark.heightMm).toBeGreaterThan(50);
  });
});
