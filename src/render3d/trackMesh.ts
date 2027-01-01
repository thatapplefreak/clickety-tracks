import * as THREE from 'three';
import { geometryOf } from '../catalog/geometry';
import {
  PEG_DIAMETER_MM,
  PEG_LENGTH_MM,
  PEG_NECK_MM,
  SOCKET_DEPTH_MM,
  SOCKET_DIAMETER_MM,
  TRACK_HEIGHT_MM,
} from '../catalog/dimensions';
import type { ConnectorDef } from '../catalog/types';
import { makePlacedPiece } from '../layout/piece';
import type { PlacedPiece } from '../layout/types';
import { layoutToThree } from './coords';
import { deckHeightMm, localRiseAt, sampleLocalRoute } from './elevation';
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

function cacheKey(piece: PlacedPiece): string {
  return `${piece.typeId}:${piece.flipped ? 'f' : 'n'}`;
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
    const neck = new THREE.Mesh(neckGeometry, woodMaterial(PEG));
    neck.rotation.z = Math.PI / 2;
    neck.rotation.y = heading;
    const neckPos = layoutToThree(
      connector.x + hx * 3.5,
      y + hy * 3.5,
      z + TRACK_HEIGHT_MM / 2,
    );
    neck.position.set(neckPos.x, neckPos.y, neckPos.z);
    neck.castShadow = true;
    const peg = new THREE.Mesh(pegGeometry, woodMaterial(PEG));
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

  const socket = new THREE.Mesh(
    socketGeometry,
    new THREE.MeshStandardMaterial({ color: SOCKET, roughness: 0.9 }),
  );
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
    const bumper = new THREE.Mesh(bumperGeometry, woodMaterial(0x6b3f2a));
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

export function createSupports(piece: PlacedPiece): THREE.Group | null {
  const height = deckHeightMm(piece);
  const category = geometryOf(piece).category;
  if (category === 'ramp' && piece.z < 8) return null;
  if (height < 8 && category !== 'bridge' && category !== 'riser') return null;
  const group = new THREE.Group();
  group.userData.pieceId = piece.id;
  const postH = Math.max(height, category === 'bridge' ? 10 : height);
  const count = category === 'bridge' ? 3 : 2;
  const length = Math.max(40, geometryOf(piece).routes[0] ? 80 : 40);
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    const along = (t - 0.5) * Math.min(length, 120);
    const post = new THREE.Mesh(
      new THREE.BoxGeometry(14, postH, 14),
      woodMaterial(0xb08958),
    );
    const localX = along;
    const wx = piece.x + Math.cos(piece.rotation) * localX;
    const wy = piece.y + Math.sin(piece.rotation) * localX;
    post.position.set(wx, postH / 2, -wy);
    post.castShadow = true;
    post.receiveShadow = true;
    post.userData.pieceId = piece.id;
    group.add(post);
  }
  return group;
}

export function disposeTrackCache(): void {
  for (const geometry of geometryCache.values()) geometry.dispose();
  geometryCache.clear();
}
