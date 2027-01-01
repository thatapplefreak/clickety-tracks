// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  GROOVE_SPACING_MM,
  LIFTING_BRIDGE_HUT_MM,
  LIFTING_BRIDGE_SIGNS,
  SIGN_ARM_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { deckBetween, liftSpan } from '../layout/lifting';
import type { PlacedPiece } from '../layout/types';

const WOOD = 0xc9955a;
/** A raised span leans away from the light. */
const WOOD_STEEP = 0x9a6c3c;
const GROOVE = 0x5c4030;
const EDGE = 0x8a6234;
const LATTICE = 0x2e7d4a;
const LATTICE_LIGHT = 0x7fc29b;
const SELECT = 0x2f6fed;
const STOP = 0xc8281e;
const STOP_EDGE = 0xffffff;
/** Cosine of the angle of a raised span, which looks this much shorter from above. */
const STEEP = 0.47;
/** Just above the ribbon of the fixed track, and under its pegs. */
const LIFT = 0.3;
/** The signs are over trains on the deck. */
const SIGN_LIFT = 30;

/**
 * The part of a lifting bridge that moves, seen from above. As it rises it gets shorter
 * toward its hinge and shows what is below the gap, and the stop signs swing across the
 * track.
 */
export function drawLiftSpan(
  piece: PlacedPiece,
  share: number,
  selected: boolean,
): THREE.Group | null {
  const span = liftSpan(piece);
  if (!span) return null;
  const [edge] = deckBetween(piece, span.fromMm, span.toMm);
  const group = new THREE.Group();
  group.name = `lift:${piece.id}`;
  group.position.set(edge.x, edge.y, edge.z + LIFT);
  group.rotation.z = edge.heading;
  const length = span.toMm - span.fromMm;
  const angle = share * Math.acos(STEEP);
  const shown = length * Math.cos(angle);

  const wood = new THREE.Color(WOOD).lerp(new THREE.Color(WOOD_STEEP), share);
  const deck = rect(shown, TRACK_WIDTH_MM, wood);
  deck.position.x = shown / 2;
  group.add(deck);
  for (const side of [-1, 1]) {
    const rail = rect(shown, 4, LATTICE);
    rail.position.set(shown / 2, side * (TRACK_WIDTH_MM / 2 + 1), 0.1);
    group.add(rail);
    const y = (side * GROOVE_SPACING_MM) / 2;
    group.add(line([0, y, shown, y], GROOVE));
  }
  const half = TRACK_WIDTH_MM / 2 + 3;
  const outline = [0, -half, shown, -half, shown, half, 0, half, 0, -half];
  group.add(line(outline, selected ? SELECT : EDGE));

  for (const { x, y, turnRad } of LIFTING_BRIDGE_SIGNS) {
    const sign = new THREE.Group();
    sign.name = 'stop-sign';
    sign.position.set(x - span.fromMm, y, SIGN_LIFT);
    sign.rotation.z = share * turnRad;
    const edging = rect(SIGN_ARM_MM + 2, 7.5, EDGE);
    const arm = rect(SIGN_ARM_MM, 5.5, STOP_EDGE);
    edging.position.x = arm.position.x = SIGN_ARM_MM / 2;
    arm.position.z = 0.1;
    const disc = spot(6.5, STOP, SIGN_ARM_MM * 0.6, 0.2);
    sign.add(edging, arm, disc, spot(5, EDGE, 0, 0.1), spot(4, STOP_EDGE, 0, 0.2));
    group.add(sign);
  }
  // The ridge of the hut's roof, whose colour is part of the ground under the piece.
  const { fromX, toX, fromY, toY } = LIFTING_BRIDGE_HUT_MM;
  const ridge = (fromY + toY) / 2;
  group.add(line([fromX - span.fromMm, ridge, toX - span.fromMm, ridge], LATTICE_LIGHT));
  return group;
}

function spot(radius: number, color: number, x: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 16),
    new THREE.MeshBasicMaterial({ color }),
  );
  mesh.position.set(x, 0, z);
  return mesh;
}

function rect(width: number, height: number, color: THREE.ColorRepresentation) {
  return new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ color }),
  );
}

/** A line through x, y pairs, just above the deck. */
function line(points: number[], color: number): THREE.Line {
  const corners: THREE.Vector3[] = [];
  for (let i = 0; i < points.length; i += 2) {
    corners.push(new THREE.Vector3(points[i], points[i + 1], 0.2));
  }
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(corners),
    new THREE.LineBasicMaterial({ color }),
  );
}
