import * as z from 'zod/v4';
import { tryGetPieceType } from '../catalog/catalog';
import { CATALOG_REVISION, geometryFromTypeId } from '../catalog/geometry';
import { defaultCollection, emptyCollection } from './collection';
import { rebuildConnections, validateConnections } from './connections';
import { newId } from './ids';
import type { Collection, Layout, PlacedPiece, WorkspaceDocument } from './types';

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
  category: z.enum(['straight', 'curve', 'switch', 'crossing', 'ramp', 'adapter']),
  connectors: z.array(connectorSchema).min(1),
  routes: z.array(
    z.object({
      id: z.string(),
      from: z.string(),
      to: z.string(),
      via: z.enum(['through', 'main', 'diverge', 'left', 'right']),
      segments: z.array(z.unknown()),
    }),
  ),
  switchable: z.boolean(),
  defaultSwitch: z.enum(['main', 'diverge', 'left', 'right']).optional(),
  riseMm: finite.optional(),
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
  geometry: geometrySchema,
});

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
        }),
      ),
    }),
  ),
});

export const workspaceSchemaV2 = z.object({
  format: z.literal('train-table-builder'),
  version: z.literal(2),
  catalogRevision: z.string(),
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
        name: 'Local train',
        cars: [
          { kind: 'engine', lengthMm: 78 },
          { kind: 'car', lengthMm: 62 },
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
    throw new Error('v1 workspace is missing a layout');
  }
  const pieces: PlacedPiece[] = layoutRaw.pieces.map((item) => {
    const piece = item as Record<string, unknown>;
    const typeId = String(piece.typeId ?? '');
    if (!tryGetPieceType(typeId)) {
      throw new Error(`Unknown piece type in layout: ${typeId}`);
    }
    if (![piece.x, piece.y, piece.rotation].every((value) => Number.isFinite(value))) {
      throw new Error('v1 piece is missing finite coordinates');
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
      geometry: geometryFromTypeId(typeId),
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
  const collection = defaultCollection();
  if (collectionRaw?.items) {
    for (const item of collectionRaw.items) {
      if (!Number.isFinite(item.quantity) || item.quantity < 0) {
        throw new Error('v1 collection quantity is invalid');
      }
      const product = collection.products.find((entry) => entry.typeId === item.typeId);
      if (product) product.quantity = Math.floor(item.quantity);
    }
  }

  const layout: Layout = {
    ...emptyLayout(
      typeof layoutRaw.name === 'string' ? layoutRaw.name : 'Imported layout',
    ),
    id: typeof layoutRaw.id === 'string' ? layoutRaw.id : newId('layout'),
    pieces,
    connections: rebuildConnections(pieces),
  };
  return createWorkspace(layout, collection);
}

export function parseWorkspace(raw: unknown, byteLength?: number): WorkspaceDocument {
  if (byteLength !== undefined && byteLength > MAX_IMPORT_BYTES) {
    throw new Error(`Import is larger than ${MAX_IMPORT_BYTES} bytes`);
  }
  if (!raw || typeof raw !== 'object') {
    throw new Error('Workspace JSON must be an object');
  }
  const doc = raw as Record<string, unknown>;
  if (doc.format !== 'train-table-builder') {
    throw new Error('Unsupported workspace format');
  }
  if (doc.version === 1) {
    return migrateV1(doc);
  }
  const parsed = workspaceSchemaV2.parse(raw);
  const ids = new Set<string>();
  for (const layout of parsed.layouts) {
    for (const piece of layout.pieces) {
      if (ids.has(piece.id)) throw new Error(`Duplicate piece id ${piece.id}`);
      ids.add(piece.id);
      if (!tryGetPieceType(piece.typeId) && piece.geometry.typeId !== piece.typeId) {
        throw new Error(`Unknown piece type ${piece.typeId}`);
      }
    }
    const errors = validateConnections(layout as Layout);
    if (errors.length > 0) {
      throw new Error(errors[0]);
    }
  }
  if (!parsed.layouts.some((layout) => layout.id === parsed.activeLayoutId)) {
    throw new Error('activeLayoutId does not match a layout');
  }
  return parsed as WorkspaceDocument;
}

export function serializeWorkspace(doc: WorkspaceDocument): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}

export { emptyCollection };
