// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  SAWMILL_UPPER_Y_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import {
  BLADE,
  bladeTurn,
  halfPose,
  isSawmill,
  isWhole,
  LANE_YS_MM,
  LANDED_S,
  LOG_LENGTH_MM,
  LOG_RADIUS_MM,
  logPose,
  propScale,
  PUSHER_LENGTH_MM,
  pusherX,
  SAW_Y_MM,
  SET_CAR_LENGTH_MM,
  TIP_ANGLE_RAD,
  TRAY_LENGTH_MM,
  TRAY_PIVOT_UP_MM,
  TRAY_X_MM,
  trayShare,
  TROUGH_FLOOR_MM,
} from '../layout/sawmill';
import type { PlacedPiece } from '../layout/types';
import type { SawmillRun } from '../train/sawmill';
import { layoutToThree } from './coords';
import { paintMaterial } from './materials';
import { block, board, carve, ModelCache, turned, type Part } from './model';
import { PAINT } from './paint';

/**
 * The parts of the sawmill that move: the tray, the blade, and the pusher, which are
 * always there, and the logs and log cars of a run.
 */

const QUARTER = Math.PI / 2;
const GREEN = PAINT.roofGreen;
const GREEN_LINE = 0x0f4f36;
const HALF_TRACK = TRACK_WIDTH_MM / 2;

const models = new ModelCache();
const model = (key: string, parts: () => Part[]): THREE.BufferGeometry =>
  models.get(key, () => carve(parts(), false));

/** Green track with a fence at the back. Its pivot line is the X axis. */
function trayParts(): Part[] {
  const long = TRAY_LENGTH_MM - 1.5;
  const top = TRACK_HEIGHT_MM / 2;
  return [
    block([long, TRACK_HEIGHT_MM, TRACK_WIDTH_MM - 2], GREEN),
    ...[-1, 1].map((side) =>
      block([long, 0.5, 6], GREEN_LINE, { y: top, z: side * 13 }, 0.1),
    ),
    // Fence, clear of the cars.
    block([long, 17, 2], GREEN, { y: top + 7, z: -HALF_TRACK + 1 }, 0.6),
    turned(4, long, GREEN, { rz: QUARTER, y: 0, z: HALF_TRACK - 3 }, 14),
    turned(3, TRAY_LENGTH_MM + 4, PAINT.beech, { rz: QUARTER }, 12),
  ];
}

/** Saw blade in the XY plane, with its axle. */
function bladeParts(): Part[] {
  const teeth = 12;
  const outline = new THREE.Shape(
    Array.from({ length: teeth * 2 }, (_, i) => {
      const turn = ((i + (i % 2) * 0.55) / (teeth * 2)) * Math.PI * 2;
      const out = i % 2 === 0 ? BLADE.radius : BLADE.radius * 0.8;
      return new THREE.Vector2(Math.cos(turn) * out, Math.sin(turn) * out);
    }),
  );
  return [
    board(outline, 1.4, PAINT.silver, {}, 0),
    turned(5, 2.4, PAINT.steel, { rx: QUARTER }, 16),
    turned(1.8, 9, PAINT.steel, { rx: QUARTER }, 10),
  ];
}

/** Silver plate with a slot for the blade, and the green handle at the front. */
function pusherParts(): Part[] {
  const half = PUSHER_LENGTH_MM / 2;
  const slot = 26;
  const plate = new THREE.Shape(
    [
      [-half, -10],
      [half, -10],
      [half, 10],
      [-half, 10],
      [-half, 1.8],
      [-half + slot, 1.8],
      [-half + slot, -1.8],
      [-half, -1.8],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
  );
  return [
    board(plate, 8, PAINT.silver, { rx: -QUARTER, y: TROUGH_FLOOR_MM + 4.5 }, 0.3),
    block([24, 11, 8], GREEN, { x: 6, y: 35.5, z: 101.2 + SAW_Y_MM }),
  ];
}

function logParts(): Part[] {
  const parts: Part[] = [
    turned(LOG_RADIUS_MM, LOG_LENGTH_MM, PAINT.wood, { rz: QUARTER }, 14),
  ];
  for (const side of [-1, 1]) {
    const at = { rz: QUARTER, x: (side * LOG_LENGTH_MM) / 2 };
    parts.push(turned(LOG_RADIUS_MM * 0.8, 0.5, PAINT.beech, at, 14));
  }
  return parts;
}

/** Half a log, round at the front (+Z) with its flat side on the XY plane. */
function halfParts(): Part[] {
  const round = new THREE.Shape();
  round.absarc(0, 0, LOG_RADIUS_MM, 0, Math.PI, false);
  round.closePath();
  return [
    board(round, LOG_LENGTH_MM, PAINT.wood, { rx: QUARTER, rz: QUARTER }, 0),
    block([LOG_LENGTH_MM - 1, LOG_RADIUS_MM * 1.7, 0.4], PAINT.beech, { z: -0.1 }, 0.1),
  ];
}

/** The long dark green wagon with an open bed that comes with the sawmill. */
function setCarParts(): Part[] {
  const long = SET_CAR_LENGTH_MM;
  const parts: Part[] = [
    block([long - 8, 4, 20], PAINT.dark, { y: 7.5 }),
    block([long, 5, 30], GREEN, { y: 10.5 }),
    ...[-1, 1].flatMap((side) => [
      block([long, 12, 3], GREEN, { y: 17, z: side * 13.5 }),
      block([3, 12, 30], GREEN, { x: side * (long / 2 - 1.5), y: 17 }),
      turned(3.6, 4, 0xc3c7cb, { rz: QUARTER, x: side * (long / 2 - 1), y: 8 }, 14),
      // Boards along the sides.
      ...[13, 16, 19].map((y) =>
        block([long - 2, 0.7, 0.5], GREEN_LINE, { y, z: side * 15 }, 0.1),
      ),
    ]),
  ];
  for (const x of [-23, -12, 12, 23]) {
    for (const side of [-1, 1]) {
      parts.push(
        turned(5.2, 3.5, PAINT.dark, { rx: QUARTER, x, y: 5.2, z: side * 12.5 }, 16),
        turned(1.8, 1, PAINT.steel, { rx: QUARTER, x, y: 5.2, z: side * 14.4 }, 10),
      );
    }
  }
  return parts;
}

const MOVING = ['tray', 'blade', 'pusher'] as const;
type Moving = (typeof MOVING)[number];
const MOVING_PARTS: Record<Moving, () => Part[]> = {
  tray: trayParts,
  blade: bladeParts,
  pusher: pusherParts,
};

/** Put a part where it is this long into a run. */
function pose(part: Moving, mesh: THREE.Object3D, timeS: number | null): void {
  const at = timeS ?? 0;
  if (part === 'tray') {
    mesh.position.set(TRAY_X_MM, TRAY_PIVOT_UP_MM, -SAWMILL_UPPER_Y_MM);
    mesh.rotation.x = trayShare(at) * TIP_ANGLE_RAD;
  } else if (part === 'blade') {
    mesh.position.set(BLADE.x, BLADE.up, -SAW_Y_MM);
    mesh.rotation.z = bladeTurn(at);
  } else mesh.position.set(pusherX(at), 0, -SAW_Y_MM);
}

/** The tray, blade, and pusher in the piece's own frame, or null for other pieces. */
export function createSawmillMoves(
  piece: PlacedPiece,
  material: THREE.Material,
): THREE.Group | null {
  if (!isSawmill(piece)) return null;
  const group = new THREE.Group();
  group.name = 'sawmill-moves';
  group.userData.pieceId = piece.id;
  // A flip mirrors the piece across its tracks.
  group.scale.z = piece.flipped ? -1 : 1;
  for (const part of MOVING) {
    const mesh = new THREE.Mesh(model(part, MOVING_PARTS[part]), material);
    mesh.name = part;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.pieceId = piece.id;
    // They move by themselves, so they are not drawn with the batches.
    mesh.userData.moves = true;
    pose(part, mesh, null);
    group.add(mesh);
  }
  return group;
}

/**
 * Tip a vehicle with the tray it stands on, about the tray's pivot line. It has to be
 * placed on the level track first.
 */
export function tipVehicle(
  group: THREE.Object3D,
  piece: PlacedPiece,
  angle: number,
): void {
  const side = piece.flipped ? -1 : 1;
  const along = new THREE.Vector3(Math.cos(piece.rotation), 0, -Math.sin(piece.rotation));
  const y = side * SAWMILL_UPPER_Y_MM;
  const {
    x,
    y: up,
    z,
  } = layoutToThree(
    piece.x - Math.sin(piece.rotation) * y,
    piece.y + Math.cos(piece.rotation) * y,
    piece.z + TRAY_PIVOT_UP_MM,
  );
  const pivot = new THREE.Vector3(x, up, z);
  const turn = new THREE.Quaternion().setFromAxisAngle(along, side * angle);
  group.position.sub(pivot).applyQuaternion(turn).add(pivot);
  group.quaternion.premultiply(turn);
}

/** Free the models that all views share. */
export function disposeSawmillMoves(): void {
  models.dispose();
}

interface Mill {
  piece: PlacedPiece;
  /** In the hidden tree that pointers pick from. */
  picked: THREE.Mesh[];
  /** The same parts as drawn, and then the logs and cars of a run. */
  drawn: THREE.Group;
  props: Record<'log' | 'half' | 'car', THREE.Mesh[]>;
  timeS: number | null;
}

/** Draws the moving parts of the sawmills in a view, without building the rest again. */
export class SawmillMoves {
  readonly root = new THREE.Group();
  private mills: Mill[] = [];

  /** Take over the parts in a hidden tree, whose matrices must be up to date. */
  adopt(root: THREE.Object3D, pieces: PlacedPiece[]): void {
    this.clear();
    root.traverse((node) => {
      if (node.name !== 'sawmill-moves') return;
      const piece = pieces.find((item) => item.id === node.userData.pieceId);
      if (!piece) return;
      const picked = node.children as THREE.Mesh[];
      const drawn = new THREE.Group();
      drawn.matrixAutoUpdate = false;
      drawn.matrix.copy(node.matrixWorld);
      for (const mesh of picked) drawn.add(mesh.clone());
      const props = {
        log: [0, 1, 2].map(() => propMesh('log', logParts)),
        half: [0, 1].map(() => propMesh('half', halfParts)),
        car: [0, 1].map(() => propMesh('set-car', setCarParts)),
      };
      drawn.add(...Object.values(props).flat());
      this.root.add(drawn);
      this.mills.push({ piece, picked, drawn, props, timeS: null });
    });
  }

  /** Move everything to where its run has it. True when anything moved. */
  move(runOf: (pieceId: string) => SawmillRun | null): boolean {
    let moved = false;
    for (const mill of this.mills) {
      const run = runOf(mill.piece.id);
      const timeS = run?.timeS ?? null;
      if (timeS === mill.timeS) continue;
      mill.timeS = timeS;
      moved = true;
      mill.picked.forEach((mesh, i) => {
        pose(MOVING[i]!, mesh, timeS);
        mesh.updateWorldMatrix(true, false);
        pose(MOVING[i]!, mill.drawn.children[i]!, timeS);
      });
      placeProps(mill.props, run);
    }
    return moved;
  }

  clear(): void {
    this.root.clear();
    this.mills = [];
  }
}

function propMesh(name: string, parts: () => Part[]): THREE.Mesh {
  const mesh = new THREE.Mesh(model(name, parts), paintMaterial);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.visible = false;
  return mesh;
}

function placeProps(props: Mill['props'], run: SawmillRun | null): void {
  for (const mesh of Object.values(props).flat()) mesh.visible = false;
  if (!run) return;
  const { timeS, cargo, lanes } = run;
  const scale = propScale(timeS);
  const show = (mesh: THREE.Mesh, x: number, y: number, up: number): void => {
    mesh.visible = true;
    mesh.position.set(x, up, -y);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.setScalar(scale);
  };
  props.log.forEach((mesh, index) => {
    if (index === 0 ? !isWhole(timeS) : !cargo) return;
    const { x, y, up, roll } = logPose(timeS, index, cargo !== null);
    show(mesh, x, y, up);
    mesh.rotation.x = roll;
  });
  props.car.forEach((mesh, i) => {
    const lane = lanes[i]!;
    if (lane.kind === 'set') {
      show(mesh, lane.landing.x, LANE_YS_MM[i]!, lane.standsAtMm);
    }
  });
  if (isWhole(timeS)) return;
  props.half.forEach((mesh, i) => {
    const half = i as 0 | 1;
    const lane = lanes[half];
    const { x, y, up, roll } = halfPose(timeS, half, lane.landing);
    show(mesh, x, y, up);
    // The same model serves for both, turned half round for the one at the back.
    mesh.rotation.set(half === 0 ? roll : Math.PI + roll, 0, 0);
    if (lane.kind === 'car' && timeS >= LANDED_S) {
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = lane.heading;
    }
  });
}
