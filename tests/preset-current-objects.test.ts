// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { listPieceTypes, tryGetPieceType } from '../src/catalog/catalog';
import { geometryOf } from '../src/catalog/geometry';
import { OBJECT_PRESETS, presetOf } from '../src/layout/objects';
import {
  buildBridgeLayout,
  buildFigureEightLayout,
  buildOvalLayout,
  buildOverUnderLayout,
  buildRampDemoLayout,
  buildTunnelLayout,
} from '../src/layout/samples';
import type { Layout } from '../src/layout/types';
import { validateLayout, type LayoutIssueCode } from '../src/layout/validate';
import { READY_LAYOUTS } from '../src/presets/ready';
import { suggestLayouts } from '../src/suggest/engine';

const OFFICIAL_READY_LAYOUTS = READY_LAYOUTS.filter(
  (entry) => entry.group === 'official-set',
);
const DESTINATION_READY_LAYOUTS = READY_LAYOUTS.filter(
  (entry) => entry.group === 'destination',
);

const RETIRED_OBJECT_PRESET_IDS = new Set(
  OBJECT_PRESETS.filter((preset) => preset.retired).map((preset) => preset.id),
);

const FULL_INVENTORY = Object.fromEntries(
  listPieceTypes().map((piece) => [piece.id, 12]),
);

const SUGGESTION_SEEDS = [1, 7, 42] as const;

interface SampleEntry {
  name: string;
  build: () => Layout;
  /** Open demo snippets intentionally leave track ends open (and ramp rise unrisered). */
  allowedIssueCodes: readonly LayoutIssueCode[];
}

const SAMPLE_LAYOUTS: readonly SampleEntry[] = [
  { name: 'oval', build: buildOvalLayout, allowedIssueCodes: [] },
  { name: 'figure-8', build: buildFigureEightLayout, allowedIssueCodes: [] },
  {
    name: 'ramp rise',
    build: buildRampDemoLayout,
    allowedIssueCodes: ['open_end', 'unsupported_elevated'],
  },
  {
    name: 'ramp to bridge',
    build: buildBridgeLayout,
    allowedIssueCodes: ['open_end'],
  },
  {
    name: 'over and under',
    build: buildOverUnderLayout,
    allowedIssueCodes: ['open_end'],
  },
  {
    name: 'tunnel under bridge',
    build: buildTunnelLayout,
    allowedIssueCodes: ['open_end'],
  },
];

function assertNoRetiredObjects(layout: Layout, label: string): void {
  const retiredObjects = layout.objects
    .filter((object) => {
      const preset = presetOf(object);
      return preset.retired === true || RETIRED_OBJECT_PRESET_IDS.has(preset.id);
    })
    .map((object) => `${object.kind}:${object.name} (${presetOf(object).id})`);
  expect(retiredObjects, `${label} uses retired table object presets`).toEqual([]);
}

function assertNoRetiredPieces(layout: Layout, label: string): void {
  const retiredPieces = layout.pieces
    .filter((piece) => {
      const type = tryGetPieceType(piece.typeId);
      return !type || type.retired === true;
    })
    .map((piece) => piece.typeId);
  expect(retiredPieces, `${label} uses retired or unknown catalog piece types`).toEqual(
    [],
  );
}

function assertCurrentSpecialPieces(layout: Layout, label: string): void {
  for (const piece of layout.pieces) {
    if (piece.typeId === 'bridge_lifting') {
      const geometry = geometryOf(piece);
      const connectorsById = new Map(
        geometry.connectors.map((connector) => [connector.id, connector]),
      );
      expect(
        [...connectorsById.keys()].sort(),
        `${label} bridge_lifting (${piece.id}) must have current one-piece connectors`,
      ).toEqual(['a', 'a_lower', 'b', 'b_lower']);
      expect(
        connectorsById.get('a')?.gender,
        `${label} bridge_lifting (${piece.id}) connector a must be male (peg at hut end)`,
      ).toBe('male');
      expect(
        connectorsById.get('b')?.gender,
        `${label} bridge_lifting (${piece.id}) connector b must be female`,
      ).toBe('female');
      expect(
        connectorsById.get('a_lower')?.gender,
        `${label} bridge_lifting (${piece.id}) connector a_lower must be female`,
      ).toBe('female');
      expect(
        connectorsById.get('b_lower')?.gender,
        `${label} bridge_lifting (${piece.id}) connector b must be female`,
      ).toBe('female');
      expect(
        geometry.routes.map((route) => route.id),
        `${label} bridge_lifting (${piece.id}) must include both deck and lower routes`,
      ).toEqual(['through', 'lower']);
    }

    if (piece.typeId === 'dest_sawmill') {
      const geometry = geometryOf(piece);
      const connectorIds = geometry.connectors.map((connector) => connector.id);
      expect(
        [...connectorIds].sort(),
        `${label} dest_sawmill (${piece.id}) must have current connectors`,
      ).toEqual(['a2_lower', 'a_lower', 'a_upper', 'b_upper']);
      expect(
        connectorIds,
        `${label} dest_sawmill (${piece.id}) must not keep old right peg b_lower`,
      ).not.toContain('b_lower');
    }
  }
}

function assertCurrentLayout(
  layout: Layout,
  label: string,
  allowedIssueCodes: readonly LayoutIssueCode[] = [],
): void {
  const unexpectedIssues = validateLayout(layout).filter(
    (issue) => !allowedIssueCodes.includes(issue.code),
  );
  expect(unexpectedIssues, `${label} failed validateLayout`).toEqual([]);
  assertNoRetiredPieces(layout, label);
  assertCurrentSpecialPieces(layout, label);
  assertNoRetiredObjects(layout, label);
}

describe('preset and suggestion layouts use only current objects and geometry', () => {
  it('covers every READY_LAYOUTS entry across official sets and destinations', () => {
    expect(OFFICIAL_READY_LAYOUTS.length).toBeGreaterThan(0);
    expect(DESTINATION_READY_LAYOUTS.length).toBeGreaterThan(0);
    expect(OFFICIAL_READY_LAYOUTS.length + DESTINATION_READY_LAYOUTS.length).toBe(
      READY_LAYOUTS.length,
    );
  });

  describe('official set ready layouts', () => {
    it.each(OFFICIAL_READY_LAYOUTS)(
      '$id validates cleanly with current objects and geometry',
      (entry) => {
        const layout = entry.build();
        assertCurrentLayout(layout, `ready:${entry.id}`);
      },
    );
  });

  describe('destination ready layouts', () => {
    // Destination layouts are expected to use integrated track pieces (dest_*) and
    // current table objects only. Until destination plans are converted off retired
    // OBJECT_PRESETS (water_tower, signal_house, crane, grain_mill, sawmill), the
    // retired-object assertion below will intentionally fail on unconverted plans.
    it.each(DESTINATION_READY_LAYOUTS)(
      '$id validates cleanly with current objects and geometry',
      (entry) => {
        const layout = entry.build();
        assertCurrentLayout(layout, `ready:${entry.id}`);
      },
    );
  });

  describe('sample layouts', () => {
    it.each(SAMPLE_LAYOUTS)(
      '$name uses current objects, pieces, and geometry',
      ({ name, build, allowedIssueCodes }) => {
        const layout = build();
        assertCurrentLayout(layout, `sample:${name}`, allowedIssueCodes);
      },
    );
  });

  describe('suggested layouts from a full inventory', () => {
    it.each(SUGGESTION_SEEDS)(
      'seed %i produces valid layouts with current objects and geometry',
      (seed) => {
        const suggestions = suggestLayouts(FULL_INVENTORY, {
          seed,
          maxResults: 20,
          timeBudgetMs: 600,
        });
        expect(suggestions.length).toBeGreaterThan(0);
        for (const suggestion of suggestions) {
          assertCurrentLayout(
            suggestion.layout,
            `suggest(seed=${seed}):${suggestion.name}`,
          );
        }
      },
    );
  });
});
