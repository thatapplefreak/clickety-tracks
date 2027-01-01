import { geometryOf } from '../catalog/geometry';
import { worldConnector } from '../geometry/pose';
import { closeLoop } from './closeLoop';
import { rebuildConnections } from './connections';
import { emptyLayout } from './document';
import { makePlacedPiece } from './piece';
import { poseToMate } from './snap';
import type { Layout, PlacedPiece } from './types';

function connectorDef(piece: PlacedPiece, connectorId: string) {
  const connector = geometryOf(piece).connectors.find((item) => item.id === connectorId);
  if (!connector) {
    throw new Error(`No connector ${connectorId} on ${piece.typeId}`);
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
  const moving = makePlacedPiece(typeId, { x: 0, y: 0, flipped });
  const target = worldConnector(
    targetPiece,
    connectorDef(targetPiece, targetConnectorId),
  );
  const movingDef = connectorDef(moving, movingConnectorId);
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
    connectorDef(targetPiece, targetConnectorId),
  );
  const enter = geometryOf(makePlacedPiece(typeId)).connectors.find(
    (connector) => connector.gender !== target.gender,
  );
  if (!enter) {
    throw new Error(`No mating connector on ${typeId}`);
  }
  const piece = attach(pieces, typeId, targetPiece, targetConnectorId, enter.id, flipped);
  const exit = geometryOf(piece).connectors.find(
    (connector) => connector.id !== enter.id,
  );
  if (!exit) {
    throw new Error(`No exit connector on ${typeId}`);
  }
  return { piece, exitId: exit.id };
}

function flexClose(
  lobe: PlacedPiece[],
  lastPiece: PlacedPiece,
  lastConnectorId: string,
  targetPiece: PlacedPiece,
  targetConnectorId: string,
): void {
  const last = worldConnector(lastPiece, connectorDef(lastPiece, lastConnectorId));
  const target = worldConnector(
    targetPiece,
    connectorDef(targetPiece, targetConnectorId),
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
  return {
    ...emptyLayout(name),
    name,
    pieces,
    connections: rebuildConnections(pieces),
  };
}

export function buildOvalLayout(): Layout {
  const pieces: PlacedPiece[] = [];
  const first = makePlacedPiece('straight_long', { x: 0, y: 0 });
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
  flex: boolean,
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

  if (flex) {
    flexClose(lobe, current, exitId, crossing, returnConnector);
  }
}

export function buildFigureEightLayout(flex = true): Layout {
  const pieces: PlacedPiece[] = [];
  const crossing = makePlacedPiece('crossing', { x: 0, y: 0 });
  pieces.push(crossing);
  buildLobe(pieces, crossing, 'e', 'n', false, flex);
  buildLobe(pieces, crossing, 'w', 's', true, flex);
  const layout = finish('Figure-8', pieces);
  if (!flex) {
    return closeLoop(closeLoop(layout).layout).layout;
  }
  return layout;
}

export function buildRampDemoLayout(): Layout {
  const pieces: PlacedPiece[] = [];
  const ramp = makePlacedPiece('ramp_ascending', { x: 0, y: 0 });
  pieces.push(ramp);
  attach(pieces, 'straight_medium', ramp, 'b', 'a');
  attach(pieces, 'straight_short', ramp, 'a', 'b');
  return finish('Ramp rise', pieces);
}

export function buildStarterLayout(): Layout {
  return buildOvalLayout();
}
