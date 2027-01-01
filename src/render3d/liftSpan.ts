// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  mergeGeometries,
  toCreasedNormals,
} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TRACK_HEIGHT_MM, TRACK_WIDTH_MM } from '../catalog/dimensions';
import { deckBetween, isRaised, liftSpan } from '../layout/lifting';
import type { PlacedPiece } from '../layout/types';
import { block, carve, dowel, ModelCache, type Part } from './model';
import { PAINT } from './paint';
import { sweepTrack } from './sweep';

/** How far the span of a lifting bridge turns, about as far as the real toy's. */
export const LIFT_ANGLE_RAD = (62 * Math.PI) / 180;
/** Centre of a lattice side, from the middle of the track. */
const SIDE_MM = TRACK_WIDTH_MM / 2 + 3.5;
/** The lattice reaches this far past each end of the span. */
const OVERLAP_MM = 4;
/** Height of the lattice's lower and upper rail above the underside of the track. */
const LOW_MM = 2;
const HIGH_MM = 34;
const BAYS = 4;

const models = new ModelCache();

/** Green lattice sides, with the hinge at the origin and the span along X. */
function latticeParts(lengthMm: number): Part[] {
  const parts: Part[] = [];
  const from = -OVERLAP_MM;
  const to = lengthMm + OVERLAP_MM;
  const middle = (from + to) / 2;
  const low = LOW_MM - TRACK_HEIGHT_MM;
  const high = HIGH_MM - TRACK_HEIGHT_MM;
  const bay = (to - from) / BAYS;
  const green = PAINT.roofGreen;
  for (const z of [-SIDE_MM, SIDE_MM]) {
    parts.push(
      block([to - from, 5, 4], green, { x: middle, y: low, z }),
      block([to - from - 14, 4, 4], green, { x: middle, y: high, z }),
      dowel([from + 1, low, z], [from + 8, high, z], 2.2, green),
      dowel([to - 1, low, z], [to - 8, high, z], 2.2, green),
    );
    for (let i = 0; i < BAYS; i += 1) {
      const left = from + i * bay + (i === 0 ? 7 : 0);
      const right = from + (i + 1) * bay - (i === BAYS - 1 ? 7 : 0);
      const [start, end] = i % 2 === 0 ? [low, high] : [high, low];
      parts.push(dowel([left, start, z], [right, end, z], 1.5, green));
      if (i > 0) parts.push(dowel([left, low, z], [left, high, z], 1.5, green));
    }
  }
  return parts;
}

function spanGeometry(piece: PlacedPiece, hinge: THREE.Vector3): THREE.BufferGeometry {
  const { fromMm, toMm } = liftSpan(piece)!;
  const swept = sweepTrack(deckBetween(piece, fromMm, toMm));
  const wood = toCreasedNormals(swept, 0.5);
  swept.dispose();
  wood.translate(-hinge.x, -hinge.y, -hinge.z);
  const sides = carve(latticeParts(toMm - fromMm), false);
  const merged = mergeGeometries([wood, sides]);
  wood.dispose();
  sides.dispose();
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * The part of a lifting bridge that moves, in the piece's own frame, or null for other
 * pieces. It hangs from the top edge of the wood, so it turns clear of the fixed deck.
 */
export function createLiftSpan(
  piece: PlacedPiece,
  material: THREE.Material,
): THREE.Mesh | null {
  const span = liftSpan(piece);
  if (!span) return null;
  const local = { ...piece, x: 0, y: 0, z: 0, rotation: 0 };
  const [edge] = deckBetween(local, span.fromMm, span.toMm);
  const hinge = new THREE.Vector3(span.fromMm, edge.z + TRACK_HEIGHT_MM, 0);
  const key = JSON.stringify([span, edge.z]);
  const mesh = new THREE.Mesh(
    models.get(key, () => spanGeometry(local, hinge)),
    material,
  );
  mesh.position.copy(hinge);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'lift-span';
  mesh.userData.pieceId = piece.id;
  // It turns by itself, so it is not drawn with the batches.
  mesh.userData.moves = true;
  return mesh;
}

/** Highest point of the span above the piece's own `z`, or 0 for other pieces. */
export function spanHeadroomMm(piece: PlacedPiece): number {
  const span = liftSpan(piece);
  if (!span) return 0;
  const [edge] = deckBetween({ ...piece, z: 0 }, span.fromMm, span.toMm);
  const angle = isRaised(piece) ? LIFT_ANGLE_RAD : 0;
  const out = span.toMm - span.fromMm;
  const high = HIGH_MM - TRACK_HEIGHT_MM + 2;
  return edge.z + TRACK_HEIGHT_MM + out * Math.sin(angle) + high * Math.cos(angle);
}

/** Free the span models that all views share. */
export function disposeLiftSpans(): void {
  models.dispose();
}

interface SpanPair {
  piece: PlacedPiece;
  /** In the hidden tree that pointers pick from. */
  picked: THREE.Mesh;
  drawn: THREE.Mesh;
  share: number | null;
}

/** Draws the spans of a view and turns them, without building the rest of it again. */
export class LiftSpans {
  readonly root = new THREE.Group();
  private pairs: SpanPair[] = [];

  /** Take over the spans in a hidden tree, whose matrices must be up to date. */
  adopt(root: THREE.Object3D, pieces: PlacedPiece[]): void {
    this.root.clear();
    this.pairs = [];
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || node.name !== 'lift-span') return;
      const piece = pieces.find((item) => item.id === node.userData.pieceId);
      if (!piece) return;
      const drawn = new THREE.Mesh(
        node.geometry as THREE.BufferGeometry,
        node.material as THREE.Material,
      );
      drawn.castShadow = node.castShadow;
      drawn.receiveShadow = node.receiveShadow;
      drawn.matrixAutoUpdate = false;
      this.root.add(drawn);
      this.pairs.push({ piece, picked: node, drawn, share: null });
    });
  }

  /** Turn each span to its share of the way up. True when any of them moved. */
  turn(shareOf: (piece: PlacedPiece) => number): boolean {
    let moved = false;
    for (const pair of this.pairs) {
      const share = shareOf(pair.piece);
      if (share === pair.share) continue;
      pair.share = share;
      pair.picked.rotation.z = share * LIFT_ANGLE_RAD;
      pair.picked.updateWorldMatrix(true, false);
      pair.drawn.matrix.copy(pair.picked.matrixWorld);
      pair.drawn.matrixWorldNeedsUpdate = true;
      moved = true;
    }
    return moved;
  }

  clear(): void {
    this.root.clear();
    this.pairs = [];
  }
}
