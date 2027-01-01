// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { GROOVE_SPACING_MM, TRACK_WIDTH_MM } from '../catalog/dimensions';
import { deckBetween, liftSpan } from '../layout/lifting';
import type { PlacedPiece } from '../layout/types';

const WOOD = 0xc9955a;
/** A raised span leans away from the light. */
const WOOD_STEEP = 0x9a6c3c;
const GROOVE = 0x5c4030;
const EDGE = 0x8a6234;
const LATTICE = 0x2e7d4a;
const SELECT = 0x2f6fed;
const STOP = 0xc8281e;
const STOP_EDGE = 0xffffff;
/** Cosine of the angle of a raised span, which looks this much shorter from above. */
const STEEP = 0.47;
/** Just above the ribbon of the fixed track, and under its pegs. */
const LIFT = 0.3;

/**
 * The part of a lifting bridge that moves, seen from above. As it rises it gets shorter
 * toward its hinge, shows what is below the gap, and red bars close the track.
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

  if (share > 0) {
    for (const x of [-5, length + 5]) {
      const back = rect(8, TRACK_WIDTH_MM + 10, STOP_EDGE);
      const bar = rect(5, TRACK_WIDTH_MM + 7, STOP);
      back.position.set(x, 0, 0.3);
      bar.position.set(x, 0, 0.4);
      group.add(back, bar);
    }
  }
  return group;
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
