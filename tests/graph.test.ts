import { describe, expect, it } from 'vitest';
import { unusedConnectors } from '../src/layout/graph';
import { chooseRoute } from '../src/layout/graph';
import { buildFigureEightLayout, buildOvalLayout } from '../src/layout/samples';
import { advanceTrain, consistPoses } from '../src/train/follower';
import type { PlacedPiece } from '../src/layout/types';

describe('track graph and samples', () => {
  it('closes the sample oval with no open connectors', () => {
    const layout = buildOvalLayout();
    expect(layout.pieces).toHaveLength(12);
    expect(layout.connections).toHaveLength(12);
    expect(unusedConnectors(layout)).toHaveLength(0);
  });

  it('closes the sample figure-8 with no open connectors', () => {
    const layout = buildFigureEightLayout();
    expect(layout.pieces).toHaveLength(17);
    expect(layout.connections).toHaveLength(18);
    expect(unusedConnectors(layout)).toHaveLength(0);
  });

  it('runs a train around the oval without leaving the rails', () => {
    const layout = buildOvalLayout();
    let train = layout.train!;
    const seen = new Set<string>();
    for (let i = 0; i < 500; i += 1) {
      train = advanceTrain(layout, train, 25);
      seen.add(train.pieceId);
      expect(layout.pieces.some((piece) => piece.id === train.pieceId)).toBe(true);
    }
    expect(seen.size).toBe(layout.pieces.length);
  });

  it('faces the engine along the direction of travel', () => {
    const layout = buildOvalLayout();
    const start = consistPoses(layout, layout.train!)[0]!;
    const laterTrain = advanceTrain(layout, layout.train!, 40);
    const later = consistPoses(layout, laterTrain)[0]!;
    const dx = later.x - start.x;
    const dy = later.y - start.y;
    const travel = Math.atan2(dy, dx);
    const headingError = Math.abs(
      Math.atan2(Math.sin(later.heading - travel), Math.cos(later.heading - travel)),
    );
    expect(headingError).toBeLessThan(0.4);
  });

  it('sends a switch down the selected branch', () => {
    const piece: PlacedPiece = {
      id: 's1',
      typeId: 'switch_left',
      x: 0,
      y: 0,
      rotation: 0,
      flipped: false,
      switchState: 'diverge',
    };
    const chosen = chooseRoute(piece, 'stem');
    expect(chosen?.route.id).toBe('diverge');
    piece.switchState = 'main';
    expect(chooseRoute(piece, 'stem')?.route.id).toBe('main');
  });

  it('lets a train trail through either switch branch back to the stem', () => {
    const piece: PlacedPiece = {
      id: 's1',
      typeId: 'switch_y',
      x: 0,
      y: 0,
      rotation: 0,
      flipped: false,
      switchState: 'left',
    };
    expect(chooseRoute(piece, 'right')?.route.id).toBe('right');
  });
});
