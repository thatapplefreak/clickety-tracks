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
import type { Inventory } from './types';

export interface TemplateDef {
  id: string;
  name: string;
  /** Generic description; labels stay free of brand names. */
  description: string;
}

export const TEMPLATES: TemplateDef[] = [
  {
    id: 'starter-oval',
    name: 'Starter oval',
    description: 'Eight large curves forming a closed loop.',
  },
  {
    id: 'long-oval',
    name: 'Long oval',
    description: 'Eight large curves with matching straights on both sides.',
  },
  {
    id: 'compact-loop',
    name: 'Compact loop',
    description: 'Eight short curves for a small table.',
  },
  {
    id: 'figure-eight',
    name: 'Figure eight',
    description: 'Two lobes sharing a 4-way crossing.',
  },
  {
    id: 'station-siding',
    name: 'Station siding',
    description: 'A closed oval with a switch and a buffer-stop spur.',
  },
  {
    id: 'hill-loop',
    name: 'Hill loop',
    description: 'A closed loop that climbs one ramp and descends the other.',
  },
];

export function buildTemplates(
  inventory: Inventory,
  table: TableSize,
  ids: BuilderIds,
): BuiltMotif[] {
  const built: BuiltMotif[] = [];
  const add = (motif: BuiltMotif | null) => {
    if (motif) built.push(motif);
  };

  add(
    buildOval(
      inventory,
      table,
      ids,
      'curve_large',
      [],
      [],
      'Starter oval',
      'starter-oval',
    ),
  );

  if (countOf(inventory, 'straight_long') >= 4) {
    add(
      buildOval(
        inventory,
        table,
        ids,
        'curve_large',
        ['straight_long', 'straight_long'],
        ['straight_long', 'straight_long'],
        'Long oval',
        'long-oval',
      ),
    );
  }

  add(
    buildOval(
      inventory,
      table,
      ids,
      'curve_small',
      [],
      [],
      'Compact loop',
      'compact-loop',
    ),
  );

  add(
    buildFigureEight(
      inventory,
      table,
      ids,
      'curve_large',
      'straight_medium',
      'figure-eight',
    ),
  );

  add(buildSiding(inventory, table, ids, 'curve_large', 'station-siding'));
  add(buildHill(inventory, table, ids, 0, 'hill-loop'));
  return built;
}
