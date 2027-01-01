import * as THREE from 'three';
import { TRACK_HEIGHT_MM } from '../catalog/dimensions';
import type { ConsistPose } from '../train/follower';
import type { Layout } from '../layout/types';
import { consistCenterHeight, poseToMesh } from './coords';
import { CAR_RED, GREY_FRONT, woodMaterial } from './materials';
import { toppledVehiclePose } from './topplePose';
import { VEHICLE_SIZE } from './vehicleSize';

const ENGINE_LENGTH = VEHICLE_SIZE.engine.lengthMm;
const CAR_LENGTH = VEHICLE_SIZE.car.lengthMm;
const BODY_WIDTH = VEHICLE_SIZE.engine.widthMm;
const ENGINE_HEIGHT = 28;
const CAR_HEIGHT = 22;

const engineBody = new THREE.BoxGeometry(ENGINE_LENGTH - 10, ENGINE_HEIGHT, BODY_WIDTH);
const engineCab = new THREE.BoxGeometry(24, 30, BODY_WIDTH - 2);
const engineFront = new THREE.BoxGeometry(7, 20, 24);
const chimney = new THREE.CylinderGeometry(4, 5, 12, 10);
const carBody = new THREE.BoxGeometry(CAR_LENGTH - 6, CAR_HEIGHT, BODY_WIDTH);
const wheel = new THREE.CylinderGeometry(6, 6, 4, 12);
wheel.rotateX(Math.PI / 2);

export interface TrainMeshPose extends ConsistPose {
  pitch?: number;
}

function addWheels(group: THREE.Group, length: number, color: number): void {
  const material = woodMaterial(color);
  const offsets = [-length / 2 + 14, length / 2 - 14];
  for (const x of offsets) {
    for (const z of [-12, 12]) {
      const mesh = new THREE.Mesh(wheel, material);
      mesh.position.set(x, 6, z);
      mesh.castShadow = true;
      group.add(mesh);
    }
  }
}

export function createEngineMesh(color: number): THREE.Group {
  const group = new THREE.Group();
  const bodyMat = woodMaterial(color);
  const body = new THREE.Mesh(engineBody, bodyMat);
  body.position.set(-4, ENGINE_HEIGHT / 2 + 4, 0);
  body.castShadow = true;
  const cab = new THREE.Mesh(engineCab, bodyMat);
  cab.position.set(-18, 22, 0);
  cab.castShadow = true;
  const front = new THREE.Mesh(
    engineFront,
    new THREE.MeshStandardMaterial({ color: GREY_FRONT, roughness: 0.55 }),
  );
  front.position.set(ENGINE_LENGTH / 2 - 6, 16, 0);
  front.castShadow = true;
  const stack = new THREE.Mesh(chimney, woodMaterial(0x3a2a1c));
  stack.position.set(16, 32, 0);
  stack.castShadow = true;
  group.add(body, cab, front, stack);
  addWheels(group, ENGINE_LENGTH, 0x3a2a1c);
  return group;
}

export function createCarMesh(color = CAR_RED): THREE.Group {
  const group = new THREE.Group();
  const body = new THREE.Mesh(carBody, woodMaterial(color));
  body.position.set(0, CAR_HEIGHT / 2 + 4, 0);
  body.castShadow = true;
  group.add(body);
  addWheels(group, CAR_LENGTH, 0x3a2a1c);
  return group;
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
}

/**
 * Make `root` hold one mesh per spec, in the same order. Matching meshes are kept;
 * a mismatch is replaced in place, so later vehicles keep their own meshes. The
 * materials of dropped vehicles are freed.
 */
export function syncVehicleMeshes(
  root: THREE.Group,
  specs: VehicleMeshSpec[],
): THREE.Group[] {
  const previous = root.children as THREE.Group[];
  const next = specs.map((spec, index) => {
    const stamp = `${spec.trainId}:${spec.kind}:${spec.color}`;
    const existing = previous[index];
    if (existing?.userData.stamp === stamp) return existing;
    const mesh =
      spec.kind === 'engine' ? createEngineMesh(spec.color) : createCarMesh(spec.color);
    mesh.userData.stamp = stamp;
    return mesh;
  });
  const kept = new Set<THREE.Object3D>(next);
  for (const child of previous) {
    if (kept.has(child)) continue;
    child.parent = null;
    disposeVehicleMaterials(child);
  }
  for (const child of next) child.parent = root;
  root.children = next;
  return next;
}

/** Each vehicle has its own materials. Its geometry is shared, so it stays. */
function disposeVehicleMaterials(vehicle: THREE.Object3D): void {
  vehicle.traverse((node) => {
    if (node instanceof THREE.Mesh) (node.material as THREE.Material).dispose();
  });
}

/** Free the geometry that all vehicles share. */
export function disposeVehicleGeometry(): void {
  for (const geometry of [engineBody, engineCab, engineFront, chimney, carBody, wheel]) {
    geometry.dispose();
  }
}

export function consistLength(kind: ConsistPose['kind']): number {
  return kind === 'engine' ? ENGINE_LENGTH : CAR_LENGTH;
}
