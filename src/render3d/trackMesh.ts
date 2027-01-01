import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { geometryOf } from '../catalog/geometry';
import {
  PEG_DIAMETER_MM,
  PEG_NECK_MM,
  SOCKET_DIAMETER_MM,
  SOCKET_NECK_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import type { ConnectorDef, PieceCategory, RouteDef } from '../catalog/types';
import { makePlacedPiece } from '../layout/piece';
import type { PlacedPiece } from '../layout/types';
import { layoutToThree, pieceToMesh } from './coords';
import {
  deckHeightMm,
  rampPitch,
  sampleElevatedRoute,
  sampleLocalRoute,
  type ElevatedSample,
} from '../geometry/elevatedRoute';
import { contactMaterial, paintMaterial, PEG, PIER, SOCKET } from './materials';
import { block, carve, ModelCache, turned } from './model';
import { contactRibbon, grooveInlay, sweepTrack } from './sweep';

const geometryCache = new ModelCache();

/** Gap between the end of the wood and the edge of a peg's round head. */
const NECK_MM = 6;
const PEG_CENTRE_MM = NECK_MM + PEG_DIAMETER_MM / 2;
/** Fittings sit this far from the end face. Their shape carries on from there. */
const PEG_ORIGIN_MM = 1;
const SOCKET_ORIGIN_MM = -0.5;
/** Joints show on top of the wood: a dark hole, with the peg a little above it. Half of
 * each lift is at the top, and it still clears the wood where a ramp tilts the hole. */
const SOCKET_LIFT_MM = 1.4;
const PEG_LIFT_MM = 2.2;

// Shared by every piece. Rebuilds run on each drag step, so nothing here is per piece.
const neckGeometry = carve(
  [
    block(
      [NECK_MM + 4, TRACK_HEIGHT_MM + PEG_LIFT_MM, PEG_NECK_MM],
      PEG,
      { x: NECK_MM / 2 - PEG_ORIGIN_MM },
      0.6,
    ),
  ],
  false,
);
const pegGeometry = carve(
  [turned(PEG_DIAMETER_MM / 2, TRACK_HEIGHT_MM + PEG_LIFT_MM, PEG, {}, 20)],
  false,
);
const socketGeometry = carve(
  [
    turned(
      SOCKET_DIAMETER_MM / 2,
      TRACK_HEIGHT_MM + SOCKET_LIFT_MM,
      SOCKET,
      { x: -PEG_CENTRE_MM },
      20,
    ),
    block(
      [NECK_MM + 1.6, TRACK_HEIGHT_MM + SOCKET_LIFT_MM, SOCKET_NECK_MM + 1.5],
      SOCKET,
      { x: -NECK_MM / 2 },
      0,
    ),
  ],
  false,
);

/** Shortest pier worth drawing, millimetres. */
const MIN_PIER_MM = 8;
/** Piers shorter than this are one solid block. */
const SOLID_PIER_MM = 18;
/** Legs stand this far to each side of the track's centre. */
const PIER_LEG_MM = 13;
const PIER_LEG_RADIUS_MM = 4.5;
/** No piece reaches farther than this from its origin. */
const NEARBY_MM = 320;

/** Pieces keep a frozen geometry snapshot, so one type can have several shapes. */
function cacheKey(piece: PlacedPiece): string {
  return `${piece.typeId}:${piece.flipped ? 'f' : 'n'}:${JSON.stringify(piece.geometry)}`;
}

function localPiece(piece: PlacedPiece): PlacedPiece {
  return makePlacedPiece(piece.typeId, {
    id: piece.id,
    x: 0,
    y: 0,
    z: 0,
    rotation: 0,
    pitch: 0,
    flipped: piece.flipped,
    geometry: piece.geometry,
    ...(piece.switchState ? { switchState: piece.switchState } : {}),
  });
}

function connectorLocalZ(piece: PlacedPiece, connector: ConnectorDef): number {
  const rise = geometryOf(piece).riseMm ?? 0;
  if (rise <= 0) return connector.z ?? 0;
  return piece.flipped ? rise - (connector.z ?? 0) : (connector.z ?? 0);
}

function addEnd(
  group: THREE.Group,
  piece: PlacedPiece,
  connector: ConnectorDef,
  material: THREE.Material,
): void {
  const heading = piece.flipped ? -connector.heading : connector.heading;
  const y = piece.flipped ? -connector.y : connector.y;
  const z = connectorLocalZ(piece, connector) + TRACK_HEIGHT_MM / 2;
  const add = (geometry: THREE.BufferGeometry, out: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    const at = layoutToThree(
      connector.x + Math.cos(heading) * out,
      y + Math.sin(heading) * out,
      z,
    );
    mesh.position.set(at.x, at.y, at.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = heading;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  if (connector.gender === 'male') {
    add(neckGeometry, PEG_ORIGIN_MM).castShadow = true;
    add(pegGeometry, PEG_CENTRE_MM).castShadow = true;
    return;
  }
  // The hole follows the slope of a ramp. Pegs stay level, as in a flat mate.
  add(socketGeometry, SOCKET_ORIGIN_MM).rotation.z =
    rampPitch(piece) * Math.cos(connector.heading);
}

/** Routes with their own wood. Plain pieces have one; junctions show each. */
function drawnRoutes(piece: PlacedPiece): RouteDef[] {
  const { category, routes } = geometryOf(piece);
  const many =
    category === 'switch' || category === 'crossing' || category === 'turntable';
  return many ? routes : routes.slice(0, 1);
}

function localSamples(piece: PlacedPiece): ElevatedSample[][] {
  const local = localPiece(piece);
  return drawnRoutes(local)
    .map((route) => sampleLocalRoute(local, route.segments, 7, route))
    .filter((samples) => samples.length >= 2);
}

function buildLocalGeometry(piece: PlacedPiece): THREE.BufferGeometry {
  const routes = localSamples(piece);
  const parts = routes.map((samples) => {
    const swept = sweepTrack(samples);
    // Separate triangles keep the edges of the wood crisp.
    const crisp = swept.toNonIndexed();
    swept.dispose();
    crisp.computeVertexNormals();
    return crisp;
  });
  if (routes.length > 1) parts.push(...routes.map(grooveInlay));
  return joined(parts);
}

function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geometry = parts.length > 0 ? mergeGeometries(parts) : new THREE.BufferGeometry();
  for (const part of parts) part.dispose();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function sharedTrackGeometry(piece: PlacedPiece): THREE.BufferGeometry {
  return geometryCache.get(cacheKey(piece), () => buildLocalGeometry(piece));
}

export function trackBodyMaterial(): THREE.MeshStandardMaterial {
  return paintMaterial;
}

/** Soft shade on the table along a piece that lies flat on it, or null. */
export function createContact(piece: PlacedPiece): THREE.Mesh | null {
  if (Math.abs(piece.z) > 1 || piece.pitch !== 0) return null;
  if (deckHeightMm(piece) > 1) return null;
  const geometry = geometryCache.get(`contact:${cacheKey(piece)}`, () =>
    joined(localSamples(piece).map(contactRibbon)),
  );
  return new THREE.Mesh(geometry, contactMaterial);
}

export function createTrackMesh(
  piece: PlacedPiece,
  material: THREE.Material,
): THREE.Group {
  const group = new THREE.Group();
  group.name = piece.id;
  group.userData.pieceId = piece.id;
  const body = new THREE.Mesh(sharedTrackGeometry(piece), material);
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  const local = localPiece(piece);
  for (const connector of geometryOf(local).connectors) {
    addEnd(group, local, connector, material);
  }

  for (const child of group.children) child.userData.pieceId = piece.id;
  return group;
}

/** Put a piece's local mesh at its place in the layout. Flip is in the mesh itself. */
export function applyPieceTransform(group: THREE.Group, piece: PlacedPiece): void {
  const pose = pieceToMesh(piece);
  group.position.set(pose.position.x, pose.position.y, pose.position.z);
  group.rotation.order = 'YXZ';
  group.rotation.y = pose.yaw;
  group.rotation.z = pose.pitch;
}

/** Trestle with its foot at the origin and the track's direction along X. */
function pierGeometry(height: number): THREE.BufferGeometry {
  return geometryCache.get(`pier:${height}`, () => {
    const width = PIER_LEG_MM * 2 + PIER_LEG_RADIUS_MM * 2 + 3;
    if (height < SOLID_PIER_MM) {
      return carve([block([15, height, width], PIER, { y: height / 2 })]);
    }
    const parts = [
      block([18, 5, width + 4], PIER, { y: 2.5 }),
      block([16, 5, width], PIER, { y: height - 2.5 }),
      ...[-1, 1].map((side) =>
        turned(PIER_LEG_RADIUS_MM, height - 6, PIER, {
          y: height / 2,
          z: side * PIER_LEG_MM,
        }),
      ),
    ];
    if (height > 36) {
      const climb = height - 16;
      parts.push(
        block([4, 5, Math.hypot(climb, PIER_LEG_MM * 2)], PIER, {
          y: height / 2,
          rx: Math.atan2(climb, PIER_LEG_MM * 2),
        }),
      );
    }
    return carve(parts);
  });
}

/** Where piers stand along a piece, as a share of its length. */
function pierPlaces(category: PieceCategory, lengthMm: number): number[] {
  if (category === 'ramp') return [0.42, 0.74];
  if (category === 'bridge') {
    const end = 14 / lengthMm;
    return lengthMm > 300 ? [end, 1 / 3, 2 / 3, 1 - end] : [end, 1 - end];
  }
  const spread = Math.min(lengthMm * 0.6, 120) / lengthMm / 2;
  return [0.5 - spread, 0.5 + spread];
}

/**
 * Wooden piers from the table up to the underside of an elevated piece. Each follows
 * the deck height where it stands, so those of a ramp get shorter toward its low end.
 * One is left out where it would stand on lower track in `others`.
 */
export function createSupports(
  piece: PlacedPiece,
  others: PlacedPiece[] = [],
  material: THREE.Material = paintMaterial,
): THREE.Group | null {
  const geometry = geometryOf(piece);
  const route = geometry.routes[0];
  if (!route) return null;
  // A riser stands on its own block, so only the space under that needs piers.
  const ownLift = geometry.category === 'riser' ? (geometry.connectors[0]?.z ?? 0) : 0;
  if (deckHeightMm(piece) - ownLift < MIN_PIER_MM) return null;
  const samples = sampleElevatedRoute(piece, route.segments, 8, route);
  const length = samples[samples.length - 1]!.distanceMm;
  const group = new THREE.Group();
  group.userData.pieceId = piece.id;
  group.userData.supports = true;
  for (const place of pierPlaces(geometry.category, length)) {
    const at = samples[Math.round(place * (samples.length - 1))]!;
    const height = Math.round((at.z - ownLift) * 10) / 10;
    if (height < MIN_PIER_MM || blockedByLowerTrack(at, height, others, piece.id)) {
      continue;
    }
    const pier = new THREE.Mesh(pierGeometry(height), material);
    const foot = layoutToThree(at.x, at.y, 0);
    pier.position.set(foot.x, foot.y, foot.z);
    pier.rotation.y = at.heading;
    pier.castShadow = true;
    pier.receiveShadow = true;
    pier.userData.pieceId = piece.id;
    group.add(pier);
  }
  return group.children.length > 0 ? group : null;
}

/** Piers must also clear the trains on the lower track, not only its wood. */
function blockedByLowerTrack(
  at: ElevatedSample,
  height: number,
  others: PlacedPiece[],
  ownId: string,
): boolean {
  const clear = TRACK_WIDTH_MM / 2 + 10;
  const legs = [-PIER_LEG_MM, 0, PIER_LEG_MM].map((side) => ({
    x: at.x - Math.sin(at.heading) * side,
    y: at.y + Math.cos(at.heading) * side,
  }));
  return others.some(
    (other) =>
      other.id !== ownId &&
      other.z + TRACK_HEIGHT_MM < height &&
      Math.hypot(other.x - at.x, other.y - at.y) < NEARBY_MM &&
      geometryOf(other).routes.some((route) =>
        sampleElevatedRoute(other, route.segments, 8, route).some(
          (sample) =>
            sample.z + TRACK_HEIGHT_MM < height &&
            legs.some((leg) => Math.hypot(sample.x - leg.x, sample.y - leg.y) < clear),
        ),
      ),
  );
}

/** Free the geometry that all track meshes share. */
export function disposeTrackResources(): void {
  geometryCache.dispose();
  for (const item of [pegGeometry, neckGeometry, socketGeometry]) item.dispose();
}
