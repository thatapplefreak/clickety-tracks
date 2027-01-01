import * as THREE from 'three';

export const WOOD = 0xc9955a;
export const WOOD_DARK = 0x8a6234;
export const WOOD_TABLE = 0xc4a574;
export const WOOD_TABLE_EDGE = 0x8d6b45;
export const GROOVE = 0x5c4030;
export const PEG = 0xd2a24a;
export const SOCKET = 0x3a2a1c;
export const SELECT = 0x2f6fed;
export const SNAP = 0x2e9d57;
export const GREY_FRONT = 0x9aa0a6;
export const CAR_RED = 0xc45c4a;
export const ENGINE_BLUE = 0x3d6ea8;
export const ENGINE_GREEN = 0x3d8a5a;

export function woodMaterial(color = WOOD): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.04,
  });
}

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

export function selectMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: WOOD,
    roughness: 0.65,
    metalness: 0.04,
    emissive: SELECT,
    emissiveIntensity: 0.18,
    vertexColors: true,
  });
}
