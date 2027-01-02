// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { TRACK_HEIGHT_MM } from '../catalog/dimensions';
import type { Vec2 } from '../geometry/vec';
import { layoutToThree } from './coords';
import { EDGE_BEVEL_MM } from './profile';
import { GRAIN_LENGTH_MM, GRAIN_WIDTH_MM } from './woodTexture';

/** Each corner moved `by` millimetres inwards, along the bisector of its two sides. */
function inset(outline: readonly Vec2[], by: number): Vec2[] {
  const count = outline.length;
  const inward = (a: Vec2, b: Vec2): Vec2 => {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
  };
  return outline.map((point, i) => {
    const before = inward(outline[(i - 1 + count) % count]!, point);
    const after = inward(point, outline[(i + 1) % count]!);
    const scale = by / (1 + before.x * after.x + before.y * after.y);
    return {
      x: point.x + (before.x + after.x) * scale,
      y: point.y + (before.y + after.y) * scale,
    };
  });
}

/**
 * One block of wood as high as track, with the same softened top edge, over an outline
 * in the piece's frame that runs anticlockwise. Its top lies at `baseMm` + track height.
 * Faces carry the colour and grain coordinates of swept track, and no index, so the
 * block merges with groove inlays.
 */
export function solidBodyGeometry(
  outline: readonly Vec2[],
  color: number,
  baseMm = 0,
): THREE.BufferGeometry {
  const top = baseMm + TRACK_HEIGHT_MM;
  const shoulder = top - EDGE_BEVEL_MM;
  const inner = inset(outline, EDGE_BEVEL_MM);
  const wood = new THREE.Color(color);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  type Corner = { at: Vec2; h: number; uv: [number, number] };
  const place = ({ at, h }: Corner) => {
    const v = layoutToThree(at.x, at.y, h);
    return new THREE.Vector3(v.x, v.y, v.z);
  };
  /** A triangle, turned so that it faces `out`. */
  const triangle = (a: Corner, b: Corner, c: Corner, out: THREE.Vector3) => {
    const [pa, pb, pc] = [a, b, c].map(place) as [
      THREE.Vector3,
      THREE.Vector3,
      THREE.Vector3,
    ];
    const normal = new THREE.Vector3().crossVectors(
      pb.clone().sub(pa),
      pc.clone().sub(pa),
    );
    const corners = normal.dot(out) >= 0 ? [a, b, c] : [a, c, b];
    for (const corner of corners) {
      const v = place(corner);
      positions.push(v.x, v.y, v.z);
      colors.push(wood.r, wood.g, wood.b);
      uvs.push(...corner.uv);
    }
  };
  const flat = (at: Vec2, h: number): Corner => ({
    at,
    h,
    uv: [at.x / GRAIN_LENGTH_MM, at.y / GRAIN_WIDTH_MM],
  });
  const up = new THREE.Vector3(0, 1, 0);
  const down = new THREE.Vector3(0, -1, 0);
  const faces = (ring: readonly Vec2[], h: number, out: THREE.Vector3) => {
    const contour = ring.map(({ x, y }) => new THREE.Vector2(x, y));
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(contour, []) as [
      number,
      number,
      number,
    ][]) {
      triangle(flat(ring[i]!, h), flat(ring[j]!, h), flat(ring[k]!, h), out);
    }
  };
  faces(inner, top, up);
  faces(outline, baseMm, down);

  let along = 0;
  for (let i = 0; i < outline.length; i += 1) {
    const j = (i + 1) % outline.length;
    const [p, q] = [outline[i]!, outline[j]!];
    const length = Math.hypot(q.x - p.x, q.y - p.y);
    const side = (at: Vec2, h: number, s: number): Corner => ({
      at,
      h,
      uv: [s / GRAIN_LENGTH_MM, (h - baseMm) / GRAIN_WIDTH_MM],
    });
    // Outward from an anticlockwise outline is to the right of each side.
    const outward = layoutToThree((q.y - p.y) / length, -(q.x - p.x) / length, 0);
    const out = new THREE.Vector3(outward.x, outward.y, outward.z);
    const next = along + length;
    const wall = [
      side(p, baseMm, along),
      side(q, baseMm, next),
      side(p, shoulder, along),
      side(q, shoulder, next),
    ] as const;
    triangle(wall[0], wall[1], wall[2], out);
    triangle(wall[2], wall[1], wall[3], out);
    const bevel = [
      wall[2],
      wall[3],
      side(inner[i]!, top, along),
      side(inner[j]!, top, next),
    ] as const;
    const slope = out.clone().add(up).normalize();
    triangle(bevel[0], bevel[1], bevel[2], slope);
    triangle(bevel[2], bevel[1], bevel[3], slope);
    along = next;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}
