// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  GROOVE_SPACING_MM,
  GROOVE_WIDTH_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { layoutToThree } from './coords';
import type { ElevatedSample } from '../geometry/elevatedRoute';
import { GROOVE, PEG, SOCKET, WOOD } from './materials';
import { trackProfile, type ProfilePoint } from './profile';
import { GRAIN_LENGTH_MM, GRAIN_WIDTH_MM } from './woodTexture';

interface Frame {
  origin: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
}

function frameAt(sample: ElevatedSample): Frame {
  const ch = Math.cos(sample.heading);
  const sh = Math.sin(sample.heading);
  const cp = Math.cos(sample.pitch);
  const sp = Math.sin(sample.pitch);
  const origin = layoutToThree(sample.x, sample.y, sample.z);
  // Layout right of heading 0 is -Y, which is Three +Z.
  const right = new THREE.Vector3(sh, 0, ch);
  const forward = new THREE.Vector3(ch * cp, sp, -sh * cp);
  const up = new THREE.Vector3().crossVectors(right, forward).normalize();
  if (up.y < 0) up.negate();
  return {
    origin: new THREE.Vector3(origin.x, origin.y, origin.z),
    right,
    up,
  };
}

/** Frame for an end of the wood, which is cut straight down even where it is steep. */
function endFrameAt(sample: ElevatedSample): Frame {
  return {
    ...frameAt(sample),
    up: new THREE.Vector3(0, 1 / Math.cos(sample.pitch), 0),
  };
}

function vertex(frame: Frame, point: ProfilePoint): THREE.Vector3 {
  return frame.origin
    .clone()
    .addScaledVector(frame.right, point.s)
    .addScaledVector(frame.up, point.h);
}

/** Colours of the track itself. */
export interface TrackFinish {
  body: number;
  groove: number;
  peg: number;
  socket: number;
}

export const WOOD_FINISH: TrackFinish = {
  body: WOOD,
  groove: GROOVE,
  peg: PEG,
  socket: SOCKET,
};

/** Sweep the 40 mm grooved profile along elevated centreline samples. */
export function sweepTrack(
  samples: ElevatedSample[],
  finish: TrackFinish = WOOD_FINISH,
): THREE.BufferGeometry {
  const profile = trackProfile();
  const frames = samples.map((sample, i) =>
    i === 0 || i === samples.length - 1 ? endFrameAt(sample) : frameAt(sample),
  );
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const wood = new THREE.Color(finish.body);
  const groove = new THREE.Color(finish.groove);

  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i]!;
    for (const point of profile) {
      const v = vertex(frame, point);
      positions.push(v.x, v.y, v.z);
      const color = point.groove ? groove : wood;
      colors.push(color.r, color.g, color.b);
      uvs.push(samples[i]!.distanceMm / GRAIN_LENGTH_MM, grainAcross(point));
    }
  }

  const ring = profile.length;
  for (let i = 0; i < frames.length - 1; i += 1) {
    for (let j = 0; j < ring; j += 1) {
      const a = i * ring + j;
      const b = i * ring + ((j + 1) % ring);
      const c = (i + 1) * ring + j;
      const d = (i + 1) * ring + ((j + 1) % ring);
      indices.push(a, c, b, b, c, d);
    }
  }

  cap(positions, colors, uvs, indices, frames[0]!, profile, wood, true);
  const last = frames[frames.length - 1]!;
  cap(positions, colors, uvs, indices, last, profile, wood, false);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Grain coordinate across the track. The sides carry on from the top. */
function grainAcross(point: ProfilePoint): number {
  return (point.s + Math.sign(point.s) * (TRACK_HEIGHT_MM - point.h)) / GRAIN_WIDTH_MM;
}

function cap(
  positions: number[],
  colors: number[],
  uvs: number[],
  indices: number[],
  frame: Frame,
  profile: ProfilePoint[],
  wood: THREE.Color,
  start: boolean,
): void {
  const base = positions.length / 3;
  for (const point of profile) {
    const v = vertex(frame, point);
    positions.push(v.x, v.y, v.z);
    colors.push(wood.r, wood.g, wood.b);
    uvs.push(point.h / GRAIN_LENGTH_MM, point.s / GRAIN_WIDTH_MM);
  }
  // The grooves make the section concave, so a fan from its middle would fold over.
  const outline = profile.map((point) => new THREE.Vector2(point.s, point.h));
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outline, []) as [
    number,
    number,
    number,
  ][]) {
    const area = THREE.ShapeUtils.area([outline[i]!, outline[j]!, outline[k]!]);
    // Anticlockwise in (s, h) faces back along the track, which is out at the start.
    if (area > 0 === start) indices.push(base + i, base + j, base + k);
    else indices.push(base + i, base + k, base + j);
  }
}

/** How far above the wood an inlaid groove lies, millimetres. */
const INLAY_LIFT_MM = 0.3;

/**
 * Two flat strips where the grooves of a route run. Where routes overlap, the wood of
 * one fills the grooves of the other, and these strips keep both visible.
 */
export function grooveInlay(samples: ElevatedSample[]): THREE.BufferGeometry {
  const half = GROOVE_WIDTH_MM / 2;
  const h = TRACK_HEIGHT_MM + INLAY_LIFT_MM;
  const color = new THREE.Color(GROOVE);
  const rgb = [color.r, color.g, color.b];
  return ribbons(
    samples,
    [-1, 1].map((side) => {
      const s = (side * GROOVE_SPACING_MM) / 2;
      return [
        { s: s - half, h, color: rgb },
        { s: s + half, h, color: rgb },
      ];
    }),
  );
}

/** Reach of the contact shade past the wood, and its strength at the wood. */
const CONTACT_MM = 15;
const CONTACT_ALPHA = 0.42;

/** Shade on the table under a route, fading out on both sides. */
export function contactRibbon(samples: ElevatedSample[]): THREE.BufferGeometry {
  const edge = TRACK_WIDTH_MM / 2;
  const at = (s: number, alpha: number) => ({ s, h: 0.4, color: [1, 1, 1, alpha] });
  return ribbons(samples, [
    [at(-edge - CONTACT_MM, 0), at(-edge + 2, CONTACT_ALPHA)],
    [at(edge - 2, CONTACT_ALPHA), at(edge + CONTACT_MM, 0)],
  ]);
}

interface RibbonEdge {
  s: number;
  h: number;
  color: number[];
}

/** Flat strips between pairs of edges, facing up, without an index. */
function ribbons(
  samples: ElevatedSample[],
  strips: RibbonEdge[][],
): THREE.BufferGeometry {
  const frames = samples.map(frameAt);
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const size = strips[0]![0]!.color.length;
  for (const [left, right] of strips as [RibbonEdge, RibbonEdge][]) {
    for (let i = 0; i < frames.length - 1; i += 1) {
      const corners: [number, RibbonEdge][] = [
        [i, left],
        [i, right],
        [i + 1, left],
        [i + 1, left],
        [i, right],
        [i + 1, right],
      ];
      for (const [at, edge] of corners) {
        const v = vertex(frames[at]!, { ...edge, groove: true });
        positions.push(v.x, v.y, v.z);
        colors.push(...edge.color);
        uvs.push(samples[at]!.distanceMm / GRAIN_LENGTH_MM, edge.s / GRAIN_WIDTH_MM);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, size));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}
