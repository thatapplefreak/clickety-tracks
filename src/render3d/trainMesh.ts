// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { TRACK_HEIGHT_MM } from '../catalog/dimensions';
import type { ConsistPose } from '../train/follower';
import type { Layout } from '../layout/types';
import { consistCenterHeight, poseToMesh } from './coords';
import { CAR_RED, GREY_FRONT, paintMaterial } from './materials';
import { ball, block, carve, ModelCache, turned, type Part } from './model';
import { PAINT } from './paint';
import { toppledVehiclePose } from './topplePose';
import { VEHICLE_SIZE } from './vehicleSize';

const ENGINE_LENGTH = VEHICLE_SIZE.engine.lengthMm;
const CAR_LENGTH = VEHICLE_SIZE.car.lengthMm;
const BODY_WIDTH = VEHICLE_SIZE.engine.widthMm;
const BRASS = 0xd9a93f;
const MAGNET = 0xc3c7cb;
const QUARTER = Math.PI / 2;

/** One model for each kind and colour. All vehicles share the paint material. */
const models = new ModelCache();

export interface TrainMeshPose extends ConsistPose {
  pitch?: number;
}

/** Frame, wheels over the grooves, and a round magnet at each end. */
function runningGear(length: number, axles: number[]): Part[] {
  const parts: Part[] = [block([length - 8, 5, 22], PAINT.dark, { y: 8 })];
  for (const side of [-1, 1]) {
    parts.push(
      turned(4, 4, MAGNET, { rz: QUARTER, x: side * (length / 2 - 2), y: 9 }, 14),
    );
    for (const x of axles) {
      parts.push(
        turned(6, 4, PAINT.dark, { rx: QUARTER, x, y: 6, z: side * 13 }, 16),
        turned(2.4, 1, BRASS, { rx: QUARTER, x, y: 6, z: side * 15.3 }, 10),
      );
    }
  }
  return parts;
}

/** Small tank engine with a plain grey disc for a front. */
function engineParts(color: number): Part[] {
  return [
    ...runningGear(ENGINE_LENGTH, [-22, 0, 22]),
    block([66, 4, 28], color, { y: 12 }),
    turned(10.8, 42, color, { rz: QUARTER, x: 12, y: 21 }, 24),
    turned(11.3, 2, BRASS, { rz: QUARTER, x: 6, y: 21 }, 24),
    turned(11.3, 2, BRASS, { rz: QUARTER, x: 30, y: 21 }, 24),
    turned(9.6, 3, GREY_FRONT, { rz: QUARTER, x: 34, y: 21 }, 24),
    turned([5, 3.6], 9, PAINT.dark, { x: 23, y: 33.5 }),
    ball(4.8, BRASS, { x: 8, y: 31.5 }),
    block([24, 22, 28], color, { x: -21, y: 23 }),
    block([12, 9, 28.8], PAINT.glass, { x: -21, y: 26 }, 0.4),
    block([24.8, 8, 18], PAINT.glass, { x: -21, y: 27 }, 0.4),
    block([30, 3.4, BODY_WIDTH], PAINT.dark, { x: -21, y: 35 }),
  ];
}

/** Open wagon with a load of logs, unless they have been tipped out. */
function carParts(color: number, empty: boolean): Part[] {
  const logs = (empty ? [] : [-9, 0, 9]).map((z) =>
    turned(4.6, 46, PAINT.wood, { rz: QUARTER, y: 21.4, z }, 12),
  );
  return [
    ...runningGear(CAR_LENGTH, [-17, 17]),
    block([54, 12, 29], color, { y: 15 }),
    block([56, 3, BODY_WIDTH], color, { y: 20 }),
    ...logs,
  ];
}

function vehicle(kind: ConsistPose['kind'], color: number, empty = false): THREE.Group {
  const geometry = models.get(`${kind}:${color}:${empty}`, () =>
    carve(kind === 'engine' ? engineParts(color) : carParts(color, empty)),
  );
  const mesh = new THREE.Mesh(geometry, paintMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return new THREE.Group().add(mesh);
}

export function createEngineMesh(color: number): THREE.Group {
  return vehicle('engine', color);
}

export function createCarMesh(color = CAR_RED, empty = false): THREE.Group {
  return vehicle('car', color, empty);
}

/** Place an upright vehicle on the rails. */
export function applyConsistPose(group: THREE.Group, pose: TrainMeshPose): void {
  const mesh = poseToMesh({
    x: pose.x,
    y: pose.y,
    z: pose.z,
    heading: pose.heading,
    pitch: pose.pitch ?? 0,
  });
  const height = VEHICLE_SIZE[pose.kind].heightMm;
  const width = VEHICLE_SIZE[pose.kind].widthMm;
  group.position.set(
    mesh.position.x,
    consistCenterHeight(pose.z + TRACK_HEIGHT_MM, height, width, 0) - height / 2 - 4,
    mesh.position.z,
  );
  group.rotation.set(0, mesh.yaw, mesh.pitch, 'YXZ');
}

/** Place a derailing, crashing, or toppled vehicle beside or on top of its track. */
export function applyToppledPose(
  group: THREE.Group,
  pose: ConsistPose,
  layout: Layout,
): void {
  const toppled = toppledVehiclePose(layout, pose);
  group.position.copy(toppled.position);
  group.quaternion.copy(toppled.quaternion);
}

export interface VehicleMeshSpec {
  trainId: string;
  kind: ConsistPose['kind'];
  color: number;
  /** Without its logs. */
  empty?: boolean;
}

/**
 * Make `root` hold one mesh per spec, in the same order. Matching meshes are kept;
 * a mismatch is replaced in place, so later vehicles keep their own meshes. Models are
 * shared, so a dropped vehicle has nothing of its own to free.
 */
export function syncVehicleMeshes(
  root: THREE.Group,
  specs: VehicleMeshSpec[],
): THREE.Group[] {
  const previous = root.children as THREE.Group[];
  const next = specs.map((spec, index) => {
    const stamp = `${spec.trainId}:${spec.kind}:${spec.color}:${spec.empty ?? false}`;
    const existing = previous[index];
    if (existing?.userData.stamp === stamp) return existing;
    const mesh =
      spec.kind === 'engine'
        ? createEngineMesh(spec.color)
        : createCarMesh(spec.color, spec.empty);
    mesh.userData.stamp = stamp;
    mesh.userData.trainId = spec.trainId;
    mesh.userData.kind = spec.kind;
    return mesh;
  });
  const kept = new Set<THREE.Object3D>(next);
  for (const child of previous) {
    if (!kept.has(child)) child.parent = null;
  }
  for (const child of next) child.parent = root;
  root.children = next;
  return next;
}

/** Free the models that all vehicles share. */
export function disposeVehicleModels(): void {
  models.dispose();
}

export function consistLength(kind: ConsistPose['kind']): number {
  return kind === 'engine' ? ENGINE_LENGTH : CAR_LENGTH;
}
