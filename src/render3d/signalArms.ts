// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { isSignal } from '../layout/signal';
import type { PlacedPiece } from '../layout/types';
import { SIGNAL_POST_Z, trackSignalArmParts } from './buildings';
import { carve, ModelCache, place } from './model';

/** The arms turn this far about their post, from go to stop. */
export const SIGNAL_TURN_RAD = -Math.PI / 2;

const models = new ModelCache();

/**
 * The arms of a Stop & Go station, in the piece's own frame, or null for other pieces.
 * They turn by themselves, as the span of a lifting bridge does, so they are not part of
 * the building. A flipped piece has its house, and so its post, on the other side.
 */
export function createSignalArms(
  piece: PlacedPiece,
  material: THREE.Material,
): THREE.Mesh | null {
  if (!isSignal(piece)) return null;
  const flipped = piece.flipped === true;
  const geometry = models.get(flipped ? 'flipped' : 'plain', () =>
    carve(place(trackSignalArmParts(), flipped ? { ry: Math.PI } : {}), false),
  );
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(0, 0, flipped ? -SIGNAL_POST_Z : SIGNAL_POST_Z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'signal-arms';
  mesh.userData.pieceId = piece.id;
  mesh.userData.moves = { axis: 'y', turnRad: SIGNAL_TURN_RAD };
  return mesh;
}

/** Free the arm models that all views share. */
export function disposeSignalArms(): void {
  models.dispose();
}
