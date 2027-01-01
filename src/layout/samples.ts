import { getPieceType } from '../catalog/catalog';
import { worldConnector } from '../geometry/pose';
import { ensureTrain } from '../train/follower';
import { rebuildConnections } from './connections';
import { newId } from './ids';
import { poseToMate } from './snap';
import type { Layout, PlacedPiece, SwitchState } from './types';

function place(
  typeId: string,
  x: number,
  y: number,
  rotation = 0,
  flipped = false,
  switchState?: SwitchState,
): PlacedPiece {
  const type = getPieceType(typeId);
  const piece: PlacedPiece = {
    id: newId('p'),
    typeId,
    x,
    y,
    rotation,
    flipped,
  };
  const state = switchState ?? type.defaultSwitch;
  if (state) piece.switchState = state;
  return piece;
}

function connectorDef(typeId: string, connectorId: string) {
  const connector = getPieceType(typeId).connectors.find(
    (item) => item.id === connectorId,
  );
  if (!connector) {
    throw new Error(`No connector ${connectorId} on ${typeId}`);
  }
  return connector;
}

function attach(
  pieces: PlacedPiece[],
  typeId: string,
  targetPiece: PlacedPiece,
  targetConnectorId: string,
  movingConnectorId: string,
  flipped = false,
): PlacedPiece {
  const moving = place(typeId, 0, 0, 0, flipped);
  const target = worldConnector(
    targetPiece,
    connectorDef(targetPiece.typeId, targetConnectorId),
  );
  const movingDef = connectorDef(typeId, movingConnectorId);
  if (movingDef.gender === target.gender) {
    throw new Error(
      `Cannot attach ${typeId}.${movingConnectorId} to ${targetPiece.typeId}.${targetConnectorId}`,
    );
  }
  const placed = { ...moving, ...poseToMate(moving, movingDef, target) };
  pieces.push(placed);
  return placed;
}

function attachByGender(
  pieces: PlacedPiece[],
  typeId: string,
  targetPiece: PlacedPiece,
  targetConnectorId: string,
  flipped = false,
): { piece: PlacedPiece; exitId: string } {
  const target = worldConnector(
    targetPiece,
    connectorDef(targetPiece.typeId, targetConnectorId),
  );
  const enter = getPieceType(typeId).connectors.find(
    (connector) => connector.gender !== target.gender,
  );
  if (!enter) {
    throw new Error(`No mating connector on ${typeId}`);
  }
  const piece = attach(pieces, typeId, targetPiece, targetConnectorId, enter.id, flipped);
  const exit = getPieceType(typeId).connectors.find(
    (connector) => connector.id !== enter.id,
  );
  if (!exit) {
    throw new Error(`No exit connector on ${typeId}`);
  }
  return { piece, exitId: exit.id };
}

/**
 * Real 40 mm joints stretch a couple of millimetres. When a sample chain
 * misses by a few millimetres, spread that gap across the lobe joints so the
 * stored layout is exactly connected.
 */
function flexClose(
  lobe: PlacedPiece[],
  lastPiece: PlacedPiece,
  lastConnectorId: string,
  targetPiece: PlacedPiece,
  targetConnectorId: string,
): void {
  const last = worldConnector(lastPiece, connectorDef(lastPiece.typeId, lastConnectorId));
  const target = worldConnector(
    targetPiece,
    connectorDef(targetPiece.typeId, targetConnectorId),
  );
  const gapX = target.position.x - last.position.x;
  const gapY = target.position.y - last.position.y;
  const steps = lobe.length;
  if (steps === 0) return;
  lobe.forEach((piece, index) => {
    const t = (index + 1) / steps;
    piece.x += gapX * t;
    piece.y += gapY * t;
  });
}

function finish(name: string, pieces: PlacedPiece[]): Layout {
  return ensureTrain({
    id: newId('layout'),
    name,
    pieces,
    connections: rebuildConnections(pieces),
    train: null,
  });
}

/**
 * Oval: two long straights, four large curves, two long straights, four large
 * curves. The last curve lands on the first straight.
 */
export function buildOvalLayout(): Layout {
  const pieces: PlacedPiece[] = [];
  const first = place('straight_long', 0, 0, 0);
  pieces.push(first);

  let current = attach(pieces, 'straight_long', first, 'b', 'a');
  let exitId = 'b';

  for (let i = 0; i < 4; i += 1) {
    current = attach(pieces, 'curve_large', current, exitId, 'a');
    exitId = 'b';
  }
  for (let i = 0; i < 2; i += 1) {
    current = attach(pieces, 'straight_long', current, exitId, 'a');
    exitId = 'b';
  }
  for (let i = 0; i < 4; i += 1) {
    current = attach(pieces, 'curve_large', current, exitId, 'a');
    exitId = 'b';
  }

  return finish('Oval', pieces);
}

function buildLobe(
  pieces: PlacedPiece[],
  crossing: PlacedPiece,
  startConnector: string,
  returnConnector: string,
  flipCurves: boolean,
): void {
  const lobe: PlacedPiece[] = [];
  let current = crossing;
  let exitId = startConnector;

  const add = (typeId: string, flipped: boolean) => {
    const next = attachByGender(lobe, typeId, current, exitId, flipped);
    pieces.push(next.piece);
    current = next.piece;
    exitId = next.exitId;
  };

  add('straight_medium', false);
  for (let i = 0; i < 6; i += 1) {
    add('curve_large', flipCurves);
  }
  add('straight_medium', false);

  flexClose(lobe, current, exitId, crossing, returnConnector);
}

/**
 * Figure-8: a crossing with two 270° lobes. Each lobe is a medium straight,
 * six large curves, and a medium straight. The ~5.7 mm residual is the usual
 * 40 mm-track closure error and is absorbed by joint flex.
 */
export function buildFigureEightLayout(): Layout {
  const pieces: PlacedPiece[] = [];
  const crossing = place('crossing', 0, 0, 0);
  pieces.push(crossing);
  buildLobe(pieces, crossing, 'e', 'n', false);
  buildLobe(pieces, crossing, 'w', 's', true);
  return finish('Figure-8', pieces);
}

export function buildStarterLayout(): Layout {
  return buildOvalLayout();
}
