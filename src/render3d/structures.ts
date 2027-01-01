// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  LIFTING_BRIDGE_OPENING_MM,
  RISER_OPENING_MM,
  STONE_BRIDGE_OPENING_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { destinationPlan, type DestinationPlan } from '../catalog/destinations';
import { geometryOf, hasSeparateTracks, underpassOf } from '../catalog/geometry';
import { routeLength } from '../geometry/paths';
import type { PlacedPiece } from '../layout/types';
import { localHeightAt } from '../geometry/elevatedRoute';
import { DESTINATION_MODELS, doubleCraneParts } from './buildings';
import { spanHeadroomMm } from './liftSpan';
import { paintMaterial, WOOD } from './materials';
import {
  ball,
  block,
  board,
  carve,
  flat,
  mirrored,
  ModelCache,
  place,
  spot,
  turned,
  type Part,
} from './model';
import { PAINT } from './paint';
import { bricks, paneWindow, rect, rubble } from './parts';
import { sawmillBuildingParts } from './sawmill';
import { engineShedParts } from './scenery';

/**
 * Toy structures that belong to a track piece: tunnels, bridge sides, riser blocks,
 * platforms, and sheds. Models are in the piece's local frame, like its track mesh.
 */

/** Half width and straight height of the tunnel bore. An engine is 32 by 46 mm. */
const BORE_HALF_MM = 24;
const BORE_STRAIGHT_MM = 50;
/** Half of the track's width. Solid hills and bridges are flush with the track. */
const DECK_HALF_MM = TRACK_WIDTH_MM / 2;
/** Centre of a bridge side, from the middle of the track. */
const SIDE_MM = 24.5;
const QUARTER = Math.PI / 2;

const models = new ModelCache();

/** Plain wooden box with a gently rounded roof, as long as the track through it. */
function tunnelParts(length: number): Part[] {
  const half = BORE_HALF_MM + 6;
  const wall = new THREE.Shape();
  wall.moveTo(-half, 0);
  wall.lineTo(-half, BORE_STRAIGHT_MM - 3);
  wall.bezierCurveTo(-half, 59, -half + 7, 60, -half + 13, 61);
  wall.quadraticCurveTo(0, 64, half - 13, 61);
  wall.bezierCurveTo(half - 7, 60, half, 59, half, BORE_STRAIGHT_MM - 3);
  wall.lineTo(half, 0);
  wall.lineTo(BORE_HALF_MM, 0);
  wall.lineTo(BORE_HALF_MM, BORE_STRAIGHT_MM);
  wall.quadraticCurveTo(0, 58, -BORE_HALF_MM, BORE_STRAIGHT_MM);
  wall.lineTo(-BORE_HALF_MM, 0);
  wall.closePath();
  return [board(wall, length - 0.6, PAINT.beech, { ry: QUARTER }, 0.8)];
}

/** How far a solid hill reaches up into the track that lies on it. */
const SUNK_MM = 2;
const HILL_STEPS = 36;

/** Side of a solid bump under the track, with an opening through its foot. */
function bumpSide(
  length: number,
  heightAt: (x: number) => number,
  opening: [x: number, y: number][],
): [number, number][] {
  const half = length / 2 - 0.3;
  const points: [number, number][] = [[-half, 0], ...opening, [half, 0]];
  for (let i = HILL_STEPS; i >= 0; i -= 1) {
    const x = -half + (i / HILL_STEPS) * half * 2;
    points.push([x, Math.max(0.5, heightAt(x) + SUNK_MM)]);
  }
  return points;
}

function shapeOf(points: [number, number][]): THREE.Shape {
  return new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
}

/**
 * Plain wood from a side outline up into the track. It is a hair narrower than the
 * track, or their sides would flicker where they overlap.
 */
function solidUnder(side: [number, number][]): Part {
  return board(shapeOf(side), DECK_HALF_MM * 2 - 0.6, PAINT.beech, {}, 0);
}

/** Solid wooden hill with a small round-topped opening. */
function hillTrackParts(length: number, heightAt: (x: number) => number): Part[] {
  const half = 20;
  const round = 11;
  const top = heightAt(half) - 7;
  const opening: [number, number][] = [[-half, 0]];
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 5; i += 1) {
      const turn = ((side < 0 ? i : 5 - i) / 5) * QUARTER;
      opening.push([
        side * (half - round + round * Math.cos(turn)),
        top - round + round * Math.sin(turn),
      ]);
    }
  }
  opening.push([half, 0]);
  return [solidUnder(bumpSide(length, heightAt, opening))];
}

const STONE_OPENING_MM = STONE_BRIDGE_OPENING_MM;
const STONE_BAND_MM = 9;

/** Arched bridge: two stone ramps over a strip of grass, and a stone span. */
function stoneBridgeParts(length: number, heightAt: (x: number) => number): Part[] {
  const opening: [number, number][] = [];
  const steps = 12;
  for (let i = 0; i <= steps; i += 1) {
    const x = -STONE_OPENING_MM + (i / steps) * STONE_OPENING_MM * 2;
    opening.push([x, heightAt(x) - STONE_BAND_MM]);
  }
  const side = bumpSide(length, heightAt, [
    [-STONE_OPENING_MM, 0],
    ...opening,
    [STONE_OPENING_MM, 0],
  ]);
  const grassAt = (x: number) =>
    Math.min(heightAt(x) * 0.5, 17 + Math.sin(x * 0.13) * 2.5 + Math.sin(x * 0.31));
  const half = length / 2 - 1;
  const ramp = (end: number): Part[] => {
    const from = end < 0 ? -half : STONE_OPENING_MM;
    const to = end < 0 ? -STONE_OPENING_MM : half;
    const points: [number, number][] = [
      [from, 0],
      [to, 0],
    ];
    for (let i = 16; i >= 0; i -= 1) {
      const x = from + ((to - from) * i) / 16;
      points.push([x, Math.max(0.3, grassAt(x))]);
    }
    const bits: Part[] = [flat(points, PAINT.grass, { z: 0.25 })];
    for (let i = 0; i < 16; i += 1) {
      const x = from + ((to - from) * (i + 0.5)) / 16;
      const y = grassAt(x) * (0.25 + ((i * 7) % 5) * 0.13);
      if (grassAt(x) < 7) continue;
      const color = [PAINT.yellow, PAINT.white, PAINT.grassDark, PAINT.barn][i % 4]!;
      bits.push(spot(i % 4 > 1 ? 2.2 : 1.1, color, { x, y, z: 0.5 }, 6));
    }
    return bits;
  };
  const stones = [-1, 1].flatMap((end) =>
    rubble(
      {
        from: [end < 0 ? -half : STONE_OPENING_MM + 0.8, 0],
        to: [end < 0 ? -STONE_OPENING_MM - 0.8 : half, heightAt(0)],
        topAt: (x) => heightAt(x) - 0.7,
        footAt: (x) => grassAt(x) + 0.5,
      },
      8.5,
      0.5,
    ),
  );
  // The span is one curved band, so its stones follow the curve.
  const span: Part[] = [];
  for (let i = -4; i <= 4; i += 1) {
    const x = i * 7.8;
    const y = heightAt(x) - STONE_BAND_MM / 2 + 0.2;
    const tilt = Math.atan2(heightAt(x + 1) - heightAt(x - 1), 2);
    const color = [0xc2a678, 0xa88a62, 0xd9c9a3][(i + 6) % 3]!;
    span.push(
      ...place([rect(7, STONE_BAND_MM - 2, color, 0, 0)], { rz: tilt, x, y, z: 0.75 }),
    );
  }
  const face = (): Part[] => [
    flat(side, PAINT.stoneLine),
    ...ramp(-1),
    ...ramp(1),
    ...stones.map(copyOf),
    ...span.map(copyOf),
  ];
  const z = DECK_HALF_MM + 0.25;
  const parts = [
    solidUnder(side),
    ...place(face(), { z }),
    ...place(face(), { ry: Math.PI, z: -z }),
  ];
  for (const { geometry } of [...stones, ...span]) geometry.dispose();
  return parts;
}

function copyOf(part: Part): Part {
  return { ...part, geometry: part.geometry.clone() };
}

/** Brick piers, a hut, and a hand wheel. `liftSpan.ts` has the deck that lifts between them. */
function liftingBridgeParts(length: number, deck: number): Part[] {
  const end = length / 2 - 2;
  const { fromMm, toMm } = LIFTING_BRIDGE_OPENING_MM;
  const gap: [number, number] = [fromMm, toMm];
  const side = DECK_HALF_MM + 2;
  const parts: Part[] = [];
  for (const [from, to] of [
    [-end, gap[0]],
    [gap[1], end],
  ] as const) {
    const wide = to - from;
    const x = (from + to) / 2;
    const tall = deck - 12;
    parts.push(
      block([wide, 10, 58], PAINT.beech, { x, y: 5 }),
      block([wide - 2, tall, side * 2], PAINT.brickRed, { x, y: 10 + tall / 2 }),
      block([wide, 4, side * 2 + 3], PAINT.beech, { x, y: deck - 1 }),
    );
    for (const turn of [0, Math.PI]) {
      parts.push(
        ...place(bricks(wide - 4, tall - 2, PAINT.brickRed), {
          ry: turn,
          x,
          y: 10,
          z: (turn === 0 ? 1 : -1) * (side + 0.25),
        }),
      );
    }
    for (const turn of [-1, 1]) {
      parts.push(
        ...place(bricks(side * 2 - 3, tall - 2, PAINT.brickRed), {
          ry: turn * QUARTER,
          x: x + turn * (wide / 2 - 0.75),
          y: 10,
        }),
      );
    }
  }
  const hut = -end + 15;
  const back = -side - 17;
  parts.push(
    block([32, 10, 34], PAINT.beech, { x: hut, y: 5, z: back }),
    block([28, 96, 28], PAINT.cream, { x: hut, y: 58, z: back }),
    block([36, 7, 36], PAINT.roofGreen, { x: hut, y: 108, z: back }, 2),
    ...[0, QUARTER, Math.PI, -QUARTER].flatMap((ry) =>
      place(paneWindow(20, 15, PAINT.dark, 0, 90, 14.25), { ry, x: hut, z: back }),
    ),
    // Hand wheel on the near side.
    turned(17, 7, PAINT.beech, { rx: QUARTER, x: hut + 28, y: 32, z: side + 4 }, 28),
    turned(3, 9, PAINT.beechDark, { rx: QUARTER, x: hut + 20, y: 34, z: side + 11 }, 12),
  );
  // White gates with plain red discs, swung clear of the track and of the rising deck.
  for (const [x, z] of [
    [gap[0] - 32, side + 3],
    [gap[1] + 14, -side - 3],
  ] as const) {
    parts.push(
      turned(4.5, 4, PAINT.white, { x, y: deck + 3, z }, 14),
      turned(2, 34, PAINT.white, { x, y: deck + 20, z }, 10),
      block([20, 9, 2], PAINT.white, { x: x - 8, y: deck + 30, z }, 0.6),
      turned(7.5, 3, PAINT.white, { rx: QUARTER, x: x - 8, y: deck + 30, z }, 20),
      turned(6.2, 3.6, PAINT.signRed, { rx: QUARTER, x: x - 8, y: deck + 30, z }, 20),
    );
  }
  return parts;
}

/** Dark sleepers and a tapered plate, which carry moulded plastic track. */
function greyBridgeParts(length: number): Part[] {
  const half = length / 2 - 1;
  const bend = half * 0.52;
  const plate = new THREE.Shape(
    (
      [
        [-half, 20.5],
        [-bend, 27],
        [bend, 27],
        [half, 20.5],
        [half, -20.5],
        [bend, -27],
        [-bend, -27],
        [-half, -20.5],
      ] as const
    ).map(([x, y]) => new THREE.Vector2(x, y)),
  );
  const parts: Part[] = [
    board(plate, 6, 0x565b60, { rx: -QUARTER, y: 3 }),
    block([length - 46, 3, 18.5], 0x4c4a48, { y: 10.8 }, 0),
  ];
  const count = 11;
  for (let i = 0; i < count; i += 1) {
    const x = -half + 16 + ((half * 2 - 32) * i) / (count - 1);
    const wide = Math.abs(x) < bend ? 51 : 44;
    parts.push(
      block([6.5, 5, wide], 0x74482b, { x, y: 6.5 }, 0.8),
      block([6.5, 2, 18], 0x74482b, { x, y: 11.9 }, 0.6),
    );
  }
  for (const at of [-bend, bend])
    parts.push(block([1.6, 2, 40], 0x3e4246, { x: at, y: 11.6 }, 0));
  for (const at of [-bend * 1.35, -bend * 0.6, bend * 0.6, bend * 1.35]) {
    parts.push(turned(4, 1.2, 0x8e949a, { x: at, y: 12.2 }, 16));
  }
  return parts;
}

/** Straight dowel between two points of a bridge side. */
function rod(
  from: [x: number, y: number],
  to: [x: number, y: number],
  radius: number,
  color: number,
  z: number,
): Part {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return turned(
    radius,
    Math.hypot(dx, dy) + radius,
    color,
    {
      rz: Math.atan2(dy, dx) - QUARTER,
      x: (from[0] + to[0]) / 2,
      y: (from[1] + to[1]) / 2,
      z,
    },
    8,
  );
}

function archBridgeParts(length: number, tied: boolean): Part[] {
  const paint = tied ? PAINT.pineLight : PAINT.red;
  const half = length / 2 - 3;
  const rise = tied ? 46 : 66;
  const thick = tied ? 8 : 9;
  const arch = new THREE.Shape();
  arch.moveTo(-half, 4);
  arch.absellipse(0, 4, half, rise, Math.PI, 0, true);
  arch.lineTo(half - thick, 4);
  arch.absellipse(0, 4, half - thick, rise - thick, 0, Math.PI, false);
  arch.closePath();
  const parts: Part[] = [];
  const gap = 24;
  const hangers = Math.floor((half - 20) / gap);
  for (const side of [-1, 1]) {
    const z = side * SIDE_MM;
    parts.push(
      board(arch, 6, paint, { z }),
      block([length - 2, 15, 6], paint, { y: 7.5, z }),
    );
    for (let i = -hangers; i <= hangers; i += 1) {
      const x = i * gap;
      const top = 4 + (rise - thick / 2) * Math.sqrt(1 - (x / half) ** 2);
      parts.push(rod([x, 12], [x, top], 1.7, PAINT.cream, z));
    }
  }
  // Cross beams only where the arch is tall enough to clear an engine.
  if (!tied) {
    for (const x of [-22, 0, 22]) {
      parts.push(block([7, 5, SIDE_MM * 2], paint, { x, y: rise - 1 }));
    }
  }
  return parts;
}

function suspensionBridgeParts(length: number, double: boolean): Part[] {
  const top = 94;
  const low = 24;
  const end = length / 2 - 5;
  const towers = double ? [-length / 3, 0, length / 3] : [-length * 0.28, length * 0.28];
  const parts: Part[] = [];
  for (const x of towers) {
    for (const side of [-1, 1]) {
      parts.push(
        block([11, top, 8], PAINT.blue, { x, y: top / 2, z: side * (SIDE_MM + 1) }),
        ball(5.5, PAINT.cream, { x, y: top + 3, z: side * (SIDE_MM + 1) }),
      );
    }
    for (const y of [66, 84]) {
      parts.push(block([8, 7, SIDE_MM * 2], PAINT.blue, { x, y }));
    }
  }
  // The cable hangs between towers and runs straight down to each end.
  const cable: [number, number][] = [[-end, 12]];
  towers.forEach((x, i) => {
    cable.push([x, top - 4]);
    const next = towers[i + 1];
    if (next === undefined) return;
    for (let step = 1; step < 8; step += 1) {
      const t = step / 8;
      const sag = 4 * (top - 4 - low) * t * (1 - t);
      cable.push([x + (next - x) * t, top - 4 - sag]);
    }
  });
  cable.push([end, 12]);
  for (const side of [-1, 1]) {
    const z = side * SIDE_MM;
    parts.push(block([length - 2, 15, 6], PAINT.wood, { y: 7.5, z }));
    for (let i = 0; i < cable.length - 1; i += 1) {
      parts.push(rod(cable[i]!, cable[i + 1]!, 2, PAINT.cream, z));
    }
    for (const [x, y] of cable.slice(1, -1)) {
      if (y < top - 5) parts.push(rod([x, 12], [x, y], 1.3, PAINT.cream, z));
    }
  }
  return parts;
}

/** Two plain wooden blocks under the ends of a raised straight. */
function riserParts(length: number, deck: number): Part[] {
  const long = (length - 1 - RISER_OPENING_MM) / 2;
  return [-1, 1].map((side) =>
    block([long, deck, 44], PAINT.beech, {
      x: side * (RISER_OPENING_MM / 2 + long / 2),
      y: deck / 2,
    }),
  );
}

/** Platform beside the track, on local +Y, which is the other side when flipped. */
function platformParts(length: number, side: number): Part[] {
  const parts: Part[] = [
    block([length - 6, 15, 32], PAINT.stone, { y: 7.5, z: side * 38 }),
    block([length - 8, 2, 4], PAINT.white, { y: 15.2, z: side * 25 }),
    block([70, 30, 3], PAINT.cream, { y: 30, z: side * 50 }),
    block([78, 4, 30], PAINT.red, { y: 50, z: side * 42, rx: side * 0.16 }),
    block([34, 3, 8], PAINT.wood, { y: 23, z: side * 44 }),
    block([3, 7, 7], PAINT.woodDark, { x: -13, y: 19, z: side * 44 }),
    block([3, 7, 7], PAINT.woodDark, { x: 13, y: 19, z: side * 44 }),
    block([26, 9, 2], PAINT.blue, { y: 37, z: side * 48 }),
  ];
  for (const x of [-34, 34]) {
    parts.push(
      turned(1.8, 34, PAINT.white, { x, y: 31, z: side * 32 }, 10),
      block([3, 34, 3], PAINT.woodDark, { x, y: 31, z: side * 50 }),
    );
  }
  for (const end of [-1, 1]) {
    const x = end * (length / 2 - 12);
    parts.push(
      turned(1.5, 30, PAINT.dark, { x, y: 30, z: side * 46 }, 8),
      ball(4, PAINT.cream, { x, y: 46, z: side * 46 }),
    );
  }
  return parts;
}

/** Building on wood that carries on from the track, on local +Y unless flipped. */
function destinationParts(
  plan: DestinationPlan,
  building: Part[],
  flipped: boolean,
): Part[] {
  const bases = plan.bases.map(({ fromX, toX, fromY, toY }) => ({
    ...block(
      [toX - fromX, TRACK_HEIGHT_MM, toY - fromY],
      WOOD,
      { x: (fromX + toX) / 2, y: TRACK_HEIGHT_MM / 2, z: -(fromY + toY) / 2 },
      0.5,
    ),
    unshaded: true,
  }));
  return place([...bases, ...building], flipped ? { ry: Math.PI } : {});
}

/** Solid wooden block with a sloping top, from `x` to the end of the line. */
function bufferParts(x: number, long = 25): Part[] {
  const side = shapeOf([
    [0, 0],
    [long, 0],
    [long, 38],
    [long * 0.52, 38],
    [0, 25],
  ]);
  return [board(side, TRACK_WIDTH_MM, PAINT.beechDark, { x })];
}

/** Square wooden table with a round plate let into it. */
function turntableParts(length: number): Part[] {
  const half = length / 2 - 1;
  const cut = 24;
  const plate = shapeOf([
    [-half, -half + cut],
    [-half + cut, -half],
    [half - cut, -half],
    [half, -half + cut],
    [half, half],
    [-half, half],
  ]);
  const top = TRACK_HEIGHT_MM - 0.4;
  return [
    board(plate, top, PAINT.beech, { rx: -QUARTER, y: top / 2 }),
    spot(half * 0.79, PAINT.beechDark, { rx: -QUARTER, y: top + 0.1 }, 48),
    spot(half * 0.77, PAINT.beech, { rx: -QUARTER, y: top + 0.25 }, 48),
  ];
}

/**
 * Building over or between separate tracks. A flip mirrors the tracks. The crane is alike
 * at both ends, so it only turns round, but the sawmill has to be mirrored with them.
 */
function laneBuildingParts(piece: PlacedPiece): Part[] | null {
  if (piece.typeId === 'dest_crane') {
    return piece.flipped
      ? place(doubleCraneParts(), { ry: Math.PI })
      : doubleCraneParts();
  }
  if (piece.typeId !== 'dest_sawmill') return null;
  return piece.flipped ? mirrored(sawmillBuildingParts()) : sawmillBuildingParts();
}

function buildParts(piece: PlacedPiece): Part[] | null {
  const geometry = geometryOf(piece);
  const route = geometry.routes[0];
  if (!route) return null;
  const length = routeLength(route.segments);
  const heightAt = (x: number) => localHeightAt(piece, x / length + 0.5, route);
  switch (geometry.category) {
    case 'tunnel':
      return tunnelParts(length);
    case 'ramp':
      if (geometry.peakMm !== undefined) return hillTrackParts(length, heightAt);
      // An end ramp is a solid wedge.
      return underpassOf(piece) === undefined
        ? null
        : [solidUnder(bumpSide(length, heightAt, []))];
    case 'bridge':
      if (geometry.peakMm !== undefined) return stoneBridgeParts(length, heightAt);
      if (geometry.typeId === 'bridge_lifting') {
        return liftingBridgeParts(length, geometry.connectors[0]?.z ?? 0);
      }
      if (geometry.typeId === 'bridge_grey') return greyBridgeParts(length);
      return geometry.typeId.includes('suspension')
        ? suspensionBridgeParts(length, geometry.typeId.includes('double'))
        : archBridgeParts(length, geometry.typeId.includes('tied'));
    case 'riser': {
      const deck = geometry.connectors[0]?.z ?? 0;
      return deck > 20 ? riserParts(length, deck) : null;
    }
    case 'station': {
      if (hasSeparateTracks(geometry)) return laneBuildingParts(piece);
      const plan = destinationPlan(geometry.typeId);
      const building = DESTINATION_MODELS[geometry.typeId];
      return plan && building
        ? destinationParts(plan, building(), piece.flipped)
        : platformParts(length, piece.flipped ? 1 : -1);
    }
    case 'turntable':
      return turntableParts(length);
    case 'buffer': {
      const last = route.segments[route.segments.length - 1]!;
      if (last.kind !== 'line') return null;
      if (length <= 100) return bufferParts(last.x2);
      // Long enough for an engine, so this is the track of a shed.
      return [...engineShedParts(length - 26, 17), ...bufferParts(last.x2 - 12, 12)];
    }
    default:
      return null;
  }
}

/** Toy structure on or around a piece, or null for plain track. */
export function createStructure(
  piece: PlacedPiece,
  material: THREE.Material = paintMaterial,
): THREE.Mesh | null {
  const { category } = geometryOf(piece);
  if (!STRUCTURED.has(category)) return null;
  const key = `${piece.flipped ? 'f' : 'n'}:${JSON.stringify(piece.geometry)}`;
  const geometry = models.get(key, () => {
    const parts = buildParts(piece);
    return parts ? carve(parts) : new THREE.BufferGeometry();
  });
  if (!geometry.getAttribute('position')) return null;
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'structure';
  mesh.userData.pieceId = piece.id;
  return mesh;
}

const STRUCTURED = new Set<string>([
  'ramp',
  'tunnel',
  'bridge',
  'riser',
  'station',
  'turntable',
  'buffer',
]);

/** Highest point of a piece and its structure above the piece's own `z`. */
export function pieceHeadroomMm(piece: PlacedPiece): number {
  const mesh = createStructure(piece);
  const top = mesh?.geometry.boundingBox?.max.y ?? 0;
  return Math.max(top, spanHeadroomMm(piece), TRACK_HEIGHT_MM);
}

/** Free the structure models that all views share. */
export function disposeStructures(): void {
  models.dispose();
}
