// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { ArcPath, LinePath, PathSeg } from '../catalog/types';
import { headingOf, vec, type Vec2 } from './vec';

export interface PathSample {
  position: Vec2;
  heading: number;
}

export function lineLength(path: LinePath): number {
  return Math.hypot(path.x2 - path.x1, path.y2 - path.y1);
}

export function arcLength(path: ArcPath): number {
  return Math.abs(path.sweep) * path.radius;
}

export function segmentLength(path: PathSeg): number {
  return path.kind === 'line' ? lineLength(path) : arcLength(path);
}

export function routeLength(segments: PathSeg[]): number {
  return segments.reduce((sum, segment) => sum + segmentLength(segment), 0);
}

export function sampleSegment(path: PathSeg, distanceMm: number): PathSample {
  const length = segmentLength(path);
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, distanceMm / length));

  if (path.kind === 'line') {
    const x = path.x1 + (path.x2 - path.x1) * t;
    const y = path.y1 + (path.y2 - path.y1) * t;
    return {
      position: vec(x, y),
      heading: headingOf(vec(path.x2 - path.x1, path.y2 - path.y1)),
    };
  }

  const angle = path.startAngle + path.sweep * t;
  const position = vec(
    path.cx + Math.cos(angle) * path.radius,
    path.cy + Math.sin(angle) * path.radius,
  );
  // Tangent of a CCW circle is angle + π/2; CW is angle − π/2.
  const heading = path.sweep >= 0 ? angle + Math.PI / 2 : angle - Math.PI / 2;
  return { position, heading };
}

export function sampleRoute(segments: PathSeg[], distanceMm: number): PathSample {
  let remaining = Math.max(0, distanceMm);
  for (let i = 0; i < segments.length; i += 1) {
    const segment = segments[i]!;
    const length = segmentLength(segment);
    if (remaining <= length || i === segments.length - 1) {
      return sampleSegment(segment, remaining);
    }
    remaining -= length;
  }
  return sampleSegment(segments[segments.length - 1]!, 0);
}

/** Reverse a route so a train can run the other way on the same geometry. */
export function reverseSegments(segments: PathSeg[]): PathSeg[] {
  return [...segments].reverse().map((segment) => {
    if (segment.kind === 'line') {
      return {
        kind: 'line',
        x1: segment.x2,
        y1: segment.y2,
        x2: segment.x1,
        y2: segment.y1,
      };
    }
    return {
      kind: 'arc',
      cx: segment.cx,
      cy: segment.cy,
      radius: segment.radius,
      startAngle: segment.startAngle + segment.sweep,
      sweep: -segment.sweep,
    };
  });
}

export function sampleCenterline(segments: PathSeg[], stepMm = 6): Vec2[] {
  const length = routeLength(segments);
  if (length === 0) return [];
  const count = Math.max(2, Math.ceil(length / stepMm) + 1);
  const points: Vec2[] = [];
  for (let i = 0; i < count; i += 1) {
    points.push(sampleRoute(segments, (length * i) / (count - 1)).position);
  }
  return points;
}
