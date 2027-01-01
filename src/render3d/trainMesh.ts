import * as THREE from 'three';
import { TRACK_HEIGHT_MM } from '../catalog/dimensions';
import type { ConsistPose } from '../train/follower';
import { consistCenterHeight, layoutToThree, poseToMesh } from './coords';
import { CAR_RED, GREY_FRONT, woodMaterial } from './materials';

const ENGINE_LENGTH = 78;
const CAR_LENGTH = 62;
const BODY_WIDTH = 32;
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

export function applyConsistPose(group: THREE.Group, pose: TrainMeshPose): void {
  const mesh = poseToMesh({
    x: pose.x,
    y: pose.y,
    z: 0,
    heading: pose.heading,
    pitch: pose.pitch ?? 0,
    roll: pose.roll ?? 0,
  });
  const height = pose.kind === 'engine' ? ENGINE_HEIGHT : CAR_HEIGHT;
  const roll = pose.roll ?? 0;
  const squash = pose.squash ?? 1;
  const tip = Math.min(1, Math.abs(roll) / (Math.PI / 2));
  const clearMm = 18 * tip;
  const sideX = Math.cos(pose.heading + Math.PI / 2) * clearMm;
  const sideY = Math.sin(pose.heading + Math.PI / 2) * clearMm;
  const cleared = layoutToThree(pose.x + sideX, pose.y + sideY, 0);
  group.position.set(
    cleared.x,
    consistCenterHeight(pose.z + TRACK_HEIGHT_MM, height, BODY_WIDTH, roll) -
      height / 2 -
      4,
    cleared.z,
  );
  group.rotation.order = 'YXZ';
  group.rotation.y = mesh.yaw;
  group.rotation.x = mesh.roll;
  group.rotation.z = mesh.pitch;
  // Keep the wooden body readable while it rolls. Core squash is for the 2D view.
  group.scale.set(1, Math.max(0.92, squash), 1);
}

export function consistLength(kind: ConsistPose['kind']): number {
  return kind === 'engine' ? ENGINE_LENGTH : CAR_LENGTH;
}
