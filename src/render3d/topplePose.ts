// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { TRACK_HEIGHT_MM, TRACK_WIDTH_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import type { Layout } from '../layout/types';
import type { ConsistPose } from '../train/follower';
import { TOPPLED_ROLL_RAD } from '../train/wreck';
import { headingToYaw, layoutToThree } from './coords';
import { sampleElevatedRoute, type ElevatedSample } from '../geometry/elevatedRoute';
import { VEHICLE_SIZE } from './vehicleSize';

/**
 * Where a derailed or crashed vehicle lies.
 *
 * On table-level track it rolls over its left side and comes to rest on the table
 * next to the track. On elevated track there is no table beside it, so it comes to
 * rest lying on top of the piece, unless a raised bridge dropped it. The origin is the
 * vehicle's upright bottom centre.
 */
export interface TopplePose {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
}

/** Gap left between a fallen body and the nearest track, millimetres. */
const CLEARANCE_MM = 1;
/** A bridge's piers and lattice are this much wider than its track on each side. */
const PIER_OVERHANG_MM = 6;
/** Farthest a body slides along its length while looking for clear table. */
const MAX_MOVE_MM = 140;
const SLIDE_STEP_MM = 2;
/** A pose farther than this from every centreline has no track under it. */
const ON_TRACK_MM = 40;
const SAME_HEIGHT_MM = 8;
const SAMPLE_STEP_MM = 4;
/** Part of the roll spent moving sideways. The drop to the table uses the rest. */
const SLIDE_END = 0.7;
/** Wheels of an upright vehicle sit this far below the top of the wood. */
const WHEEL_DROP_MM = 4;

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const sampleCache = new WeakMap<Layout, ElevatedSample[]>();

function trackSamples(layout: Layout): ElevatedSample[] {
  const cached = sampleCache.get(layout);
  if (cached) return cached;
  const samples = layout.pieces.flatMap((piece) =>
    geometryOf(piece).routes.flatMap((route) =>
      sampleElevatedRoute(piece, route.segments, SAMPLE_STEP_MM, route),
    ),
  );
  sampleCache.set(layout, samples);
  return samples;
}

export function toppledVehiclePose(layout: Layout, pose: ConsistPose): TopplePose {
  const tip = Math.min(1, Math.abs(pose.roll ?? 0) / TOPPLED_ROLL_RAD);
  const roll = tip * (Math.PI / 2);
  const size = VEHICLE_SIZE[pose.kind];
  const halfWidth = size.widthMm / 2;
  const samples = trackSamples(layout);
  const surface = pose.fell ? null : surfaceUnder(samples, pose);

  const trackHeading = surface?.heading ?? pose.heading;
  const elevated = surface !== null && surface.z > TRACK_HEIGHT_MM;
  // On the table the body ends up level, so a ramp's slope fades out as it falls.
  const rest = surface ? restOnDeck(samples, surface, size.lengthMm / 2) : LEVEL;
  const pitch = rest.pitch * (elevated ? 1 : 1 - tip);
  const surfaceTurn = new THREE.Quaternion()
    .setFromAxisAngle(Y_AXIS, headingToYaw(trackHeading))
    .multiply(new THREE.Quaternion().setFromAxisAngle(Z_AXIS, pitch));
  const turn = new THREE.Quaternion().setFromAxisAngle(
    Y_AXIS,
    headingToYaw(pose.heading - trackHeading),
  );
  // Negative roll takes the roof toward the vehicle's left, the side the core slides to.
  const quaternion = surfaceTurn
    .clone()
    .multiply(turn)
    .multiply(new THREE.Quaternion().setFromAxisAngle(X_AXIS, -roll));
  const wheelDrop = WHEEL_DROP_MM * (1 - tip);
  const lift = halfWidth * Math.sin(roll);

  if (elevated) {
    const along =
      ((pose.x - surface.x) * Math.cos(trackHeading) +
        (pose.y - surface.y) * Math.sin(trackHeading)) /
      Math.cos(pitch);
    // Centre the lying body over the track so it is balanced on the wood.
    const offset = new THREE.Vector3(0, 0, (size.heightMm / 2) * Math.sin(roll))
      .applyQuaternion(turn)
      .add(new THREE.Vector3(along, TRACK_HEIGHT_MM + rest.lift + lift - wheelDrop, 0))
      .applyQuaternion(surfaceTurn);
    const base = layoutToThree(surface.x, surface.y, surface.z);
    return {
      position: new THREE.Vector3(base.x, base.y, base.z).add(offset),
      quaternion,
    };
  }

  const clear = clearTable(samples, pose);
  const moved = Math.min(1, tip / SLIDE_END);
  const along = clear.along * moved;
  const left = (clear.left + (pose.fell ? PIER_OVERHANG_MM : 0)) * moved;
  const fall = THREE.MathUtils.smoothstep(tip, SLIDE_END, 1);
  const railTop = pose.z + TRACK_HEIGHT_MM;
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  const position = layoutToThree(
    pose.x + cos * along - sin * left,
    pose.y + sin * along + cos * left,
    railTop * (1 - fall) + lift - wheelDrop,
  );
  return {
    position: new THREE.Vector3(position.x, position.y, position.z),
    quaternion,
  };
}

/** Nearest centreline sample at the vehicle's height, or null when the track is gone. */
function surfaceUnder(
  samples: ElevatedSample[],
  pose: ConsistPose,
): ElevatedSample | null {
  let best: ElevatedSample | null = null;
  let bestDist = ON_TRACK_MM;
  for (const sample of samples) {
    if (Math.abs(sample.z - pose.z) > SAME_HEIGHT_MM) continue;
    const dist = Math.hypot(sample.x - pose.x, sample.y - pose.y);
    if (dist < bestDist) {
      best = sample;
      bestDist = dist;
    }
  }
  return best;
}

const LEVEL = { pitch: 0, lift: 0 };
/** Samples this close to the line through the body are on the track under it. */
const SAME_LINE_MM = 8;

/**
 * How a stiff body lies on a curved ramp: along the line between the deck under its two
 * ends, lifted until no deck between them is above it. `lift` is square to that line.
 */
function restOnDeck(
  samples: ElevatedSample[],
  surface: ElevatedSample,
  half: number,
): { pitch: number; lift: number } {
  const cos = Math.cos(surface.heading);
  const sin = Math.sin(surface.heading);
  const under: { along: number; up: number }[] = [];
  for (const sample of samples) {
    const dx = sample.x - surface.x;
    const dy = sample.y - surface.y;
    const along = dx * cos + dy * sin;
    const up = sample.z - surface.z;
    // No ramp climbs as steeply as 1 in 1, so higher track is another level.
    if (Math.abs(along) > half || Math.abs(up) > Math.abs(along) + 1) continue;
    if (Math.abs(dy * cos - dx * sin) < SAME_LINE_MM) under.push({ along, up });
  }
  if (under.length < 2) return LEVEL;
  const rear = under.reduce((a, b) => (b.along < a.along ? b : a));
  const front = under.reduce((a, b) => (b.along > a.along ? b : a));
  const run = front.along - rear.along;
  if (run < 1) return { pitch: surface.pitch, lift: 0 };
  const slope = (front.up - rear.up) / run;
  const pitch = Math.atan(slope);
  const over = Math.max(...under.map(({ along, up }) => up - along * slope));
  return { pitch, lift: over * Math.cos(pitch) };
}

/**
 * Shortest move that takes the lying body off all low track. Most wrecks only move
 * to their left; at a crossing or switch the body also slides along its own length,
 * because the other branch runs out to that side.
 */
function clearTable(
  samples: ElevatedSample[],
  pose: ConsistPose,
): { along: number; left: number } {
  const size = VEHICLE_SIZE[pose.kind];
  const cos = Math.cos(pose.heading);
  const sin = Math.sin(pose.heading);
  const reach = MAX_MOVE_MM + size.lengthMm + TRACK_WIDTH_MM;
  const nearby: { along: number; left: number }[] = [];
  for (const sample of samples) {
    // Track high enough for the lying body to fit underneath does not matter.
    // A body that fell through a bridge must also clear the piers it fell between.
    const ownBridge = pose.fell && Math.abs(sample.z - pose.z) < SAME_HEIGHT_MM;
    if (sample.z >= size.widthMm && !ownBridge) continue;
    const dx = sample.x - pose.x;
    const dy = sample.y - pose.y;
    if (Math.hypot(dx, dy) > reach) continue;
    nearby.push({ along: dx * cos + dy * sin, left: dy * cos - dx * sin });
  }
  let best = { along: 0, left: leftPush(nearby, size, 0) };
  for (let step = SLIDE_STEP_MM; step <= MAX_MOVE_MM; step += SLIDE_STEP_MM) {
    if (step >= Math.abs(best.along) + best.left) break;
    for (const along of [-step, step]) {
      const left = leftPush(nearby, size, along);
      if (step + left < Math.abs(best.along) + best.left) best = { along, left };
    }
  }
  return best;
}

/** Smallest push to the left that clears `nearby` once the body has slid `along`. */
function leftPush(
  nearby: { along: number; left: number }[],
  size: { lengthMm: number; heightMm: number },
  along: number,
): number {
  const clear = TRACK_WIDTH_MM / 2 + CLEARANCE_MM;
  // Each nearby sample rules out one interval of pushes.
  const blocked: { from: number; to: number }[] = [];
  for (const sample of nearby) {
    const past = Math.max(0, Math.abs(sample.along - along) - size.lengthMm / 2);
    if (past >= clear) continue;
    const reach = Math.sqrt(clear * clear - past * past);
    // Lying down, the body spans from its wheels at 0 to its roof on the left.
    blocked.push({
      from: sample.left - reach - size.heightMm,
      to: sample.left + reach,
    });
  }
  blocked.sort((a, b) => a.from - b.from);
  let push = 0;
  for (const range of blocked) {
    if (range.from < push && range.to > push) push = range.to;
  }
  return push;
}
