// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { listPieceTypes, tryGetPieceType } from '../src/catalog/catalog';
import { TRACK_WIDTH_MM } from '../src/catalog/dimensions';
import { geometryOf } from '../src/catalog/geometry';
import { routeLength, sampleRoute } from '../src/geometry/paths';
import { transformSegments } from '../src/geometry/pose';
import {
  BARREL_LOADER_CHUTE,
  coversTrack,
  OBJECT_PRESETS,
  presetOf,
} from '../src/layout/objects';
import {
  buildBridgeLayout,
  buildFigureEightLayout,
  buildOvalLayout,
  buildOverUnderLayout,
  buildRampDemoLayout,
  buildTunnelLayout,
} from '../src/layout/samples';
import type { Layout, SceneObject } from '../src/layout/types';
import { validateLayout, type LayoutIssueCode } from '../src/layout/validate';
import { READY_LAYOUTS } from '../src/presets/ready';
import { BUILDING_MODELS } from '../src/render3d/buildings';
import { PAINT } from '../src/render3d/paint';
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

/** Red of the barrel loader's chute in the 3D model. */
const CHUTE_RED = 0x8e1f2a;
/** Chute may be this far off pointing straight at the rail, degrees. */
const LOADER_FACING_TOLERANCE_DEG = 30;
/** Most room between the end of the chute and the side of the rail, millimetres. */
const LOADER_MAX_GAP_MM = 40;

/** Box around the parts of a model in one colour, in Three.js model millimetres. */
function boxOfColour(
  parts: { geometry: THREE.BufferGeometry; color: number }[],
  color: number,
) {
  const box = new THREE.Box3();
  for (const part of parts.filter((item) => item.color === color)) {
    part.geometry.computeBoundingBox();
    box.union(part.geometry.boundingBox!);
  }
  return box;
}

/** Nearest point on the middle of any track in the layout, with its heading. */
function nearestTrack(layout: Layout, x: number, y: number) {
  let best = { x: 0, y: 0, heading: 0, distMm: Infinity };
  for (const piece of layout.pieces) {
    for (const route of geometryOf(piece).routes) {
      const segments = transformSegments(piece, route.segments);
      const length = routeLength(segments);
      const steps = Math.max(1, Math.ceil(length));
      for (let i = 0; i <= steps; i += 1) {
        const { position, heading } = sampleRoute(segments, (length * i) / steps);
        const distMm = Math.hypot(position.x - x, position.y - y);
        if (distMm < best.distMm) best = { ...position, heading, distMm };
      }
    }
  }
  return best;
}

/** A point given in the loader's own millimetres, on the table. */
function onTable(object: SceneObject, local: { x: number; y: number }) {
  const cos = Math.cos(object.rotation);
  const sin = Math.sin(object.rotation);
  return {
    x: object.x + local.x * cos - local.y * sin,
    y: object.y + local.x * sin + local.y * cos,
  };
}

/** Each barrel loader has its red chute pointing straight at the rail beside it. */
function assertBarrelLoadersFaceTrack(layout: Layout, label: string): number {
  const loaders = layout.objects.filter(
    (object) => presetOf(object).id === 'barrel_loader',
  );
  for (const loader of loaders) {
    const name = `${label} barrel loader at (${loader.x}, ${loader.y})`;
    const red = { x: -Math.cos(loader.rotation), y: -Math.sin(loader.rotation) };
    const chute = onTable(loader, BARREL_LOADER_CHUTE);
    const tip = onTable(loader, {
      x: BARREL_LOADER_CHUTE.tipX,
      y: BARREL_LOADER_CHUTE.y,
    });
    const rail = nearestTrack(layout, chute.x, chute.y);
    const toRail = Math.atan2(rail.y - chute.y, rail.x - chute.x);
    const off = Math.abs(
      Math.atan2(
        Math.sin(toRail - Math.atan2(red.y, red.x)),
        Math.cos(toRail - Math.atan2(red.y, red.x)),
      ),
    );
    expect(
      (off * 180) / Math.PI,
      `${name}: red chute must point at the nearest track`,
    ).toBeLessThan(LOADER_FACING_TOLERANCE_DEG);
    // Perpendicular to the rail: the chute points across it, not along it.
    const along = Math.abs(
      red.x * Math.cos(rail.heading) + red.y * Math.sin(rail.heading),
    );
    expect(along, `${name}: red chute must cross the rail`).toBeLessThan(
      Math.sin((LOADER_FACING_TOLERANCE_DEG * Math.PI) / 180),
    );
    const gap = nearestTrack(layout, tip.x, tip.y).distMm - TRACK_WIDTH_MM / 2;
    expect(gap, `${name}: must stand beside the track, not on it`).toBeGreaterThan(0);
    expect(gap, `${name}: must stand close to the track`).toBeLessThan(LOADER_MAX_GAP_MM);
    expect(coversTrack(layout, loader), `${name}: must not cover track`).toBe(false);
  }
  return loaders.length;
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
  assertBarrelLoadersFaceTrack(layout, label);
}

describe('preset and suggestion layouts use only current objects and geometry', () => {
  it('covers every READY_LAYOUTS entry across official sets and destinations', () => {
    expect(OFFICIAL_READY_LAYOUTS.length).toBeGreaterThan(0);
    expect(DESTINATION_READY_LAYOUTS.length).toBeGreaterThan(0);
    expect(OFFICIAL_READY_LAYOUTS.length + DESTINATION_READY_LAYOUTS.length).toBe(
      READY_LAYOUTS.length,
    );
  });

  it('puts the barrel loader chute at its local -X end, with the barrels behind it', () => {
    const parts = BUILDING_MODELS.barrel_loader();
    const chute = boxOfColour(parts, CHUTE_RED).getCenter(new THREE.Vector3());
    const chuteBox = boxOfColour(parts, CHUTE_RED);
    const barrels = boxOfColour(parts, PAINT.yellow);
    // Three.js X is the layout's local X; Three.js Z is the layout's local -Y.
    expect(chute.x).toBeCloseTo(BARREL_LOADER_CHUTE.x, 0);
    expect(-chute.z).toBeCloseTo(BARREL_LOADER_CHUTE.y, 0);
    expect(chuteBox.min.x).toBeGreaterThanOrEqual(BARREL_LOADER_CHUTE.tipX - 1);
    const { widthMm } = OBJECT_PRESETS.find((preset) => preset.id === 'barrel_loader')!;
    expect(BARREL_LOADER_CHUTE.tipX).toBe(-widthMm / 2);
    // The barrels stand farther from the track than the end of the chute.
    expect(barrels.min.x).toBeGreaterThan(chuteBox.min.x);
    expect(barrels.getCenter(new THREE.Vector3()).z).toBeGreaterThan(0);
  });

  it('checks the barrel loaders of the ready layouts', () => {
    const count = READY_LAYOUTS.reduce(
      (total, entry) =>
        total + assertBarrelLoadersFaceTrack(entry.build(), `ready:${entry.id}`),
      0,
    );
    expect(count).toBeGreaterThanOrEqual(6);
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
    // Destination layouts use integrated dest_ pieces and current table objects only.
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
