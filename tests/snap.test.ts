import { describe, expect, it } from 'vitest';
import { getPieceType } from '../src/catalog/catalog';
import { worldConnector } from '../src/geometry/pose';
import { rebuildConnections } from '../src/layout/connections';
import { applySnap, findSnap } from '../src/layout/snap';
import type { PlacedPiece } from '../src/layout/types';

function piece(
  partial: Partial<PlacedPiece> & Pick<PlacedPiece, 'id' | 'typeId'>,
): PlacedPiece {
  return {
    x: 0,
    y: 0,
    rotation: 0,
    flipped: false,
    ...partial,
  };
}

describe('snapping', () => {
  it('snaps a female end onto a male end and records a connection', () => {
    const first = piece({ id: 'a', typeId: 'straight_long' });
    const dragging = piece({
      id: 'b',
      typeId: 'straight_medium',
      x: 190,
      y: 6,
      rotation: 0.05,
    });

    const snap = findSnap(dragging, [first], []);
    expect(snap).not.toBeNull();
    const placed = applySnap(dragging, snap!);
    const connections = rebuildConnections([first, placed]);
    expect(connections).toHaveLength(1);

    const firstMale = worldConnector(first, getPieceType('straight_long').connectors[1]!);
    const secondFemale = worldConnector(
      placed,
      getPieceType('straight_medium').connectors[0]!,
    );
    expect(secondFemale.position.x).toBeCloseTo(firstMale.position.x, 5);
    expect(secondFemale.position.y).toBeCloseTo(firstMale.position.y, 5);
  });

  it('refuses to snap male to male', () => {
    const first = piece({ id: 'a', typeId: 'straight_long' });
    const dragging = piece({
      id: 'b',
      typeId: 'straight_short',
      x: 162,
      y: 0,
      rotation: Math.PI,
    });
    // After a 180° turn the short piece presents its male end toward the first male end.
    const snap = findSnap(dragging, [first], []);
    expect(snap).toBeNull();
  });

  it('snaps a flipped curve so a left curve can continue as a right-hand bend', () => {
    const first = piece({ id: 'a', typeId: 'straight_short' });
    const dragging = piece({
      id: 'b',
      typeId: 'curve_large',
      x: 125,
      y: -30,
      rotation: 0,
      flipped: true,
    });
    const snap = findSnap(dragging, [first], []);
    expect(snap).not.toBeNull();
    const placed = applySnap(dragging, snap!);
    expect(rebuildConnections([first, placed])).toHaveLength(1);
  });
});
