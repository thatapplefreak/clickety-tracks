// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { TableSize } from '../layout/types';
import type { BuilderIds } from './builder';
import { countOf } from './inventory';
import {
  buildFigureEight,
  buildHill,
  buildOval,
  buildSiding,
  type BuiltMotif,
} from './motifs';
import { buildPassingLoop } from './passing';
import { buildOfficialLayout } from './official';
import { OFFICIAL_LAYOUTS } from './official-layouts';
import { SET_BUILDERS } from './set-motifs';
import type { Inventory, UnlockAdd } from './types';

export interface ClassicSet {
  id: string;
  name: string;
  description: string;
  /** Plain-text product family labels only. */
  brandLabels: string[];
  required: UnlockAdd[];
}

export interface ClassicSetReport {
  id: string;
  name: string;
  description: string;
  brandLabels: string[];
  missing: UnlockAdd[];
  buildable: boolean;
}

export const CLASSIC_SETS: ClassicSet[] = [
  {
    id: 'starter-oval',
    name: 'Starter oval',
    description: 'Eight large curves forming the usual first closed loop.',
    brandLabels: ['wooden starter set', 'BRIO starter', 'Thomas starter'],
    required: [{ typeId: 'curve_large', quantity: 8 }],
  },
  {
    id: 'long-oval',
    name: 'Long oval',
    description: 'Starter oval stretched with matching straights on both sides.',
    brandLabels: ['wooden starter set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'straight_long', quantity: 4 },
    ],
  },
  {
    id: 'compact-loop',
    name: 'Compact loop',
    description: 'Eight short curves for a small table.',
    brandLabels: ['wooden starter set'],
    required: [{ typeId: 'curve_small', quantity: 8 }],
  },
  {
    id: 'figure-eight',
    name: 'Figure eight',
    description: 'Two lobes sharing a 4-way crossing.',
    brandLabels: ['wooden figure-eight set'],
    required: [
      { typeId: 'crossing', quantity: 1 },
      { typeId: 'curve_large', quantity: 12 },
      { typeId: 'straight_medium', quantity: 4 },
    ],
  },
  {
    id: 'station-siding',
    name: 'Station siding',
    description: 'Oval with a switch and a buffer-stop spur.',
    brandLabels: ['wooden starter set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'straight_medium', quantity: 3 },
      { typeId: 'straight_short', quantity: 1 },
      { typeId: 'switch_left', quantity: 1 },
      { typeId: 'buffer_stop', quantity: 1 },
    ],
  },
  {
    id: 'passing-loop',
    name: 'Passing loop',
    description: 'Oval with a siding that leaves and rejoins through switches.',
    brandLabels: ['wooden expansion set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'curve_small', quantity: 4 },
      { typeId: 'switch_left', quantity: 2 },
      { typeId: 'straight_medium', quantity: 2 },
      { typeId: 'straight_long', quantity: 2 },
      { typeId: 'adapter_female_female', quantity: 1 },
    ],
  },
  {
    id: 'hill-loop',
    name: 'Hill loop',
    description: 'Closed loop that climbs one ramp and descends the other.',
    brandLabels: ['wooden bridge set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'ramp_ascending', quantity: 2 },
      { typeId: 'straight_long', quantity: 2 },
    ],
  },
  {
    id: 'short-oval',
    name: 'Short oval',
    description: 'Starter oval with one 4 inch straight on each side.',
    brandLabels: ['Thomas starter', 'Thomas oval set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'straight_4in', quantity: 2 },
    ],
  },
  {
    id: 'grand-oval',
    name: 'Grand oval',
    description:
      'Long oval with four 8 inch straights on each side, sized to ring a tree.',
    brandLabels: ['Thomas around the tree set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'straight_8in', quantity: 8 },
    ],
  },
  {
    id: 'rounded-loop',
    name: 'Rounded loop',
    description: 'Small loop that alternates pairs of large and short curves.',
    brandLabels: ['BRIO travel circle set'],
    required: [
      { typeId: 'curve_large', quantity: 4 },
      { typeId: 'curve_small', quantity: 4 },
    ],
  },
  {
    id: 'bridge-loop',
    name: 'Bridge loop',
    description: 'Oval with a bridge deck on one side and a long straight on the other.',
    brandLabels: ['wooden bridge set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'bridge_arch', quantity: 1 },
      { typeId: 'straight_long', quantity: 1 },
    ],
  },
  {
    id: 'engine-shed-loop',
    name: 'Engine shed loop',
    description: 'Oval with a switch that leads out to an engine shed.',
    brandLabels: ['Thomas 22 piece starter set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'switch_left', quantity: 1 },
      { typeId: 'straight_6in', quantity: 1 },
      { typeId: 'straight_4in', quantity: 1 },
      { typeId: 'engine_shed_track', quantity: 1 },
    ],
  },
  {
    id: 'shortcut-loop',
    name: 'Shortcut loop',
    description:
      'Oval with two short switches and an S-shaped shortcut across the middle.',
    brandLabels: ['Thomas circus set', 'Thomas winter wonderland set'],
    required: [
      { typeId: 'curve_large', quantity: 8 },
      { typeId: 'curve_small', quantity: 4 },
      { typeId: 'switch_left_short', quantity: 2 },
      { typeId: 'adapter_female_female', quantity: 1 },
    ],
  },
  {
    id: 'compact-figure-eight',
    name: 'Compact figure eight',
    description: 'Figure eight of short curves around a 4-way crossing.',
    brandLabels: ['Thomas figure-eight track pack'],
    required: [
      { typeId: 'crossing', quantity: 1 },
      { typeId: 'curve_small', quantity: 12 },
      { typeId: 'straight_2in', quantity: 4 },
    ],
  },
  {
    id: 'mixed-figure-eight',
    name: 'Mixed-curve figure eight',
    description: 'Figure eight with large and short curves in each lobe.',
    brandLabels: ['Thomas and Toby set'],
    required: [
      { typeId: 'crossing', quantity: 1 },
      { typeId: 'curve_small', quantity: 8 },
      { typeId: 'curve_large', quantity: 4 },
      { typeId: 'straight_6in', quantity: 4 },
      { typeId: 'straight_2in', quantity: 2 },
    ],
  },
  {
    id: 'over-under-eight',
    name: 'Over-under figure eight',
    description: 'Figure eight that climbs two ramps and crosses itself on a bridge.',
    brandLabels: ['BRIO city train set', 'wooden bridge figure-eight set'],
    required: [
      { typeId: 'curve_large', quantity: 12 },
      { typeId: 'ramp_ascending', quantity: 2 },
      { typeId: 'bridge_arch', quantity: 1 },
      { typeId: 'straight_long', quantity: 2 },
      { typeId: 'straight_short', quantity: 2 },
    ],
  },
  ...OFFICIAL_LAYOUTS,
];

export function reportClassicSets(inventory: Inventory): ClassicSetReport[] {
  return CLASSIC_SETS.map((set) => {
    const missing = set.required
      .map((item) => ({
        typeId: item.typeId,
        quantity: Math.max(0, item.quantity - countOf(inventory, item.typeId)),
      }))
      .filter((item) => item.quantity > 0);
    return {
      id: set.id,
      name: set.name,
      description: set.description,
      brandLabels: set.brandLabels,
      missing,
      buildable: missing.length === 0,
    };
  });
}

export function buildClassicSets(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  deadline: number,
): BuiltMotif[] {
  const built: BuiltMotif[] = [];
  const add = (motif: BuiltMotif | null) => {
    if (motif) built.push(motif);
  };
  for (const set of CLASSIC_SETS) {
    if (Date.now() > deadline) break;
    add(buildClassicSet(set.id, inventory, table, ids, deadline));
  }
  return built;
}

/** Build one classic set from the pieces in `inventory`, or null when it does not fit. */
export function buildClassicSet(
  id: string,
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
  _deadline: number,
): BuiltMotif | null {
  switch (id) {
    case 'starter-oval':
      return buildOval(inventory, table, ids, 'curve_large', [], [], 'Starter oval', id);
    case 'long-oval':
      return buildOval(
        inventory,
        table,
        ids,
        'curve_large',
        ['straight_long', 'straight_long'],
        ['straight_long', 'straight_long'],
        'Long oval',
        id,
      );
    case 'compact-loop':
      return buildOval(inventory, table, ids, 'curve_small', [], [], 'Compact loop', id);
    case 'figure-eight':
      return buildFigureEight(
        inventory,
        table,
        ids,
        'curve_large',
        'straight_medium',
        id,
      );
    case 'station-siding':
      return buildSiding(inventory, table, ids, 'curve_large', id);
    case 'passing-loop':
      return buildPassingLoop(inventory, table, ids, id);
    case 'hill-loop':
      return buildHill(inventory, table, ids, 0, id);
    default:
      return (
        SET_BUILDERS[id]?.(inventory, table, ids, id) ??
        buildOfficialLayout(id, inventory, table, ids)
      );
  }
}
