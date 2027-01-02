// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import {
  mergeGeometries,
  toCreasedNormals,
} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { geometryOf, hasSeparateTracks, underpassOf } from '../catalog/geometry';
import { flippedOutline, solidBodyOutline } from '../catalog/tswitchBody';
import {
  PEG_DIAMETER_MM,
  PEG_NECK_MM,
  RISER_HEIGHT_MM,
  SOCKET_DIAMETER_MM,
  SOCKET_NECK_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import type { ConnectorDef, PieceCategory, RouteDef } from '../catalog/types';
import { routeLength } from '../geometry/paths';
import { connectorLift } from '../geometry/pose';
import { pieceHeightMm } from '../layout/elevation';
import { deckBetween, liftSpan } from '../layout/lifting';
import { makePlacedPiece } from '../layout/piece';
import { isSawmill, TRAY } from '../layout/sawmill';
import type { PlacedPiece } from '../layout/types';
import { layoutToThree, pieceToMesh } from './coords';
import {
  deckHeightMm,
  localHeightAt,
  pieceLengthMm,
  sampleElevatedRoute,
  sampleLocalRoute,
  type ElevatedSample,
} from '../geometry/elevatedRoute';
import { contactMaterial, paintMaterial, PIER } from './materials';
import { block, carve, ModelCache, turned, type Part } from './model';
import { solidBodyGeometry } from './solidBody';
import {
  contactRibbon,
  grooveInlay,
  sweepTrack,
  WOOD_FINISH,
  type TrackFinish,
} from './sweep';

const geometryCache = new ModelCache();

/** Gap between the end of the wood and the edge of a peg's round head. */
const NECK_MM = 6;
const PEG_CENTRE_MM = NECK_MM + PEG_DIAMETER_MM / 2;
/** Fittings sit this far from the end face. Their shape carries on from there. */
const PEG_ORIGIN_MM = 1;
const SOCKET_ORIGIN_MM = -0.5;
/** How far a hole reaches into the wood. */
const SOCKET_REACH_MM = PEG_CENTRE_MM + SOCKET_DIAMETER_MM / 2;
/** Joints show on top of the wood: a dark hole, with the peg a little above it. Each lift
 * still clears the wood where a ramp starts to climb. */
const SOCKET_LIFT_MM = 0.7;
const PEG_LIFT_MM = 1.1;
/** Fittings end just above the underside of the wood, so none reach into the table. */
const FITTING_FOOT_MM = 0.05;

/** Height of a fitting, and its middle measured from the middle of the wood. */
function fitting(liftMm: number): { tall: number; y: number } {
  return {
    tall: TRACK_HEIGHT_MM + liftMm - FITTING_FOOT_MM,
    y: (liftMm + FITTING_FOOT_MM) / 2,
  };
}
const PEG_FIT = fitting(PEG_LIFT_MM);
const SOCKET_FIT = fitting(SOCKET_LIFT_MM);

// Shared by every piece. Rebuilds run on each drag step, so nothing here is per piece.
const neckGeometry = (color: number) =>
  geometryCache.get(`neck:${color}`, () =>
    carve(
      [
        block(
          [NECK_MM + 4, PEG_FIT.tall, PEG_NECK_MM],
          color,
          { x: NECK_MM / 2 - PEG_ORIGIN_MM, y: PEG_FIT.y },
          0.6,
        ),
      ],
      false,
    ),
  );
const pegGeometry = (color: number) =>
  geometryCache.get(`peg:${color}`, () =>
    carve(
      [turned(PEG_DIAMETER_MM / 2, PEG_FIT.tall, color, { y: PEG_FIT.y }, 20)],
      false,
    ),
  );
const socketGeometry = (color: number) =>
  geometryCache.get(`socket:${color}`, () =>
    carve(
      [
        turned(
          SOCKET_DIAMETER_MM / 2,
          SOCKET_FIT.tall,
          color,
          { x: -PEG_CENTRE_MM, y: SOCKET_FIT.y },
          20,
        ),
        block(
          [NECK_MM + 1.6, SOCKET_FIT.tall, SOCKET_NECK_MM + 1.5],
          color,
          { x: -NECK_MM / 2, y: SOCKET_FIT.y },
          0,
        ),
      ],
      false,
    ),
  );

/** Shortest pier worth drawing, millimetres. */
const MIN_PIER_MM = 8;
/** Size of a wooden riser block along and across the track. Tall piers are a stack. */
const PIER_LENGTH_MM = 24;
const PIER_WIDTH_MM = 40;
/** Places across a pier to check for track below it. */
const PIER_REACH_MM = 13;
/** Edges turning more than this stay crisp. A ramp bends less between its samples. */
const CREASE_RAD = 0.5;

const PLASTIC_FINISH: TrackFinish = {
  body: 0x83898f,
  groove: 0x5b6066,
  peg: 0x6a6f74,
  socket: 0x3c4044,
};

function finishOf(piece: PlacedPiece): TrackFinish {
  return piece.typeId === 'bridge_grey' ? PLASTIC_FINISH : WOOD_FINISH;
}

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

/** Deck height this far in from an end of a straight piece. Other pieces are level. */
function heightInside(piece: PlacedPiece, connector: ConnectorDef, inMm: number): number {
  const route = geometryOf(piece).routes.find(
    (item) => item.from === connector.id || item.to === connector.id,
  );
  if (!route) return connectorLift(piece, connector);
  const share = inMm / routeLength(route.segments);
  return localHeightAt(piece, route.from === connector.id ? share : 1 - share, route);
}

/** Climb of the track as it leaves through an end, as a slope. */
function climbOut(piece: PlacedPiece, connector: ConnectorDef): number {
  return connectorLift(piece, connector) - heightInside(piece, connector, 1);
}

function addEnd(
  group: THREE.Group,
  piece: PlacedPiece,
  connector: ConnectorDef,
  material: THREE.Material,
): void {
  const heading = piece.flipped ? -connector.heading : connector.heading;
  const y = piece.flipped ? -connector.y : connector.y;
  const z = connectorLift(piece, connector) + TRACK_HEIGHT_MM / 2;
  // Only a hill ramp is still climbing at its end. Its peg follows the slope.
  const slope = geometryOf(piece).steepJoint ? climbOut(piece, connector) : 0;
  const add = (geometry: THREE.BufferGeometry, out: number): THREE.Mesh => {
    const mesh = new THREE.Mesh(geometry, material);
    const at = layoutToThree(
      connector.x + Math.cos(heading) * out,
      y + Math.sin(heading) * out,
      z + slope * out,
    );
    mesh.position.set(at.x, at.y, at.z);
    mesh.rotation.order = 'YXZ';
    mesh.rotation.y = heading;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  if (connector.gender === 'male') {
    const { peg } = finishOf(piece);
    for (const [shape, out] of [
      [neckGeometry(peg), PEG_ORIGIN_MM],
      [pegGeometry(peg), PEG_CENTRE_MM],
    ] as const) {
      const mesh = add(shape, out);
      mesh.castShadow = true;
      mesh.rotation.z = Math.atan(slope);
    }
    return;
  }
  // The hole leans with the wood above it, which starts to climb at once on a ramp.
  const climb =
    heightInside(piece, connector, SOCKET_REACH_MM) - (z - TRACK_HEIGHT_MM / 2);
  add(socketGeometry(finishOf(piece).socket), SOCKET_ORIGIN_MM).rotation.z = -Math.atan2(
    climb,
    SOCKET_REACH_MM,
  );
}

/** Every route has its own wood, at the height of its own ends. */
function localSamples(piece: PlacedPiece): ElevatedSample[][] {
  const local = localPiece(piece);
  const { routes } = geometryOf(local);
  const sawmill = isSawmill(local);
  const span = liftSpan(local);
  if (span && !sawmill) {
    // The deck over the opening moves, so `liftSpan.ts` draws it.
    const half = pieceLengthMm(local) / 2;
    return [
      deckBetween(local, -half, span.fromMm),
      deckBetween(local, span.toMm, half),
      ...sampled(local, routes.slice(1)),
    ];
  }
  const gap = sawmill ? TRAY : null;
  // The deck over the tray moves, so `sawmillMoves.ts` draws it.
  const half = pieceLengthMm(local) / 2;
  const split = gap
    ? [deckBetween(local, -half, gap.fromMm), deckBetween(local, gap.toMm, half)]
    : [];
  // The sawmill's first route is the one with the tray.
  const whole = sawmill ? routes.slice(1) : routes;
  return [...split, ...sampled(local, whole)];
}

function sampled(local: PlacedPiece, routes: RouteDef[]): ElevatedSample[][] {
  return routes
    .map((route) => sampleLocalRoute(local, route.segments, 7, route))
    .filter((samples) => samples.length >= 2);
}

/** The T-switch is one block of wood, with the grooves of its three routes inlaid. */
function solidLocalGeometry(
  piece: PlacedPiece,
  routes: ElevatedSample[][],
): THREE.BufferGeometry | null {
  const outline = solidBodyOutline(geometryOf(piece));
  const base = routes[0]?.[0]?.z;
  if (!outline || base === undefined || liftSpan(piece) || isSawmill(piece)) return null;
  const flat = solidBodyGeometry(
    flippedOutline(outline, piece.flipped),
    finishOf(piece).body,
    base,
  );
  // Smooth round the curves, but crisp at the corners and the top edge.
  const body = toCreasedNormals(flat, CREASE_RAD);
  flat.dispose();
  return joined([body, ...routes.map(grooveInlay)]);
}

function buildLocalGeometry(piece: PlacedPiece): THREE.BufferGeometry {
  const routes = localSamples(piece);
  const solid = solidLocalGeometry(piece, routes);
  if (solid) return solid;
  const parts = routes.map((samples) => {
    const swept = sweepTrack(samples, finishOf(piece));
    // Smooth along the track, but crisp at the edges of the wood.
    const crisp = toCreasedNormals(swept, CREASE_RAD);
    swept.dispose();
    return crisp;
  });
  const geometry = geometryOf(piece);
  // Where tracks meet, the wood of one covers the grooves of the other.
  if (geometry.routes.length > 1 && !hasSeparateTracks(geometry)) {
    parts.push(...routes.map(grooveInlay));
  }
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
  // A hill, end ramp, or lifting bridge is solid down to the table, and shaded like flat track.
  const solid = geometryOf(piece).peakMm !== undefined || underpassOf(piece) === null;
  const lanes = hasSeparateTracks(geometryOf(piece));
  if (!solid && (lanes ? pieceHeightMm(piece) : deckHeightMm(piece)) > 1) return null;
  const geometry = geometryCache.get(`contact:${cacheKey(piece)}`, () =>
    joined(
      // A raised track of a building leaves no shade of its own.
      localSamples(piece)
        .filter((samples) => solid || !lanes || samples.every((sample) => sample.z <= 1))
        .map((samples) =>
          contactRibbon(samples.map((sample) => ({ ...sample, z: 0, pitch: 0 }))),
        ),
    ),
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

/** Plain wooden blocks, stacked from the table, with the track's direction along X. */
function pierGeometry(height: number): THREE.BufferGeometry {
  return geometryCache.get(`pier:${height}`, () => {
    const parts: Part[] = [];
    for (let foot = 0; foot < height - 0.01; foot += RISER_HEIGHT_MM) {
      // A thin slip on top would look odd, so the last block takes it in.
      const left = height - foot;
      const tall = left < RISER_HEIGHT_MM + MIN_PIER_MM ? left : RISER_HEIGHT_MM;
      parts.push(
        block([PIER_LENGTH_MM, tall, PIER_WIDTH_MM], PIER, { y: foot + tall / 2 }),
      );
      if (tall === left) break;
    }
    return carve(parts);
  });
}

/** Where piers stand along a piece, as a share of its length. */
function pierPlaces(category: PieceCategory, lengthMm: number): number[] {
  if (category === 'ramp' || category === 'bridge') {
    const end = 14 / lengthMm;
    return lengthMm > 300 ? [end, 1 / 3, 2 / 3, 1 - end] : [end, 1 - end];
  }
  const spread = Math.min(lengthMm * 0.6, 120) / lengthMm / 2;
  return [0.5 - spread, 0.5 + spread];
}

/** Risers, hills, end ramps, the lifting bridge, and buildings stand on their own foot. */
function standsOnOwnFoot(piece: PlacedPiece): boolean {
  return underpassOf(piece) !== undefined || hasSeparateTracks(geometryOf(piece));
}

/**
 * Wooden blocks from the table up to the underside of an elevated piece. Each follows
 * the deck height where it stands, so a ramp from the table has one, at its high end.
 * One is left out where it would stand on lower track in `others`.
 */
export function createSupports(
  piece: PlacedPiece,
  others: PlacedPiece[] = [],
  material: THREE.Material = paintMaterial,
): THREE.Group | null {
  const geometry = geometryOf(piece);
  const first = geometry.routes[0];
  if (!first) return null;
  const ownFoot = standsOnOwnFoot(piece);
  if ((ownFoot ? piece.z : deckHeightMm(piece)) < MIN_PIER_MM) return null;
  // Separate tracks each need holding up. Those that meet share one set of piers.
  const held = hasSeparateTracks(geometry) ? geometry.routes : [first];
  const places = held.flatMap((route) => {
    const samples = sampleElevatedRoute(piece, route.segments, 8, route);
    const length = samples[samples.length - 1]!.distanceMm;
    return pierPlaces(geometry.category, length).map(
      (place) => samples[Math.round(place * (samples.length - 1))]!,
    );
  });
  const group = new THREE.Group();
  group.userData.pieceId = piece.id;
  group.userData.supports = true;
  for (const at of places) {
    const height = Math.round((ownFoot ? piece.z : at.z) * 10) / 10;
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
  const legs = [-PIER_REACH_MM, 0, PIER_REACH_MM].map((side) => ({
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
}
