// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { z } from '../zod';
import { tryGetPieceType } from '../catalog/catalog';
import { CATALOG_REVISION, currentTypeId, geometryFromTypeId } from '../catalog/geometry';
import {
  hadOldDeckEnds,
  oldBridgeGeometry,
  upgradeLiftingBridges,
} from './bridgeUpgrade';
import { defaultCollection, emptyCollection } from './collection';
import { rebuildConnections, validateConnections } from './connections';
import { newId } from './ids';
import { detachOrphans } from './objects';
import { upgradeTSwitchCollection, upgradeTSwitches } from './tswitchUpgrade';
import { upgradeSawmills } from './upgrade';
import type {
  Collection,
  Layout,
  PieceGeometry,
  PlacedPiece,
  WorkspaceDocument,
} from './types';

export const MAX_IMPORT_BYTES = 1_500_000;
export const MAX_PIECES = 400;
export const MAX_LAYOUTS = 20;

const finite = z.number().finite();

const connectorSchema = z.object({
  id: z.string().min(1),
  x: finite,
  y: finite,
  z: finite,
  heading: finite,
  pitch: finite,
  gender: z.enum(['male', 'female']),
});

const geometrySchema = z.object({
  typeId: z.string().min(1),
  name: z.string(),
  category: z.enum([
    'straight',
    'curve',
    'switch',
    'crossing',
    'ramp',
    'adapter',
    'buffer',
    'bridge',
    'riser',
    'turntable',
    'station',
    'tunnel',
  ]),
  connectors: z.array(connectorSchema).min(1),
  routes: z.array(
    z.object({
      id: z.string(),
      from: z.string(),
      to: z.string(),
      via: z.enum(['through', 'main', 'diverge', 'left', 'right']),
      segments: z.array(
        z.union([
          z.object({
            kind: z.literal('line'),
            x1: finite,
            y1: finite,
            x2: finite,
            y2: finite,
          }),
          z.object({
            kind: z.literal('arc'),
            cx: finite,
            cy: finite,
            radius: finite.positive(),
            startAngle: finite,
            sweep: finite,
          }),
        ]),
      ),
    }),
  ),
  switchable: z.boolean(),
  defaultSwitch: z.enum(['main', 'diverge', 'left', 'right']).optional(),
  riseMm: finite.optional(),
  peakMm: finite.optional(),
  steepJoint: z.boolean().optional(),
  underpass: z.object({ fromMm: finite, toMm: finite }).nullable().optional(),
});

const pieceSchema = z.object({
  id: z.string().min(1),
  typeId: z.string().min(1),
  productId: z.string().optional(),
  x: finite,
  y: finite,
  z: finite,
  rotation: finite,
  pitch: finite,
  flipped: z.boolean(),
  switchState: z.enum(['main', 'diverge', 'left', 'right']).optional(),
  switchMode: z.enum(['manual', 'alternate']).optional(),
  raised: z.boolean().optional(),
  geometry: geometrySchema.optional(),
});

/** A colour as 0xRRGGBB. */
const paint = z.number().int().min(0).max(0xffffff);
/** A catalog vehicle id. Any id, so one from a newer version draws as its body. */
const vehicleId = z.string().max(80).optional();

const designVehicle = z.object({ body: z.string().max(40), color: paint, vehicleId });

const layoutSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  revision: z.number().int().nonnegative(),
  table: z.object({ widthMm: finite.positive(), depthMm: finite.positive() }),
  pieces: z.array(pieceSchema).max(MAX_PIECES),
  connections: z.array(
    z.object({
      id: z.string(),
      aPieceId: z.string(),
      aConnectorId: z.string(),
      bPieceId: z.string(),
      bConnectorId: z.string(),
      flexMm: finite.nonnegative(),
      flexRad: finite.nonnegative(),
    }),
  ),
  objects: z.array(
    z.object({
      id: z.string(),
      kind: z.enum(['building', 'scenery', 'destination']),
      name: z.string(),
      x: finite,
      y: finite,
      z: finite,
      rotation: finite,
      attachedTo: z
        .object({
          pieceId: z.string(),
          side: z.union([z.literal(1), z.literal(-1)]),
          alongMm: finite.optional(),
        })
        .optional(),
    }),
  ),
  trains: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      cars: z.array(
        z.object({
          kind: z.enum(['engine', 'car']),
          lengthMm: finite.positive(),
          // Any name, so a body from a newer version draws as the default one.
          body: z.string().max(40).optional(),
          color: paint.optional(),
          vehicleId,
        }),
      ),
      speedMmS: finite.positive().optional(),
      direction: z.union([z.literal(1), z.literal(-1)]).optional(),
      routing: z.enum(['set', 'alternate', 'random']).optional(),
      parked: z.boolean().optional(),
      designId: z.string().optional(),
    }),
  ),
  safeRunning: z.boolean().optional(),
});

// `format` keeps the app's first name, so files exported before the rename still open.
export const workspaceSchemaV2 = z.object({
  format: z.literal('train-table-builder'),
  version: z.literal(2),
  catalogRevision: z.string(),
  catalog: z
    .object({
      revision: z.string(),
      pieces: z.record(z.string(), geometrySchema),
    })
    .optional(),
  revision: z.number().int().nonnegative(),
  collection: z.object({
    revision: z.number().int().nonnegative(),
    products: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        typeId: z.string(),
        quantity: z.number().int().nonnegative(),
        brand: z.string().optional(),
        sku: z.string().optional(),
        variant: z.string().optional(),
        measured: z
          .object({
            lengthMm: finite.optional(),
            radiusMm: finite.optional(),
            notes: z.string().optional(),
          })
          .optional(),
      }),
    ),
  }),
  layouts: z.array(layoutSchema).min(1).max(MAX_LAYOUTS),
  activeLayoutId: z.string(),
  trainDesigns: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().max(200),
        engine: designVehicle,
        cars: z.array(designVehicle).max(100),
      }),
    )
    .max(500)
    .optional(),
});

export function emptyLayout(name = 'Untitled layout'): Layout {
  return {
    id: newId('layout'),
    name,
    revision: 1,
    table: { widthMm: 1200, depthMm: 800 },
    pieces: [],
    connections: [],
    objects: [],
    trains: [
      {
        id: newId('train'),
        name: 'Blue train',
        cars: [
          { kind: 'engine', lengthMm: 78 },
          { kind: 'car', lengthMm: 62 },
          { kind: 'car', lengthMm: 62 },
        ],
      },
      {
        id: newId('train'),
        name: 'Green train',
        cars: [
          { kind: 'engine', lengthMm: 78 },
          { kind: 'car', lengthMm: 62 },
        ],
      },
    ],
  };
}

export function createWorkspace(
  layout: Layout = emptyLayout(),
  collection: Collection = defaultCollection(),
): WorkspaceDocument {
  const ready = {
    ...layout,
    connections:
      layout.connections.length > 0
        ? layout.connections
        : rebuildConnections(layout.pieces),
  };
  return {
    format: 'train-table-builder',
    version: 2,
    catalogRevision: CATALOG_REVISION,
    revision: 1,
    collection,
    layouts: [ready],
    activeLayoutId: ready.id,
  };
}

export function activeLayout(doc: WorkspaceDocument): Layout {
  return (
    doc.layouts.find((layout) => layout.id === doc.activeLayoutId) ?? doc.layouts[0]!
  );
}

export function replaceActiveLayout(
  doc: WorkspaceDocument,
  layout: Layout,
): WorkspaceDocument {
  return {
    ...doc,
    revision: doc.revision + 1,
    layouts: doc.layouts.map((item) => (item.id === doc.activeLayoutId ? layout : item)),
  };
}

function migrateV1(raw: Record<string, unknown>): WorkspaceDocument {
  const layoutRaw = raw.layout as Record<string, unknown> | undefined;
  if (!layoutRaw || !Array.isArray(layoutRaw.pieces)) {
    throw new Error('This older saved file is missing its layout.');
  }
  const seenIds = new Set<string>();
  const pieces: PlacedPiece[] = layoutRaw.pieces.map((item) => {
    const piece = item as Record<string, unknown>;
    const typeId = String(piece.typeId ?? '');
    if (!tryGetPieceType(typeId)) {
      throw new Error(
        typeId
          ? `This older saved file has a piece with an unknown track type "${typeId}".`
          : 'This older saved file has a piece with no track type.',
      );
    }
    if (typeof piece.id === 'string') {
      if (seenIds.has(piece.id)) {
        throw new Error('Two pieces in this older saved file have the same identifier.');
      }
      seenIds.add(piece.id);
    }
    if (![piece.x, piece.y, piece.rotation].every((value) => Number.isFinite(value))) {
      throw new Error('This older saved file has a piece without a position.');
    }
    const placed: PlacedPiece = {
      id: typeof piece.id === 'string' ? piece.id : newId('p'),
      typeId,
      x: Number(piece.x),
      y: Number(piece.y),
      z: 0,
      rotation: Number(piece.rotation),
      pitch: 0,
      flipped: Boolean(piece.flipped),
      // A lifting bridge in a file this old has its socket at the hut's end.
      geometry:
        typeId === 'bridge_lifting' ? oldBridgeGeometry() : geometryFromTypeId(typeId),
    };
    if (
      piece.switchState === 'main' ||
      piece.switchState === 'diverge' ||
      piece.switchState === 'left' ||
      piece.switchState === 'right'
    ) {
      placed.switchState = piece.switchState;
    }
    return placed;
  });

  const collectionRaw = raw.collection as
    { items?: { typeId: string; quantity: number }[] } | undefined;
  const collection = emptyCollection();
  if (collectionRaw?.items) {
    for (const item of collectionRaw.items) {
      if (!Number.isFinite(item.quantity) || item.quantity < 0) {
        throw new Error(
          'This older saved file has a collection count that is not valid.',
        );
      }
      if (!tryGetPieceType(item.typeId)) {
        console.warn(`Skipping unknown v1 collection type ${item.typeId}`);
        continue;
      }
      // Both hands of the first T-switch count as the one T-switch there is now.
      const typeId = currentTypeId(item.typeId);
      const product = collection.products.find((entry) => entry.typeId === typeId);
      if (product) {
        const before = typeId === item.typeId ? 0 : product.quantity;
        product.quantity = before + Math.floor(item.quantity);
      }
    }
  }

  const layout: Layout = {
    ...emptyLayout(
      typeof layoutRaw.name === 'string' ? layoutRaw.name : 'Imported layout',
    ),
    id: typeof layoutRaw.id === 'string' ? layoutRaw.id : newId('layout'),
    pieces,
    connections: keepV1Connections(layoutRaw.connections, pieces),
  };
  const migrated = createWorkspace(layout, collection);
  return parseWorkspace(migrated);
}

function keepV1Connections(raw: unknown, pieces: PlacedPiece[]): Layout['connections'] {
  if (!Array.isArray(raw) || raw.length === 0) return rebuildConnections(pieces);
  const ids = new Set(pieces.map((piece) => piece.id));
  const kept = raw.flatMap((item) => {
    const connection = item as Record<string, unknown>;
    if (
      typeof connection.aPieceId !== 'string' ||
      typeof connection.bPieceId !== 'string' ||
      !ids.has(connection.aPieceId) ||
      !ids.has(connection.bPieceId)
    ) {
      return [];
    }
    return [
      {
        id: typeof connection.id === 'string' ? connection.id : newId('c'),
        aPieceId: connection.aPieceId,
        aConnectorId: String(connection.aConnectorId ?? 'a'),
        bPieceId: connection.bPieceId,
        bConnectorId: String(connection.bConnectorId ?? 'b'),
        flexMm: Number(connection.flexMm ?? 0),
        flexRad: Number(connection.flexRad ?? 0),
      },
    ];
  });
  return kept.length > 0 ? kept : rebuildConnections(pieces);
}

export function parseWorkspace(raw: unknown, byteLength?: number): WorkspaceDocument {
  if (byteLength !== undefined && byteLength > MAX_IMPORT_BYTES) {
    throw new Error(`This file is larger than ${MAX_IMPORT_BYTES / 1_000_000} MB.`);
  }
  if (!raw || typeof raw !== 'object') {
    throw new Error('This file is not a Clickety Tracks workspace.');
  }
  const doc = raw as Record<string, unknown>;
  if (doc.format !== 'train-table-builder') {
    throw new Error('This file is not a Clickety Tracks workspace.');
  }
  if (doc.version === 1) {
    return migrateV1(doc);
  }
  const result = workspaceSchemaV2.safeParse(hydrateGeometry(raw));
  if (!result.success) {
    throw new Error(
      `This file is not a valid Clickety Tracks workspace: ${describeIssue(result.error)}.`,
      { cause: result.error },
    );
  }
  const parsed = result.data;
  const layoutIds = new Set<string>();
  const ids = new Set<string>();
  const { collection, renamed } = upgradeTSwitchCollection(
    parsed.collection as Collection,
  );
  const productIds = new Set(collection.products.map((product) => product.id));
  for (const layout of parsed.layouts) {
    if (layoutIds.has(layout.id)) {
      throw new Error('Two layouts have the same identifier.');
    }
    layoutIds.add(layout.id);
    for (const piece of layout.pieces) {
      if (ids.has(piece.id)) {
        throw new Error(
          `Two pieces have the same identifier. Check the layout "${layout.name}".`,
        );
      }
      ids.add(piece.id);
      if (!tryGetPieceType(piece.typeId) && piece.geometry?.typeId !== piece.typeId) {
        throw new Error(`A piece has an unknown track type "${piece.typeId}".`);
      }
      if (!piece.geometry) throw new Error('A piece is missing its track shape.');
      if (
        piece.productId &&
        !productIds.has(renamed.get(piece.productId) ?? piece.productId)
      ) {
        throw new Error(
          `A piece in the layout "${layout.name}" refers to a product that is not in the collection.`,
        );
      }
    }
  }
  const layouts = (parsed.layouts as Layout[]).map((layout) =>
    upgradeTSwitches(upgradeSawmills(layout), renamed),
  );
  for (const layout of layouts) {
    const errors = validateConnections(layout);
    if (errors.length > 0) {
      throw new Error(errors[0]);
    }
  }
  if (!parsed.layouts.some((layout) => layout.id === parsed.activeLayoutId)) {
    throw new Error('This file names an open layout that it does not contain.');
  }
  const workspace = parsed as WorkspaceDocument;
  return {
    ...workspace,
    collection,
    layouts: layouts.map((layout) => upgradeLiftingBridges(detachOrphans(layout))),
  };
}

/** The first schema problem in plain words, such as "layouts[0].pieces[0].x should be a number". */
function describeIssue(error: z.ZodError): string {
  const [issue] = error.issues;
  if (!issue) return 'part of it could not be read';
  const path = issue.path
    .map((part) => (typeof part === 'number' ? `[${part}]` : `.${String(part)}`))
    .join('')
    .replace(/^\./, '');
  const where = path || 'the file';
  switch (issue.code) {
    case 'invalid_type':
      return /received undefined$/.test(issue.message)
        ? `${where} is missing`
        : `${where} should be ${/^[aeiou]/.test(issue.expected) ? 'an' : 'a'} ${issue.expected}`;
    case 'too_small':
      return issue.origin === 'number' || issue.origin === 'bigint'
        ? `${where} should be ${issue.inclusive ? 'at least' : 'more than'} ${String(issue.minimum)}`
        : `${where} is too short`;
    case 'too_big':
      return issue.origin === 'number' || issue.origin === 'bigint'
        ? `${where} should be ${issue.inclusive ? 'at most' : 'less than'} ${String(issue.maximum)}`
        : `${where} is too long`;
    default:
      return `${where} is not valid`;
  }
}

function hydrateGeometry(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw;
  const doc = raw as WorkspaceDocument;
  if (!Array.isArray(doc.layouts)) return raw;
  const snapshot = doc.catalog?.pieces ?? {};
  const oldBridges = hadOldDeckEnds(doc.catalogRevision);
  return {
    ...doc,
    layouts: doc.layouts.map((layout) => ({
      ...layout,
      pieces: layout.pieces.map((piece) => ({
        ...piece,
        geometry: piece.geometry ?? storedGeometry(piece.typeId, snapshot, oldBridges),
      })),
    })),
  };
}

function sameTracks(a: PieceGeometry, b: PieceGeometry): boolean {
  // Lifting bridges placed before and after their deck ends were swapped differ in gender.
  const ids = ({ connectors, routes }: PieceGeometry) =>
    [
      ...connectors.map(({ id, gender }) => `${id}:${gender}`),
      ...routes.map(({ id }) => id),
    ].join();
  return a === b || ids(a) === ids(b);
}

/**
 * Saved or catalog geometry for a type, or undefined so the checks report a bad type. A
 * lifting bridge saved with neither, in a file of an older catalog, gets its old ends.
 */
function storedGeometry(
  typeId: unknown,
  snapshot: Record<string, PlacedPiece['geometry']>,
  oldBridges: boolean,
): PlacedPiece['geometry'] | undefined {
  if (typeof typeId !== 'string' || typeId === '') return undefined;
  if (snapshot[typeId]) return snapshot[typeId];
  if (typeId === 'bridge_lifting' && oldBridges) return oldBridgeGeometry();
  return tryGetPieceType(typeId) ? geometryFromTypeId(typeId) : undefined;
}

export function serializeWorkspace(doc: WorkspaceDocument): string {
  const catalogPieces: Record<string, PlacedPiece['geometry']> = {};
  for (const layout of doc.layouts) {
    for (const piece of layout.pieces) {
      catalogPieces[piece.typeId] ??= piece.geometry ?? geometryFromTypeId(piece.typeId);
    }
  }
  const slim = {
    ...doc,
    catalog: { revision: doc.catalogRevision, pieces: catalogPieces },
    layouts: doc.layouts.map((layout) => ({
      ...layout,
      pieces: layout.pieces.map(({ geometry, ...piece }) =>
        // Pieces of one type share a snapshot, except one placed with other ends or tracks.
        !geometry || sameTracks(geometry, catalogPieces[piece.typeId]!)
          ? piece
          : { ...piece, geometry },
      ),
    })),
  };
  return `${JSON.stringify(slim, null, 2)}\n`;
}

export function workspaceByteLength(doc: WorkspaceDocument): number {
  return serializeWorkspace(doc).length;
}

export { emptyCollection };
