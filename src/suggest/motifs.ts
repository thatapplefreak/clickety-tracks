// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { geometryOf } from '../catalog/geometry';
import { rebuildConnections } from '../layout/connections';
import type { Layout, PlacedPiece, TableSize } from '../layout/types';
import {
  TrackBuilder,
  centerLayout,
  closeOpenEnds,
  unusedExit,
  type BuilderIds,
} from './builder';
import { countOf } from './inventory';
import type { Inventory } from './types';
import { layoutExtent, layoutIsValid } from './validate';
import { buildPassingLoop } from './passing';

export interface BuiltMotif {
  name: string;
  templateId?: string;
  layout: Layout;
}

export interface Cursor {
  piece: PlacedPiece;
  exitId: string;
}

const STRAIGHTS = [
  'straight_long',
  'straight_medium',
  'straight_short',
  'straight_mini',
] as const;

export function generateMotifs(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  deadline: number,
): BuiltMotif[] {
  const built: BuiltMotif[] = [];
  const push = (motif: BuiltMotif | null) => {
    if (!motif) return;
    if (!layoutIsValid(motif.layout, inventory)) return;
    built.push(motif);
  };

  for (const curve of ['curve_large', 'curve_small'] as const) {
    if (Date.now() > deadline) break;
    push(buildOval(inventory, table, ids, curve, [], [], `${curveLabel(curve)} loop`));
    for (const side of straightCombos(inventory, 3)) {
      if (Date.now() > deadline) break;
      push(
        buildOval(inventory, table, ids, curve, side, side, `${curveLabel(curve)} oval`),
      );
    }
  }

  if (Date.now() <= deadline) {
    push(buildFigureEight(inventory, table, ids, 'curve_large', 'straight_medium'));
    push(buildFigureEight(inventory, table, ids, 'curve_large', 'straight_short'));
    push(buildFigureEight(inventory, table, ids, 'curve_small', 'straight_short'));
  }

  if (Date.now() <= deadline) {
    push(buildSiding(inventory, table, ids, 'curve_large'));
    push(buildSiding(inventory, table, ids, 'curve_small'));
    push(buildYard(inventory, table, ids));
    push(buildPassingLoop(inventory, table, ids));
  }

  if (Date.now() <= deadline) {
    push(buildHill(inventory, table, ids, 0));
    push(buildHill(inventory, table, ids, 1));
    push(buildHill(inventory, table, ids, 2));
  }

  if (Date.now() <= deadline) {
    push(buildPackedOval(inventory, table, ids));
    push(buildBridgeOval(inventory, table, ids));
    push(buildRiserHill(inventory, table, ids));
    push(buildShedSiding(inventory, table, ids));
  }

  return built;
}

export function buildOval(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  curveType: string,
  sideA: string[],
  sideB: string[],
  name: string,
  templateId?: string,
): BuiltMotif | null {
  const curve = resolveCurve(inventory, curveType);
  if (!curve) return null;
  const builder = new TrackBuilder(inventory, ids);
  const firstType = sideA[0] ?? curve.typeId;
  const first = builder.placeFirst(firstType, {
    x: 0,
    y: 0,
    flipped: sideA.length === 0 ? curve.flipped : false,
  });
  if (!first) return null;
  let cursor: Cursor = { piece: first, exitId: firstExit(first) };

  if (sideA.length === 0 && sideB.length === 0) {
    for (let i = 0; i < 7; i += 1) {
      const next = attachThrough(builder, cursor, curve.typeId, curve.flipped);
      if (!next) return null;
      cursor = next;
    }
  } else {
    const restA = sideA.slice(1);
    for (const typeId of restA) {
      const next = attachThrough(builder, cursor, typeId);
      if (!next) return null;
      cursor = next;
    }
    for (let i = 0; i < 4; i += 1) {
      const next = attachThrough(builder, cursor, curve.typeId, curve.flipped);
      if (!next) return null;
      cursor = next;
    }
    for (const typeId of sideB) {
      const next = attachThrough(builder, cursor, typeId);
      if (!next) return null;
      cursor = next;
    }
    for (let i = 0; i < 4; i += 1) {
      const next = attachThrough(builder, cursor, curve.typeId, curve.flipped);
      if (!next) return null;
      cursor = next;
    }
  }

  return finishMotif(builder, inventory, table, name, templateId);
}

export function buildFigureEight(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  curveType: string,
  straightType: string,
  templateId?: string,
): BuiltMotif | null {
  const crossingType = countOf(inventory, 'crossing') > 0 ? 'crossing' : 'crossing_116';
  if (countOf(inventory, crossingType) < 1) return null;
  if (countOf(inventory, curveType) < 8) return null;

  const preferred = tryFigureEight(
    inventory,
    table,
    ids,
    crossingType,
    curveType,
    straightType,
    6,
    templateId,
  );
  if (preferred) return preferred;

  const scaled = fitFigureEight(inventory, table, ids, crossingType, templateId);
  if (scaled) return scaled;

  for (const curves of [8, 4, 6]) {
    for (const straight of [
      straightType,
      'straight_short',
      'straight_medium',
      'straight_mini',
      'straight_long',
    ]) {
      if (curves === 6 && straight === straightType) continue;
      const found = tryFigureEight(
        inventory,
        table,
        ids,
        crossingType,
        curveType,
        straight,
        curves,
        templateId,
      );
      if (found) return found;
    }
  }
  return null;
}

function tryFigureEight(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  crossingType: string,
  curveType: string,
  straightType: string,
  curvesPerLobe: number,
  templateId?: string,
): BuiltMotif | null {
  if (countOf(inventory, curveType) < curvesPerLobe * 2) return null;
  if (countOf(inventory, straightType) < 4) return null;

  const builder = new TrackBuilder(inventory, ids);
  const crossing = builder.placeFirst(crossingType, { x: 0, y: 0 });
  if (!crossing) return null;

  if (!buildLobe(builder, crossing, 'e', curveType, straightType, false, curvesPerLobe)) {
    return null;
  }
  if (!buildLobe(builder, crossing, 'w', curveType, straightType, true, curvesPerLobe)) {
    return null;
  }

  return finishMotif(builder, inventory, table, 'Figure eight', templateId);
}

function fitFigureEight(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  crossingType: string,
  templateId?: string,
): BuiltMotif | null {
  const variants: { curve: string; straight: string; curves: number }[] = [
    { curve: 'curve_small', straight: 'straight_mini', curves: 6 },
    { curve: 'curve_small', straight: 'straight_short', curves: 4 },
    { curve: 'curve_small', straight: 'straight_short', curves: 8 },
    { curve: 'curve_large', straight: 'straight_mini', curves: 6 },
  ];
  for (const variant of variants) {
    const found = tryFigureEight(
      inventory,
      table,
      ids,
      crossingType,
      variant.curve,
      variant.straight,
      variant.curves,
      templateId,
    );
    if (found) return found;
  }
  return null;
}

export function figureEightRequirement(
  inventory: Inventory,
  ids: BuilderIds,
): { widthMm: number; depthMm: number } | null {
  const roomy = { widthMm: 2400, depthMm: 2400 };
  const built =
    buildFigureEight(inventory, roomy, ids, 'curve_large', 'straight_medium') ??
    buildFigureEight(inventory, roomy, ids, 'curve_small', 'straight_short');
  return built ? layoutExtent(built.layout) : null;
}

export function buildSiding(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  curveType: string,
  templateId?: string,
): BuiltMotif | null {
  if (countOf(inventory, curveType) < 8) return null;
  if (countOf(inventory, 'straight_medium') < 3) return null;
  const switchType =
    countOf(inventory, 'switch_left') > 0
      ? 'switch_left'
      : countOf(inventory, 'switch_right') > 0
        ? 'switch_right'
        : null;
  if (
    !switchType ||
    (countOf(inventory, 'buffer_stop') < 1 &&
      countOf(inventory, 'buffer_40') < 1 &&
      countOf(inventory, 'engine_shed_track') < 1)
  ) {
    return null;
  }

  const builder = new TrackBuilder(inventory, ids);
  const first = builder.placeFirst('straight_medium', { x: 0, y: 0 });
  if (!first) return null;
  let cursor: Cursor = { piece: first, exitId: 'b' };

  const switched = builder.attachMated(switchType, cursor.piece, cursor.exitId, 'stem');
  if (!switched) return null;
  const diverge = unusedExit(builder, switched.piece, 'diverge');
  const main = unusedExit(builder, switched.piece, 'main');
  if (!diverge || !main) return null;
  if (!attachSpur(builder, switched.piece, diverge)) return null;
  cursor = { piece: switched.piece, exitId: main };

  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, curveType);
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 2; i += 1) {
    const next = attachThrough(builder, cursor, 'straight_medium');
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, curveType);
    if (!next) return null;
    cursor = next;
  }

  return finishMotif(builder, inventory, table, 'Station siding', templateId);
}

export function buildYard(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
): BuiltMotif | null {
  if (countOf(inventory, 'switch_y') < 1) return null;
  if (countOf(inventory, 'buffer_stop') < 2) return null;
  if (countOf(inventory, 'curve_large') < 8) return null;
  if (countOf(inventory, 'straight_medium') < 3) return null;
  const switchType =
    countOf(inventory, 'switch_left') > 0
      ? 'switch_left'
      : countOf(inventory, 'switch_right') > 0
        ? 'switch_right'
        : null;
  if (!switchType) return null;

  const builder = new TrackBuilder(inventory, ids);
  const first = builder.placeFirst('straight_medium', { x: 0, y: 0 });
  if (!first) return null;
  let cursor: Cursor = { piece: first, exitId: 'b' };
  const switched = builder.attachMated(switchType, cursor.piece, cursor.exitId, 'stem');
  if (!switched) return null;
  const diverge = unusedExit(builder, switched.piece, 'diverge');
  const main = unusedExit(builder, switched.piece, 'main');
  if (!diverge || !main) return null;

  const y = builder.attachMated('switch_y', switched.piece, diverge, 'stem');
  if (!y) return null;
  const left = unusedExit(builder, y.piece, 'left');
  const right = unusedExit(builder, y.piece, 'right');
  if (!left || !right) return null;
  if (!builder.attachMated('buffer_stop', y.piece, left, 'a')) return null;
  if (!builder.attachMated('buffer_stop', y.piece, right, 'a')) return null;

  cursor = { piece: switched.piece, exitId: main };
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 2; i += 1) {
    const next = attachThrough(builder, cursor, 'straight_medium');
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }

  return finishMotif(builder, inventory, table, 'Yard branches', undefined);
}

/** Hill loop. Any level track between the ramps is on risers, so it is supported. */
export function buildHill(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  risers: number,
  templateId?: string,
): BuiltMotif | null {
  if (countOf(inventory, 'ramp_ascending') < 2) return null;
  if (countOf(inventory, 'curve_large') < 8) return null;
  if (countOf(inventory, 'straight_long') < 2) return null;
  if (countOf(inventory, 'riser_64') < risers) return null;
  if (countOf(inventory, 'straight_short') < risers) return null;

  const flipped = buildFlippedHill(inventory, table, ids, risers, templateId);
  if (flipped) return flipped;

  if (countOf(inventory, 'adapter_female_female') < 1) return null;
  if (countOf(inventory, 'adapter_male_male') < 1) return null;
  if (countOf(inventory, 'straight_short') < risers + 1) return null;

  const builder = new TrackBuilder(inventory, ids);
  const rampUp = builder.placeFirst('ramp_ascending', { x: 0, y: 0 });
  if (!rampUp) return null;
  let cursor: Cursor = { piece: rampUp, exitId: 'b' };

  for (let i = 0; i < risers; i += 1) {
    const next = attachThrough(builder, cursor, 'riser_64');
    if (!next) return null;
    cursor = next;
  }

  const down = builder.attachConnector(
    'ramp_ascending',
    cursor.piece,
    cursor.exitId,
    'b',
  );
  if (!down) return null;
  const lowExit = unusedExit(builder, down.piece, 'a');
  if (!lowExit) return null;
  const genderFix = builder.attachMated('adapter_male_male', down.piece, lowExit, 'a');
  if (!genderFix) return null;
  const adapterExit = unusedExit(builder, genderFix.piece, 'b');
  if (!adapterExit) return null;
  cursor = { piece: genderFix.piece, exitId: adapterExit };

  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }
  for (const typeId of lowerSide(risers)) {
    const next = attachThrough(builder, cursor, typeId);
    if (!next) return null;
    cursor = next;
  }
  const closer = attachThrough(builder, cursor, 'straight_short');
  if (!closer) return null;
  cursor = closer;
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }

  return finishMotif(builder, inventory, table, 'Hill loop', templateId);
}

function buildFlippedHill(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  risers: number,
  templateId?: string,
): BuiltMotif | null {
  const builder = new TrackBuilder(inventory, ids);
  const rampUp = builder.placeFirst('ramp_ascending', { x: 0, y: 0 });
  if (!rampUp) return null;
  let cursor: Cursor = { piece: rampUp, exitId: 'b' };
  for (let i = 0; i < risers; i += 1) {
    const next = attachThrough(builder, cursor, 'riser_64');
    if (!next) return null;
    cursor = next;
  }
  const down = builder.attach('ramp_ascending', cursor.piece, cursor.exitId, 'a', true);
  if (!down) return null;
  const downExit = unusedExit(builder, down, 'b');
  if (!downExit) return null;
  cursor = { piece: down, exitId: downExit };
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }
  for (const typeId of lowerSide(risers)) {
    const next = attachThrough(builder, cursor, typeId);
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }
  return finishMotif(builder, inventory, table, 'Hill loop', templateId);
}

/** Table-level side opposite the ramps: two long straights match the ramp pair. */
function lowerSide(risers: number): string[] {
  return [
    'straight_long',
    'straight_long',
    ...Array.from({ length: risers }, () => 'straight_short'),
  ];
}

export function buildPackedOval(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
): BuiltMotif | null {
  if (countOf(inventory, 'curve_large') < 8) return null;
  const side: string[] = [];
  const budget = { ...inventory };
  budget.curve_large = (budget.curve_large ?? 0) - 8;
  for (const typeId of STRAIGHTS) {
    while ((budget[typeId] ?? 0) >= 2 && side.length < 4) {
      side.push(typeId);
      budget[typeId] = (budget[typeId] ?? 0) - 2;
    }
  }
  while (side.length > 0) {
    const motif = buildOval(
      inventory,
      table,
      ids,
      'curve_large',
      side,
      side,
      'Packed oval',
    );
    if (motif) return motif;
    side.pop();
  }
  return buildOval(inventory, table, ids, 'curve_large', [], [], 'Packed oval');
}

function buildLobe(
  builder: TrackBuilder,
  crossing: PlacedPiece,
  startConnector: string,
  curveType: string,
  straightType: string,
  flipCurves: boolean,
  curvesPerLobe = 6,
): boolean {
  const start = builder.attachMated(straightType, crossing, startConnector);
  if (!start) return false;
  const startExit = unusedExit(builder, start.piece);
  if (!startExit) return false;
  let cursor: Cursor = {
    piece: start.piece,
    exitId: startExit,
  };
  for (let i = 0; i < curvesPerLobe; i += 1) {
    const next = attachThrough(builder, cursor, curveType, flipCurves);
    if (!next) return false;
    cursor = next;
  }
  const last = builder.attachMated(straightType, cursor.piece, cursor.exitId);
  return Boolean(last);
}

function attachSpur(
  builder: TrackBuilder,
  switchPiece: PlacedPiece,
  divergeId: string,
): boolean {
  const stops = ['buffer_stop', 'buffer_40', 'engine_shed_track'].filter((typeId) =>
    builder.canTake(typeId),
  );
  if (builder.canTake('straight_short')) {
    const straight = builder.attachMated('straight_short', switchPiece, divergeId, 'a');
    if (straight) {
      const exit = unusedExit(builder, straight.piece, 'b');
      if (exit) {
        for (const stop of stops) {
          if (builder.attachMated(stop, straight.piece, exit, 'a')) return true;
        }
      }
    }
  }
  for (const stop of stops) {
    if (builder.attachMated(stop, switchPiece, divergeId, 'a')) return true;
  }
  return false;
}

function resolveCurve(
  inventory: Inventory,
  curveType: string,
): { typeId: string; flipped: boolean } | null {
  if (countOf(inventory, curveType) >= 8) return { typeId: curveType, flipped: false };
  const right = curveType === 'curve_small' ? 'curve_small_right' : 'curve_large_right';
  if (countOf(inventory, right) >= 8) return { typeId: right, flipped: true };
  return null;
}

export function buildBridgeOval(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId?: string,
): BuiltMotif | null {
  if (countOf(inventory, 'bridge_arch') >= 2) {
    return buildOval(
      inventory,
      table,
      ids,
      'curve_large',
      ['bridge_arch'],
      ['bridge_arch'],
      'Bridge oval',
      templateId,
    );
  }
  if (
    countOf(inventory, 'bridge_arch') >= 1 &&
    countOf(inventory, 'straight_long') >= 1
  ) {
    return buildOval(
      inventory,
      table,
      ids,
      'curve_large',
      ['bridge_arch'],
      ['straight_long'],
      'Bridge oval',
      templateId,
    );
  }
  if (countOf(inventory, 'bridge_tied_arch') >= 2) {
    return buildOval(
      inventory,
      table,
      ids,
      'curve_large',
      ['bridge_tied_arch'],
      ['bridge_tied_arch'],
      'Bridge oval',
      templateId,
    );
  }
  return null;
}

export function buildRiserHill(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId?: string,
): BuiltMotif | null {
  if (countOf(inventory, 'riser_64') < 1) return null;
  if (countOf(inventory, 'ramp_ascending') < 2) return null;
  if (
    countOf(inventory, 'curve_large') < 8 &&
    countOf(inventory, 'curve_large_right') < 8
  ) {
    return null;
  }
  if (countOf(inventory, 'adapter_female_female') < 1) return null;
  if (countOf(inventory, 'adapter_male_male') < 1) return null;
  if (countOf(inventory, 'straight_long') < 3) return null;

  const curve = resolveCurve(inventory, 'curve_large');
  if (!curve) return null;
  const builder = new TrackBuilder(inventory, ids);
  const rampUp = builder.placeFirst('ramp_ascending', { x: 0, y: 0 });
  if (!rampUp) return null;
  let cursor: Cursor = { piece: rampUp, exitId: 'b' };
  const riser = attachThrough(builder, cursor, 'riser_64');
  if (!riser) return null;
  cursor = riser;

  const down = builder.attachConnector(
    'ramp_ascending',
    cursor.piece,
    cursor.exitId,
    'b',
  );
  if (!down) return null;
  const lowExit = unusedExit(builder, down.piece, 'a');
  if (!lowExit) return null;
  const genderFix = builder.attachMated('adapter_male_male', down.piece, lowExit, 'a');
  if (!genderFix) return null;
  const adapterExit = unusedExit(builder, genderFix.piece, 'b');
  if (!adapterExit) return null;
  cursor = { piece: genderFix.piece, exitId: adapterExit };

  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, curve.typeId, curve.flipped);
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 3; i += 1) {
    const next = attachThrough(builder, cursor, 'straight_long');
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, curve.typeId, curve.flipped);
    if (!next) return null;
    cursor = next;
  }
  return finishMotif(builder, inventory, table, 'Riser hill', templateId);
}

export function buildShedSiding(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  templateId?: string,
): BuiltMotif | null {
  if (countOf(inventory, 'engine_shed_track') < 1) return null;
  if (countOf(inventory, 'curve_large') < 8) return null;
  if (countOf(inventory, 'straight_medium') < 3) return null;
  const switchType =
    countOf(inventory, 'switch_left') > 0
      ? 'switch_left'
      : countOf(inventory, 'switch_right') > 0
        ? 'switch_right'
        : null;
  if (!switchType) return null;

  const builder = new TrackBuilder(inventory, ids);
  const first = builder.placeFirst('straight_medium', { x: 0, y: 0 });
  if (!first) return null;
  let cursor: Cursor = { piece: first, exitId: 'b' };
  const switched = builder.attachMated(switchType, cursor.piece, cursor.exitId, 'stem');
  if (!switched) return null;
  const diverge = unusedExit(builder, switched.piece, 'diverge');
  const main = unusedExit(builder, switched.piece, 'main');
  if (!diverge || !main) return null;
  if (!builder.attachMated('engine_shed_track', switched.piece, diverge, 'a'))
    return null;
  cursor = { piece: switched.piece, exitId: main };
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 2; i += 1) {
    const next = attachThrough(builder, cursor, 'straight_medium');
    if (!next) return null;
    cursor = next;
  }
  for (let i = 0; i < 4; i += 1) {
    const next = attachThrough(builder, cursor, 'curve_large');
    if (!next) return null;
    cursor = next;
  }
  return finishMotif(builder, inventory, table, 'Shed siding', templateId);
}

function attachThrough(
  builder: TrackBuilder,
  cursor: Cursor,
  typeId: string,
  flipped = false,
): Cursor | null {
  const preferredEnter = typeId.startsWith('switch_')
    ? 'stem'
    : typeId === 'buffer_stop'
      ? 'a'
      : undefined;
  const attached = builder.attachMated(
    typeId,
    cursor.piece,
    cursor.exitId,
    preferredEnter,
    flipped,
  );
  if (!attached) return null;
  const preferredExit = typeId.startsWith('switch_') ? 'main' : 'b';
  // The last piece of a loop can mate immediately, leaving no open exit.
  const exitId = unusedExit(builder, attached.piece, preferredExit) ?? '';
  return { piece: attached.piece, exitId };
}

export function finishMotif(
  builder: TrackBuilder,
  inventory: Inventory,
  table: TableSize,
  name: string,
  templateId?: string,
): BuiltMotif | null {
  let layout = builder.finish(name, table);
  layout = {
    ...layout,
    connections: rebuildConnections(layout.pieces),
  };
  layout = closeOpenEnds(layout);
  layout = centerLayout(layout);
  if (!layoutIsValid(layout, inventory)) return null;
  const motif: BuiltMotif = { name, layout };
  if (templateId) motif.templateId = templateId;
  return motif;
}

function firstExit(piece: PlacedPiece): string {
  const male = geometryOf(piece).connectors.find(
    (connector) => connector.gender === 'male',
  );
  return male?.id ?? 'b';
}

function curveLabel(curve: string): string {
  return curve === 'curve_small' ? 'Compact' : 'Classic';
}

function straightCombos(inventory: Inventory, maxLen: number): string[][] {
  const combos: string[][] = [];
  for (const typeId of STRAIGHTS) {
    const owned = countOf(inventory, typeId);
    const maxSide = Math.min(maxLen, Math.floor(owned / 2));
    for (let n = 1; n <= maxSide; n += 1) {
      combos.push(Array.from({ length: n }, () => typeId));
    }
  }
  return combos;
}
