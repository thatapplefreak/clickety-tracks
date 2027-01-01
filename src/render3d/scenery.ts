// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { presetOf, type ObjectModel } from '../layout/objects';
import type { SceneObject } from '../layout/types';
import { layoutToThree } from './coords';
import { BUILDING_MODELS } from './buildings';
import { contactMaterial, paintMaterial } from './materials';
import { ball, block, board, carve, ModelCache, turned, type Part } from './model';
import { PAINT } from './paint';
import { gableRoof } from './parts';

const QUARTER = Math.PI / 2;

/**
 * Shed with an open arch at its -X end, or at both ends. An engine on track along X
 * fits through the arch.
 */
export function engineShedParts(length: number, x = 0, open: 'one' | 'both' = 'one') {
  const half = 29;
  const eaves = 48;
  const apex = 70;
  const gable = (at: number, door: boolean): Part => {
    const wall = new THREE.Shape();
    const foot = door ? 23 : 0;
    if (door) {
      // One outline around the arch, as the doorway reaches the ground.
      wall.moveTo(-half, 0);
      wall.lineTo(-foot, 0);
      wall.lineTo(-foot, 32);
      wall.absarc(0, 32, foot, Math.PI, 0, true);
      wall.lineTo(foot, 0);
    } else {
      wall.moveTo(-half, 0);
    }
    wall.lineTo(half, 0);
    wall.lineTo(half, eaves);
    wall.lineTo(0, apex);
    wall.lineTo(-half, eaves);
    wall.closePath();
    return board(wall, 6, PAINT.brick, { ry: QUARTER, x: at }, 0.8);
  };
  const end = length / 2 - 4;
  const parts: Part[] = [
    gable(x - end, true),
    gable(x + end, open === 'both'),
    ...gableRoof(length + 4, half * 2 + 8, apex - eaves + 2, PAINT.slate, eaves - 1).map(
      (part) => shifted(part, x),
    ),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      block([length - 10, eaves, 5], PAINT.brick, { x, y: eaves / 2, z: side * 26.5 }),
      block([length - 4, 6, 7], PAINT.stone, { x, y: 3, z: side * 26.5 }),
    );
    for (const at of [-0.22, 0.22]) {
      parts.push(
        block([17, 20, 2], PAINT.white, { x: x + at * length, y: 27, z: side * 29 }),
        block([13, 16, 2], PAINT.glass, { x: x + at * length, y: 27, z: side * 29.6 }),
      );
    }
  }
  // Smoke vent on the ridge.
  parts.push(
    block([20, 10, 12], PAINT.brick, { x, y: 76 }),
    block([26, 4, 18], PAINT.slate, { x, y: 82 }),
  );
  return parts;
}

function shifted(part: Part, x: number): Part {
  part.geometry.translate(x, 0, 0);
  return part;
}

function stationParts(): Part[] {
  const parts: Part[] = [
    block([120, 8, 64], PAINT.stone, { y: 4 }),
    block([118, 2, 5], PAINT.white, { y: 8.2, z: 28.5 }),
    block([78, 38, 30], PAINT.cream, { x: 15, y: 26, z: -10 }),
    block([80, 6, 32], PAINT.brick, { x: 15, y: 10.5, z: -10 }),
    ...gableRoof(86, 37, 19, PAINT.red, 44, -10).map((part) => shifted(part, 15)),
    // Clock tower. The dial has no hands or numbers.
    block([25, 68, 25], PAINT.cream, { x: -38, y: 41, z: -10 }),
    block([27, 6, 27], PAINT.brick, { x: -38, y: 10.5, z: -10 }),
    block([28, 4, 28], PAINT.white, { x: -38, y: 76, z: -10 }),
    turned([0.5, 21], 22, PAINT.red, { x: -38, y: 89, z: -10, ry: Math.PI / 4 }, 4),
    turned(8.5, 2.4, PAINT.dark, { rx: QUARTER, x: -38, y: 63, z: 2.9 }),
    turned(6.8, 2.4, PAINT.white, { rx: QUARTER, x: -38, y: 63, z: 3.5 }),
    // Canopy over the platform.
    block([82, 3.5, 23], PAINT.slate, { x: 15, y: 42, z: 14, rx: 0.14 }),
    block([12, 26, 2.4], PAINT.blue, { x: 15, y: 21, z: 5.4 }),
    block([32, 6, 8], PAINT.woodDark, { x: 38, y: 11, z: 13 }),
    block([17, 10, 2.4], PAINT.blue, { x: -38, y: 40, z: 3 }),
  ];
  for (const x of [-19, 15, 49]) {
    parts.push(turned(2.2, 32, PAINT.white, { x, y: 24, z: 22 }, 10));
  }
  for (const x of [-8, 38]) {
    parts.push(
      block([16, 18, 2.4], PAINT.white, { x, y: 26, z: 5.2 }),
      block([12.5, 14.5, 2.4], PAINT.glass, { x, y: 26, z: 5.8 }),
    );
  }
  return parts;
}

function stopParts(): Part[] {
  return [
    block([44, 6, 26], PAINT.stone, { y: 3 }),
    block([42, 2, 4], PAINT.white, { y: 6.2, z: 10 }),
    turned(2.2, 48, PAINT.white, { x: -11, y: 28 }),
    turned(11, 3, PAINT.white, { rx: QUARTER, x: -11, y: 48, z: 2 }, 24),
    turned(8.6, 3, PAINT.blue, { rx: QUARTER, x: -11, y: 48, z: 2.8 }, 24),
    block([22, 3, 8], PAINT.wood, { x: 8, y: 14, z: -2 }),
    block([22, 8, 2], PAINT.wood, { x: 8, y: 20, z: -6, rx: -0.15 }),
    block([3, 8, 7], PAINT.woodDark, { x: 0, y: 10, z: -2 }),
    block([3, 8, 7], PAINT.woodDark, { x: 16, y: 10, z: -2 }),
  ];
}

/** Board the table trees are cut from: thick enough to stand by itself. */
const TREE_THICK_MM = 18;

/** Toy tree cut from one thick board, standing on its own foot. */
function boardTree(
  outline: [x: number, y: number][],
  color: number,
  scale: number,
  at: { x: number; y: number; z: number },
  thickness = 15 * scale,
): Part[] {
  const shape = new THREE.Shape();
  const right = outline.map(([x, y]) => new THREE.Vector2(x * scale, y * scale));
  const left = [...right].reverse().map(({ x, y }) => new THREE.Vector2(-x, y));
  shape.setFromPoints([...right, ...left]);
  return [board(shape, thickness, color, at, 1.2 * scale)];
}

/** Smooth drop-shaped tree. Points run up the right side from the foot. */
export function treeParts(scale = 1, x = 0, y = 0, z = 0, thickness?: number): Part[] {
  const outline: [number, number][] = [
    [12, 0],
    [12, 3],
    [7, 9],
    [7, 12],
    [15, 17],
    [18, 22],
    [18.5, 27],
    [16, 42],
    [11, 64],
    [8, 75],
    [4.5, 79.5],
    [0.5, 80.5],
  ];
  return boardTree(outline, PAINT.board, scale, { x, y, z }, thickness);
}

/** Tree with scalloped edges. */
export function pineParts(scale = 1, x = 0, y = 0, z = 0, thickness?: number): Part[] {
  const outline: [number, number][] = [
    [11, 0],
    [11, 4],
    [5.5, 8],
    [5.5, 11],
  ];
  const tiers = 6;
  for (let tier = 0; tier < tiers; tier += 1) {
    const reach = 18 - tier * 2.5;
    const foot = 11 + tier * 10;
    outline.push(
      [reach - 3, foot + 0.5],
      [reach, foot + 3.5],
      [reach - 0.8, foot + 7],
      [reach - 4, foot + 9.6],
    );
  }
  outline.push([0.5, 73]);
  return boardTree(outline, PAINT.pine, scale, { x, y, z }, thickness);
}

/** Mound with a flat foot. */
function mound(size: [x: number, y: number, z: number], color: number, x = 0, z = 0) {
  const geometry = new THREE.IcosahedronGeometry(1, 4);
  geometry.scale(...size);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i += 1) {
    position.setY(i, Math.max(0, position.getY(i)));
  }
  geometry.translate(x, 0, z);
  geometry.computeVertexNormals();
  return { geometry, color };
}

function hillParts(): Part[] {
  return [
    mound([85, 34, 60], PAINT.grassDark),
    mound([54, 52, 42], PAINT.grass, -12, -6),
    mound([34, 42, 30], PAINT.leafLight, 30, 6),
    ...pineParts(0.5, -16, 50, -8),
    ...pineParts(0.38, -34, 42, 4),
    ...treeParts(0.42, 30, 39, 6),
    ball(7, PAINT.stone, { x: 8, y: 30, z: 42 }, 0.7),
    ball(5, PAINT.stoneLight, { x: 18, y: 27, z: 43 }, 0.7),
  ];
}

const MODELS: Record<ObjectModel, () => Part[]> = {
  station: stationParts,
  shed: () => engineShedParts(106),
  stop: stopParts,
  tree: () => treeParts(0.94, 0, 0, 0, TREE_THICK_MM),
  pine: () => pineParts(1.03, 0, 0, 0, TREE_THICK_MM),
  hill: hillParts,
  ...BUILDING_MODELS,
};

const models = new ModelCache();

/** Ellipse of soft shade, one unit across, darkest in the middle. */
function contactPatch(): THREE.BufferGeometry {
  const sides = 28;
  const positions: number[] = [];
  const colors: number[] = [];
  const spoke = (i: number, r: number): number[] => {
    const turn = (i / sides) * Math.PI * 2;
    return [Math.cos(turn) * r, 0, -Math.sin(turn) * r];
  };
  const rings: [radius: number, alpha: number][] = [
    [0, 0.5],
    [0.36, 0.42],
    [0.5, 0],
  ];
  for (let ring = 0; ring < rings.length - 1; ring += 1) {
    const [r0, a0] = rings[ring]!;
    const [r1, a1] = rings[ring + 1]!;
    for (let i = 0; i < sides; i += 1) {
      positions.push(...spoke(i, r0), ...spoke(i, r1), ...spoke(i + 1, r1));
      colors.push(1, 1, 1, a0, 1, 1, 1, a1, 1, 1, 1, a1);
      if (r0 === 0) continue;
      positions.push(...spoke(i, r0), ...spoke(i + 1, r1), ...spoke(i + 1, r0));
      colors.push(1, 1, 1, a0, 1, 1, 1, a1, 1, 1, 1, a0);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  return geometry;
}

/** Shade on the ground under something `width` by `depth` millimetres. */
export function createContactShade(width: number, depth: number): THREE.Mesh {
  const mesh = new THREE.Mesh(models.get('contact', contactPatch), contactMaterial);
  mesh.scale.set(width, 1, depth);
  mesh.position.y = 0.5;
  mesh.name = 'contact';
  return mesh;
}

function modelOf(id: ObjectModel): THREE.BufferGeometry {
  return models.get(id, () => carve(MODELS[id]()));
}

/** Height of an object's model above the table. */
export function objectHeightMm(object: SceneObject): number {
  return modelOf(presetOf(object).id).boundingBox!.max.y;
}

/** Toy model of a table object at its place in the layout. */
export function createSceneObject(
  object: SceneObject,
  material: THREE.Material = paintMaterial,
): THREE.Group {
  const preset = presetOf(object);
  const group = new THREE.Group();
  group.name = preset.id;
  const at = layoutToThree(object.x, object.y, object.z);
  group.position.set(at.x, at.y, at.z);
  group.rotation.y = object.rotation;
  const body = new THREE.Mesh(modelOf(preset.id), material);
  // Only the model answers to picking, not the shade around it.
  body.userData.objectId = object.id;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body, createContactShade(preset.widthMm * 1.3, preset.depthMm * 1.35));
  return group;
}

/** Free the object models that all views share. */
export function disposeSceneryModels(): void {
  models.dispose();
}
