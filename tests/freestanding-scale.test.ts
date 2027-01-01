// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { emptyLayout } from '../src/layout/document';
import { OBJECT_PRESETS, placeObject, type ObjectModel } from '../src/layout/objects';
import { createSceneObject } from '../src/render3d/scenery';

/** Width, depth and height of the real pieces, in millimetres, beside 40 mm track. */
const REAL_SIZE: [id: ObjectModel, width: number, depth: number, height?: number][] = [
  ['barn', 180, 130, 130],
  ['barrel_loader', 148, 88, 115],
  ['airfield', 200, 200, 165],
  ['station', 120, 64],
  ['shed', 112, 74],
  ['stop', 44, 26],
  ['tree', 36, 24, 75],
  ['pine', 40, 24, 75],
  ['hill', 170, 120],
  ['sign_stop', 26, 14, 62],
  ['sign_crossing', 26, 14, 62],
  ['sign_light', 28, 20, 68],
];

/** How far a roof edge or a painted face may reach past the footprint. */
const OVERHANG_MM = 1;

function modelBox(id: ObjectModel): THREE.Box3 {
  const object = placeObject(emptyLayout('Test'), id, 0, 0).objects[0]!;
  return new THREE.Box3().setFromObject(createSceneObject(object).children[0]!);
}

describe('freestanding objects at real scale', () => {
  it.each(REAL_SIZE)('gives %s a footprint of %d x %d mm', (id, width, depth) => {
    expect(OBJECT_PRESETS.find((preset) => preset.id === id)).toMatchObject({
      widthMm: width,
      depthMm: depth,
    });
  });

  it.each(REAL_SIZE)('fits the %s model to its footprint', (id, width, depth, height) => {
    const box = modelBox(id);
    const size = box.getSize(new THREE.Vector3());
    expect(box.min.y).toBeGreaterThanOrEqual(-0.05);
    expect(box.min.y).toBeLessThan(0.5);
    // Each side by itself, so a model that is off the middle fails too.
    expect(box.max.x).toBeLessThanOrEqual(width / 2 + OVERHANG_MM);
    expect(box.min.x).toBeGreaterThanOrEqual(-width / 2 - OVERHANG_MM);
    expect(box.max.z).toBeLessThanOrEqual(depth / 2 + OVERHANG_MM);
    expect(box.min.z).toBeGreaterThanOrEqual(-depth / 2 - OVERHANG_MM);
    expect(size.x).toBeGreaterThan(width * 0.9);
    // Trees are flat boards, a little thinner than the ground kept for them.
    expect(size.z).toBeGreaterThan(depth * (/^(tree|pine)$/.test(id) ? 0.7 : 0.9));
    if (height !== undefined) expect(Math.abs(size.y - height)).toBeLessThan(3);
  });
});
