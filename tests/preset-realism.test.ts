import { describe, expect, it } from 'vitest';
import { geometryOf } from '../src/catalog/geometry';
import { tunnelsOverTrack } from '../src/layout/cover';
import { leadsOn, unusedConnectors } from '../src/layout/graph';
import { buildOvalLayout } from '../src/layout/samples';
import type { Layout } from '../src/layout/types';
import { validateLayout } from '../src/layout/validate';
import { READY_LAYOUTS } from '../src/presets/ready';
import { createTrainsOnLayout } from '../src/train/follower';
import { TrackLayer, Table } from './train-layouts';

/**
 * The most dead ends each preset may have. A dead end is a branch a train can only leave
 * by reversing. Every preset not listed here has none. Lower a number when a dead end is
 * closed into a loop; never raise one for a siding that serves nothing.
 */
const ALLOWED_DEAD_ENDS: Record<string, number> = {
  // Official sets: the siding is in the set's picture, so it stays.
  'official-freight-circle': 1, // buffered siding pictured with the set
  'official-edward-great': 1, // buffered siding pictured with the set
  // Destination layouts.
  'logging-line': 1, // siding into the sawmill, its upper deck closed by buffers
  'engine-shed-yard': 1, // throat past the water tower to a Y and two shed roads
  'turntable-yard': 1, // branch to the turntable and its three shed roads
  'tidmouth-sheds': 1, // throat to the turntable and its three shed roads
  'whole-island': 1, // short siding to the crane and the sawmill, ends buffered
  // Not yet realistic: the crane's spare lane is closed by a buffer at each end and
  // serves nothing. Route track through both lanes, as quarry-line does, then set 0.
  'cargo-yard': 2,
  'lifting-bridge-harbour': 2,
};

/** Pieces that are track, leaving out tunnels that stand over other track. */
function trackPieces(layout: Layout) {
  const covers = tunnelsOverTrack(layout);
  return layout.pieces.filter(
    (piece) => !covers.has(piece.id) && geometryOf(piece).connectors.length > 0,
  );
}

/**
 * Pieces that lie on a cycle of the track. The graph has a node for each piece end, an
 * edge for each route through a piece and one for each joint. A piece is on a cycle when
 * one of its routes is not a bridge of that graph.
 */
function piecesOnCycles(layout: Layout): Set<string> {
  const pieces = trackPieces(layout);
  const ids = new Set(pieces.map((piece) => piece.id));
  const edges: { a: string; b: string; pieceId?: string }[] = [];
  for (const piece of pieces) {
    for (const route of geometryOf(piece).routes) {
      edges.push({
        a: `${piece.id}:${route.from}`,
        b: `${piece.id}:${route.to}`,
        pieceId: piece.id,
      });
    }
  }
  for (const joint of layout.connections) {
    if (!ids.has(joint.aPieceId) || !ids.has(joint.bPieceId)) continue;
    edges.push({
      a: `${joint.aPieceId}:${joint.aConnectorId}`,
      b: `${joint.bPieceId}:${joint.bConnectorId}`,
    });
  }
  const around = new Map<string, number[]>();
  edges.forEach(({ a, b }, index) => {
    for (const node of [a, b]) around.set(node, [...(around.get(node) ?? []), index]);
  });

  // Tarjan's bridge search, written without recursion.
  const order = new Map<string, number>();
  const low = new Map<string, number>();
  const bridges = new Set<number>();
  for (const root of around.keys()) {
    if (order.has(root)) continue;
    order.set(root, order.size);
    low.set(root, order.get(root)!);
    const stack: { node: string; via: number; next: number }[] = [
      { node: root, via: -1, next: 0 },
    ];
    while (stack.length > 0) {
      const top = stack[stack.length - 1]!;
      const list = around.get(top.node)!;
      if (top.next < list.length) {
        const index = list[top.next]!;
        top.next += 1;
        if (index === top.via) continue;
        const { a, b } = edges[index]!;
        const other = a === top.node ? b : a;
        if (order.has(other)) {
          low.set(top.node, Math.min(low.get(top.node)!, order.get(other)!));
        } else {
          order.set(other, order.size);
          low.set(other, order.get(other)!);
          stack.push({ node: other, via: index, next: 0 });
        }
        continue;
      }
      stack.pop();
      const parent = stack[stack.length - 1];
      if (!parent) continue;
      low.set(parent.node, Math.min(low.get(parent.node)!, low.get(top.node)!));
      if (low.get(top.node)! > order.get(parent.node)!) bridges.add(top.via);
    }
  }
  const onCycle = new Set<string>();
  edges.forEach(({ pieceId }, index) => {
    if (pieceId && !bridges.has(index)) onCycle.add(pieceId);
  });
  return onCycle;
}

/** Separate branches of joined pieces that are not on any cycle. */
function deadEnds(layout: Layout): string[][] {
  const onCycle = piecesOnCycles(layout);
  const off = trackPieces(layout).filter((piece) => !onCycle.has(piece.id));
  const offIds = new Set(off.map((piece) => piece.id));
  const seen = new Set<string>();
  const branches: string[][] = [];
  for (const start of off) {
    if (seen.has(start.id)) continue;
    const branch: string[] = [];
    const queue = [start.id];
    seen.add(start.id);
    while (queue.length > 0) {
      const id = queue.pop()!;
      branch.push(id);
      for (const joint of layout.connections) {
        const other =
          joint.aPieceId === id
            ? joint.bPieceId
            : joint.bPieceId === id
              ? joint.aPieceId
              : undefined;
        if (other && offIds.has(other) && !seen.has(other)) {
          seen.add(other);
          queue.push(other);
        }
      }
    }
    branches.push(branch);
  }
  return branches;
}

/** Unused ends that are not buffers, leaving out tunnels over track as the checks do. */
function openEnds(layout: Layout): string[] {
  const covers = tunnelsOverTrack(layout);
  const pieces = new Map(layout.pieces.map((piece) => [piece.id, piece]));
  return unusedConnectors(layout)
    .filter(({ pieceId }) => {
      const piece = pieces.get(pieceId);
      return piece && !covers.has(pieceId) && geometryOf(piece).category !== 'buffer';
    })
    .map(({ pieceId, connectorId }) => `${pieceId}.${connectorId}`);
}

/** True when a train can run round some loop for ever, with the right switch settings. */
function hasLoop(layout: Layout): boolean {
  return trackPieces(layout).some((piece) =>
    geometryOf(piece).connectors.some((end) => leadsOn(layout, piece.id, end.id)),
  );
}

/** Steps the trains until each has left its first piece and come back `laps` times. */
function runLaps(layout: Layout, laps: number): Table {
  const table = new Table(layout, createTrainsOnLayout(layout));
  const start = new Map(table.trains.map((train) => [train.id, train.pieceId]));
  const last = new Map(start);
  const done = new Map(table.trains.map((train) => [train.id, 0]));
  table.until(() => {
    for (const train of table.trains) {
      if (train.pieceId === last.get(train.id)) continue;
      last.set(train.id, train.pieceId);
      if (train.pieceId === start.get(train.id)) {
        done.set(train.id, done.get(train.id)! + 1);
      }
    }
    return [...done.values()].every((count) => count >= laps);
  }, 400);
  return table;
}

/** A plain oval of curves with a switch whose branch runs to a buffer. */
function loopWithSpur(): Layout {
  const track = new TrackLayer();
  track.first('west', 'switch_left');
  let end = 'west.main';
  for (let i = 0; i < 8; i += 1) {
    track.add(`r${i}`, 'curve_large_right', end);
    end = `r${i}.b`;
  }
  track.join(end, 'west.stem');
  track.add('spur', 'straight_long', 'west.diverge');
  track.add('stop', 'buffer_40', 'spur.b');
  return track.layout();
}

describe('realism measures', () => {
  it('finds no dead end on a plain oval, which is one loop', () => {
    const oval = buildOvalLayout();
    expect(hasLoop(oval)).toBe(true);
    expect(openEnds(oval)).toEqual([]);
    expect(deadEnds(oval)).toEqual([]);
  });

  it('counts a buffered spur off a loop as one dead end', () => {
    const layout = loopWithSpur();
    expect(hasLoop(layout)).toBe(true);
    expect(deadEnds(layout).map((branch) => branch.sort())).toEqual([['spur', 'stop']]);
  });
});

describe('preset realism', () => {
  it('lists only presets that exist in the dead-end table', () => {
    const ids = new Set(READY_LAYOUTS.map((item) => item.id));
    for (const id of Object.keys(ALLOWED_DEAD_ENDS)) expect(ids.has(id), id).toBe(true);
  });

  it.each(READY_LAYOUTS)('$id has a loop, no open ends and clean checks', (item) => {
    const layout = item.build();
    expect(hasLoop(layout)).toBe(true);
    expect(openEnds(layout)).toEqual([]);
    expect(validateLayout(layout)).toEqual([]);
  });

  it.each(READY_LAYOUTS)(
    '$id keeps its dead ends to those that serve something',
    (item) => {
      const count = deadEnds(item.build()).length;
      expect(count).toBeLessThanOrEqual(ALLOWED_DEAD_ENDS[item.id] ?? 0);
    },
  );

  it.each(READY_LAYOUTS)('$id starts with one train that runs two laps', (item) => {
    const layout = item.build();
    expect(layout.trains).toHaveLength(1);
    const table = runLaps(layout, 2);
    expect(table.trains).toHaveLength(1);
    expect(table.events).toEqual([]);
    expect(table.trains[0]!.motion).toBe('running');
  });
});
