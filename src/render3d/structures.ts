import * as THREE from 'three';
import { TRACK_HEIGHT_MM } from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import { routeLength } from '../geometry/paths';
import { worldConnectors } from '../geometry/pose';
import type { PlacedPiece } from '../layout/types';
import { paintMaterial } from './materials';
import { ball, block, board, carve, ModelCache, turned, type Part } from './model';
import { engineShedParts, PAINT, pineParts, treeParts } from './scenery';

/**
 * Toy structures that belong to a track piece: tunnels, bridge sides, riser blocks,
 * platforms, and sheds. Models are in the piece's local frame, like its track mesh.
 */

/** Ends of two tunnel pieces this close share one bore, so neither gets a portal. */
const SAME_BORE_MM = 12;
/** Half width and straight height of the tunnel bore. An engine is 32 by 50 mm. */
const BORE_HALF_MM = 25;
const BORE_STRAIGHT_MM = 36;
const HILL_HALF_MM = 45;
const HILL_TOP_MM = 78;
/** Centre of a bridge side, from the middle of the track. */
const SIDE_MM = 24.5;
const QUARTER = Math.PI / 2;

type End = 'a' | 'b';

const models = new ModelCache();

/** Ends of a tunnel piece where trains come out into the open. */
export function openTunnelEnds(piece: PlacedPiece, pieces: PlacedPiece[]): End[] {
  const others = pieces.filter(
    (other) => other.id !== piece.id && geometryOf(other).category === 'tunnel',
  );
  const joints = others.flatMap((other) => worldConnectors(other, geometryOf(other)));
  return worldConnectors(piece, geometryOf(piece))
    .filter(
      (end) =>
        !joints.some(
          (joint) =>
            Math.hypot(
              joint.position.x - end.position.x,
              joint.position.y - end.position.y,
              joint.z - end.z,
            ) < SAME_BORE_MM,
        ),
    )
    .map((end) => end.connectorId as End);
}

/** Hill or wall cross-section with the bore cut out of its foot. */
function borePath(shape: THREE.Shape, half: number): THREE.Shape {
  shape.lineTo(half, 0);
  shape.lineTo(half, BORE_STRAIGHT_MM);
  shape.absarc(0, BORE_STRAIGHT_MM, half, 0, Math.PI, false);
  shape.lineTo(-half, 0);
  shape.closePath();
  return shape;
}

function tunnelParts(length: number, open: End[]): Part[] {
  const hill = new THREE.Shape();
  hill.moveTo(-HILL_HALF_MM, 0);
  hill.bezierCurveTo(-HILL_HALF_MM, 46, -32, HILL_TOP_MM, 0, HILL_TOP_MM);
  hill.bezierCurveTo(32, HILL_TOP_MM, HILL_HALF_MM, 46, HILL_HALF_MM, 0);
  borePath(hill, BORE_HALF_MM + 1.5);

  const lining = new THREE.Shape();
  lining.moveTo(-BORE_HALF_MM - 2, 0);
  lining.lineTo(-BORE_HALF_MM - 2, BORE_STRAIGHT_MM);
  lining.absarc(0, BORE_STRAIGHT_MM, BORE_HALF_MM + 2, Math.PI, 0, true);
  lining.lineTo(BORE_HALF_MM + 2, 0);
  borePath(lining, BORE_HALF_MM);

  const parts: Part[] = [
    board(hill, length, PAINT.grass, { ry: QUARTER }, 0),
    board(lining, length - 1, PAINT.woodDark, { ry: QUARTER }, 0),
  ];
  for (const end of open) {
    parts.push(...portalParts((end === 'a' ? -1 : 1) * (length / 2 - 3)));
  }
  // Short hills stay bare, so a portal and its tunnel do not look crowded.
  if (length > 150) {
    parts.push(
      ...pineParts(0.46, -length * 0.26, HILL_TOP_MM - 5, -6),
      ...treeParts(0.5, length * 0.05, HILL_TOP_MM - 5, 4),
      ...pineParts(0.38, length * 0.27, HILL_TOP_MM - 6, 8),
      ball(7, PAINT.leafLight, { x: -length * 0.1, y: 62, z: 30 }, 0.8),
      ball(6, PAINT.leaf, { x: length * 0.18, y: 60, z: -31 }, 0.8),
    );
  } else {
    parts.push(
      ball(7, PAINT.leafLight, { x: 6, y: 64, z: 28 }, 0.8),
      ball(6, PAINT.leaf, { x: -10, y: 66, z: -26 }, 0.8),
    );
  }
  return parts;
}

/** Stone face with a ring of blocks around the mouth of the tunnel. */
function portalParts(x: number): Part[] {
  const half = HILL_HALF_MM + 4;
  const wall = new THREE.Shape();
  wall.moveTo(-half, 0);
  wall.lineTo(-half, 50);
  wall.bezierCurveTo(-half + 4, 70, -26, HILL_TOP_MM + 4, 0, HILL_TOP_MM + 4);
  wall.bezierCurveTo(26, HILL_TOP_MM + 4, half - 4, 70, half, 50);
  wall.lineTo(half, 0);
  borePath(wall, BORE_HALF_MM);
  const parts = [board(wall, 8, PAINT.stone, { ry: QUARTER, x }, 1)];
  const stones = 7;
  const reach = BORE_HALF_MM + 5;
  for (let i = 0; i < stones; i += 1) {
    const turn = (Math.PI * (i + 0.5)) / stones;
    const key = i === (stones - 1) / 2;
    parts.push(
      block([11, key ? 14 : 10, 12.4], PAINT.stoneLight, {
        x,
        rx: QUARTER - turn,
        y: BORE_STRAIGHT_MM + Math.sin(turn) * reach,
        z: Math.cos(turn) * reach,
      }),
    );
  }
  for (const side of [-1, 1]) {
    for (const y of [6, 18, 30]) {
      parts.push(block([11, 11, 10], PAINT.stoneLight, { x, y, z: side * reach }));
    }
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

/** Arched block under a raised straight. The arch clears track and an engine. */
function riserParts(length: number, deck: number): Part[] {
  const half = length / 2 - 2;
  const arch = Math.min(28, half - 12);
  const face = new THREE.Shape();
  face.moveTo(-half, 0);
  face.lineTo(-half, deck - 5);
  face.lineTo(half, deck - 5);
  face.lineTo(half, 0);
  face.lineTo(arch, 0);
  face.lineTo(arch, deck - 12 - arch);
  face.absarc(0, deck - 12 - arch, arch, 0, Math.PI, false);
  face.lineTo(-arch, 0);
  face.closePath();
  return [
    board(face, 34, PAINT.wood),
    block([length - 2, 6, 40], PAINT.red, { y: deck - 3 }),
  ];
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

/** Two posts and a red beam across the end of the line. */
function bufferParts(x: number): Part[] {
  return [
    block([7, 20, 7], PAINT.wood, { x, y: 20, z: -11 }),
    block([7, 20, 7], PAINT.wood, { x, y: 20, z: 11 }),
    block([6, 9, 38], PAINT.red, { x: x - 2, y: 25 }),
    block([6.6, 9.4, 6], PAINT.white, { x: x - 2, y: 25 }),
  ];
}

function buildParts(piece: PlacedPiece, open: End[]): Part[] | null {
  const geometry = geometryOf(piece);
  const route = geometry.routes[0];
  if (!route) return null;
  const length = routeLength(route.segments);
  switch (geometry.category) {
    case 'tunnel':
      return tunnelParts(length, open);
    case 'bridge':
      return geometry.typeId.includes('suspension')
        ? suspensionBridgeParts(length, geometry.typeId.includes('double'))
        : archBridgeParts(length, geometry.typeId.includes('tied'));
    case 'riser': {
      const deck = geometry.connectors[0]?.z ?? 0;
      return deck > 20 ? riserParts(length, deck) : null;
    }
    case 'station':
      return platformParts(length, piece.flipped ? 1 : -1);
    case 'turntable':
      return [turned(length / 2 - 1, 8, PAINT.pineLight, { y: 4 }, 40)];
    case 'buffer': {
      const last = route.segments[route.segments.length - 1]!;
      if (last.kind !== 'line') return null;
      if (length <= 100) return bufferParts(last.x2 + 2);
      // Long enough for an engine, so this is the track of a shed.
      return [...engineShedParts(length - 26, 17), ...bufferParts(last.x2 - 9)];
    }
    default:
      return null;
  }
}

/** Toy structure on or around a piece, or null for plain track. */
export function createStructure(
  piece: PlacedPiece,
  pieces: PlacedPiece[] = [],
  material: THREE.Material = paintMaterial,
): THREE.Mesh | null {
  const { category } = geometryOf(piece);
  if (!STRUCTURED.has(category)) return null;
  const open = category === 'tunnel' ? openTunnelEnds(piece, pieces) : [];
  const key = `${piece.flipped ? 'f' : 'n'}:${open.join()}:${JSON.stringify(piece.geometry)}`;
  const geometry = models.get(key, () => {
    const parts = buildParts(piece, open);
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
  return Math.max(top, TRACK_HEIGHT_MM);
}

/** Free the structure models that all views share. */
export function disposeStructures(): void {
  models.dispose();
}
