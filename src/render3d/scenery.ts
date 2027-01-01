import * as THREE from 'three';
import { presetOf, type ObjectModel } from '../layout/objects';
import type { SceneObject } from '../layout/types';
import { layoutToThree } from './coords';
import { contactMaterial, paintMaterial } from './materials';
import { ball, block, board, carve, ModelCache, turned, type Part } from './model';

/** Paint colours of the toy buildings and plants. */
export const PAINT = {
  cream: 0xf2e3c2,
  red: 0xc23b2c,
  brick: 0xb0543a,
  blue: 0x2f639c,
  slate: 0x56697a,
  stone: 0xb9b2a4,
  stoneLight: 0xd8d0bf,
  glass: 0xa9d3e4,
  white: 0xf7f3e8,
  dark: 0x33291f,
  wood: 0xd9ad72,
  woodDark: 0x8d5f38,
  leaf: 0x5f9a3c,
  leafLight: 0x83b84e,
  pine: 0x2c6b46,
  pineLight: 0x3b8257,
  grass: 0x7fae4c,
  grassDark: 0x5d8f3c,
} as const;

const QUARTER = Math.PI / 2;

/** Roof with a gable at each end. The ridge runs along X. `y` is the eaves height. */
function gableRoof(
  length: number,
  width: number,
  rise: number,
  color: number,
  y: number,
  z = 0,
): Part[] {
  const thick = 4;
  const slope = Math.atan2(rise, width / 2);
  const slab = Math.hypot(rise, width / 2) + 4;
  const sides = [-1, 1].map((side) =>
    block([length, thick, slab], color, {
      rx: side * slope,
      y: y + rise / 2 + thick / 2 - 1,
      z: z + side * (width / 4 + 1),
    }),
  );
  return [...sides, block([length + 2, 4, 6], color, { y: y + rise + 3, z })];
}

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
    block([96, 7, 56], PAINT.stone, { y: 3.5 }),
    block([94, 2, 5], PAINT.white, { y: 7.2, z: 24 }),
    block([62, 32, 28], PAINT.cream, { x: 12, y: 22, z: -10 }),
    block([64, 5, 30], PAINT.brick, { x: 12, y: 9, z: -10 }),
    ...gableRoof(70, 36, 17, PAINT.red, 37, -10).map((part) => shifted(part, 12)),
    // Clock tower. The dial has no hands or numbers.
    block([20, 58, 22], PAINT.cream, { x: -30, y: 35, z: -10 }),
    block([22, 5, 24], PAINT.brick, { x: -30, y: 9, z: -10 }),
    block([23, 3, 25], PAINT.white, { x: -30, y: 64, z: -10 }),
    turned([0.5, 18], 20, PAINT.red, { x: -30, y: 75, z: -10, ry: Math.PI / 4 }, 4),
    turned(7, 2, PAINT.dark, { rx: QUARTER, x: -30, y: 53, z: 1.4 }),
    turned(5.6, 2, PAINT.white, { rx: QUARTER, x: -30, y: 53, z: 2 }),
    // Canopy over the platform.
    block([66, 3, 20], PAINT.slate, { x: 12, y: 35, z: 12, rx: 0.14 }),
    block([10, 22, 2], PAINT.blue, { x: 12, y: 18, z: 4.6 }),
    block([26, 4, 7], PAINT.woodDark, { x: 30, y: 12, z: 12 }),
    block([14, 9, 2], PAINT.blue, { x: -30, y: 34, z: 1.6 }),
  ];
  for (const x of [-15, 12, 39]) {
    parts.push(turned(1.8, 27, PAINT.white, { x, y: 20, z: 19 }, 10));
  }
  for (const x of [-6, 30]) {
    parts.push(
      block([13, 15, 2], PAINT.white, { x, y: 22, z: 4.4 }),
      block([10, 12, 2], PAINT.glass, { x, y: 22, z: 5 }),
    );
  }
  return parts;
}

function stopParts(): Part[] {
  return [
    block([44, 6, 26], PAINT.stone, { y: 3 }),
    block([42, 2, 4], PAINT.white, { y: 6.2, z: 10 }),
    turned(2.2, 48, PAINT.white, { x: -14, y: 28 }),
    turned(11, 3, PAINT.white, { rx: QUARTER, x: -14, y: 48, z: 2 }, 24),
    turned(8.6, 3, PAINT.blue, { rx: QUARTER, x: -14, y: 48, z: 2.8 }, 24),
    block([22, 3, 8], PAINT.wood, { x: 8, y: 14, z: -2 }),
    block([22, 8, 2], PAINT.wood, { x: 8, y: 20, z: -6, rx: -0.15 }),
    block([3, 8, 7], PAINT.woodDark, { x: 0, y: 10, z: -2 }),
    block([3, 8, 7], PAINT.woodDark, { x: 16, y: 10, z: -2 }),
  ];
}

export function treeParts(scale = 1, x = 0, y = 0, z = 0): Part[] {
  const at = (dx: number, dy: number, dz: number) => ({
    x: x + dx * scale,
    y: y + dy * scale,
    z: z + dz * scale,
  });
  return [
    turned([3.4 * scale, 5 * scale], 34 * scale, PAINT.woodDark, at(0, 17, 0), 10),
    ball(20 * scale, PAINT.leaf, at(0, 46, 0), 0.95),
    ball(14 * scale, PAINT.leafLight, at(7, 60, 5)),
    ball(12 * scale, PAINT.leaf, at(-9, 56, -6)),
  ];
}

export function pineParts(scale = 1, x = 0, y = 0, z = 0): Part[] {
  const tier = (radius: number, height: number, up: number, color: number): Part =>
    turned(
      [1.5 * scale, radius * scale],
      height * scale,
      color,
      { x, y: y + up * scale, z },
      12,
    );
  return [
    turned(4 * scale, 18 * scale, PAINT.woodDark, { x, y: y + 9 * scale, z }, 10),
    tier(20, 32, 30, PAINT.pine),
    tier(16, 28, 48, PAINT.pineLight),
    tier(11, 24, 65, PAINT.pine),
  ];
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
    mound([82, 34, 57], PAINT.grassDark),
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
  shed: () => engineShedParts(92),
  stop: stopParts,
  tree: () => treeParts(1.1),
  pine: () => pineParts(1.1),
  hill: hillParts,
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
  const body = new THREE.Mesh(
    models.get(preset.id, () => carve(MODELS[preset.id]())),
    material,
  );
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
