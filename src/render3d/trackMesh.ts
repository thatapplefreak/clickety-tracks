import * as THREE from 'three';
import { geometryOf } from '../catalog/geometry';
import {
  PEG_DIAMETER_MM,
  PEG_LENGTH_MM,
  PEG_NECK_MM,
  SOCKET_DEPTH_MM,
  SOCKET_DIAMETER_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import type { ConnectorDef } from '../catalog/types';
import { makePlacedPiece } from '../layout/piece';
import type { PlacedPiece } from '../layout/types';
import { layoutToThree, pieceToMesh } from './coords';
import { localRiseAt, sampleElevatedRoute, sampleLocalRoute } from './elevation';
import { PEG, SOCKET, woodMaterial } from './materials';
import { sweepTrack } from './sweep';

const geometryCache = new Map<string, THREE.BufferGeometry>();
const pegGeometry = new THREE.CylinderGeometry(
  PEG_DIAMETER_MM / 2,
  PEG_DIAMETER_MM / 2,
  PEG_LENGTH_MM,
  14,
);
const neckGeometry = new THREE.CylinderGeometry(PEG_NECK_MM / 2, PEG_NECK_MM / 2, 7, 12);
const socketGeometry = new THREE.CylinderGeometry(
  SOCKET_DIAMETER_MM / 2 - 0.6,
  SOCKET_DIAMETER_MM / 2 - 0.6,
  SOCKET_DEPTH_MM,
  16,
);
const bumperGeometry = new THREE.BoxGeometry(8, 18, 36);

// Shared by every piece. Rebuilds run on each drag step, so nothing here is per piece.
const pegMaterial = woodMaterial(PEG);
const socketMaterial = new THREE.MeshStandardMaterial({ color: SOCKET, roughness: 0.9 });
const bumperMaterial = woodMaterial(0x6b3f2a);
const supportMaterial = woodMaterial(0xb08958);

const POST_MM = 14;
/** Shortest post worth drawing, millimetres. */
const MIN_POST_MM = 8;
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
  wood: THREE.Material,
): void {
  const heading = piece.flipped ? -connector.heading : connector.heading;
  const y = piece.flipped ? -connector.y : connector.y;
  const z = connectorLocalZ(piece, connector);
  const hx = Math.cos(heading);
  const hy = Math.sin(heading);

  if (connector.gender === 'male') {
    const neck = new THREE.Mesh(neckGeometry, pegMaterial);
    neck.rotation.z = Math.PI / 2;
    neck.rotation.y = heading;
    const neckPos = layoutToThree(
      connector.x + hx * 3.5,
      y + hy * 3.5,
      z + TRACK_HEIGHT_MM / 2,
    );
    neck.position.set(neckPos.x, neckPos.y, neckPos.z);
    neck.castShadow = true;
    const peg = new THREE.Mesh(pegGeometry, pegMaterial);
    peg.rotation.z = Math.PI / 2;
    peg.rotation.y = heading;
    const pegPos = layoutToThree(
      connector.x + hx * (7 + PEG_LENGTH_MM / 2),
      y + hy * (7 + PEG_LENGTH_MM / 2),
      z + TRACK_HEIGHT_MM / 2,
    );
    peg.position.set(pegPos.x, pegPos.y, pegPos.z);
    peg.castShadow = true;
    group.add(neck, peg);
    return;
  }

  const socket = new THREE.Mesh(socketGeometry, socketMaterial);
  socket.rotation.z = Math.PI / 2;
  socket.rotation.y = heading;
  const inset = layoutToThree(
    connector.x - hx * (SOCKET_DEPTH_MM / 2 - 0.4),
    y - hy * (SOCKET_DEPTH_MM / 2 - 0.4),
    z + TRACK_HEIGHT_MM / 2,
  );
  socket.position.set(inset.x, inset.y, inset.z);
  group.add(socket);
  void wood;
}

function buildLocalGeometry(piece: PlacedPiece): THREE.BufferGeometry {
  const local = localPiece(piece);
  const type = geometryOf(local);
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  let vertexOffset = 0;

  const routes =
    type.category === 'switch' ||
    type.category === 'crossing' ||
    type.category === 'turntable'
      ? type.routes
      : type.routes.slice(0, 1);

  for (const route of routes) {
    const samples = sampleLocalRoute(local, route.segments, 7, route);
    if (samples.length < 2) continue;
    const swept = sweepTrack(samples);
    const pos = swept.getAttribute('position');
    const col = swept.getAttribute('color');
    const index = swept.getIndex();
    for (let i = 0; i < pos.count; i += 1) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      colors.push(col.getX(i), col.getY(i), col.getZ(i));
    }
    if (index) {
      for (let i = 0; i < index.count; i += 1) {
        indices.push(index.getX(i) + vertexOffset);
      }
    }
    vertexOffset += pos.count;
    swept.dispose();
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function sharedTrackGeometry(piece: PlacedPiece): THREE.BufferGeometry {
  const key = cacheKey(piece);
  const cached = geometryCache.get(key);
  if (cached) return cached;
  const geometry = buildLocalGeometry(piece);
  geometryCache.set(key, geometry);
  return geometry;
}

export function trackBodyMaterial(): THREE.MeshStandardMaterial {
  const material = woodMaterial();
  material.vertexColors = true;
  return material;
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
  body.userData.pieceId = piece.id;
  group.add(body);

  const local = localPiece(piece);
  for (const connector of geometryOf(local).connectors) {
    addEnd(group, local, connector, material);
  }

  if (geometryOf(piece).category === 'buffer') {
    const bumper = new THREE.Mesh(bumperGeometry, bumperMaterial);
    const rise = localRiseAt(local, 1);
    const pos = layoutToThree(24, 0, rise + 10);
    bumper.position.set(pos.x, pos.y, pos.z);
    bumper.castShadow = true;
    bumper.userData.pieceId = piece.id;
    group.add(bumper);
  }

  for (const child of group.children) {
    child.userData.pieceId = piece.id;
  }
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

/**
 * Posts from the table up to the underside of an elevated piece. Each post follows
 * the deck height where it stands, so a ramp's posts get shorter toward its low end.
 * A post is left out where it would stand on lower track in `others`.
 */
export function createSupports(
  piece: PlacedPiece,
  others: PlacedPiece[] = [],
): THREE.Group | null {
  const geometry = geometryOf(piece);
  const route = geometry.routes[0];
  if (!route) return null;
  if (geometry.category === 'ramp' && piece.z < MIN_POST_MM) return null;
  const samples = sampleElevatedRoute(piece, route.segments, 8, route);
  const length = samples[samples.length - 1]!.distanceMm;
  const count = geometry.category === 'bridge' ? 3 : 2;
  const spread = Math.min(length * 0.6, 120);
  const group = new THREE.Group();
  group.userData.pieceId = piece.id;
  group.userData.supports = true;
  for (let i = 0; i < count; i += 1) {
    const along = length / 2 + (i / (count - 1) - 0.5) * spread;
    const at = samples[Math.round((along / length) * (samples.length - 1))]!;
    if (at.z < MIN_POST_MM || blockedByLowerTrack(at, others, piece.id)) continue;
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(POST_MM, at.z, POST_MM),
      supportMaterial,
    );
    const foot = layoutToThree(at.x, at.y, at.z / 2);
    post.position.set(foot.x, foot.y, foot.z);
    post.castShadow = true;
    post.receiveShadow = true;
    post.userData.pieceId = piece.id;
    group.add(post);
  }
  return group.children.length > 0 ? group : null;
}

/** Posts must also clear the trains on the lower track, not only its wood. */
function blockedByLowerTrack(
  at: { x: number; y: number; z: number },
  others: PlacedPiece[],
  ownId: string,
): boolean {
  const clear = TRACK_WIDTH_MM / 2 + POST_MM / Math.SQRT2;
  return others.some(
    (other) =>
      other.id !== ownId &&
      Math.hypot(other.x - at.x, other.y - at.y) < NEARBY_MM &&
      geometryOf(other).routes.some((route) =>
        sampleElevatedRoute(other, route.segments, 8, route).some(
          (sample) =>
            sample.z + TRACK_HEIGHT_MM < at.z &&
            Math.hypot(sample.x - at.x, sample.y - at.y) < clear,
        ),
      ),
  );
}

/** Free the post geometries under `root`. Everything else in the track group is shared. */
export function disposeSupports(root: THREE.Object3D): void {
  for (const child of root.children) {
    if (!child.userData.supports) continue;
    for (const post of child.children) {
      if (post instanceof THREE.Mesh) (post.geometry as THREE.BufferGeometry).dispose();
    }
  }
}

/** Free the geometry and materials that all track meshes share. */
export function disposeTrackResources(): void {
  for (const geometry of geometryCache.values()) geometry.dispose();
  geometryCache.clear();
  for (const resource of [
    pegGeometry,
    neckGeometry,
    socketGeometry,
    bumperGeometry,
    pegMaterial,
    socketMaterial,
    bumperMaterial,
    supportMaterial,
  ]) {
    resource.dispose();
  }
}
