// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { TRACK_HEIGHT_MM } from '../catalog/dimensions';
import { toLocalPoint } from '../geometry/pose';
import { findConnection } from '../layout/connections';
import {
  isSawmill,
  LANDED_S,
  LANE_YS_MM,
  RESTING_S,
  RUN_S,
  SET_CAR_BED_MM,
  SET_CAR_X_MM,
  TIP_ANGLE_RAD,
  TRAY_LENGTH_MM,
  TRAY_LEVEL_S,
  trayShare,
  type Landing,
} from '../layout/sawmill';
import type { Layout, PlacedPiece, TrainState } from '../layout/types';
import { consistPoses, type ConsistPose, type PathHistory } from './follower';
import { inTray, trayOffset } from './tray';

/** One car of a train. */
export interface VehicleRef {
  trainId: string;
  index: number;
}

/**
 * What waits at a peg for its half of the log: one of the sawmill's own log cars, a car
 * of a train, or nothing that a half can land in.
 */
export type LaneCar =
  | { kind: 'set'; landing: Landing; standsAtMm: number }
  | { kind: 'car'; landing: Landing; heading: number; vehicle: VehicleRef }
  | { kind: 'blocked'; landing: null };

export interface SawmillRun {
  timeS: number;
  /** The car in the tray. Null when the sawmill uses a log of its own. */
  cargo: VehicleRef | null;
  lanes: [LaneCar, LaneCar];
}

/** A train as the editor has it. */
export interface LiveTrain {
  train: TrainState;
  history?: PathHistory;
}

interface Vehicle {
  ref: VehicleRef;
  pose: ConsistPose;
  lengthMm: number;
  standing: boolean;
  wrecked: boolean;
}

/** Wheels stand this far down in the grooves of the track. */
const GROOVE_MM = 4;
/** Top of the three logs that a train's car carries, above its track's own height. */
const CAR_LOAD_TOP_MM = TRACK_HEIGHT_MM - GROOVE_MM + 26;
/** A car's middle has to be between these for a half to land in it, along the piece. */
const CAR_REACH_MM = { from: -235, to: -160 } as const;
/** Nothing else may be closer than this for the sawmill's own car to stand there. */
const LANE_CLEAR_MM = -270;
const LANE_HALF_WIDTH_MM = 20;
const LANE_ENDS = ['a_lower', 'a2_lower'] as const;

/**
 * Logs on their way through the sawmills. Nothing of this is saved: the layout only has
 * the sawmill. Both views draw from it, and trains wait while a tray is tipped.
 */
export class SawmillRuns {
  private runs = new Map<string, SawmillRun>();

  /**
   * Tip the tray of a sawmill. One that is running is left to finish. `busy` means that a
   * vehicle is in the way: a car has to stand still, with all of it on the tray.
   */
  start(
    layout: Layout,
    piece: PlacedPiece,
    trains: LiveTrain[],
    { paused = false, instant = false } = {},
  ): 'started' | 'running' | 'busy' {
    if (this.runs.has(piece.id)) return 'running';
    const vehicles = vehiclesOf(layout, trains);
    const onTray = vehicles.filter(({ pose, lengthMm }) => inTray(piece, pose, lengthMm));
    const [cargo] = onTray;
    if (cargo) {
      const spare = (TRAY_LENGTH_MM - cargo.lengthMm) / 2;
      const fits = Math.abs(trayOffset(piece, cargo.pose)!) <= spare;
      const still = (cargo.standing || paused) && !cargo.wrecked;
      if (onTray.length > 1 || cargo.pose.kind !== 'car' || !fits || !still)
        return 'busy';
    }
    this.runs.set(piece.id, {
      timeS: instant ? RESTING_S : 0,
      cargo: cargo?.ref ?? null,
      lanes: lanesOf(layout, piece, vehicles),
    });
    return 'started';
  }

  /** Move every log on. */
  step(layout: Layout, trains: LiveTrain[], dt: number): void {
    if (this.runs.size === 0) return;
    const vehicles = vehiclesOf(layout, trains);
    const next = new Map<string, SawmillRun>();
    for (const piece of layout.pieces) {
      const run = this.runs.get(piece.id);
      if (!run || !isSawmill(piece)) continue;
      const timeS = run.timeS + dt;
      if (timeS >= RUN_S) continue;
      const found = lanesOf(layout, piece, vehicles);
      const lanes = run.lanes.map((lane, i) =>
        timeS < LANDED_S ? found[i]! : afterLanding(piece, lane, found[i]!, vehicles),
      ) as SawmillRun['lanes'];
      next.set(piece.id, { ...run, timeS, lanes });
    }
    this.runs = next;
  }

  runOf(pieceId: string): SawmillRun | null {
    return this.runs.get(pieceId) ?? null;
  }

  /** From when a tray starts to tip until it is level again. */
  readonly isTipping = (piece: PlacedPiece): boolean => {
    const run = this.runs.get(piece.id);
    return run !== undefined && run.timeS < TRAY_LEVEL_S;
  };

  /** What a run does to a car: how far it is tipped, and whether its logs are gone. */
  cargoState(
    trainId: string,
    index: number,
  ): { pieceId: string; angle: number; empty: boolean } | null {
    for (const [pieceId, { cargo, timeS }] of this.runs) {
      if (cargo?.trainId !== trainId || cargo.index !== index) continue;
      // From the start, as the logs of the run are drawn in their place.
      return { pieceId, angle: trayShare(timeS) * TIP_ANGLE_RAD, empty: true };
    }
    return null;
  }
}

function vehiclesOf(layout: Layout, trains: LiveTrain[]): Vehicle[] {
  return trains.flatMap(({ train, history }) => {
    if (!layout.pieces.some(({ id }) => id === train.pieceId)) return [];
    const wrecked = Boolean(train.wreck);
    return consistPoses(layout, train, history).map((pose, index) => ({
      ref: { trainId: train.id, index },
      pose,
      lengthMm: train.cars[index]?.lengthMm ?? 0,
      standing: train.motion === 'stopped' || train.speedMmS === 0,
      wrecked,
    }));
  });
}

function lanesOf(
  layout: Layout,
  piece: PlacedPiece,
  vehicles: Vehicle[],
): [LaneCar, LaneCar] {
  const lane = (i: 0 | 1): LaneCar => {
    const y = LANE_YS_MM[i];
    const near = vehicles
      .map((vehicle) => ({ vehicle, at: toLocalPoint(piece, vehicle.pose) }))
      .filter(
        ({ vehicle, at }) =>
          Math.abs(vehicle.pose.z - piece.z) < TRACK_HEIGHT_MM &&
          Math.abs(at.y - y) < LANE_HALF_WIDTH_MM &&
          at.x > LANE_CLEAR_MM &&
          at.x < 0,
      )
      .sort((a, b) => b.at.x - a.at.x)[0];
    if (!near) {
      // On the table, or on the track that is joined to the peg.
      const joined = findConnection(layout.connections, piece.id, LANE_ENDS[i]);
      const standsAtMm = joined ? TRACK_HEIGHT_MM - GROOVE_MM : 0;
      const up = standsAtMm + SET_CAR_BED_MM;
      return { kind: 'set', landing: { x: SET_CAR_X_MM, y, up }, standsAtMm };
    }
    const { vehicle, at } = near;
    const within = at.x > CAR_REACH_MM.from && at.x < CAR_REACH_MM.to;
    if (vehicle.pose.kind !== 'car' || vehicle.wrecked || !within) {
      return { kind: 'blocked', landing: null };
    }
    return onVehicle(piece, vehicle);
  };
  return [lane(0), lane(1)];
}

function onVehicle(piece: PlacedPiece, { pose, ref }: Vehicle): LaneCar {
  const { x, y } = toLocalPoint(piece, pose);
  const turn = pose.heading - piece.rotation;
  return {
    kind: 'car',
    landing: { x, y, up: pose.z - piece.z + CAR_LOAD_TOP_MM },
    heading: piece.flipped ? -turn : turn,
    vehicle: ref,
  };
}

/** A half that has landed in a train's car goes with it. */
function afterLanding(
  piece: PlacedPiece,
  lane: LaneCar,
  found: LaneCar,
  vehicles: Vehicle[],
): LaneCar {
  if (lane.kind === 'car') {
    const { trainId, index } = lane.vehicle;
    const vehicle = vehicles.find(
      ({ ref }) => ref.trainId === trainId && ref.index === index,
    );
    return vehicle && !vehicle.wrecked
      ? onVehicle(piece, vehicle)
      : { kind: 'blocked', landing: null };
  }
  // The sawmill's own car makes way for a train.
  return lane.kind === 'set' && found.kind === 'set'
    ? found
    : { kind: 'blocked', landing: null };
}
