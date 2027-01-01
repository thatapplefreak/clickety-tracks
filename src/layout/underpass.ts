// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf, underpassOf } from '../catalog/geometry';
import { routeLength, sampleCenterline } from '../geometry/paths';
import { transformSegments } from '../geometry/pose';
import { profileHeight } from '../geometry/profile';
import { rotate, vec } from '../geometry/vec';
import { routeProfile } from './elevation';
import type { PlacedPiece } from './types';

/** Height of a train on its track, from the underside of the wood. */
const TRAIN_HEIGHT_MM = 46;
/** Half of the track's width, and a little room to slide it through an opening. */
const REACH_MM = TRACK_WIDTH_MM / 2 + 2;
/** Half width of the solid wood checked, so tracks side by side may sit 32 mm apart. */
const SOLID_HALF_MM = 10;
/** Pieces that only meet at their ends do not run into each other. */
const END_SLACK_MM = 2;
const SAMPLE_MM = 5;

/** True when either piece's track runs through the solid foot of the other. */
export function runsThroughWood(a: PlacedPiece, b: PlacedPiece): boolean {
  return cutsInto(a, b) || cutsInto(b, a);
}

/** No part of a piece is farther than this from its origin. */
function radiusOf(piece: PlacedPiece): number {
  const { connectors, routes } = geometryOf(piece);
  const length = Math.max(0, ...routes.map((route) => routeLength(route.segments)));
  const ends = connectors.map((end) => Math.hypot(end.x, end.y));
  return Math.max(...ends) + length / 2 + TRACK_WIDTH_MM;
}

function cutsInto(lower: PlacedPiece, solid: PlacedPiece): boolean {
  const opening = underpassOf(solid);
  // Every piece with a foot is straight, along its local X.
  const route = geometryOf(solid).routes[0];
  const line = route?.segments[0];
  if (opening === undefined || !route || line?.kind !== 'line') return false;
  const apart = Math.hypot(lower.x - solid.x, lower.y - solid.y);
  if (apart > radiusOf(lower) + radiusOf(solid)) return false;
  const [start, end] = [line.x1, line.x2];
  const profile = routeProfile(solid, route);
  const deckAt = (x: number) =>
    solid.z + profileHeight(profile, (x - start) / (end - start));

  const hits = (x: number, y: number, z: number): boolean =>
    Math.abs(y) < SOLID_HALF_MM &&
    x > start + END_SLACK_MM &&
    x < end - END_SLACK_MM &&
    (!opening || x < opening.fromMm || x > opening.toMm) &&
    z < deckAt(x) - 1 &&
    z + TRAIN_HEIGHT_MM > solid.z;

  return geometryOf(lower).routes.some((track) => {
    const points = sampleCenterline(transformSegments(lower, track.segments), SAMPLE_MM);
    const heights = routeProfile(lower, track);
    const local = points.map((point) =>
      rotate(vec(point.x - solid.x, point.y - solid.y), -solid.rotation),
    );
    return local.some((at, i) => {
      const from = local[Math.max(0, i - 1)]!;
      const to = local[Math.min(local.length - 1, i + 1)]!;
      const step = Math.hypot(to.x - from.x, to.y - from.y) || 1;
      const side = vec(-(to.y - from.y) / step, (to.x - from.x) / step);
      const z = lower.z + profileHeight(heights, i / Math.max(1, local.length - 1));
      return [-REACH_MM, 0, REACH_MM].some((out) =>
        // A flip mirrors the solid piece across its own track, which changes nothing.
        hits(at.x + side.x * out, at.y + side.y * out, z),
      );
    });
  });
}
