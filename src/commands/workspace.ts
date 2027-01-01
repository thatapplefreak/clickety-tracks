// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { tryGetPieceType } from '../catalog/catalog';
import { setProductQuantity, setQuantity, upsertProduct } from '../layout/collection';
import { autoConnect, closeLoop } from '../layout/closeLoop';
import {
  findConnection,
  rebuildConnections,
  validateConnections,
} from '../layout/connections';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  replaceActiveLayout,
} from '../layout/document';
import { isClosedLoop } from '../layout/graph';
import { duplicateTrack } from '../layout/duplicate';
import { newId } from '../layout/ids';
import { syncAllAttachedObjects } from '../layout/objects';
import { makePlacedPiece } from '../layout/piece';
import { geometryOf, isYSwitch } from '../catalog/geometry';
import { worldConnector } from '../geometry/pose';
import { applySnap, findSnap, poseToMate, sinksBelowTable } from '../layout/snap';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../layout/types';

export class CommandError extends Error {}

/** Changing any of these moves a piece's ends. */
const POSE_KEYS = ['x', 'y', 'z', 'rotation', 'pitch', 'flipped'] as const;

function touch(layout: Layout, pieces: PlacedPiece[]): Layout {
  return syncAllAttachedObjects({
    ...layout,
    revision: layout.revision + 1,
    pieces,
    connections: rebuildConnections(pieces, layout.connections),
  });
}

/** `touch` after placing or moving a piece, which may bring open ends together. */
function settle(layout: Layout, pieces: PlacedPiece[], pieceId: string): Layout {
  return syncAllAttachedObjects(
    autoConnect({ ...layout, revision: layout.revision + 1, pieces }, pieceId),
  );
}

export function createEmptyWorkspace(): WorkspaceDocument {
  return createWorkspace(emptyLayout());
}

export function placePiece(
  doc: WorkspaceDocument,
  typeId: string,
  x: number,
  y: number,
  rotation = 0,
  flipped = false,
  z = 0,
): WorkspaceDocument {
  if (!tryGetPieceType(typeId)) throw new CommandError(`Unknown piece type ${typeId}`);
  const layout = activeLayout(doc);
  const piece = makePlacedPiece(typeId, { x, y, z, rotation, flipped });
  const snap = findSnap(piece, layout.pieces, layout.connections);
  const placed = snap ? applySnap(piece, snap) : piece;
  return replaceActiveLayout(doc, settle(layout, [...layout.pieces, placed], placed.id));
}

export function attachPiece(
  doc: WorkspaceDocument,
  typeId: string,
  targetPieceId: string,
  targetConnectorId: string,
  movingConnectorId: string,
  flipped = false,
): WorkspaceDocument {
  const layout = activeLayout(doc);
  const target = layout.pieces.find((piece) => piece.id === targetPieceId);
  if (!target) throw new CommandError('Target piece not found');
  const moving = makePlacedPiece(typeId, { x: target.x, y: target.y, flipped });
  const targetConnector = geometryOf(target).connectors.find(
    (connector) => connector.id === targetConnectorId,
  );
  const movingConnector = geometryOf(moving).connectors.find(
    (connector) => connector.id === movingConnectorId,
  );
  if (!targetConnector || !movingConnector) {
    throw new CommandError('Unknown connector');
  }
  if (targetConnector.gender === movingConnector.gender) {
    throw new CommandError(
      `Cannot join ${movingConnector.gender} to ${targetConnector.gender}; add an adapter`,
    );
  }
  const taken = layout.connections.some(
    (connection) =>
      (connection.aPieceId === targetPieceId &&
        connection.aConnectorId === targetConnectorId) ||
      (connection.bPieceId === targetPieceId &&
        connection.bConnectorId === targetConnectorId),
  );
  if (taken) throw new CommandError('Target connector is already joined');
  const placed = {
    ...moving,
    ...poseToMate(moving, movingConnector, worldConnector(target, targetConnector)),
  };
  if (sinksBelowTable(placed)) {
    throw new CommandError(
      `${geometryOf(moving).name} would be below the table; join it to higher track`,
    );
  }
  return replaceActiveLayout(doc, settle(layout, [...layout.pieces, placed], placed.id));
}

export function deletePiece(doc: WorkspaceDocument, pieceId: string): WorkspaceDocument {
  return deletePieces(doc, [pieceId]);
}

export function deletePieces(
  doc: WorkspaceDocument,
  pieceIds: readonly string[],
): WorkspaceDocument {
  const layout = activeLayout(doc);
  const gone = new Set(pieceIds);
  return replaceActiveLayout(
    doc,
    touch(
      layout,
      layout.pieces.filter((piece) => !gone.has(piece.id)),
    ),
  );
}

/** Copy pieces to a free spot beside them. `copyIds` are in layout order. */
export function duplicatePieces(
  doc: WorkspaceDocument,
  pieceIds: readonly string[],
): { document: WorkspaceDocument; copyIds: string[] } {
  const layout = activeLayout(doc);
  const next = duplicateTrack(layout, pieceIds);
  return {
    document: replaceActiveLayout(doc, next),
    copyIds: next.pieces.slice(layout.pieces.length).map((piece) => piece.id),
  };
}

export function updatePiece(
  doc: WorkspaceDocument,
  pieceId: string,
  patch: Partial<PlacedPiece>,
): WorkspaceDocument {
  const layout = activeLayout(doc);
  const current = layout.pieces.find((piece) => piece.id === pieceId);
  const flipsRamp =
    current !== undefined &&
    geometryOf(current).category === 'ramp' &&
    patch.flipped !== undefined &&
    patch.flipped !== current.flipped;
  const updated = flipsRamp
    ? flippedRamp(layout, current, patch)
    : current && { ...current, ...patch };
  const pieces = layout.pieces.map((piece) =>
    piece.id === pieceId && updated ? updated : piece,
  );
  const moved = POSE_KEYS.some((key) => patch[key] !== undefined);
  return replaceActiveLayout(
    doc,
    moved ? settle(layout, pieces, pieceId) : touch(layout, pieces),
  );
}

/**
 * Finish dragging a piece. `pieces` is the layout with it in its new place. A table
 * object has no ends to join, so dropping one changes nothing more.
 */
export function dropPiece(
  doc: WorkspaceDocument,
  pieceId: string,
  pieces = activeLayout(doc).pieces,
): WorkspaceDocument {
  if (!pieces.some((piece) => piece.id === pieceId)) return doc;
  return replaceActiveLayout(doc, settle(activeLayout(doc), pieces, pieceId));
}

/**
 * Flipping swaps a ramp's end heights. Shift the ramp so a joined end stays at its
 * old height ('a' first, then 'b'), and refuse a flip that would break a joint or
 * push the other end below the table.
 */
function flippedRamp(
  layout: Layout,
  current: PlacedPiece,
  patch: Partial<PlacedPiece>,
): PlacedPiece {
  const next = { ...current, ...patch };
  const joints = layout.connections.filter(
    (connection) =>
      connection.aPieceId === current.id || connection.bPieceId === current.id,
  );
  const anchorId = ['a', 'b'].find((id) => findConnection(joints, current.id, id));
  const anchor = geometryOf(current).connectors.find((item) => item.id === anchorId);
  if (anchor && patch.z === undefined) {
    next.z += worldConnector(current, anchor).z - worldConnector(next, anchor).z;
  }
  const errors = validateConnections({
    ...layout,
    pieces: layout.pieces.map((piece) => (piece.id === current.id ? next : piece)),
    connections: joints,
  });
  if (errors.length > 0) {
    throw new CommandError(
      joints.length > 1
        ? 'Cannot flip a ramp that is joined at both ends; disconnect one end first'
        : 'Flipping this ramp would break its joint',
    );
  }
  if (sinksBelowTable(next)) {
    throw new CommandError('Flipping this ramp would put its other end below the table');
  }
  return next;
}

export function flipRamp(doc: WorkspaceDocument, pieceId: string): WorkspaceDocument {
  const piece = activeLayout(doc).pieces.find((item) => item.id === pieceId);
  if (!piece) throw new CommandError('Piece not found');
  if (geometryOf(piece).category !== 'ramp')
    throw new CommandError('Piece is not a ramp');
  return updatePiece(doc, pieceId, { flipped: !piece.flipped });
}

export function setSwitch(
  doc: WorkspaceDocument,
  pieceId: string,
  state: NonNullable<PlacedPiece['switchState']>,
): WorkspaceDocument {
  const layout = activeLayout(doc);
  const piece = layout.pieces.find((item) => item.id === pieceId);
  if (!piece?.geometry.switchable) throw new CommandError('Piece is not a switch');
  const allowed = isYSwitch(piece.typeId)
    ? state === 'left' || state === 'right'
    : state === 'main' || state === 'diverge';
  if (!allowed) {
    throw new CommandError(`Switch ${pieceId} cannot use state ${state}`);
  }
  return updatePiece(doc, pieceId, { switchState: state });
}

export function toggleSwitch(doc: WorkspaceDocument, pieceId: string): WorkspaceDocument {
  const layout = activeLayout(doc);
  const piece = layout.pieces.find((item) => item.id === pieceId);
  if (!piece?.geometry.switchable) throw new CommandError('Piece is not a switch');
  const next = isYSwitch(piece.typeId)
    ? piece.switchState === 'right'
      ? 'left'
      : 'right'
    : piece.switchState === 'diverge'
      ? 'main'
      : 'diverge';
  return updatePiece(doc, pieceId, { switchState: next });
}

export function setSwitchMode(
  doc: WorkspaceDocument,
  pieceId: string,
  switchMode: 'manual' | 'alternate',
): WorkspaceDocument {
  const layout = activeLayout(doc);
  const piece = layout.pieces.find((item) => item.id === pieceId);
  if (!piece?.geometry.switchable) throw new CommandError('Piece is not a switch');
  return updatePiece(doc, pieceId, { switchMode });
}

export function closeActiveLoop(doc: WorkspaceDocument): WorkspaceDocument {
  const layout = activeLayout(doc);
  // Placing the last piece joins both its ends, so there may be nothing left to do.
  if (isClosedLoop(layout)) return doc;
  const closed = closeLoop(layout);
  if (!closed.closed) {
    throw new CommandError(closed.reason ?? 'Could not close the loop');
  }
  return replaceActiveLayout(
    doc,
    syncAllAttachedObjects({ ...closed.layout, revision: layout.revision + 1 }),
  );
}

export function replaceLayout(doc: WorkspaceDocument, layout: Layout): WorkspaceDocument {
  const next = { ...layout, id: layout.id || newId('layout') };
  const exists = doc.layouts.some((item) => item.id === next.id);
  return {
    ...doc,
    revision: doc.revision + 1,
    layouts: exists
      ? doc.layouts.map((item) => (item.id === next.id ? next : item))
      : [...doc.layouts, next],
    activeLayoutId: next.id,
  };
}

export function setCollectionQuantity(
  doc: WorkspaceDocument,
  typeId: string,
  quantity: number,
): WorkspaceDocument {
  if (!tryGetPieceType(typeId)) throw new CommandError(`Unknown piece type ${typeId}`);
  return {
    ...doc,
    revision: doc.revision + 1,
    collection: setQuantity(doc.collection, typeId, quantity),
  };
}

export function upsertCollectionProduct(
  doc: WorkspaceDocument,
  product: WorkspaceDocument['collection']['products'][number],
): WorkspaceDocument {
  if (!tryGetPieceType(product.typeId)) {
    throw new CommandError(`Unknown piece type ${product.typeId}`);
  }
  return {
    ...doc,
    revision: doc.revision + 1,
    collection: upsertProduct(doc.collection, product),
  };
}

export function setActiveLayout(
  doc: WorkspaceDocument,
  layoutId: string,
): WorkspaceDocument {
  if (!doc.layouts.some((layout) => layout.id === layoutId)) {
    throw new CommandError('Layout not found');
  }
  if (doc.activeLayoutId === layoutId) return doc;
  return { ...doc, revision: doc.revision + 1, activeLayoutId: layoutId };
}

export function setCollectionBulk(
  doc: WorkspaceDocument,
  items: {
    typeId?: string | undefined;
    productId?: string | undefined;
    quantity: number;
  }[],
): WorkspaceDocument {
  let collection = doc.collection;
  for (const item of items) {
    if (item.productId)
      collection = setProductQuantity(collection, item.productId, item.quantity);
    else if (item.typeId) {
      if (!tryGetPieceType(item.typeId)) {
        throw new CommandError(`Unknown piece type ${item.typeId}`);
      }
      collection = setQuantity(collection, item.typeId, item.quantity);
    } else throw new CommandError('Each item needs typeId or productId');
  }
  return { ...doc, revision: doc.revision + 1, collection };
}

export function validateWorkspace(doc: WorkspaceDocument): string[] {
  const errors: string[] = [];
  for (const layout of doc.layouts) {
    errors.push(
      ...validateConnections(layout).map((error) => `${layout.name}: ${error}`),
    );
  }
  return errors;
}

export function importWorkspaceJson(json: string): WorkspaceDocument {
  return parseWorkspace(JSON.parse(json) as unknown, json.length);
}
