import { describe, expect, it, vi } from 'vitest';
import type { Layout, PlacedPiece, SwitchState, TrainRouting } from '../src/layout/types';
import { pickBranch, routingOf, usableBranches } from '../src/train/routing';
import { piece } from './helpers';
import { passingLoop, TrackLayer, trainAt } from './train-layouts';

function findPiece(layout: Layout, id: string): PlacedPiece {
  const found = layout.pieces.find((item) => item.id === id);
  if (!found) throw new Error(`Piece ${id} not found`);
  return found;
}

function withRouting(layout: Layout, routing?: TrainRouting, id = 'a'): Layout {
  return {
    ...layout,
    trains: [{ id, name: id.toUpperCase(), cars: [], ...(routing ? { routing } : {}) }],
  };
}

function loopWithBufferSiding(): Layout {
  const track = passingLoop();
  const base = track.layout();
  // Sever the siding before `east` and cap `s1.b` with a buffer stop.
  const trimmed = new TrackLayer();
  trimmed.pieces.push(...base.pieces.filter((item) => item.id !== 's2'));
  trimmed.connections.push(
    ...base.connections.filter(
      (conn) =>
        conn.aPieceId !== 's2' &&
        conn.bPieceId !== 's2' &&
        !(conn.aPieceId === 's1' && conn.aConnectorId === 'b') &&
        !(conn.bPieceId === 's1' && conn.bConnectorId === 'b'),
    ),
  );
  trimmed.add('buf', 'buffer_stop', 's1.b');
  return trimmed.layout();
}

describe('routingOf', () => {
  it('returns the configured routing for a matching train', () => {
    const layout = passingLoop().layout([
      { id: 'a', name: 'A', cars: [], routing: 'set' },
      { id: 'b', name: 'B', cars: [], routing: 'alternate' },
      { id: 'c', name: 'C', cars: [], routing: 'random' },
    ]);
    expect(routingOf(layout, 'a')).toBe('set');
    expect(routingOf(layout, 'b')).toBe('alternate');
    expect(routingOf(layout, 'c')).toBe('random');
  });

  it('defaults to set when routing is omitted or the train is missing', () => {
    const layout = passingLoop().layout([{ id: 'a', name: 'A', cars: [] }]);
    expect(routingOf(layout, 'a')).toBe('set');
    expect(routingOf(layout, 'missing')).toBe('set');
  });
});

describe('usableBranches', () => {
  it('returns all facing branches that lead on', () => {
    const layout = passingLoop().layout();
    const west = findPiece(layout, 'west');
    expect(usableBranches(layout, west, 'stem')).toEqual(['main', 'diverge']);
  });

  it('leaves out a branch ending at a buffer when another branch leads on', () => {
    const layout = loopWithBufferSiding();
    const west = findPiece(layout, 'west');
    expect(usableBranches(layout, west, 'stem')).toEqual(['main']);
  });

  it('leaves out a branch ending at an open end when another branch leads on', () => {
    const layout = passingLoop().layout();
    layout.connections = layout.connections.filter(
      (conn) => conn.aPieceId !== 's2' && conn.bPieceId !== 's2',
    );
    const west = findPiece(layout, 'west');
    expect(usableBranches(layout, west, 'stem')).toEqual(['main']);

    const openMain = passingLoop().layout();
    openMain.connections = openMain.connections.filter(
      (conn) => conn.aPieceId !== 'm1' && conn.bPieceId !== 'm1',
    );
    expect(usableBranches(openMain, findPiece(openMain, 'west'), 'stem')).toEqual([
      'diverge',
    ]);
  });

  it('falls back to connected branches when no branch leads on', () => {
    const both = new TrackLayer();
    both.first('sw', 'switch_left');
    both.add('buf', 'buffer_stop', 'sw.main');
    both.add('stub', 'straight_long', 'sw.diverge');
    const bothLayout = both.layout();
    expect(usableBranches(bothLayout, findPiece(bothLayout, 'sw'), 'stem')).toEqual([
      'main',
      'diverge',
    ]);

    const one = new TrackLayer();
    one.first('sw', 'switch_left');
    one.add('buf', 'buffer_stop', 'sw.diverge');
    const oneLayout = one.layout();
    expect(usableBranches(oneLayout, findPiece(oneLayout, 'sw'), 'stem')).toEqual([
      'diverge',
    ]);
  });

  it('returns empty for unconnected switches, trailing entries, and plain track', () => {
    const lone = new TrackLayer();
    lone.first('sw', 'switch_left');
    const loneLayout = lone.layout();
    expect(usableBranches(loneLayout, findPiece(loneLayout, 'sw'), 'stem')).toEqual([]);

    const loop = passingLoop().layout();
    const west = findPiece(loop, 'west');
    expect(usableBranches(loop, west, 'main')).toEqual([]);
    expect(usableBranches(loop, west, 'diverge')).toEqual([]);

    const straight = piece({ id: 'm0', typeId: 'straight_long' });
    expect(usableBranches(loop, straight, 'a')).toEqual([]);
  });

  it('handles Y switches with left and right branches', () => {
    const track = new TrackLayer();
    track.first('y', 'switch_y');
    track.add('l', 'buffer_stop', 'y.left');
    track.add('r', 'buffer_stop', 'y.right');
    const layout = track.layout();
    expect(usableBranches(layout, findPiece(layout, 'y'), 'stem')).toEqual([
      'left',
      'right',
    ]);
  });
});

describe('pickBranch', () => {
  it('returns undefined for routing set and does not call random', () => {
    const base = passingLoop().layout();
    const west = findPiece(base, 'west');
    const train = trainAt('a', 'r11', 10);
    const random = vi.fn(() => 0.9);

    expect(pickBranch(withRouting(base, 'set'), train, west, 'stem', random)).toBe(
      undefined,
    );
    expect(pickBranch(withRouting(base), train, west, 'stem', random)).toBe(undefined);
    expect(pickBranch(base, train, west, 'stem', random)).toBe(undefined);
    expect(random).not.toHaveBeenCalled();
  });

  it('returns undefined when no usable branches exist', () => {
    const base = withRouting(passingLoop().layout(), 'alternate');
    const west = findPiece(base, 'west');
    const train = trainAt('a', 'm0', 10);
    expect(pickBranch(base, train, west, 'main', () => 0.5)).toBe(undefined);

    const lone = new TrackLayer();
    lone.first('sw', 'switch_left');
    const loneLayout = withRouting(lone.layout(), 'random');
    expect(
      pickBranch(loneLayout, train, findPiece(loneLayout, 'sw'), 'stem', () => 0.5),
    ).toBe(undefined);
  });

  it('picks a branch using the random function for random routing', () => {
    const layout = withRouting(passingLoop().layout(), 'random');
    const west = findPiece(layout, 'west');
    const train = trainAt('a', 'r11', 10);

    expect(pickBranch(layout, train, west, 'stem', () => 0)).toBe('main');
    expect(pickBranch(layout, train, west, 'stem', () => 0.49)).toBe('main');
    expect(pickBranch(layout, train, west, 'stem', () => 0.5)).toBe('diverge');
    expect(pickBranch(layout, train, west, 'stem', () => 0.99)).toBe('diverge');
    // Clamps to the last usable branch if random returns 1.
    expect(pickBranch(layout, train, west, 'stem', () => 1)).toBe('diverge');
  });

  it('restricts random routing to usable branches', () => {
    const layout = withRouting(loopWithBufferSiding(), 'random');
    const west = findPiece(layout, 'west');
    const train = trainAt('a', 'r11', 10);

    expect(pickBranch(layout, train, west, 'stem', () => 0.99)).toBe('main');
  });

  it('follows the switch setting first for alternating routing, then advances', () => {
    const layout = withRouting(passingLoop().layout(), 'alternate');
    const west = findPiece(layout, 'west');
    const train = trainAt('a', 'r11', 10);
    const random = vi.fn(() => 0.9);

    // Follows the switch's current setting on the first pass (or defaultSwitch if unset).
    expect(pickBranch(layout, train, west, 'stem', random)).toBe('main');

    const { switchState: _unset, ...withoutState } = west;
    expect(pickBranch(layout, train, withoutState, 'stem', random)).toBe('main');

    const diverged: PlacedPiece = { ...west, switchState: 'diverge' };
    expect(pickBranch(layout, train, diverged, 'stem', random)).toBe('diverge');

    // Subsequent passes move to the next branch and wrap around.
    const afterMain = trainAt('a', 'r11', 10, { lastBranches: { west: 'main' } });
    expect(pickBranch(layout, afterMain, west, 'stem', random)).toBe('diverge');

    const afterDiverge = trainAt('a', 'r11', 10, { lastBranches: { west: 'diverge' } });
    expect(pickBranch(layout, afterDiverge, west, 'stem', random)).toBe('main');

    // History for another switch does not affect the first pass here.
    const otherSwitch = trainAt('a', 'r11', 10, { lastBranches: { east: 'diverge' } });
    expect(pickBranch(layout, otherSwitch, diverged, 'stem', random)).toBe('diverge');

    expect(random).not.toHaveBeenCalled();
  });

  it('falls back to the first usable branch if the initial switch setting is unusable', () => {
    const layout = withRouting(loopWithBufferSiding(), 'alternate');
    const west: PlacedPiece = { ...findPiece(layout, 'west'), switchState: 'diverge' };
    const train = trainAt('a', 'r11', 10);

    expect(pickBranch(layout, train, west, 'stem', () => 0)).toBe('main');

    const afterMain = trainAt('a', 'r11', 10, { lastBranches: { west: 'main' } });
    expect(pickBranch(layout, afterMain, west, 'stem', () => 0)).toBe('main');
  });

  it('alternates left and right on a Y switch', () => {
    const track = new TrackLayer();
    track.first('y', 'switch_y');
    track.add('l', 'buffer_stop', 'y.left');
    track.add('r', 'buffer_stop', 'y.right');
    const layout = withRouting(track.layout(), 'alternate');
    const y = findPiece(layout, 'y');

    const first = pickBranch(layout, trainAt('a', 'y', 0), y, 'stem', () => 0);
    expect(first).toBe('left');

    const second = pickBranch(
      layout,
      trainAt('a', 'y', 0, { lastBranches: { y: first as SwitchState } }),
      y,
      'stem',
      () => 0,
    );
    expect(second).toBe('right');

    const third = pickBranch(
      layout,
      trainAt('a', 'y', 0, { lastBranches: { y: second as SwitchState } }),
      y,
      'stem',
      () => 0,
    );
    expect(third).toBe('left');
  });
});
