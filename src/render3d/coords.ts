// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Layout millimetres to Three.js.
 *
 * Layout XY is the table plane and Z is elevation. Three.js is Y-up, so
 * layout (x, y, z) maps to Three (x, z, -y). Three.js positive yaw turns
 * +X toward -Z, which is layout +Y, so yaw equals the layout heading.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface LayoutPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  pitch?: number;
  roll?: number;
}

export interface MeshPose {
  position: Vec3;
  /** Three.js Euler yaw (rotation.y). */
  yaw: number;
  /** Three.js Euler pitch (rotation.z) after yaw, Y-up. */
  pitch: number;
  /** Three.js Euler roll (rotation.x) after yaw. */
  roll: number;
}

export function layoutToThree(x: number, y: number, z: number): Vec3 {
  return { x, y: z, z: -y };
}

export function threeToLayout(x: number, y: number, z: number): Vec3 {
  return { x, y: -z, z: y };
}

export function headingToYaw(heading: number): number {
  return heading;
}

export function yawToHeading(yaw: number): number {
  return yaw;
}

/** Convert a layout pose into a Three.js mesh pose. */
export function poseToMesh(pose: LayoutPose): MeshPose {
  return {
    position: layoutToThree(pose.x, pose.y, pose.z),
    yaw: headingToYaw(pose.heading),
    pitch: pose.pitch ?? 0,
    roll: pose.roll ?? 0,
  };
}

export interface PiecePoseInput {
  x: number;
  y: number;
  z: number;
  rotation: number;
  pitch: number;
  flipped: boolean;
}

export interface PieceMeshPose {
  position: Vec3;
  yaw: number;
  pitch: number;
  /** -1 mirrors local layout Y (Three Z) when the piece is flipped. */
  scaleZ: number;
}

export function pieceToMesh(piece: PiecePoseInput): PieceMeshPose {
  return {
    position: layoutToThree(piece.x, piece.y, piece.z),
    yaw: headingToYaw(piece.rotation),
    pitch: piece.pitch,
    scaleZ: piece.flipped ? -1 : 1,
  };
}

/**
 * Height of a consist body centre above the table.
 * Roll of π/2 lays the body on its side, so the centre drops toward half-width.
 */
export function consistCenterHeight(
  trackZ: number,
  bodyHeightMm: number,
  bodyWidthMm: number,
  roll: number,
): number {
  const tip = Math.min(1, Math.abs(roll) / (Math.PI / 2));
  const upright = bodyHeightMm / 2;
  const onSide = bodyWidthMm / 2;
  return trackZ + upright + (onSide - upright) * tip;
}
