import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GRAIN_LENGTH_MM, GRAIN_WIDTH_MM } from './woodTexture';

/**
 * Small kit for toy models. A model is a list of painted wooden parts, merged into one
 * geometry with vertex colours, so the whole model is a single draw call.
 */
export interface Part {
  geometry: THREE.BufferGeometry;
  color: number;
  /** Moves the grain along, so equal planks look different. */
  grainShift?: number;
}

export interface Placement {
  x?: number;
  y?: number;
  z?: number;
  /** Turns in radians about each axis. */
  rx?: number;
  ry?: number;
  rz?: number;
}

const BEVEL_MM = 1.4;
/** Parts get darker below this height, as if their foot were in shade. */
const SHADE_HEIGHT_MM = 26;
const SHADE_AT_FOOT = 0.74;

function put(geometry: THREE.BufferGeometry, color: number, at: Placement): Part {
  geometry.rotateX(at.rx ?? 0);
  geometry.rotateY(at.ry ?? 0);
  geometry.rotateZ(at.rz ?? 0);
  geometry.translate(at.x ?? 0, at.y ?? 0, at.z ?? 0);
  return { geometry, color };
}

/** Block with softened edges, centred on its placement. */
export function block(
  size: [x: number, y: number, z: number],
  color: number,
  at: Placement = {},
  bevel = BEVEL_MM,
): Part {
  return put(new RoundedBoxGeometry(...size, 1, bevel), color, at);
}

/** Dowel, cone, or disc standing on the Y axis, centred on its placement. */
export function turned(
  radius: number | [top: number, bottom: number],
  height: number,
  color: number,
  at: Placement = {},
  sides = 16,
): Part {
  const [top, bottom] = typeof radius === 'number' ? [radius, radius] : radius;
  return put(new THREE.CylinderGeometry(top, bottom, height, sides), color, at);
}

/** Roughly carved ball with flat facets. */
export function ball(
  radius: number,
  color: number,
  at: Placement = {},
  squash = 1,
): Part {
  const geometry = new THREE.IcosahedronGeometry(radius, 1);
  geometry.scale(1, squash, 1);
  geometry.computeVertexNormals();
  return put(geometry, color, at);
}

/** Board cut to an outline in the XY plane, `thickness` deep and centred on Z. */
export function board(
  shape: THREE.Shape,
  thickness: number,
  color: number,
  at: Placement = {},
  bevel = 1,
): Part {
  const depth = thickness - bevel * 2;
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 1,
    curveSegments: 14,
  });
  geometry.translate(0, 0, -depth / 2);
  return put(geometry, color, at);
}

/** Lay the grain over a geometry, along its longest side. */
function addGrainUv(geometry: THREE.BufferGeometry, shift: number): void {
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const uv = new Float32Array(position.count * 2);
  const axes = ['x', 'y', 'z'] as const;
  const at = new THREE.Vector3();
  const facing = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    at.fromBufferAttribute(position, i);
    facing.fromBufferAttribute(normal, i);
    // Across the grain is whichever other axis the surface does not face.
    const [p, q] = axes.filter((item) => item !== axis) as ['x' | 'y', 'y' | 'z'];
    const across = Math.abs(facing[p]) > Math.abs(facing[q]) ? q : p;
    uv[i * 2] = at[axis] / GRAIN_LENGTH_MM + shift;
    uv[i * 2 + 1] = at[across] / GRAIN_WIDTH_MM + shift * 1.7;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

/** Merge parts into one geometry with colour, grain, and a little shade at the foot. */
export function carve(parts: Part[], footShade = true): THREE.BufferGeometry {
  const ready = parts.map(({ geometry, color, grainShift = 0 }) => {
    const plain = geometry.index ? geometry.toNonIndexed() : geometry;
    if (plain !== geometry) geometry.dispose();
    addGrainUv(plain, grainShift);
    const position = plain.getAttribute('position');
    const paint = new THREE.Color(color);
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i += 1) {
      const up = Math.min(1, Math.max(0, position.getY(i) / SHADE_HEIGHT_MM));
      const shade = footShade ? SHADE_AT_FOOT + (1 - SHADE_AT_FOOT) * up : 1;
      colors[i * 3] = paint.r * shade;
      colors[i * 3 + 1] = paint.g * shade;
      colors[i * 3 + 2] = paint.b * shade;
    }
    plain.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return plain;
  });
  const merged = mergeGeometries(ready);
  for (const geometry of ready) geometry.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Geometries built once for each key and kept until `dispose`. */
export class ModelCache {
  private readonly models = new Map<string, THREE.BufferGeometry>();

  get(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
    const known = this.models.get(key);
    if (known) return known;
    const made = build();
    this.models.set(key, made);
    return made;
  }

  dispose(): void {
    for (const geometry of this.models.values()) geometry.dispose();
    this.models.clear();
  }
}
