// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { worldConnector } from '../geometry/pose';
import { rebuildConnections } from './connections';
import { emptyLayout } from './document';
import { addScenery, type SceneryRow } from './objects';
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

function finish(name: string, pieces: PlacedPiece[], scenery: SceneryRow[]): Layout {
  const layout = {
    ...emptyLayout(name),
    name,
    pieces,
    connections: rebuildConnections(pieces),
  };
  return addScenery(layout, scenery);
}

/** Shift pieces so their joints are centred on the table. */
function centred(pieces: PlacedPiece[]): PlacedPiece[] {
  const points = pieces.flatMap((piece) =>
    geometryOf(piece).connectors.map((item) => worldConnector(piece, item).position),
  );
  const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  const dx = middle(points.map((point) => point.x));
  const dy = middle(points.map((point) => point.y));
  return pieces.map((piece) => ({ ...piece, x: piece.x - dx, y: piece.y - dy }));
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

  return finish('Oval', centred(pieces), [
    ['station', -90, 130],
    ['hill', 120, -60],
    ['tree', 60, 110],
    ['tree', 250, 70],
    ['pine', 295, -30],
    ['pine', -240, 50],
    ['tree', -280, -30],
  ]);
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
  return finish('Figure-8', pieces, [
    ['station', 200, 110],
    ['tree', 130, 250],
    ['pine', 205, 300],
    ['tree', 280, 220],
    ['hill', -200, -230],
    ['pine', -260, -120],
    ['tree', -130, -110],
    ['pine', -250, 200],
    ['tree', -180, 260],
    ['tree', 230, -220],
  ]);
}

export function buildRampDemoLayout(): Layout {
  const pieces: PlacedPiece[] = [];
  const ramp = makePlacedPiece('ramp_ascending', { x: 0, y: 0 });
  pieces.push(ramp);
  attach(pieces, 'straight_medium', ramp, 'b', 'a');
  attach(pieces, 'straight_short', ramp, 'a', 'b');
  return finish('Ramp rise', pieces, [
    ['station', -110, 70],
    ['tree', 20, 90],
    ['pine', 75, 75],
    ['pine', 190, -80],
    ['tree', 130, -95],
  ]);
}

export function buildBridgeLayout(): Layout {
  const pieces: PlacedPiece[] = [];
  const ramp = makePlacedPiece('ramp_ascending', { x: 0, y: 0 });
  pieces.push(ramp);
  const bridge = attach(pieces, 'bridge_arch', ramp, 'b', 'a');
  attach(pieces, 'ramp_ascending', bridge, 'b', 'a', true);
  pieces.push(
    makePlacedPiece('riser_64', {
      x: bridge.x,
      y: bridge.y + 44,
    }),
  );
  return finish('Ramp to bridge', pieces, [
    ['station', 0, 80],
    ['tree', 100, 100],
    ['hill', 400, -110],
    ['pine', 110, -80],
    ['tree', 50, -100],
    ['pine', 480, 90],
  ]);
}

export function buildOverUnderLayout(): Layout {
  const pieces: PlacedPiece[] = [];
  const lower = makePlacedPiece('straight_long', { id: 'lower', x: 0, y: 0 });
  pieces.push(lower);
  const ramp = makePlacedPiece('ramp_ascending', {
    x: 0,
    y: -216,
    rotation: Math.PI / 2,
  });
  pieces.push(ramp);
  const bridge = attach(pieces, 'bridge_arch', ramp, 'b', 'a');
  attach(pieces, 'ramp_ascending', bridge, 'b', 'a', true);
  return finish('Over and under', pieces, [
    ['station', -110, 75],
    ['hill', 140, -140],
    ['tree', 90, 90],
    ['pine', 75, 160],
    ['pine', -80, -90],
    ['tree', -90, -170],
  ]);
}

export function buildTunnelLayout(): Layout {
  const pieces: PlacedPiece[] = [];
  const portal = makePlacedPiece('tunnel_portal', { x: 0, y: 0 });
  pieces.push(portal);
  const tunnel = attach(pieces, 'tunnel_straight', portal, 'b', 'a');
  attach(pieces, 'tunnel_portal', tunnel, 'b', 'a');
  const ramp = makePlacedPiece('ramp_ascending', {
    x: tunnel.x,
    y: tunnel.y - 216,
    rotation: Math.PI / 2,
  });
  pieces.push(ramp);
  const bridge = attach(pieces, 'bridge_arch', ramp, 'b', 'a');
  attach(pieces, 'ramp_ascending', bridge, 'b', 'a', true);
  pieces.push(
    makePlacedPiece('riser_64', {
      x: bridge.x + 80,
      y: bridge.y + 40,
    }),
  );
  return finish('Tunnel under bridge', pieces, [
    ['station', 20, 100],
    ['hill', 290, -120],
    ['tree', 40, 185],
    ['pine', 90, -80],
    ['tree', 40, -120],
    ['pine', 230, 130],
  ]);
}

export function buildStarterLayout(): Layout {
  return buildOvalLayout();
}
