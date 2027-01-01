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

function buildClassicSet(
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
      return null;
  }
}
