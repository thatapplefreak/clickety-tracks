// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  RISER_HEIGHT_MM,
  SAWMILL_LOWER_INNER_Y_MM,
  SAWMILL_LOWER_Y_MM,
  SAWMILL_STUB_MM,
  SAWMILL_UPPER_Y_MM,
  SAWMILL_WIDTH_MM,
  TRACK_HEIGHT_MM,
} from '../catalog/dimensions';
import type { PlanRect } from '../catalog/destinations';
import { geometryOf } from '../catalog/geometry';
import type { Underpass } from '../catalog/types';
import type { PlacedPiece } from './types';

/**
 * Where things are in the sawmill, and how a log goes through it. Everything is in the
 * piece's own frame before any flip: X along the tracks, Y across them with the front at
 * the negative side, and `up` above its foot. Both views and the models use this.
 */

/**
 * The part of the high track that tips, along X. It holds one car, and is short enough
 * that the engine and car coupled to that one stand clear of it.
 */
export const TRAY: Underpass = { fromMm: -19, toMm: 51 };
export const TRAY_X_MM = (TRAY.fromMm + TRAY.toMm) / 2;
export const TRAY_LENGTH_MM = TRAY.toMm - TRAY.fromMm;
/** The tray turns about a line along the middle of its wood. */
export const TRAY_PIVOT_UP_MM = RISER_HEIGHT_MM + TRACK_HEIGHT_MM / 2;
export const TIP_ANGLE_RAD = (58 * Math.PI) / 180;

/** Foot of the saw. It starts where the stubs of track at the pegs stop. */
export const SAW_LEFT_X_MM = -SAWMILL_WIDTH_MM / 2 + SAWMILL_STUB_MM;
/** Middle of the trough, halfway between the two pegs. */
export const SAW_Y_MM = (SAWMILL_LOWER_Y_MM + SAWMILL_LOWER_INNER_Y_MM) / 2;
export const LANE_YS_MM = [SAWMILL_LOWER_Y_MM, SAWMILL_LOWER_INNER_Y_MM] as const;
/** Height of the trough's floor, just above the load of a car on the track beside it. */
export const TROUGH_FLOOR_MM = 41;
export const BLADE = { x: -92, up: 48, radius: 17 } as const;

/** Top of the chute, from under the tray down to the edge of the trough. */
export const CHUTE = { topY: 33, topUp: 60.5, footY: -27, footUp: 50 } as const;

export const LOG_RADIUS_MM = 5;
export const LOG_LENGTH_MM = 50;

/** Silver plate that pushes the log, at rest and right up against the blade. */
export const PUSHER_LENGTH_MM = 44;
const PUSHER_REST_X_MM = 100;
const PUSHER_END_X_MM = -86;

/** Middle of one of the sawmill's own log cars while it waits at a peg, clear of it. */
export const SET_CAR_X_MM = -198;
export const SET_CAR_LENGTH_MM = 62;
/** Inside of that car's floor, above what it stands on. */
export const SET_CAR_BED_MM = 13;

/** The hut beside the saw, and the house at the dumper, which stands behind the track. */
export const HUT = { x: -96, y: 7, widthMm: 66, depthMm: 34 } as const;
export const HOUSE = { fromY: 77, toY: 103.5, wallX: TRAY_LENGTH_MM / 2 + 7 } as const;

/** Parts seen from above, lowest first. The tray is not here, as it moves. */
export const SAWMILL_PLAN: readonly (PlanRect & { color: number; up: number })[] = [
  // Wood under the saw, the green trough, and the slit that the pusher runs along.
  { fromX: SAW_LEFT_X_MM, toX: 144, fromY: -105, toY: -21, color: 0xe7c48e, up: 30 },
  {
    fromX: SAW_LEFT_X_MM,
    toX: 134,
    fromY: -97,
    toY: CHUTE.footY,
    color: 0x17704c,
    up: 41,
  },
  {
    fromX: -108,
    toX: 126,
    fromY: SAW_Y_MM - 1,
    toY: SAW_Y_MM + 1,
    color: 0x33291f,
    up: 42,
  },
  {
    fromX: TRAY.fromMm,
    toX: TRAY.toMm,
    fromY: CHUTE.footY,
    toY: CHUTE.topY,
    color: 0xd9ad72,
    up: 50,
  },
  {
    fromX: TRAY_X_MM - HOUSE.wallX - 4,
    toX: TRAY_X_MM + HOUSE.wallX + 4,
    fromY: HOUSE.fromY,
    toY: HOUSE.toY,
    color: 0x6d747b,
    up: 60,
  },
  {
    fromX: HUT.x - HUT.widthMm / 2 - 4,
    toX: HUT.x + HUT.widthMm / 2 + 4,
    fromY: HUT.y - HUT.depthMm / 2 - 8,
    toY: HUT.y + HUT.depthMm / 2 + 3,
    color: 0x6d747b,
    up: 62,
  },
];

// Seconds from the start of a run.
const TIPPED_S = 0.9;
const RELEASE_S = 0.8;
const ON_CHUTE_S = 0.25;
const ROLL_S = 0.6;
const INTO_TROUGH_S = 0.35;
/** Logs of a car come down one after the other. */
const LOG_GAP_S = 0.14;
const TRAY_BACK_FROM_S = 1.5;
/** The tray is level again, and trains may cross it. */
export const TRAY_LEVEL_S = 2.3;
const PUSH_FROM_S = 2.3;
const PUSH_TO_S = 4.7;
/** Both halves lie in their cars. */
export const LANDED_S = 5.3;
const PUSHER_BACK_S = 6.5;
/** Everything is at rest. Runs start here when motion is reduced. */
export const RESTING_S = PUSHER_BACK_S;
const FADE_S = 0.3;
export const RUN_S = 9.5;

/** True for a sawmill with a dumper. */
export function isSawmill(piece: PlacedPiece): boolean {
  return geometryOf(piece).typeId === 'dest_sawmill';
}

const clamp01 = (t: number): number => Math.min(1, Math.max(0, t));
const ease = (t: number): number => {
  const at = clamp01(t);
  return at * at * (3 - 2 * at);
};
const mix = (from: number, to: number, share: number): number =>
  from + (to - from) * share;

/** How far the tray is tipped, 0 to 1. */
export function trayShare(timeS: number): number {
  return ease(timeS / TIPPED_S) * (1 - ease((timeS - TRAY_BACK_FROM_S) / 0.8));
}

/** Middle of the pusher. */
export function pusherX(timeS: number): number {
  const out = ease((timeS - PUSH_FROM_S) / (PUSH_TO_S - PUSH_FROM_S));
  const back = ease((timeS - LANDED_S) / (PUSHER_BACK_S - LANDED_S));
  return mix(PUSHER_REST_X_MM, PUSHER_END_X_MM, out * (1 - back));
}

/** Turn of the blade, radians. It spins while the log is pushed along. */
export function bladeTurn(timeS: number): number {
  return Math.min(Math.max(0, timeS - 1.8), LANDED_S - 1.8) * 19;
}

/** Everything that is only there during a run grows at its start and shrinks at its end. */
export function propScale(timeS: number): number {
  return Math.max(0.01, ease(timeS / FADE_S) * ease((RUN_S - timeS) / FADE_S));
}

export interface LogPose {
  x: number;
  y: number;
  up: number;
  /** Turn about its own length, radians. Positive rolls toward the front. */
  roll: number;
}

/** A point of the tray, given from its pivot line, once it has tipped this far. */
function onTray(out: number, up: number, share: number): { y: number; up: number } {
  const angle = share * TIP_ANGLE_RAD;
  const forward = out * Math.cos(angle) + up * Math.sin(angle);
  return {
    y: SAWMILL_UPPER_Y_MM - forward,
    up: TRAY_PIVOT_UP_MM + up * Math.cos(angle) - out * Math.sin(angle),
  };
}

export function chuteTopAt(y: number): number {
  const share = (CHUTE.topY - y) / (CHUTE.topY - CHUTE.footY);
  return mix(CHUTE.topUp, CHUTE.footUp, share);
}

/** Where a car in the tray carries its logs, from the pivot line. The one at the front
 * leaves first and goes to the saw. */
const CAR_LOGS = { out: [9, 0, -9], up: 23.4 } as const;

/**
 * A log on its way from the tray to the trough. A car carries three: the first goes to
 * the saw, and the others wait on the chute. With no car, one lies on the tray itself.
 */
export function logPose(timeS: number, index: number, fromCar: boolean): LogPose {
  const out = fromCar ? CAR_LOGS.out[index]! : 0;
  const high = fromCar ? CAR_LOGS.up : TRACK_HEIGHT_MM / 2 + LOG_RADIUS_MM;
  const leavesS = RELEASE_S + index * LOG_GAP_S;
  const at = timeS - leavesS;
  const base = { x: TRAY_X_MM };
  if (at <= 0) {
    return {
      ...base,
      ...onTray(out, high, trayShare(timeS)),
      roll: trayShare(timeS) * TIP_ANGLE_RAD,
    };
  }
  const start = onTray(out, high, trayShare(leavesS));
  const touchY = Math.min(start.y - 2, 24);
  const fallen = clamp01(at / ON_CHUTE_S);
  const onChute = (y: number): number => chuteTopAt(y) + LOG_RADIUS_MM;
  if (at < ON_CHUTE_S) {
    return {
      ...base,
      y: mix(start.y, touchY, fallen),
      up: mix(start.up, onChute(touchY), fallen * fallen),
      roll: TIP_ANGLE_RAD + fallen,
    };
  }
  // The others stop behind each other at the foot of the chute.
  const stopY =
    CHUTE.footY + (index === 0 ? 0 : 4 + (index - 1) * (LOG_RADIUS_MM * 2 + 1));
  const share = clamp01((at - ON_CHUTE_S) / ROLL_S);
  const y = mix(touchY, stopY, share * mix(share, 1, 0.35));
  const roll = TIP_ANGLE_RAD + 1 + (touchY - y) / LOG_RADIUS_MM;
  const settled = at - ON_CHUTE_S - ROLL_S;
  if (index > 0 || settled <= 0) return { ...base, y, up: onChute(y), roll };
  const drop = clamp01(settled / INTO_TROUGH_S);
  const slide = 1 - (1 - drop) ** 2;
  return {
    ...base,
    y: mix(y, SAW_Y_MM, slide),
    up: mix(onChute(y), TROUGH_FLOOR_MM + LOG_RADIUS_MM, drop * drop),
    roll: roll + (slide * (y - SAW_Y_MM)) / LOG_RADIUS_MM,
  };
}

/** True while there is one whole log. After that it is drawn as two halves. */
export function isWhole(timeS: number): boolean {
  return timeS < PUSH_FROM_S;
}

/** Where a half comes down: the middle of a car's load, in the piece's frame. */
export interface Landing {
  x: number;
  y: number;
  up: number;
}

/**
 * Half of the log, 0 for the front one and 1 for the other. Its flat side faces the blade
 * until it drops, and ends up underneath (`roll` a quarter turn). With nowhere to land it
 * stays at the end of the trough.
 */
export function halfPose(timeS: number, half: 0 | 1, landing: Landing | null): LogPose {
  const side = half === 0 ? -1 : 1;
  const middle = Math.min(
    TRAY_X_MM,
    pusherX(Math.min(timeS, LANDED_S)) - (PUSHER_LENGTH_MM + LOG_LENGTH_MM) / 2,
  );
  const lane = Math.abs(LANE_YS_MM[half] - SAW_Y_MM);
  // The halves part once the log has gone through the blade.
  const parted = ease((BLADE.x + BLADE.radius - middle) / 60);
  const onFloor: LogPose = {
    x: middle,
    y: SAW_Y_MM + side * (0.4 + parted * (lane - 8)),
    up: TROUGH_FLOOR_MM + LOG_RADIUS_MM,
    roll: 0,
  };
  const falling = clamp01((timeS - PUSH_TO_S) / (LANDED_S - PUSH_TO_S));
  if (!landing || falling === 0) return onFloor;
  // It slides off the end first, and only then falls.
  const fall = clamp01((falling - 0.45) / 0.55);
  return {
    x: mix(onFloor.x, landing.x, falling),
    y: mix(onFloor.y, landing.y, falling),
    up: mix(onFloor.up, landing.up, fall * fall),
    roll: (side * ease(fall) * Math.PI) / 2,
  };
}
