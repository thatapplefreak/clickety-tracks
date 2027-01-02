// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { installPartKit } from '../vehicles/parts';
import { paintMaterial } from './materials';
import { ball, block, carve, dowel, mirrored, place, turned, type Part } from './model';

/**
 * Hands the toy-model kit to the vehicle catalog, and exports the parts vehicles are
 * made of. Importing this module is what lets catalog vehicles build their parts.
 */
installPartKit({ block, turned, ball, dowel, place, mirrored });

export {
  BODY_WIDTH,
  BRASS,
  GREY_FRONT,
  MAGNET,
  PAINT,
  QUARTER,
  runningGear,
} from '../vehicles/parts';
export { ball, block, dowel, mirrored, place, turned, type Part };

/** Parts merged into one painted mesh in a group, as the table draws vehicles. */
export function buildPartsGroup(parts: Part[]): THREE.Group {
  const mesh = new THREE.Mesh(carve(parts), paintMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return new THREE.Group().add(mesh);
}
