// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
// @vitest-environment happy-dom
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { getPieceType } from '../src/catalog/catalog';
import {
  T_SWITCH_CENTERLINE_RADIUS_MM,
  T_SWITCH_LENGTH_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../src/catalog/dimensions';
import { buildingGrounds, footprintOf, geometryOf } from '../src/catalog/geometry';
import {
  flippedOutline,
  solidBodyOutline,
  tSwitchOutline,
} from '../src/catalog/tswitchBody';
import { sampleCenterline } from '../src/geometry/paths';
import { toLocalPoint, transformSegments } from '../src/geometry/pose';
import type { Vec2 } from '../src/geometry/vec';
import { makePlacedPiece } from '../src/layout/piece';
import type { PlacedPiece } from '../src/layout/types';
import { footprint } from '../src/layout/objects';
import { layoutToThree } from '../src/render3d/coords';
import { sharedTrackGeometry } from '../src/render3d/trackMesh';
import { READY_LAYOUTS } from '../src/presets/ready';
import { pieceThumb } from '../src/ui/thumbs';

const HALF = T_SWITCH_LENGTH_MM / 2;
const EDGE = TRACK_WIDTH_MM / 2;

function area(points: readonly Vec2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    sum += a.x * b.y - b.x * a.y;
  }
  return sum / 2;
}

function inside(points: readonly Vec2[], { x, y }: Vec2): boolean {
  let within = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const a = points[i]!;
    const b = points[j]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) {
      within = !within;
    }
  }
  return within;
}

function distanceToEdge(points: readonly Vec2[], p: Vec2): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i]!;
    const b = points[(i + 1) % points.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy)),
    );
    best = Math.min(best, Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy));
  }
  return best;
}

const outline = tSwitchOutline(getPieceType('switch_t').routes)!;
/** Where the old drawing left table showing between the straight and the curves. */
const GAP: Vec2 = { x: 0, y: 28 };

describe('T-switch body', () => {
  it('is one anticlockwise outline along the straight and the inner side of each curve', () => {
    expect(area(outline)).toBeGreaterThan(0);
    expect(outline[0]).toEqual({ x: -HALF, y: -EDGE });
    expect(outline[1]).toEqual({ x: HALF, y: -EDGE });
    // The straight side is one edge the full length of the piece.
    const straight = outline.filter(({ y }) => y === -EDGE);
    expect(straight).toHaveLength(2);
    const inner = T_SWITCH_CENTERLINE_RADIUS_MM - EDGE;
    for (const point of outline.slice(2)) {
      const centre = point.x < 0 ? -HALF : HALF;
      const fromCentre = Math.hypot(
        point.x - centre,
        point.y - T_SWITCH_CENTERLINE_RADIUS_MM,
      );
      expect(fromCentre).toBeCloseTo(inner, 6);
    }
  });

  it('fills the middle but leaves the corners outside the curves open', () => {
    for (const point of [GAP, { x: -12, y: 22 }, { x: 12, y: 22 }, { x: 0, y: 60 }]) {
      expect(inside(outline, point), JSON.stringify(point)).toBe(true);
    }
    for (const point of [
      { x: -60, y: 90 },
      { x: 60, y: 90 },
      { x: 0, y: -EDGE - 1 },
      { x: 0, y: T_SWITCH_CENTERLINE_RADIUS_MM + 1 },
    ]) {
      expect(inside(outline, point), JSON.stringify(point)).toBe(false);
    }
  });

  it('mirrors for a flipped piece and stays anticlockwise', () => {
    const flipped = flippedOutline(outline, true);
    expect(area(flipped)).toBeCloseTo(area(outline), 6);
    expect(inside(flipped, { x: 0, y: -GAP.y })).toBe(true);
    expect(inside(flipped, GAP)).toBe(false);
  });

  it('only applies to the T-switch', () => {
    expect(solidBodyOutline(getPieceType('switch_t'))).not.toBeNull();
    expect(
      solidBodyOutline(geometryOf(makePlacedPiece('switch_t', { x: 0, y: 0 }))),
    ).not.toBeNull();
    for (const id of ['switch_y', 'switch_left', 'curve_large', 'straight_long']) {
      expect(solidBodyOutline(getPieceType(id)), id).toBeNull();
    }
  });

  it('adds no ground to overlap checks', () => {
    const piece = makePlacedPiece('switch_t', { x: 10, y: 20, rotation: 0.4 });
    expect(footprintOf(piece)).toBeUndefined();
    expect(buildingGrounds(piece)).toEqual([]);
  });
});

describe('T-switch 3D body', () => {
  const hitAt = (piece: PlacedPiece, at: Vec2): THREE.Intersection[] => {
    const mesh = new THREE.Mesh(
      sharedTrackGeometry(piece),
      new THREE.MeshBasicMaterial({ side: THREE.FrontSide }),
    );
    const from = layoutToThree(at.x, at.y, 100);
    const ray = new THREE.Raycaster(
      new THREE.Vector3(from.x, from.y, from.z),
      new THREE.Vector3(0, -1, 0),
    );
    return ray.intersectObject(mesh);
  };

  it.each([false, true])(
    'is solid wood across the middle when flipped is %s',
    (flipped) => {
      const piece = makePlacedPiece('switch_t', { x: 0, y: 0, flipped });
      const side = flipped ? -1 : 1;
      const hits = hitAt(piece, { x: GAP.x, y: GAP.y * side });
      expect(hits.length).toBeGreaterThan(0);
      expect(hits[0]!.point.y).toBeCloseTo(TRACK_HEIGHT_MM, 5);
      // The top faces up, so it is lit and not seen from inside.
      expect(hits[0]!.face!.normal.y).toBeGreaterThan(0.99);
      expect(hitAt(piece, { x: -60, y: 90 * side })).toHaveLength(0);
      expect(hitAt(piece, { x: 0, y: -GAP.y * side })).toHaveLength(0);
    },
  );

  it('keeps one top at track height with the grooves just above it', () => {
    const geometry = sharedTrackGeometry(makePlacedPiece('switch_t', { x: 0, y: 0 }));
    const position = geometry.getAttribute('position');
    const heights = new Set<number>();
    for (let i = 0; i < position.count; i += 1) {
      heights.add(Math.round(position.getY(i) * 100) / 100);
    }
    const above = [...heights].filter((h) => h > TRACK_HEIGHT_MM);
    expect(above.length).toBeGreaterThan(0);
    expect(Math.min(...above) - TRACK_HEIGHT_MM).toBeGreaterThanOrEqual(0.2);
    expect(Math.max(...heights)).toBeLessThan(TRACK_HEIGHT_MM + 1);
    expect(Math.min(...heights)).toBeCloseTo(0, 5);
  });
});

describe('T-switch thumbnail', () => {
  it('draws one filled body with the grooves over it', () => {
    const svg = pieceThumb(getPieceType('switch_t'));
    const body = svg.querySelectorAll('path.piece-body');
    expect(body).toHaveLength(1);
    expect(body[0]!.getAttribute('fill')).toBe('#c9955a');
    const grooves = [...svg.querySelectorAll('path:not(.piece-body)')];
    expect(grooves).toHaveLength(3);
    for (const groove of grooves) expect(groove.getAttribute('stroke')).toBe('#5c4030');
    expect(svg.firstElementChild).toBe(body[0]);
  });

  it('is unchanged for other pieces', () => {
    const svg = pieceThumb(getPieceType('switch_left'));
    expect(svg.querySelectorAll('path.piece-body')).toHaveLength(0);
  });
});

describe('T-switch body in the ready layouts', () => {
  const withTee = READY_LAYOUTS.map((item) => ({
    id: item.id,
    layout: item.build(),
  })).filter(({ layout }) => layout.pieces.some((piece) => piece.typeId === 'switch_t'));

  it('covers the farm line and the whole island', () => {
    const ids = withTee.map(({ id }) => id);
    expect(ids).toContain('farm-line');
    expect(ids).toContain('whole-island');
  });

  it.each(withTee.map(({ id, layout }) => [id, layout] as const))(
    'has no other track or object inside the filled middle of %s',
    (_id, layout) => {
      for (const tee of layout.pieces.filter((piece) => piece.typeId === 'switch_t')) {
        const body = tSwitchOutline(geometryOf(tee).routes)!;
        // Well inside the wood, so pieces joined at its ends do not count.
        const within = (world: Vec2) => {
          const local = toLocalPoint(tee, world);
          return inside(body, local) && distanceToEdge(body, local) > 2;
        };
        for (const other of layout.pieces) {
          if (other.id === tee.id || Math.abs(other.z - tee.z) > TRACK_HEIGHT_MM)
            continue;
          for (const route of geometryOf(other).routes) {
            const points = sampleCenterline(transformSegments(other, route.segments), 4);
            expect(points.filter(within), `${other.id} over ${tee.id}`).toEqual([]);
          }
        }
        for (const object of layout.objects) {
          expect(footprint(object).filter(within), `${object.id} on ${tee.id}`).toEqual(
            [],
          );
        }
      }
    },
  );
});
