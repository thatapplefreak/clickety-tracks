// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { createGrainTexture } from './woodTexture';

export { GREY_FRONT } from '../paint';

export const WOOD = 0xf0cf9c;
export const WOOD_TABLE = 0xb78f68;
export const WOOD_TABLE_EDGE = 0x8a6242;
export const GROOVE = 0xb98c5e;
export const PEG = 0xdcb27a;
export const PIER = 0xdbb27c;
export const SOCKET = 0x6a4a30;
export const SELECT = 0x2f6fed;
export const SNAP = 0x2e9d57;
export const CAR_RED = 0xc8412f;
export const ENGINE_BLUE = 0x3d6ea8;

/** Shared by every view. Three.js uploads it again if a view draws after a dispose. */
const grain = createGrainTexture();

/**
 * Painted or bare wood. Colour comes from the vertices, so one material draws every
 * model and equal models can be drawn together.
 */
export const paintMaterial = new THREE.MeshStandardMaterial({
  map: grain,
  vertexColors: true,
  roughness: 0.62,
  metalness: 0,
});

/** The same wood for a selected piece. */
export const selectMaterial = new THREE.MeshStandardMaterial({
  map: grain,
  vertexColors: true,
  roughness: 0.62,
  metalness: 0,
  emissive: SELECT,
  emissiveIntensity: 0.38,
});

/** Soft dark patch where something touches the table. Strength is the vertex alpha. */
export const contactMaterial = new THREE.MeshBasicMaterial({
  color: 0x2a1808,
  vertexColors: true,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
});

export function ghostMaterial(ok: boolean): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: ok ? SNAP : 0xb7c7b0,
    roughness: 0.8,
    metalness: 0,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
}

/** Free the materials and the texture that all views share. */
export function disposeSharedMaterials(): void {
  for (const item of [grain, paintMaterial, selectMaterial, contactMaterial]) {
    item.dispose();
  }
}
