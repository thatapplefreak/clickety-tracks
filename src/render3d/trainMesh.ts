// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { TRACK_HEIGHT_MM } from '../catalog/dimensions';
import type { ConsistPose } from '../train/follower';
import type { Layout } from '../layout/types';
import { consistCenterHeight, poseToMesh } from './coords';
import { CAR_RED, paintMaterial } from './materials';
import { carve, ModelCache } from './model';
import { toppledVehiclePose } from './topplePose';
import {
  ball,
  block,
  BODY_WIDTH,
  BRASS,
  GREY_FRONT,
  PAINT,
  QUARTER,
  runningGear,
  turned,
  type Part,
} from './vehicleParts';
import { VEHICLE_SIZE } from './vehicleSize';
import { BODIES, knownBody, type VehicleBody } from '../train/designs';
import { hexToColor } from '../vehicles/parts';
import { getCatalogVehicle } from '../vehicles/registry';
import type { CatalogVehicle } from '../vehicles/types';

/** The parts kit, for catalog vehicles and other models drawn like the trains. */
export {
  ball,
  block,
  BODY_WIDTH,
  BRASS,
  buildPartsGroup,
  GREY_FRONT,
  PAINT,
  runningGear,
  turned,
  type Part,
} from './vehicleParts';

const ENGINE_LENGTH = VEHICLE_SIZE.engine.lengthMm;
const CAR_LENGTH = VEHICLE_SIZE.car.lengthMm;

/** One model for each kind and colour. All vehicles share the paint material. */
const models = new ModelCache();

export interface TrainMeshPose extends ConsistPose {
  pitch?: number;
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

/** Tender engine: a longer boiler, the cab at the back, and a grey disc for a front. */
function tenderEngineParts(color: number): Part[] {
  return [
    ...runningGear(ENGINE_LENGTH, [-22, 0, 22]),
    block([70, 4, 28], color, { y: 12 }),
    turned(10.8, 48, color, { rz: QUARTER, x: 9, y: 21 }, 24),
    turned(11.3, 2, BRASS, { rz: QUARTER, x: 0, y: 21 }, 24),
    turned(11.3, 2, BRASS, { rz: QUARTER, x: 30, y: 21 }, 24),
    turned(9.6, 3, GREY_FRONT, { rz: QUARTER, x: 34, y: 21 }, 24),
    turned([5.5, 3.6], 11, PAINT.dark, { x: 25, y: 34.5 }),
    ball(5.2, color, { x: 11, y: 31.5 }),
    block([20, 22, 28], color, { x: -25, y: 23 }),
    block([10, 9, 28.8], PAINT.glass, { x: -25, y: 26 }, 0.4),
    block([26, 3.4, BODY_WIDTH], PAINT.dark, { x: -25, y: 35 }),
  ];
}

/** Diesel: a low hood, a cab at the back, and a grey panel for a front. */
function dieselParts(color: number): Part[] {
  const length = BODIES.diesel.lengthMm;
  return [
    ...runningGear(length, [-30, -18, 18, 30]),
    block([length - 4, 4, 29], PAINT.dark, { y: 12 }),
    block([52, 16, 26], color, { x: 10, y: 21 }),
    block([2.4, 12, 20], GREY_FRONT, { x: 36.6, y: 21 }, 0.4),
    block([24, 24, 30], color, { x: -28, y: 25 }),
    block([24.8, 8, 20], PAINT.glass, { x: -28, y: 29 }, 0.4),
    block([12, 8, 30.8], PAINT.glass, { x: -28, y: 29 }, 0.4),
    block([26, 3, BODY_WIDTH], PAINT.dark, { x: -28, y: 38 }),
    block([46, 2, 20], PAINT.dark, { x: 10, y: 29.5 }),
  ];
}

/** Short tender with a heap of coal. */
function tenderParts(color: number): Part[] {
  const length = BODIES.tender.lengthMm;
  return [
    ...runningGear(length, [-12, 12]),
    block([length - 4, 14, 29], color, { y: 16 }),
    block([length - 10, 4, 24], PAINT.dark, { y: 24 }),
  ];
}

/** Open wagon of today's size, with a load of coal. */
function coalParts(color: number): Part[] {
  return [
    ...runningGear(CAR_LENGTH, [-17, 17]),
    block([54, 12, 29], color, { y: 15 }),
    block([56, 3, BODY_WIDTH], color, { y: 20 }),
    block([50, 4, 25], PAINT.dark, { y: 21.5 }),
  ];
}

/** Closed coach with a band of windows and a roof. */
function coachParts(color: number): Part[] {
  const length = BODIES.coach.lengthMm;
  return [
    ...runningGear(length, [-28, 28]),
    block([length - 4, 20, 29], color, { y: 21 }),
    block([length - 16, 6, 29.6], PAINT.glass, { y: 24 }, 0.4),
    block([length - 2, 3, BODY_WIDTH], PAINT.dark, { y: 32.5 }),
  ];
}

/** Round tank on a flat frame. */
function tankerParts(color: number): Part[] {
  return [
    ...runningGear(CAR_LENGTH, [-17, 17]),
    block([56, 4, 29], PAINT.dark, { y: 12 }),
    turned(11, 50, color, { rz: QUARTER, y: 24 }, 24),
    turned(4, 4, color, { y: 36 }),
  ];
}

/** Short van with an open end. */
function brakeVanParts(color: number): Part[] {
  const length = BODIES.brake_van.lengthMm;
  return [
    ...runningGear(length, [-15, 15]),
    block([length - 4, 4, 29], color, { y: 12 }),
    block([36, 18, 28], color, { x: -5, y: 23 }),
    block([8, 6, 28.6], PAINT.glass, { x: -14, y: 26 }, 0.4),
    block([40, 3, 31], PAINT.dark, { x: -5, y: 33.5 }),
  ];
}

function bodyParts(
  kind: ConsistPose['kind'],
  body: VehicleBody | null,
  color: number,
  empty: boolean,
): Part[] {
  switch (body) {
    case 'tender_engine':
      return tenderEngineParts(color);
    case 'diesel':
      return dieselParts(color);
    case 'tender':
      return tenderParts(color);
    case 'coal':
      return coalParts(color);
    case 'coach':
      return coachParts(color);
    case 'tanker':
      return tankerParts(color);
    case 'brake_van':
      return brakeVanParts(color);
    default:
      // The tank engine and log wagon, also for a body from a newer version.
      return kind === 'engine' ? engineParts(color) : carParts(color, empty);
  }
}

/** The body drawn for a vehicle of this kind: one it does not match is drawn plain. */
function drawnBody(kind: ConsistPose['kind'], body?: string): VehicleBody | null {
  const known = knownBody(body);
  return known && BODIES[known].kind === kind ? known : null;
}

/** The catalog vehicle drawn for a vehicle of this kind, if its id is known. */
function drawnCatalogVehicle(
  kind: ConsistPose['kind'],
  vehicleId?: string,
): CatalogVehicle | undefined {
  const found = getCatalogVehicle(vehicleId);
  return found && (found.role === 'engine') === (kind === 'engine') ? found : undefined;
}

function vehicle(
  kind: ConsistPose['kind'],
  color: number,
  empty = false,
  body?: string,
  vehicleId?: string,
): THREE.Group {
  const catalog = drawnCatalogVehicle(kind, vehicleId);
  if (catalog) {
    const geometry = models.get(`catalog:${catalog.id}:${color}`, () =>
      carve(catalog.buildParts(color)),
    );
    const mesh = new THREE.Mesh(geometry, paintMaterial);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return new THREE.Group().add(mesh);
  }
  const shape = drawnBody(kind, body);
  const geometry = models.get(`${kind}:${shape ?? ''}:${color}:${empty}`, () =>
    carve(bodyParts(kind, shape, color, empty)),
  );
  const mesh = new THREE.Mesh(geometry, paintMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return new THREE.Group().add(mesh);
}

export function createEngineMesh(
  color: number,
  body?: string,
  vehicleId?: string,
): THREE.Group {
  return vehicle('engine', color, false, body, vehicleId);
}

export function createCarMesh(
  color = CAR_RED,
  empty = false,
  body?: string,
  vehicleId?: string,
): THREE.Group {
  return vehicle('car', color, empty, body, vehicleId);
}

/**
 * The mesh of a catalog vehicle, in `color` or its own colour, or null for an unknown
 * id. Used by the train builder's previews and the contact-sheet script.
 */
export function createVehicleMesh(vehicleId: string, color?: number): THREE.Group | null {
  const found = getCatalogVehicle(vehicleId);
  if (!found) return null;
  const kind = found.role === 'engine' ? 'engine' : 'car';
  const paint = color ?? hexToColor(found.defaultColor, BODIES[found.baseBody].color);
  const mesh = vehicle(kind, paint, false, found.baseBody, found.id);
  mesh.userData.vehicleId = found.id;
  return mesh;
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
  /** Body from the train builder. Missing means the tank engine or log wagon. */
  body?: string;
  /** Catalog vehicle drawn in place of the body, when this version knows it. */
  vehicleId?: string;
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
    const stamp = `${spec.trainId}:${spec.kind}:${spec.body ?? ''}:${spec.vehicleId ?? ''}:${spec.color}:${spec.empty ?? false}`;
    const existing = previous[index];
    if (existing?.userData.stamp === stamp) return existing;
    const mesh =
      spec.kind === 'engine'
        ? createEngineMesh(spec.color, spec.body, spec.vehicleId)
        : createCarMesh(spec.color, spec.empty, spec.body, spec.vehicleId);
    mesh.userData.stamp = stamp;
    mesh.userData.trainId = spec.trainId;
    mesh.userData.kind = spec.kind;
    if (spec.body) mesh.userData.body = spec.body;
    if (drawnCatalogVehicle(spec.kind, spec.vehicleId)) {
      mesh.userData.vehicleId = spec.vehicleId;
    }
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
