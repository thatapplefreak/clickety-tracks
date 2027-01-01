import { describe, expect, it } from 'vitest';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import {
  CURVE_LARGE_CENTERLINE_RADIUS_MM,
  STRAIGHT_LONG_MM,
  TRACK_WIDTH_MM,
} from '../src/catalog/dimensions';
import { routeLength, sampleRoute } from '../src/geometry/paths';
import { worldConnector } from '../src/geometry/pose';
import { distance } from '../src/geometry/vec';

describe('catalog geometry', () => {
  it('includes the required generic 40 mm piece types', () => {
    const ids = listPieceTypes().map((piece) => piece.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'straight_long',
        'straight_medium',
        'straight_short',
        'straight_mini',
        'curve_large',
        'curve_small',
        'switch_left',
        'switch_right',
        'switch_y',
        'crossing',
        'ramp_ascending',
      ]),
    );
  });

  it('uses the documented long-straight length and male/female ends', () => {
    const piece = getPieceType('straight_long');
    const a = piece.connectors.find((connector) => connector.id === 'a')!;
    const b = piece.connectors.find((connector) => connector.id === 'b')!;
    expect(distance(a, b)).toBeCloseTo(STRAIGHT_LONG_MM, 6);
    expect(a.gender).toBe('female');
    expect(b.gender).toBe('male');
    expect(routeLength(piece.routes[0]!.segments)).toBeCloseTo(STRAIGHT_LONG_MM, 6);
  });

  it('builds a 45° large curve whose chord matches the centreline radius', () => {
    const piece = getPieceType('curve_large');
    const a = piece.connectors.find((connector) => connector.id === 'a')!;
    const b = piece.connectors.find((connector) => connector.id === 'b')!;
    const chord = 2 * CURVE_LARGE_CENTERLINE_RADIUS_MM * Math.sin(Math.PI / 8);
    expect(distance(a, b)).toBeCloseTo(chord, 5);
    expect(routeLength(piece.routes[0]!.segments)).toBeCloseTo(
      CURVE_LARGE_CENTERLINE_RADIUS_MM * (Math.PI / 4),
      5,
    );
  });

  it('samples a straight from female end to male end', () => {
    const piece = getPieceType('straight_medium');
    const start = sampleRoute(piece.routes[0]!.segments, 0);
    const end = sampleRoute(piece.routes[0]!.segments, 144);
    expect(start.position.x).toBeCloseTo(-72, 6);
    expect(end.position.x).toBeCloseTo(72, 6);
    expect(start.heading).toBeCloseTo(0, 6);
  });

  it('keeps every piece 40 mm wide in the documented sense of centreline radius', () => {
    expect(TRACK_WIDTH_MM).toBe(40);
    const curve = getPieceType('curve_small');
    const arc = curve.routes[0]!.segments[0]!;
    expect(arc.kind).toBe('arc');
    if (arc.kind === 'arc') {
      expect(arc.radius).toBe(110);
    }
  });

  it('places a rotated connector in world space', () => {
    const piece = {
      id: 'p1',
      typeId: 'straight_mini',
      x: 10,
      y: 20,
      rotation: Math.PI / 2,
      flipped: false,
    };
    const male = worldConnector(piece, getPieceType('straight_mini').connectors[1]!);
    expect(male.position.x).toBeCloseTo(10, 6);
    expect(male.position.y).toBeCloseTo(47, 6);
  });
});
