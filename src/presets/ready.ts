// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { newId } from '../layout/ids';
import type { Layout } from '../layout/types';
import { buildOfficialLayout, officialCredit } from '../suggest/official';
import { followEachOther } from '../suggest/follow';
import { OFFICIAL_LAYOUTS, type OfficialLayout } from '../suggest/official-layouts';
import type { OfficialCredit, UnlockAdd } from '../suggest/types';
import { DESTINATION_LAYOUTS, PLAY_TABLE } from './destinations';

interface ReadyBase {
  id: string;
  name: string;
  description: string;
  build: () => Layout;
}

/** A layout the maker pictured for a boxed set. */
export interface ReadyOfficialLayout extends ReadyBase {
  group: 'official-set';
  official: OfficialCredit;
  /** Catalog sets that hold every piece. */
  setIds: string[];
  requiredPieces: UnlockAdd[];
}

export interface ReadyDestinationLayout extends ReadyBase {
  group: 'destination';
  piecesToAdd: UnlockAdd[];
}

export type ReadyLayout = ReadyOfficialLayout | ReadyDestinationLayout;

/** The groups in the order they are shown. */
export const READY_GROUPS: { id: ReadyLayout['group']; title: string }[] = [
  { id: 'official-set', title: 'Official set layouts' },
  { id: 'destination', title: 'Destination layouts' },
];

/** Every ready-made layout. Each opens on the same play table. */
export const READY_LAYOUTS: ReadyLayout[] = [
  ...OFFICIAL_LAYOUTS.map(readyOfficial),
  ...DESTINATION_LAYOUTS.map((item) => ({ group: 'destination' as const, ...item })),
];

function readyOfficial(entry: OfficialLayout): ReadyOfficialLayout {
  const { id, name, description, setIds, required } = entry;
  return {
    group: 'official-set',
    id,
    name,
    description,
    official: officialCredit(id)!,
    setIds,
    requiredPieces: required,
    build: () => {
      const pieces = Object.fromEntries(
        required.map((item) => [item.typeId, item.quantity]),
      );
      const built = buildOfficialLayout(id, pieces, PLAY_TABLE, { next: newId });
      if (!built) throw new Error(`Could not build ${name}`);
      return followEachOther({ ...built.layout, name });
    },
  };
}
