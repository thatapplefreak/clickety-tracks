import { describe, expect, it } from 'vitest';
import { emptyCollection } from '../src/layout/collection';
import { rebuildConnections } from '../src/layout/connections';
import { emptyLayout } from '../src/layout/document';
import { isSupported, pieceHeightMm } from '../src/layout/elevation';
import { makePlacedPiece } from '../src/layout/piece';
import {
  buildBridgeLayout,
  buildOverUnderLayout,
} from '../src/layout/samples';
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
    expect(Math.abs(poseOnTrain(layout, lowTrain)!.z - poseOnTrain(layout, highTrain)!.z)).toBeGreaterThan(40);
    expect(detectCrash(layout, [lowTrain, highTrain])).toBeNull();
  });

  it('slows a climb and speeds a descent on the ramp sample', () => {
    const layout = buildBridgeLayout();
    const ramp = layout.pieces.find((piece) => piece.typeId === 'ramp_ascending' && !piece.flipped)!;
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
    expect(issues.some((issue) => issue.code === 'open_end' && issue.pieceId === 'solo')).toBe(true);
    expect(issues.some((issue) => issue.code === 'off_table' && issue.pieceId === 'edge')).toBe(true);
    expect(issues.some((issue) => issue.code === 'shortfall' && issue.typeId === 'straight_long')).toBe(true);
    expect(issues.every((issue) => Number.isFinite(issue.x) && Number.isFinite(issue.y))).toBe(true);
  });

  it('flags an elevated straight that has no riser support', () => {
    const piece = makePlacedPiece('straight_medium', { id: 'high', x: 0, y: 0, z: 64 });
    const layout: Layout = { ...emptyLayout('High'), pieces: [piece], connections: [] };
    expect(validateLayout(layout).some((issue) => issue.code === 'unsupported_elevated')).toBe(true);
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
});
