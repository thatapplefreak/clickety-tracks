import { describe, expect, it } from 'vitest';
import { placePiece } from '../src/commands/workspace';
import { dragPiece } from '../src/editor/drag';
import { closeLoop } from '../src/layout/closeLoop';
import { rebuildConnections } from '../src/layout/connections';
import { activeLayout, createWorkspace } from '../src/layout/document';
import { geometryOf } from '../src/catalog/geometry';
import { routeLength, sampleRoute } from '../src/geometry/paths';
import { transformSegments } from '../src/geometry/pose';
import { makePlacedPiece } from '../src/layout/piece';
import { buildOvalLayout } from '../src/layout/samples';
import type { Layout, PlacedPiece } from '../src/layout/types';
import { validateLayout } from '../src/layout/validate';

describe('a tunnel moved over joined track', () => {
  const oval = buildOvalLayout();
  const target = oval.pieces.find((piece) => piece.typeId === 'straight_long')!;
  const joints = (layout: Pick<Layout, 'connections'>, id: string) =>
    layout.connections.filter((item) => [item.aPieceId, item.bPieceId].includes(id));

  it('leaves the loop closed wherever it lands and whatever the piece order', () => {
    for (let at = 0; at <= oval.pieces.length; at += 1) {
      for (const [dx, dy] of [
        [0, 0],
        [-2, 0],
        [1, 2],
        [-3, 0],
        [2, -2],
      ] as const) {
        const pieces: PlacedPiece[] = [...oval.pieces];
        const { rotation } = target;
        pieces.splice(
          at,
          0,
          makePlacedPiece('tunnel_straight', { id: 'tunnel', x: 0, y: 0, rotation }),
        );
        const before = { ...oval, pieces };
        const moved = dragPiece(before, 'tunnel', target.x + dx, target.y + dy);
        const connections = rebuildConnections(moved, before.connections);
        expect(joints({ connections }, target.id)).toHaveLength(2);
        expect(joints({ connections }, 'tunnel')).toHaveLength(0);
      }
    }
  });

  it('keeps the joints when a tunnel is placed there, and frees them on a move', () => {
    const doc = placePiece(
      createWorkspace(oval),
      'tunnel_straight',
      target.x + 1,
      target.y,
    );
    const layout = activeLayout(doc);
    expect(layout.connections.map((item) => item.id)).toEqual(
      oval.connections.map((item) => item.id),
    );
    const away = layout.pieces.map((piece) =>
      piece.id === target.id ? { ...piece, y: piece.y + 90 } : piece,
    );
    const connections = rebuildConnections(away, layout.connections);
    expect(joints({ connections }, target.id)).toHaveLength(0);
    expect(joints({ connections }, layout.pieces.at(-1)!.id)).toHaveLength(2);
  });
});

describe('closing a loop that has a tunnel over its track', () => {
  it('keeps every joint the track already had', () => {
    const oval = buildOvalLayout();
    const target = oval.pieces.find((piece) => piece.typeId === 'straight_long')!;
    const { rotation } = target;
    const gap = oval.connections.find(
      (item) => ![item.aPieceId, item.bPieceId].includes(target.id),
    )!;
    const kept = oval.connections.filter((item) => item !== gap);
    const tunnel = makePlacedPiece('tunnel_straight', {
      id: 'tunnel',
      x: target.x + 1,
      y: target.y + 2,
      rotation,
    });
    const result = closeLoop({
      ...oval,
      pieces: [tunnel, ...oval.pieces],
      connections: kept,
    });
    expect(result.closed).toBe(true);
    expect(result.layout.connections).toHaveLength(oval.connections.length);
    const ids = result.layout.connections.map((item) => item.id);
    expect(ids).toEqual(expect.arrayContaining(kept.map((item) => item.id)));
  });
});

describe('checking a tunnel over track', () => {
  const oval = buildOvalLayout();
  const target = oval.pieces.find((piece) => piece.typeId === 'straight_long')!;
  const along = (mm: number) => ({
    x: target.x + Math.cos(target.rotation) * mm,
    y: target.y + Math.sin(target.rotation) * mm,
    rotation: target.rotation,
  });
  const tunnel = (typeId: string, id: string, at: Partial<PlacedPiece>) =>
    makePlacedPiece(typeId, { id, x: 0, y: 0, ...at });
  const check = (pieces: PlacedPiece[], from: Layout = oval) => {
    const all = [...from.pieces, ...pieces];
    const connections = rebuildConnections(all, from.connections);
    return validateLayout({ ...from, pieces: all, connections });
  };
  const codes = (pieces: PlacedPiece[], from?: Layout) =>
    [...new Set(check(pieces, from).map((issue) => issue.code))].sort();

  it('has nothing to report, either way round and a little off the line', () => {
    expect(codes([])).toEqual([]);
    for (const turn of [0, Math.PI]) {
      for (const [dx, dy] of [
        [0, 0],
        [6, 0],
        [2, -3],
        [0, 12],
      ] as const) {
        const at = along(0);
        const moved = {
          x: at.x + dx,
          y: at.y + dy,
          rotation: at.rotation + turn,
        };
        expect(check([tunnel('tunnel_straight', 't', moved)])).toEqual([]);
      }
    }
  });

  it('allows tunnels joined to each other over one stretch', () => {
    const pair = [
      tunnel('tunnel_portal', 't1', along(-54)),
      tunnel('tunnel_portal', 't2', along(54)),
    ];
    expect(check(pair)).toEqual([]);
  });

  it('still reports a tunnel that is not over track', () => {
    expect(codes([tunnel('tunnel_straight', 't', { x: 0, y: 0 })])).toEqual(['open_end']);
    const across = { ...along(0), rotation: target.rotation + Math.PI / 2 };
    expect(codes([tunnel('tunnel_straight', 't', across)])).toEqual([
      'open_end',
      'overlap',
    ]);
    const above = { ...along(0), z: 64 };
    expect(codes([tunnel('tunnel_straight', 't', above)])).toContain('open_end');
  });

  it('still reports two tunnels in one place and faults in the track below', () => {
    const at = along(0);
    expect(
      codes([tunnel('tunnel_straight', 't1', at), tunnel('tunnel_straight', 't2', at)]),
    ).toEqual(['overlap']);
    const line: Layout = { ...oval, pieces: [target], connections: [] };
    const issues = check([tunnel('tunnel_straight', 't', at)], line);
    expect(issues.map((issue) => [issue.code, issue.pieceId])).toEqual([
      ['open_end', target.id],
      ['open_end', target.id],
    ]);
  });
});

describe('checking a tunnel over curved track', () => {
  const oval = buildOvalLayout();
  const curves = oval.pieces.filter((piece) => piece.typeId === 'curve_large');
  const step = Math.PI / 4;
  const check = (pieces: PlacedPiece[], from: Layout = oval) => {
    const all = [...from.pieces, ...pieces];
    const connections = rebuildConnections(all, from.connections);
    return validateLayout({ ...from, pieces: all, connections });
  };
  const codes = (pieces: PlacedPiece[], from?: Layout) =>
    [...new Set(check(pieces, from).map((issue) => issue.code))].sort();
  /** Middle of the curve's track and the way it runs there. */
  const middleOf = (curve: PlacedPiece) => {
    const segments = transformSegments(curve, geometryOf(curve).routes[0]!.segments);
    return sampleRoute(segments, routeLength(segments) / 2);
  };
  const tunnel = (typeId: string, id: string, at: Partial<PlacedPiece>) =>
    makePlacedPiece(typeId, { id, x: 0, y: 0, ...at });

  it('has nothing to report wherever the tunnel can be turned to', () => {
    for (const curve of curves) {
      const { position, heading } = middleOf(curve);
      // A tunnel turns in 45° steps, so it lies along the curve's start or end, not
      // along its middle. Both fit when the tunnel stands over the middle of the curve.
      const turns = [curve.rotation, curve.rotation + step, curve.rotation + Math.PI];
      const spots = [
        { typeId: 'tunnel_portal', at: position, rotations: [...turns, heading] },
        { typeId: 'tunnel_portal', at: { x: curve.x, y: curve.y }, rotations: turns },
        { typeId: 'tunnel_straight', at: position, rotations: [heading] },
        { typeId: 'tunnel_straight', at: { x: curve.x, y: curve.y }, rotations: turns },
      ];
      for (const { typeId, at, rotations } of spots) {
        for (const rotation of rotations) {
          expect(check([tunnel(typeId, 't', { ...at, rotation })])).toEqual([]);
        }
      }
    }
  });

  it('still reports a tunnel across or beside a curve, or above it', () => {
    const curve = curves[1]!;
    const { position, heading } = middleOf(curve);
    const across = { ...position, rotation: heading + Math.PI / 2 };
    expect(codes([tunnel('tunnel_straight', 't', across)])).toEqual([
      'open_end',
      'overlap',
    ]);
    expect(codes([tunnel('tunnel_portal', 't', across)])).toContain('open_end');
    const outside = {
      x: position.x + Math.cos(heading - Math.PI / 2) * 45,
      y: position.y + Math.sin(heading - Math.PI / 2) * 45,
      rotation: heading,
    };
    expect(codes([tunnel('tunnel_portal', 't', outside)])).toContain('open_end');
    // A long tunnel on the track's middle but turned to its start: one end is off it.
    const skewed = { ...position, rotation: curve.rotation };
    expect(codes([tunnel('tunnel_straight', 't', skewed)])).toContain('open_end');
    const above = { ...position, rotation: heading, z: 64 };
    expect(codes([tunnel('tunnel_straight', 't', above)])).toContain('open_end');
  });

  it('still reports a portal turned across a straight', () => {
    const target = oval.pieces.find((piece) => piece.typeId === 'straight_long')!;
    const turned = { x: target.x, y: target.y, rotation: target.rotation + step };
    expect(codes([tunnel('tunnel_portal', 't', turned)])).toContain('open_end');
  });

  it('still reports two tunnels over one curve and faults in the curve below', () => {
    const curve = curves[1]!;
    const { position, heading } = middleOf(curve);
    const at = { ...position, rotation: heading };
    expect(
      codes([tunnel('tunnel_portal', 't1', at), tunnel('tunnel_straight', 't2', at)]),
    ).toEqual(['overlap']);
    for (const typeId of ['curve_large', 'curve_small']) {
      const alone = makePlacedPiece(typeId, { id: 'c', x: 0, y: 0 });
      const line: Layout = { ...oval, pieces: [alone], connections: [] };
      const { position: middle, heading: along } = middleOf(alone);
      const issues = check(
        [tunnel('tunnel_portal', 't', { ...middle, rotation: along })],
        line,
      );
      expect(issues.map((issue) => [issue.code, issue.pieceId])).toEqual([
        ['open_end', 'c'],
        ['open_end', 'c'],
      ]);
    }
  });
});
