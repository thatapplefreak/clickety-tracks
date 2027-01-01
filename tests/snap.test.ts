import { describe, expect, it } from 'vitest';
import { geometryOf } from '../src/catalog/geometry';
import { worldConnector } from '../src/geometry/pose';
import { rebuildConnections } from '../src/layout/connections';
import { applySnap, findSnap } from '../src/layout/snap';
import { piece } from './helpers';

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

    const firstMale = worldConnector(first, geometryOf(first).connectors[1]!);
    const secondFemale = worldConnector(placed, geometryOf(placed).connectors[0]!);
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
    expect(findSnap(dragging, [first], [])).toBeNull();
    expect(rebuildConnections([first, dragging])).toHaveLength(0);
  });

  it('refuses to snap female to female', () => {
    const first = piece({ id: 'a', typeId: 'straight_long' });
    const dragging = piece({
      id: 'b',
      typeId: 'straight_short',
      x: -135,
      y: 0,
      rotation: Math.PI,
    });
    expect(findSnap(dragging, [first], [])).toBeNull();
    expect(rebuildConnections([first, dragging])).toHaveLength(0);
  });

  it('lets a male-male pair join only through a male-male... female-female adapter path', () => {
    const first = piece({ id: 'a', typeId: 'straight_long' });
    const adapter = piece({
      id: 'ad',
      typeId: 'adapter_female_female',
      x: 162,
      y: 0,
    });
    // long male at x=108; adapter female ends at ±27, so place adapter so one female meets the male.
    adapter.x = 135;
    expect(rebuildConnections([first, adapter])).toHaveLength(1);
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

  it('keeps the peg on the same physical end after a flip', () => {
    const curve = piece({ id: 'c', typeId: 'curve_large', flipped: false });
    const flipped = piece({ id: 'c', typeId: 'curve_large', flipped: true });
    const male = geometryOf(curve).connectors.find((connector) => connector.id === 'b')!;
    const flippedMale = geometryOf(flipped).connectors.find(
      (connector) => connector.id === 'b',
    )!;
    expect(male.gender).toBe('male');
    expect(flippedMale.gender).toBe('male');
  });
});
