// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { addEdges, circle, outlinedCircle, outlinedRect, rect } from './plan-shapes';
import { tryGetPieceType } from '../catalog/catalog';
import type { DestinationPlan, PlanRect } from '../catalog/destinations';
import { footprintOf, geometryOf } from '../catalog/geometry';
import {
  PEG_DIAMETER_MM,
  PEG_LENGTH_MM,
  PEG_NECK_MM,
  SOCKET_DIAMETER_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { localPoint, worldConnectors } from '../geometry/pose';
import { localHeightAt, sampleElevatedRoute } from '../geometry/elevatedRoute';
import type { PlacedPiece } from '../layout/types';
import { OBJECT_LIFT_MM } from './pick';
import { drawLabel } from './label';

const WOOD_DARK = 0x8a6234;
const GROOVE = 0x5c4030;
export const SELECT = 0x2f6fed;
export const SNAP = 0x2e9d57;
const PEG = 0xd9a441;
const SOCKET = 0x6b8cae;
const CLASH = 0xb42318;
export const COVERED = 0x3a2a1c;

/** Pegs, sockets, and markers, above the track they belong to. */
const MARK_LIFT = 8;
/** Warnings, above the objects that may stand there. */
const WARNING_LIFT = OBJECT_LIFT_MM + 4;
/** Distance between samples along the drawn track. */
export const RIBBON_STEP_MM = 5;

// Drawing order of the see-through parts. Trains come after the faded copies, so a copy
// only shows through track and not through another train.
export const COVERED_ORDER = 1;
export const TRAIN_ORDER = 2;
const GHOST_ORDER = 3;

interface TrackPoint {
  x: number;
  y: number;
  z: number;
}

/** Material settings that draw only where something higher hides the part. */
export function whereCovered(opacity: number) {
  return {
    transparent: true,
    opacity,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
  } as const;
}

/** Solid, but sorted with the see-through parts so that it follows the faded copies. */
export function trainMaterial(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true });
}

/** Faint outline of a piece, seen where higher track or an object is over it. */
export function coveredTrack(piece: PlacedPiece): THREE.LineSegments {
  const positions = geometryOf(piece).routes.flatMap((route) => {
    const points = sampleElevatedRoute(piece, route.segments, RIBBON_STEP_MM, route);
    return [-TRACK_WIDTH_MM / 2, TRACK_WIDTH_MM / 2].flatMap((offset) =>
      offsetLine(points, offset, MARK_LIFT + 2),
    );
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: COVERED, ...whereCovered(0.6) }),
  );
  lines.name = 'covered';
  lines.renderOrder = COVERED_ORDER;
  return lines;
}

export function drawEnd(
  connector: ReturnType<typeof worldConnectors>[0],
  joined: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.position.z = connector.z + MARK_LIFT;
  const hx = Math.cos(connector.heading);
  const hy = Math.sin(connector.heading);
  if (connector.gender === 'male') {
    const neckLen = joined ? PEG_LENGTH_MM * 0.7 : 20;
    const neck = outlinedRect(neckLen, PEG_NECK_MM + 3.5, PEG);
    neck.position.set(
      connector.position.x + hx * (neckLen * 0.5),
      connector.position.y + hy * (neckLen * 0.5),
      0.62,
    );
    neck.rotation.z = connector.heading;
    const peg = outlinedCircle(PEG_DIAMETER_MM / 2 + 1.4, PEG);
    const pegOut = joined ? neckLen : 20;
    peg.position.set(
      connector.position.x + hx * pegOut,
      connector.position.y + hy * pegOut,
      0.8,
    );
    group.add(neck, peg);
  } else {
    const hole = circle(SOCKET_DIAMETER_MM / 2 + 0.2, 22, 0x2a1c12);
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(
        SOCKET_DIAMETER_MM / 2 + 0.4,
        SOCKET_DIAMETER_MM / 2 + 5.4,
        22,
      ),
      new THREE.MeshBasicMaterial({ color: SOCKET, side: THREE.DoubleSide }),
    );
    const inset = joined ? 0 : 6;
    hole.position.set(
      connector.position.x - hx * inset,
      connector.position.y - hy * inset,
      0.58,
    );
    rim.position.copy(hole.position);
    rim.position.z = 0.74;
    group.add(hole, rim);
  }
  return group;
}

export function drawJoinedJoint(
  a: ReturnType<typeof worldConnectors>[0],
  b: ReturnType<typeof worldConnectors>[0],
): THREE.Group {
  const male = a.gender === 'male' ? a : b;
  const female = a.gender === 'female' ? a : b;
  const group = new THREE.Group();
  group.position.z = Math.max(a.z, b.z) + MARK_LIFT;
  const hx = Math.cos(male.heading);
  const hy = Math.sin(male.heading);
  const jointX = (male.position.x + female.position.x) / 2;
  const jointY = (male.position.y + female.position.y) / 2;
  const neck = outlinedRect(22, PEG_NECK_MM + 3.5, PEG);
  neck.position.set(jointX - hx * 14, jointY - hy * 14, 0.88);
  neck.rotation.z = male.heading;
  const socket = new THREE.Mesh(
    new THREE.RingGeometry(
      SOCKET_DIAMETER_MM / 2 + 1.2,
      SOCKET_DIAMETER_MM / 2 + 5.2,
      24,
    ),
    new THREE.MeshBasicMaterial({ color: SOCKET, side: THREE.DoubleSide }),
  );
  socket.position.set(jointX, jointY, 0.82);
  const hole = circle(SOCKET_DIAMETER_MM / 2 + 1, 24, 0x2a1c12);
  hole.position.set(jointX, jointY, 0.78);
  const peg = outlinedCircle(PEG_DIAMETER_MM / 2 + 0.6, PEG);
  peg.position.set(jointX, jointY, 0.92);
  group.add(hole, socket, neck, peg);
  return group;
}

export function clashMarker(x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(8, 11, 16),
    new THREE.MeshBasicMaterial({ color: CLASH, side: THREE.DoubleSide }),
  );
  mesh.position.set(x, y, z + WARNING_LIFT);
  return mesh;
}

/** Ground under the building of a piece, just below the track that lies on it. */
export function buildingGround(
  piece: PlacedPiece,
  selected: boolean,
  ghost: boolean,
): THREE.Group | null {
  const footprint = footprintOf(piece);
  if (!footprint) return null;
  const { widthMm, depthMm, color, annex } = footprint;
  const ground = { widthMm, depthMm, color, x: 0, y: 0 };
  const grounds = annex
    ? [
        ground,
        {
          widthMm: annex.toX - annex.fromX,
          depthMm: annex.toY - annex.fromY,
          color: annex.color,
          x: (annex.fromX + annex.toX) / 2,
          y: (annex.fromY + annex.toY) / 2,
        },
      ]
    : [ground];
  const edge = selected ? (ghost ? SNAP : SELECT) : COVERED;
  const group = new THREE.Group();
  group.name = 'footprint';
  // The table is at -0.3, and its grid and edge are just above it.
  for (const { widthMm: width, depthMm: depth, color: fill, x, y } of grounds) {
    for (const [grow, paint, lift] of [
      [selected ? 8 : 3, edge, 0],
      [0, fill, 0.05],
    ] as const) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(width + grow, depth + grow),
        new THREE.MeshBasicMaterial({
          color: paint,
          transparent: ghost,
          opacity: ghost ? 0.55 : 1,
        }),
      );
      mesh.position.set(x, y, lift);
      if (ghost) mesh.renderOrder = GHOST_ORDER;
      group.add(mesh);
    }
  }
  group.position.set(piece.x, piece.y, piece.z - 0.1);
  group.rotation.z = piece.rotation;
  return group;
}

/** Name of a piece's building, just past the edge of its ground. */
export function buildingLabel(piece: PlacedPiece): THREE.Sprite {
  const { widthMm, depthMm } = footprintOf(piece)!;
  const reach =
    (Math.abs(Math.cos(piece.rotation)) * depthMm +
      Math.abs(Math.sin(piece.rotation)) * widthMm) /
    2;
  return heightLabelAt(
    piece.x,
    piece.y + reach + 8,
    tryGetPieceType(piece.typeId)?.shortName ?? geometryOf(piece).name,
    piece.z,
  );
}

export function tunnelMark(piece: PlacedPiece, height: number): THREE.Group {
  const group = new THREE.Group();
  const body = outlinedRect(28, TRACK_WIDTH_MM + 10, 0x5c5348);
  body.position.set(piece.x, piece.y, height + 0.55);
  body.rotation.z = piece.rotation;
  group.add(body);
  return group;
}

/** Ground plan and short name of a building that is one piece with its track. */
export function destinationMark(
  piece: PlacedPiece,
  plan: DestinationPlan,
  height: number,
  wood: number,
  selected: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const add = (bounds: PlanRect, color: number, lift: number, edge: number): void => {
    const { fromX, toX, fromY, toY } = bounds;
    const middle = localPoint(piece, { x: (fromX + toX) / 2, y: (fromY + toY) / 2 });
    const body = rect(toX - fromX, toY - fromY, color);
    body.position.set(middle.x, middle.y, height + lift);
    body.rotation.z = piece.rotation;
    addEdges(body, edge);
    group.add(body);
  };
  for (const base of plan.bases) add(base, wood, 0.05, selected ? SELECT : WOOD_DARK);
  for (const building of plan.buildings) add(building, building.color, 0.3, WOOD_DARK);
  const first = plan.buildings[0];
  const name = tryGetPieceType(piece.typeId)?.shortName;
  if (first && name) {
    const at = localPoint(piece, { x: 0, y: (first.fromY + first.toY) / 2 });
    group.add(heightLabelAt(at.x, at.y, name, height));
  }
  return group;
}

/** Colour by height along a ramp or hill, dark at table level and light at the top. */
export function rampShade(piece: PlacedPiece): THREE.Mesh {
  const route = geometryOf(piece).routes[0]!;
  // The same samples as the track ribbon, so the shade follows just above its curve.
  const points = sampleElevatedRoute(piece, route.segments, RIBBON_STEP_MM, route);
  const heights = points.map((_, i) =>
    localHeightAt(piece, i / (points.length - 1), route),
  );
  const top = Math.max(...heights, 1);
  const low = new THREE.Color(0.45, 0.32, 0.18);
  const high = new THREE.Color(0.95, 0.82, 0.45);
  const nx = -Math.sin(piece.rotation) * 16;
  const ny = Math.cos(piece.rotation) * 16;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  points.forEach((point, i) => {
    const color = low.clone().lerp(high, heights[i]! / top);
    const z = point.z + 0.2;
    positions.push(point.x + nx, point.y + ny, z, point.x - nx, point.y - ny, z);
    colors.push(...color.toArray(), ...color.toArray());
    if (i === 0) return;
    const at = i * 2;
    indices.push(at - 2, at - 1, at, at - 1, at + 1, at);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 }),
  );
}

export function heightLabel(
  piece: PlacedPiece,
  connectorId: string,
  text: string,
): THREE.Sprite {
  const connector = worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === connectorId,
  )!;
  return heightLabelAt(
    connector.position.x,
    connector.position.y + 18,
    text,
    connector.z,
  );
}

export function heightLabelAt(x: number, y: number, text: string, z = 0): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const size = drawLabel(canvas, text);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
  sprite.position.set(x, y, z + MARK_LIFT + 2);
  sprite.scale.set(size.widthMm, size.heightMm, 1);
  return sprite;
}

export function heightTick(piece: PlacedPiece, connectorId: string): THREE.Mesh {
  const connector = worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === connectorId,
  )!;
  const mesh = circle(4 + connector.z / 16, 12, connector.z > 1 ? 0x2f6fed : 0x3d5c4a);
  mesh.position.set(connector.position.x, connector.position.y, connector.z + MARK_LIFT);
  return mesh;
}

export function ribbonMesh(
  points: TrackPoint[],
  width: number,
  color: number,
  opacity: number,
  selected = false,
): THREE.Mesh {
  const half = width / 2;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * half;
    const ny = (dx / len) * half;
    const point = points[i]!;
    const z = point.z + 0.1;
    vertices.push(point.x + nx, point.y + ny, z, point.x - nx, point.y - ny, z);
    if (i < points.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  if (opacity < 1) mesh.renderOrder = GHOST_ORDER;
  addEdges(mesh, selected ? SELECT : WOOD_DARK);
  return mesh;
}

/**
 * A piece's wood as one flat shape at `height`, with its outline only, for a piece that is
 * one solid block instead of a ribbon per route.
 */
export function solidBodyMesh(
  piece: PlacedPiece,
  outline: readonly { x: number; y: number }[],
  height: number,
  color: number,
  opacity: number,
  selected = false,
): THREE.Mesh {
  const shape = new THREE.Shape(
    outline.map((point) => {
      const world = localPoint(piece, point);
      return new THREE.Vector2(world.x, world.y);
    }),
  );
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.translate(0, 0, height + 0.1);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  if (opacity < 1) mesh.renderOrder = GHOST_ORDER;
  addEdges(mesh, selected ? SELECT : WOOD_DARK);
  return mesh;
}

/** Line segments along a piece, `offset` to one side and `lift` above the track. */
function offsetLine(points: TrackPoint[], offset: number, lift: number): number[] {
  const positions: number[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * offset;
    const ny = (dx / len) * offset;
    positions.push(a.x + nx, a.y + ny, a.z + lift, b.x + nx, b.y + ny, b.z + lift);
  }
  return positions;
}

export function grooveLines(points: TrackPoint[]): THREE.LineSegments {
  const positions = [-13, 13].flatMap((offset) => offsetLine(points, offset, 0.25));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: GROOVE }));
}

export function makeMarker(x: number, y: number, z: number, color: number): THREE.Mesh {
  const mesh = circle(6, 12, color);
  mesh.position.set(x, y, z + 0.5);
  return mesh;
}
