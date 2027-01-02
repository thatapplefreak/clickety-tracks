// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import type { TableSize } from '../layout/types';
import type { ThemeName } from '../ui/prefs';
import { contactMaterial, paintMaterial, WOOD_TABLE, WOOD_TABLE_EDGE } from './materials';
import { block, carve, type Part } from './model';
import { createContactShade } from './scenery';

const TOP_MM = 20;
const PLANK_MM = 110;
const MAX_PLANKS = 24;
const RIM_MM = 18;
/** The rim stands a little proud of the top, like on a play table. */
const RIM_LIFT_MM = 7;
const LEG_MM = 44;
const LEG_LENGTH_MM = 300;
/** Small changes in tone from plank to plank. */
const PLANK_TONES = [1, 0.93, 1.05, 0.97, 1.03, 0.9];

export const FLOOR_Y = -TOP_MM - LEG_LENGTH_MM;
/** The floor of each theme, a little darker than the sky so the table stands on it. */
export const FLOOR_COLORS: Record<ThemeName, number> = {
  warm: 0xddcdb0,
  dusk: 0x1a1612,
};

/** Plank top with its surface at height 0, a rim around it, and four legs. */
export function createTable({ widthMm, depthMm }: TableSize): THREE.Mesh {
  const parts: Part[] = [];
  const planks = Math.min(MAX_PLANKS, Math.max(1, Math.round(depthMm / PLANK_MM)));
  const plank = depthMm / planks;
  for (let i = 0; i < planks; i += 1) {
    const color = new THREE.Color(WOOD_TABLE);
    color.multiplyScalar(PLANK_TONES[i % PLANK_TONES.length]!);
    parts.push({
      ...block([widthMm, TOP_MM, plank], color.getHex(), {
        y: -TOP_MM / 2,
        z: -depthMm / 2 + plank * (i + 0.5),
      }),
      grainShift: i * 0.37,
    });
  }
  const rim = TOP_MM + RIM_LIFT_MM + 8;
  const y = RIM_LIFT_MM - rim / 2;
  for (const side of [-1, 1]) {
    parts.push(
      block(
        [widthMm + RIM_MM * 2, rim, RIM_MM],
        WOOD_TABLE_EDGE,
        { y, z: side * (depthMm / 2 + RIM_MM / 2) },
        3,
      ),
      block(
        [RIM_MM, rim, depthMm + 2],
        WOOD_TABLE_EDGE,
        { y, x: side * (widthMm / 2 + RIM_MM / 2) },
        3,
      ),
    );
    for (const end of [-1, 1]) {
      parts.push(
        block(
          [LEG_MM, LEG_LENGTH_MM, LEG_MM],
          WOOD_TABLE_EDGE,
          {
            x: side * (widthMm / 2 - LEG_MM),
            y: -TOP_MM - LEG_LENGTH_MM / 2,
            z: end * (depthMm / 2 - LEG_MM),
          },
          4,
        ),
      );
    }
  }
  const mesh = new THREE.Mesh(carve(parts, false), paintMaterial);
  mesh.name = 'table';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Plain floor that fades into the background, with the table's shade on it.
 * `setFloorReach` gives it its size.
 */
export function createFloor(
  { widthMm, depthMm }: TableSize,
  theme: ThemeName = 'warm',
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'floor';
  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: FLOOR_COLORS[theme] }),
  );
  const shade = createContactShade(widthMm * 1.7, depthMm * 1.8);
  const faint = contactMaterial.clone();
  faint.opacity = 0.45;
  shade.material = faint;
  group.add(floor, shade);
  group.position.y = FLOOR_Y;
  return group;
}

/** Spread the floor past the far plane, also at the sides of a wide view. */
export function setFloorReach(floor: THREE.Group, farMm: number): void {
  floor.children[0]!.scale.set(farMm * 1.5, 1, farMm * 1.5);
}

/** Color the floor for a theme. */
export function setFloorTheme(floor: THREE.Group, theme: ThemeName): void {
  const ground = floor.children[0] as THREE.Mesh<
    THREE.BufferGeometry,
    THREE.MeshBasicMaterial
  >;
  ground.material.color.setHex(FLOOR_COLORS[theme]);
}

/** Free a table and floor. The paint and the shape of the shade are shared. */
export function disposeTable(table: THREE.Mesh, floor: THREE.Group): void {
  table.geometry.dispose();
  const ground = floor.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  ground.geometry.dispose();
  ground.material.dispose();
  (
    floor.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>
  ).material.dispose();
}
