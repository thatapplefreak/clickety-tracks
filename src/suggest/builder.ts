// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  FLEX_DISTANCE_MM,
  FLEX_HEADING_RAD,
  FLEX_HEIGHT_MM,
} from '../catalog/dimensions';
import { geometryOf } from '../catalog/geometry';
import type { ConnectorDef } from '../catalog/types';
import { worldConnector, type WorldConnector } from '../geometry/pose';
import { angleDelta, distance } from '../geometry/vec';
import { connectorGap, connectorsMate, rebuildConnections } from '../layout/connections';
import { emptyLayout } from '../layout/document';
import { makePlacedPiece } from '../layout/piece';
import { poseToMate } from '../layout/snap';
import type { Layout, PlacedPiece, TableSize } from '../layout/types';
import { takePiece } from './inventory';
import type { Inventory } from './types';

export interface BuilderIds {
  next: (prefix: string) => string;
}

export class TrackBuilder {
  readonly pieces: PlacedPiece[] = [];
  readonly remaining: Inventory;

  constructor(
    inventory: Inventory,
    private readonly ids: BuilderIds,
  ) {
    this.remaining = { ...inventory };
  }

  canTake(typeId: string, quantity = 1): boolean {
    return (this.remaining[typeId] ?? 0) >= quantity;
  }

  placeFirst(
    typeId: string,
    pose: Partial<PlacedPiece> & Pick<PlacedPiece, 'x' | 'y'> = { x: 0, y: 0 },
  ): PlacedPiece | null {
    if (!takePiece(this.remaining, typeId)) return null;
    const piece = makePlacedPiece(typeId, {
      ...pose,
      id: this.ids.next('p'),
    });
    this.pieces.push(piece);
    return piece;
  }

  attach(
    typeId: string,
    target: PlacedPiece,
    targetConnectorId: string,
    movingConnectorId: string,
    flipped = false,
  ): PlacedPiece | null {
    if (!this.canTake(typeId)) return null;
    const moving = makePlacedPiece(typeId, {
      x: 0,
      y: 0,
      flipped,
      id: this.ids.next('p'),
    });
    const targetDef = connectorDef(target, targetConnectorId);
    const movingDef = connectorDef(moving, movingConnectorId);
    if (!targetDef || !movingDef) return null;
    if (targetDef.gender === movingDef.gender) return null;
    const world = worldConnector(target, targetDef);
    const placed = { ...moving, ...matePose(moving, movingDef, world) };
    if (!takePiece(this.remaining, typeId)) return null;
    this.pieces.push(placed);
    return placed;
  }

  /**
   * Attach a specific connector, inserting a same-gender adapter when needed.
   * Used when a ramp must be entered from its high male end.
   */
  attachConnector(
    typeId: string,
    target: PlacedPiece,
    targetConnectorId: string,
    movingConnectorId: string,
    flipped = false,
  ): { piece: PlacedPiece; adapter?: PlacedPiece } | null {
    const targetDef = connectorDef(target, targetConnectorId);
    const probe = makePlacedPiece(typeId, { x: 0, y: 0, flipped });
    const movingDef = connectorDef(probe, movingConnectorId);
    if (!targetDef || !movingDef) return null;
    if (targetDef.gender !== movingDef.gender) {
      const piece = this.attach(
        typeId,
        target,
        targetConnectorId,
        movingConnectorId,
        flipped,
      );
      return piece ? { piece } : null;
    }
    const adapterId =
      targetDef.gender === 'male' ? 'adapter_female_female' : 'adapter_male_male';
    const adapter = this.attach(adapterId, target, targetConnectorId, 'a');
    if (!adapter) return null;
    const adapterExit = unusedExit(this, adapter, 'b');
    if (!adapterExit) return null;
    const piece = this.attach(typeId, adapter, adapterExit, movingConnectorId, flipped);
    return piece ? { piece, adapter } : null;
  }

  /**
   * Attach `typeId` to an open connector, inserting an adapter when genders match.
   * Returns the newly placed track piece (not the adapter) and its unused exit.
   */
  attachMated(
    typeId: string,
    target: PlacedPiece,
    targetConnectorId: string,
    preferredEnter?: string,
    flipped = false,
  ): { piece: PlacedPiece; adapter?: PlacedPiece } | null {
    const targetDef = connectorDef(target, targetConnectorId);
    if (!targetDef) return null;
    const targetWorld = worldConnector(target, targetDef);
    const enter = pickEnterConnector(typeId, targetWorld.gender, preferredEnter, flipped);
    if (enter) {
      const piece = this.attach(typeId, target, targetConnectorId, enter.id, flipped);
      return piece ? { piece } : null;
    }

    const adapterId =
      targetWorld.gender === 'male' ? 'adapter_female_female' : 'adapter_male_male';
    const adapter = this.attach(adapterId, target, targetConnectorId, 'a');
    if (!adapter) return null;
    const adapterExit = unusedExit(this, adapter, 'b');
    if (!adapterExit) return null;
    const adapterDef = connectorDef(adapter, adapterExit);
    if (!adapterDef) return null;
    const adapterWorld = worldConnector(adapter, adapterDef);
    const pieceEnter = pickEnterConnector(
      typeId,
      adapterWorld.gender,
      preferredEnter,
      flipped,
    );
    if (!pieceEnter) return null;
    const piece = this.attach(typeId, adapter, adapterExit, pieceEnter.id, flipped);
    return piece ? { piece, adapter } : null;
  }

  unusedConnectors(piece: PlacedPiece): ConnectorDef[] {
    const connections = rebuildConnections(this.pieces);
    const used = new Set<string>();
    for (const connection of connections) {
      used.add(`${connection.aPieceId}:${connection.aConnectorId}`);
      used.add(`${connection.bPieceId}:${connection.bConnectorId}`);
    }
    return geometryOf(piece).connectors.filter(
      (connector) => !used.has(`${piece.id}:${connector.id}`),
    );
  }

  finish(name: string, table: TableSize): Layout {
    const layout: Layout = {
      ...emptyLayout(name),
      id: this.ids.next('layout'),
      name,
      table: { ...table },
      pieces: this.pieces.map((piece) => ({ ...piece })),
      connections: [],
      objects: [],
      trains: emptyLayout(name).trains.map((train, index) => ({
        ...train,
        id: this.ids.next(`train${index}`),
      })),
    };
    return layout;
  }
}

export function connectorDef(
  piece: PlacedPiece,
  connectorId: string,
): ConnectorDef | undefined {
  return geometryOf(piece).connectors.find((connector) => connector.id === connectorId);
}

export function unusedExit(
  builder: TrackBuilder,
  piece: PlacedPiece,
  preferred?: string,
): string | null {
  const open = builder.unusedConnectors(piece);
  if (preferred) {
    const match = open.find((connector) => connector.id === preferred);
    if (match) return match.id;
  }
  return open[0]?.id ?? null;
}

export function closeOpenEnds(layout: Layout): Layout {
  let pieces = layout.pieces.map((piece) => ({ ...piece }));
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const connections = rebuildConnections(pieces);
    const open = openWorldConnectors(pieces, connections);
    const pair = bestClosingPair(open);
    if (!pair) break;
    if (connectorsMate(pair.a, pair.b)) break;
    const flexed = spreadFlex(pieces, connections, pair.a, pair.b);
    if (!flexed) break;
    pieces = flexed;
  }
  return {
    ...layout,
    pieces,
    connections: rekeyConnections(rebuildConnections(pieces), layout.id),
  };
}

export function centerLayout(layout: Layout): Layout {
  if (layout.pieces.length === 0) return layout;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const piece of layout.pieces) {
    for (const connector of geometryOf(piece).connectors) {
      const world = worldConnector(piece, connector);
      minX = Math.min(minX, world.position.x);
      maxX = Math.max(maxX, world.position.x);
      minY = Math.min(minY, world.position.y);
      maxY = Math.max(maxY, world.position.y);
    }
  }
  const dx = -((minX + maxX) / 2);
  const dy = -((minY + maxY) / 2);
  const pieces = layout.pieces.map((piece) => ({
    ...piece,
    x: piece.x + dx,
    y: piece.y + dy,
  }));
  return {
    ...layout,
    pieces,
    connections: rekeyConnections(rebuildConnections(pieces), layout.id),
  };
}

export function rekeyConnections(
  connections: Layout['connections'],
  layoutId: string,
): Layout['connections'] {
  return connections.map((connection, index) => ({
    ...connection,
    id: `${layoutId}_c${index + 1}`,
  }));
}

/**
 * Mate using core snap, then correct flipped-ramp height when the installed
 * snap helper still ignores flip. After core lands the same correction, this
 * becomes a no-op.
 */
function matePose(
  moving: PlacedPiece,
  movingConnector: ConnectorDef,
  target: WorldConnector,
): Pick<PlacedPiece, 'x' | 'y' | 'z' | 'rotation' | 'pitch'> {
  const pose = poseToMate(moving, movingConnector, target);
  const rise = moving.geometry.riseMm ?? 0;
  if (!moving.flipped || rise <= 0) return pose;
  const rawZ = movingConnector.z ?? 0;
  const flippedZ = rise - rawZ;
  const usedLocal = target.z - pose.z;
  if (Math.abs(usedLocal - rawZ) <= 0.01 && Math.abs(flippedZ - rawZ) > 0.01) {
    return { ...pose, z: target.z - flippedZ };
  }
  return pose;
}

function pickEnterConnector(
  typeId: string,
  targetGender: ConnectorDef['gender'],
  preferred: string | undefined,
  flipped: boolean,
): ConnectorDef | null {
  const probe = makePlacedPiece(typeId, { x: 0, y: 0, flipped });
  const connectors = geometryOf(probe).connectors;
  const mating = connectors.filter((connector) => connector.gender !== targetGender);
  if (mating.length === 0) return null;
  if (preferred) {
    const match = mating.find((connector) => connector.id === preferred);
    if (match) return match;
  }
  const ranked = [...mating].sort((a, b) => enterRank(a.id) - enterRank(b.id));
  return ranked[0] ?? null;
}

function enterRank(id: string): number {
  if (id === 'a' || id === 'stem' || id === 'w') return 0;
  if (id === 'b' || id === 'main' || id === 'e') return 1;
  return 2;
}

function openWorldConnectors(
  pieces: PlacedPiece[],
  connections: Layout['connections'],
): WorldConnector[] {
  const used = new Set<string>();
  for (const connection of connections) {
    used.add(`${connection.aPieceId}:${connection.aConnectorId}`);
    used.add(`${connection.bPieceId}:${connection.bConnectorId}`);
  }
  return pieces.flatMap((piece) =>
    geometryOf(piece)
      .connectors.filter((connector) => !used.has(`${piece.id}:${connector.id}`))
      .map((connector) => worldConnector(piece, connector)),
  );
}

function bestClosingPair(
  open: WorldConnector[],
): { a: WorldConnector; b: WorldConnector; gap: number } | null {
  let best: { a: WorldConnector; b: WorldConnector; gap: number } | null = null;
  for (let i = 0; i < open.length; i += 1) {
    for (let j = i + 1; j < open.length; j += 1) {
      const a = open[i]!;
      const b = open[j]!;
      if (a.pieceId === b.pieceId) continue;
      if (a.gender === b.gender) continue;
      if (Math.abs(a.z - b.z) > FLEX_HEIGHT_MM) continue;
      const headingError = Math.abs(Math.abs(angleDelta(a.heading, b.heading)) - Math.PI);
      if (headingError > FLEX_HEADING_RAD * 2) continue;
      const gap = distance(a.position, b.position);
      if (!best || gap < best.gap) best = { a, b, gap };
    }
  }
  return best;
}

function spreadFlex(
  pieces: PlacedPiece[],
  connections: Layout['connections'],
  a: WorldConnector,
  b: WorldConnector,
): PlacedPiece[] | null {
  const chain = chainBetween(pieces, connections, a.pieceId, b.pieceId);
  const joints = Math.max(1, chain.length);
  const maxGap = FLEX_DISTANCE_MM * joints;
  const gap = connectorGap(a, b);
  if (gap.distanceMm > maxGap) return null;
  const dx = a.position.x - b.position.x;
  const dy = a.position.y - b.position.y;
  return pieces.map((piece) => {
    const index = chain.indexOf(piece.id);
    if (index < 0) return piece;
    const t = (index + 1) / chain.length;
    return { ...piece, x: piece.x + dx * t, y: piece.y + dy * t };
  });
}

function chainBetween(
  pieces: PlacedPiece[],
  connections: Layout['connections'],
  fixedId: string,
  movingId: string,
): string[] {
  const neighbors = new Map<string, string[]>();
  for (const piece of pieces) neighbors.set(piece.id, []);
  for (const connection of connections) {
    neighbors.get(connection.aPieceId)?.push(connection.bPieceId);
    neighbors.get(connection.bPieceId)?.push(connection.aPieceId);
  }
  const prev = new Map<string, string | null>([[movingId, null]]);
  const queue = [movingId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (id === fixedId) break;
    for (const next of neighbors.get(id) ?? []) {
      if (prev.has(next)) continue;
      prev.set(next, id);
      queue.push(next);
    }
  }
  if (!prev.has(fixedId)) return [movingId];
  const chain: string[] = [];
  let cursor: string | null = fixedId;
  while (cursor && cursor !== movingId) {
    const parent: string | null = prev.get(cursor) ?? null;
    if (parent) chain.push(parent);
    cursor = parent;
  }
  return chain.length > 0 ? chain : [movingId];
}
