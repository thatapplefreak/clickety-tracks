// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_WIDTH_MM } from './dimensions';
import type { ArcPath, RouteDef } from './types';
import type { Vec2 } from '../geometry/vec';

/** Largest turn between two points of an outline curve, radians. */
const STEP_RAD = Math.PI / 48;

/** Points along the inner edge of an arc, from its start to its end. */
function innerEdge(arc: ArcPath): Vec2[] {
  const radius = arc.radius - TRACK_WIDTH_MM / 2;
  const steps = Math.max(2, Math.ceil(Math.abs(arc.sweep) / STEP_RAD));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = arc.startAngle + (arc.sweep * i) / steps;
    return {
      x: arc.cx + Math.cos(angle) * radius,
      y: arc.cy + Math.sin(angle) * radius,
    };
  });
}

/**
 * Outline of the T-switch's one block of wood, in the piece's own frame before any flip,
 * anticlockwise. The real piece is solid between its straight and its two curves, so the
 * outline runs along the outer side of the straight and the inner side of each curve.
 * Null when the routes are not a straight with one curve from each end.
 */
export function tSwitchOutline(routes: readonly RouteDef[]): Vec2[] | null {
  const segments = routes.flatMap((route) =>
    route.segments.length === 1 ? route.segments : [],
  );
  const line = segments.find((segment) => segment.kind === 'line');
  const arcs = segments.filter((segment): segment is ArcPath => segment.kind === 'arc');
  if (segments.length !== 3 || !line || arcs.length !== 2) return null;
  if (line.y1 !== 0 || line.y2 !== 0) return null;
  const from = Math.min(line.x1, line.x2);
  const to = Math.max(line.x1, line.x2);
  const edges = arcs.map(innerEdge);
  const near = (point: Vec2, x: number) =>
    Math.abs(point.x - x) < 0.01 && Math.abs(point.y - TRACK_WIDTH_MM / 2) < 0.01;
  const fromEnd = edges.find((edge) => near(edge[0]!, to));
  const fromStart = edges.find((edge) => near(edge[0]!, from));
  // Both curves leave the straight on the same side and meet at the branch end.
  if (!fromEnd || !fromStart || fromEnd === fromStart) return null;
  const half = TRACK_WIDTH_MM / 2;
  return [
    { x: from, y: -half },
    { x: to, y: -half },
    ...fromEnd,
    ...[...fromStart].reverse(),
  ];
}

/** Outline of a piece drawn as one block of wood, or null when it is drawn by route. */
export function solidBodyOutline(piece: {
  typeId?: string;
  id?: string;
  routes: readonly RouteDef[];
}): Vec2[] | null {
  return (piece.typeId ?? piece.id) === 'switch_t' ? tSwitchOutline(piece.routes) : null;
}

/** The outline in the piece's frame after a flip, still anticlockwise. */
export function flippedOutline(outline: readonly Vec2[], flipped: boolean): Vec2[] {
  return flipped
    ? outline.map(({ x, y }) => ({ x, y: -y })).reverse()
    : outline.map((point) => ({ ...point }));
}
