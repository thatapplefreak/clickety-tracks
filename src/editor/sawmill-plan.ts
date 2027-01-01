// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  RISER_HEIGHT_MM,
  SAWMILL_UPPER_Y_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import {
  BLADE,
  halfPose,
  isWhole,
  LANE_YS_MM,
  LOG_LENGTH_MM,
  LOG_RADIUS_MM,
  logPose,
  propScale,
  PUSHER_LENGTH_MM,
  pusherX,
  SAW_Y_MM,
  SAWMILL_PLAN,
  SET_CAR_LENGTH_MM,
  TIP_ANGLE_RAD,
  TRAY_LENGTH_MM,
  TRAY_X_MM,
  trayShare,
} from '../layout/sawmill';
import type { PlacedPiece } from '../layout/types';
import type { SawmillRun } from '../train/sawmill';

const GREEN = 0x17704c;
const GREEN_DARK = 0x0f4f36;
const GROOVE = 0x0c3d2a;
const SILVER = 0xc4c9cd;
const LOG = 0xd9ad72;
const LOG_CUT = 0xf0d6a8;
const EDGE = 0x3a2a1c;

/**
 * A sawmill seen from above: its saw, chute, and roofs, the tray, and the logs of a run.
 * `over` is how far trains are drawn above their track, and logs go above them.
 */
export function drawSawmill(
  piece: PlacedPiece,
  run: SawmillRun | null,
  over: number,
): THREE.Group {
  const group = new THREE.Group();
  group.name = `sawmill:${piece.id}`;
  group.position.set(piece.x, piece.y, piece.z);
  group.rotation.z = piece.rotation;
  // A flip mirrors the piece across its tracks.
  const side = piece.flipped ? -1 : 1;
  const add = (
    size: [width: number, height: number],
    color: number,
    at: [x: number, y: number, z: number],
    { edge = true, turn = 0, name = '' } = {},
  ): void => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(...size),
      new THREE.MeshBasicMaterial({ color }),
    );
    mesh.position.set(at[0], side * at[1], at[2]);
    mesh.rotation.z = side * turn;
    mesh.name = name;
    if (edge) {
      mesh.add(
        new THREE.LineSegments(
          new THREE.EdgesGeometry(mesh.geometry),
          new THREE.LineBasicMaterial({ color: EDGE }),
        ),
      );
    }
    group.add(mesh);
  };

  for (const { fromX, toX, fromY, toY, color, up } of SAWMILL_PLAN) {
    const middle: [number, number, number] = [(fromX + toX) / 2, (fromY + toY) / 2, up];
    add([toX - fromX, toY - fromY], color, middle);
  }
  const timeS = run?.timeS ?? 0;
  add([BLADE.radius * 2, 3], SILVER, [BLADE.x, SAW_Y_MM, BLADE.up + 8]);
  const pusher: [number, number, number] = [pusherX(timeS), SAW_Y_MM, 48];
  add([PUSHER_LENGTH_MM, 18], SILVER, pusher, { name: 'pusher' });

  // Tipped, the tray looks narrower and leans out over the chute.
  const share = run ? trayShare(timeS) : 0;
  const wide = TRACK_WIDTH_MM * Math.cos(share * TIP_ANGLE_RAD);
  const trayY = SAWMILL_UPPER_Y_MM - share * 8;
  const green = new THREE.Color(GREEN).lerp(new THREE.Color(GREEN_DARK), share);
  const deck = RISER_HEIGHT_MM + 0.3;
  add([TRAY_LENGTH_MM, wide], green.getHex(), [TRAY_X_MM, trayY, deck], { name: 'tray' });
  for (const groove of [-0.28, 0.28]) {
    const y = trayY + groove * wide;
    add([TRAY_LENGTH_MM, 2], GROOVE, [TRAY_X_MM, y, deck + 0.2], { edge: false });
  }
  if (!run) return group;

  const size = propScale(timeS);
  const top = RISER_HEIGHT_MM + over + 4;
  run.lanes.forEach((lane, i) => {
    if (lane.kind !== 'set') return;
    const at: [number, number, number] = [lane.landing.x, LANE_YS_MM[i]!, over];
    add([SET_CAR_LENGTH_MM * size, 32 * size], GREEN, at, { name: 'set-car' });
    add([(SET_CAR_LENGTH_MM - 8) * size, 22 * size], GREEN_DARK, [
      at[0],
      at[1],
      over + 0.5,
    ]);
  });
  const logs = run.cargo ? [0, 1, 2] : [0];
  for (const index of logs) {
    if (index === 0 && !isWhole(timeS)) continue;
    const { x, y } = logPose(timeS, index, run.cargo !== null);
    add([LOG_LENGTH_MM * size, LOG_RADIUS_MM * 2 * size], LOG, [x, y, top], {
      name: 'log',
    });
  }
  if (isWhole(timeS)) return group;
  for (const half of [0, 1] as const) {
    const lane = run.lanes[half];
    const { x, y, roll } = halfPose(timeS, half, lane.landing);
    // On its edge a half is as wide as the radius, and lying down twice that.
    const width = LOG_RADIUS_MM * (1 + Math.abs(Math.sin(roll)));
    const out = (half === 0 ? -1 : 1) * (LOG_RADIUS_MM - width / 2) * Math.cos(roll);
    add([LOG_LENGTH_MM * size, width * size], LOG_CUT, [x, y + out, top], {
      turn: lane.kind === 'car' && timeS > 5 ? lane.heading : 0,
      name: 'half',
    });
  }
  return group;
}
