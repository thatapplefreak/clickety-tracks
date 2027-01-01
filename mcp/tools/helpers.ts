// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Shared helpers for the MCP tool modules. */
import type { McpServer } from '@modelcontextprotocol/server';
import { tryGetPieceType } from '../../src/catalog/catalog';
import { createEmptyWorkspace } from '../../src/commands/workspace';
import { worldConnectors, type WorldConnector } from '../../src/geometry/pose';
import { coversTrack, presetOf } from '../../src/layout/objects';
import { makePlacedPiece } from '../../src/layout/piece';
import type { WorkspaceStore } from '../../src/persist/store';
import type { Layout, WorkspaceDocument } from '../../src/layout/types';
import { speedName } from '../../src/train/roster';

/** The part of an MCP server the tool modules register on. */
export type ToolServer = Pick<McpServer, 'registerTool'>;

export const MAX_IMPORT_ITEMS = 200;
export const MAX_QUERY = 200;

export function text(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }] };
}

export function error(message: string) {
  return { ...text({ error: message }), isError: true };
}

export async function loadOrCreate(store: WorkspaceStore): Promise<WorkspaceDocument> {
  const loaded = await store.load();
  if (loaded.status === 'ok' && loaded.document) return loaded.document;
  if (loaded.status === 'corrupt') {
    throw new Error(
      `Stored workspace is corrupt and was not overwritten: ${loaded.error}`,
    );
  }
  const created = createEmptyWorkspace();
  await store.save(created);
  return created;
}

export async function mutate(
  store: WorkspaceStore,
  mutator: (document: WorkspaceDocument) => WorkspaceDocument,
): Promise<WorkspaceDocument> {
  const fileStore = store as WorkspaceStore & {
    update?: (
      fn: (document: WorkspaceDocument) => WorkspaceDocument,
    ) => Promise<WorkspaceDocument>;
  };
  if (fileStore.update) return fileStore.update(mutator);
  const next = mutator(await loadOrCreate(store));
  await store.save(next);
  return next;
}

/** The running options of a layout, as the train tools report them. */
export function runningOptions(layout: Layout) {
  return {
    safeRunning: layout.safeRunning ?? false,
    trains: layout.trains.map((train) => ({
      id: train.id,
      name: train.name,
      cars: train.cars.map((car) => car.kind),
      speed: speedName(train.speedMmS ?? 90) ?? 'custom',
      routing: train.routing ?? 'set',
    })),
  };
}

/** An angle in degrees from 0 up to 360, to 0.01. Rounding comes first, as it can reach 360. */
function reportedDegrees(radians: number): number {
  return (Math.round((radians * 18_000) / Math.PI) / 100) % 360;
}

/** A table object as the object tools report it. */
export function objectRow(layout: Layout, objectId: string) {
  const object = layout.objects.find((item) => item.id === objectId);
  if (!object) throw new Error('Object not found');
  const { widthMm, depthMm } = presetOf(object);
  return {
    id: object.id,
    name: object.name,
    kind: object.kind,
    x: object.x,
    y: object.y,
    rotationDeg: reportedDegrees(object.rotation),
    widthMm,
    depthMm,
    coversTrack: coversTrack(layout, object),
    ...(object.attachedTo ? { attachedToPieceId: object.attachedTo.pieceId } : {}),
  };
}

/**
 * First opposite-gender end, or the one at the target's height when a piece has several,
 * so a short ramp goes up to a hill with its high end and out to flat track with its low.
 */
export function inferMovingConnector(
  typeId: string,
  target: WorldConnector,
  flipped = false,
): string {
  const type = tryGetPieceType(typeId);
  if (!type) throw new Error(`Unknown piece type ${typeId}`);
  const piece = makePlacedPiece(typeId, { x: 0, y: 0, flipped });
  const gapOf = (end: WorldConnector) => Math.abs(end.z - target.z);
  const match = worldConnectors(piece, type)
    .filter((end) => end.gender !== target.gender)
    .reduce<WorldConnector | null>(
      (best, end) => (best && gapOf(best) <= gapOf(end) ? best : end),
      null,
    );
  if (!match) {
    throw new Error(`No opposite-gender connector on ${typeId}; add an adapter`);
  }
  return match.connectorId;
}
