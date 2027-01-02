// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { TRACK_WIDTH_MM } from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import { routeLength, sampleRoute } from '../src/geometry/paths';
import { transformSegments } from '../src/geometry/pose';
import { emptyLayout } from '../src/layout/document';
import {
  BARREL_LOADER_CHUTE,
  coversTrack,
  faceLoaderToTrack,
  LOADER_FACE_REACH_MM,
  LOADER_TRACK_GAP_MM,
  placeObject,
  setObjectRotation,
} from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import type { Layout, PlacedPiece } from '../src/layout/types';

const layoutOf = (...pieces: PlacedPiece[]): Layout => ({
  ...emptyLayout('Test'),
  pieces,
});
const straight = makePlacedPiece('straight_long', { id: 'host', x: 0, y: 0 });
const segments = transformSegments(straight, geometryOf(straight).routes[0]!.segments);
const middle = sampleRoute(segments, routeLength(segments) / 2).position;

/** Place a barrel loader the way the editor does, then turn it to the track. */
function placeLoader(layout: Layout, x: number, y: number): Layout {
  const placed = placeObject(layout, 'barrel_loader', x, y);
  return faceLoaderToTrack(placed, placed.objects.at(-1)!.id);
}

const turnOf = (layout: Layout) => (layout.objects.at(-1)!.rotation * 180) / Math.PI;

describe('a barrel loader put down beside track', () => {
  it('turns its red chute (local -X) at the rail, with a small gap', () => {
    const layout = placeLoader(layoutOf(straight), middle.x, middle.y + 90);
    const loader = layout.objects.at(-1)!;
    // Local +X points away from the track (+Y), so the chute at -X faces the rail.
    expect(turnOf(layout)).toBeCloseTo(90, 5);
    const tipY =
      loader.y +
      BARREL_LOADER_CHUTE.tipX * Math.sin(loader.rotation) +
      BARREL_LOADER_CHUTE.y * Math.cos(loader.rotation);
    expect(tipY - middle.y).toBeCloseTo(TRACK_WIDTH_MM / 2 + LOADER_TRACK_GAP_MM, 5);
    expect(coversTrack(layout, loader)).toBe(false);
  });

  it('faces the track from the other side too', () => {
    const layout = placeLoader(layoutOf(straight), middle.x, middle.y - 90);
    expect(turnOf(layout)).toBeCloseTo(270, 5);
  });

  it('is left alone when no track is near', () => {
    const far = placeLoader(layoutOf(straight), middle.x, LOADER_FACE_REACH_MM + 50);
    expect(far.objects.at(-1)!.rotation).toBe(0);
    expect(far.objects.at(-1)!.y).toBe(LOADER_FACE_REACH_MM + 50);
    const none = placeLoader(layoutOf(), 0, 0);
    expect(none.objects.at(-1)!.rotation).toBe(0);
  });

  it('leaves other objects as placed', () => {
    const placed = placeObject(layoutOf(straight), 'station', middle.x, middle.y + 90);
    const id = placed.objects.at(-1)!.id;
    expect(faceLoaderToTrack(placed, id)).toBe(placed);
  });

  it('keeps a turn the user sets afterwards', () => {
    const faced = placeLoader(layoutOf(straight), middle.x, middle.y + 90);
    const id = faced.objects.at(-1)!.id;
    const turned = setObjectRotation(faced, id, Math.PI / 4);
    expect(turned.objects.at(-1)!.rotation).toBeCloseTo(Math.PI / 4, 9);
  });
});
