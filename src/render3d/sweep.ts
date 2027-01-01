import * as THREE from 'three';
import { layoutToThree } from './coords';
import type { ElevatedSample } from './elevation';
import { trackProfile, type ProfilePoint } from './profile';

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

function vertex(frame: Frame, point: ProfilePoint): THREE.Vector3 {
  return frame.origin
    .clone()
    .addScaledVector(frame.right, point.s)
    .addScaledVector(frame.up, point.h);
}

/** Sweep the 40 mm grooved profile along elevated centreline samples. */
export function sweepTrack(samples: ElevatedSample[]): THREE.BufferGeometry {
  const profile = trackProfile();
  const frames = samples.map(frameAt);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const wood = new THREE.Color(0xc9955a);
  const groove = new THREE.Color(0x6a4630);

  for (let i = 0; i < frames.length; i += 1) {
    const frame = frames[i]!;
    for (const point of profile) {
      const v = vertex(frame, point);
      positions.push(v.x, v.y, v.z);
      const color = point.groove ? groove : wood;
      colors.push(color.r, color.g, color.b);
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

  cap(positions, colors, indices, frames[0]!, profile, true);
  cap(positions, colors, indices, frames[frames.length - 1]!, profile, false);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function cap(
  positions: number[],
  colors: number[],
  indices: number[],
  frame: Frame,
  profile: ProfilePoint[],
  start: boolean,
): void {
  const base = positions.length / 3;
  const wood = new THREE.Color(0xc9955a);
  const centre = frame.origin.clone().addScaledVector(frame.up, 6);
  positions.push(centre.x, centre.y, centre.z);
  colors.push(wood.r, wood.g, wood.b);
  for (const point of profile) {
    const v = vertex(frame, point);
    positions.push(v.x, v.y, v.z);
    colors.push(wood.r, wood.g, wood.b);
  }
  for (let j = 0; j < profile.length; j += 1) {
    const a = base + 1 + j;
    const b = base + 1 + ((j + 1) % profile.length);
    if (start) indices.push(base, b, a);
    else indices.push(base, a, b);
  }
}
