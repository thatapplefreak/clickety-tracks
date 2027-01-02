// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import type { PlacedPiece } from '../layout/types';
import { circle, rect } from './plan-shapes';

/** The same paint as the 3D arms. */
const GO = 0x17704c;
const STOP = 0xcf2130;
const WHITE = 0xf7f3e8;
const EDGE = 0x3a2a1c;
/** The post stands just beside the track, in front of the house. */
export const SIGNAL_POST_Y_MM = TRACK_WIDTH_MM / 2 + 3.5;
/** From the post to the middle of a round sign, which is then over the track. */
const REACH_MM = SIGNAL_POST_Y_MM;
/** Above the building. The green arm is the higher one, and over trains. */
const RED_LIFT = 32;
const GREEN_LIFT = 68;

/**
 * The arms of a Stop & Go station seen from above, a quarter turn apart. `share` is 0 at
 * go, with the green arm across the track and the red one back along the house, and 1
 * at stop, with the red arm across the track in front of trains.
 */
export function drawSignal(piece: PlacedPiece, share: number): THREE.Group {
  const group = new THREE.Group();
  group.name = `signal:${piece.id}`;
  group.position.set(piece.x, piece.y, piece.z);
  group.rotation.z = piece.rotation;
  // A flip mirrors the piece across its track, so the house is on the other side.
  group.scale.y = piece.flipped ? -1 : 1;
  const post = new THREE.Group();
  post.name = 'signal-post';
  post.position.y = SIGNAL_POST_Y_MM;
  // Seen from above, the arms turn clockwise from go to stop.
  post.rotation.z = -share * (Math.PI / 2);
  // At go, the red arm points along the track and the green one toward it.
  post.add(arm(STOP, 0, RED_LIFT), arm(GO, -Math.PI / 2, GREEN_LIFT));
  const hub = circle(3.2, 12, EDGE);
  hub.position.z = GREEN_LIFT + 1;
  post.add(hub);
  group.add(post);
  return group;
}

function arm(color: number, turn: number, lift: number): THREE.Group {
  const group = new THREE.Group();
  group.rotation.z = turn;
  group.position.z = lift;
  const edging = rect(REACH_MM, 6, EDGE);
  const bar = rect(REACH_MM, 4, color);
  edging.position.x = bar.position.x = REACH_MM / 2;
  bar.position.z = 0.1;
  const ring = circle(8.2, 20, EDGE);
  const rim = circle(7.2, 20, WHITE);
  const disc = circle(6.2, 20, color);
  for (const [at, z] of [
    [ring, 0.2],
    [rim, 0.3],
    [disc, 0.4],
  ] as const) {
    at.position.set(REACH_MM, 0, z);
    group.add(at);
  }
  group.add(edging, bar);
  return group;
}
