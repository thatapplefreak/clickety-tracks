// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';

/** Millimetres of wood that one repeat of the grain covers, along and across it. */
export const GRAIN_LENGTH_MM = 320;
export const GRAIN_WIDTH_MM = 80;

const SIZE = 128;

/** Repeatable value in 0..1 for a lattice point. */
function lattice(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

/** Smooth noise that repeats every `px` by `py` cells, so the texture tiles. */
function tiledNoise(x: number, y: number, px: number, py: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const ease = (t: number): number => t * t * (3 - 2 * t);
  const fx = ease(x - x0);
  const fy = ease(y - y0);
  const at = (i: number, j: number): number => lattice((x0 + i) % px, (y0 + j) % py);
  const low = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
  const high = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
  return low + (high - low) * fy;
}

/** Brightness of the grain at `u` along and `v` across it, both 0..1. */
export function grainAt(u: number, v: number): number {
  const wave = tiledNoise(u * 3, v * 5, 3, 5);
  const rings = 0.5 + 0.5 * Math.sin((v * 5 + wave * 1.5) * Math.PI * 2);
  const fibre = tiledNoise(u * 8, v * 64, 8, 64);
  return 1 - 0.055 * rings - 0.075 * fibre;
}

/** Pale grain that tints whatever colour it is multiplied with. Made without a canvas. */
export function createGrainTexture(): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const light = grainAt(x / SIZE, y / SIZE);
      const at = (y * SIZE + x) * 4;
      data[at] = Math.round(255 * light);
      data[at + 1] = Math.round(255 * light ** 1.15);
      data[at + 2] = Math.round(255 * light ** 1.4);
      data[at + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}
