import { describe, expect, it } from 'vitest';
import { getPieceType, listPieceTypes } from '../src/catalog/catalog';
import {
  CURVE_LARGE_CENTERLINE_RADIUS_MM,
  PEG_DIAMETER_MM,
  SOCKET_DIAMETER_MM,
  STRAIGHT_LONG_MM,
  TRACK_WIDTH_MM,
} from '../src/catalog/dimensions';
import { routeLength, sampleRoute } from '../src/geometry/paths';
import { worldConnector } from '../src/geometry/pose';
import { distance } from '../src/geometry/vec';
import { piece } from './helpers';

describe('catalog geometry', () => {
  it('includes adapters and both crossing lengths', () => {
    const ids = listPieceTypes().map((item) => item.id);
    expect(ids).toEqual(
      expect.arrayContaining([
        'straight_long',
        'curve_large',
        'switch_y',
        'crossing',
        'crossing_116',
        'adapter_male_male',
        'adapter_female_female',
        'ramp_ascending',
        'buffer_stop',
      ]),
    );
  });

  it('uses the documented long-straight length and male/female ends', () => {
    const item = getPieceType('straight_long');
    const a = item.connectors.find((connector) => connector.id === 'a')!;
    const b = item.connectors.find((connector) => connector.id === 'b')!;
    expect(distance(a, b)).toBeCloseTo(STRAIGHT_LONG_MM, 6);
    expect(a.gender).toBe('female');
    expect(b.gender).toBe('male');
    expect(routeLength(item.routes[0]!.segments)).toBeCloseTo(STRAIGHT_LONG_MM, 6);
  });

  it('gives adapters two ends of the same gender', () => {
    expect(
      getPieceType('adapter_male_male').connectors.every((c) => c.gender === 'male'),
    ).toBe(true);
    expect(
      getPieceType('adapter_female_female').connectors.every(
        (c) => c.gender === 'female',
      ),
    ).toBe(true);
  });

  it('raises the ramp male end by 64 mm', () => {
    const ramp = getPieceType('ramp_ascending');
    expect(ramp.connectors.find((c) => c.id === 'a')!.z).toBe(0);
    expect(ramp.connectors.find((c) => c.id === 'b')!.z).toBe(64);
  });

  it('builds a 45° large curve whose chord matches the centreline radius', () => {
    const item = getPieceType('curve_large');
    const a = item.connectors.find((connector) => connector.id === 'a')!;
    const b = item.connectors.find((connector) => connector.id === 'b')!;
    const chord = 2 * CURVE_LARGE_CENTERLINE_RADIUS_MM * Math.sin(Math.PI / 8);
    expect(distance(a, b)).toBeCloseTo(chord, 5);
  });

  it('samples a straight from female end to male end', () => {
    const item = getPieceType('straight_medium');
    const start = sampleRoute(item.routes[0]!.segments, 0);
    const end = sampleRoute(item.routes[0]!.segments, 144);
    expect(start.position.x).toBeCloseTo(-72, 6);
    expect(end.position.x).toBeCloseTo(72, 6);
  });

  it('documents peg and socket drawing sizes', () => {
    expect(TRACK_WIDTH_MM).toBe(40);
    expect(PEG_DIAMETER_MM).toBe(11.5);
    expect(SOCKET_DIAMETER_MM).toBe(16);
  });

  it('places a rotated connector in world space', () => {
    const placed = piece({
      id: 'p1',
      typeId: 'straight_mini',
      x: 10,
      y: 20,
      rotation: Math.PI / 2,
    });
    const male = worldConnector(placed, placed.geometry.connectors[1]!);
    expect(male.position.x).toBeCloseTo(10, 6);
    expect(male.position.y).toBeCloseTo(47, 6);
  });
});
