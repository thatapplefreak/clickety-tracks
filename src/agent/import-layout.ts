// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { tryGetPieceType } from '../catalog/catalog';
import {
  activeLayout,
  createWorkspace,
  emptyLayout,
  MAX_IMPORT_BYTES,
  MAX_LAYOUTS,
  parseWorkspace,
} from '../layout/document';
import { rebuildConnections } from '../layout/connections';
import { newId } from '../layout/ids';
import { makePlacedPiece } from '../layout/piece';
import { pasteError } from './readable';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../layout/types';
import { validateLayout, type LayoutIssue } from '../layout/validate';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The JSON in a chat answer, which may be in a code block with text around it. */
function readJson(text: string): unknown {
  if (text.length > MAX_IMPORT_BYTES) {
    throw new Error(`The text is longer than ${MAX_IMPORT_BYTES} characters.`);
  }
  const source = (/```\w*\s*\n([^]*?)```/.exec(text)?.[1] ?? text).trim();
  if (!source) throw new Error('Paste a layout first.');
  try {
    return JSON.parse(source) as unknown;
  } catch (error) {
    throw new Error('Check that you copied the entire layout, including the braces.', {
      cause: error,
    });
  }
}

/** Fill in what a hand-written piece may leave out. The schema checks the rest. */
function fillPiece(raw: unknown, index: number): unknown {
  const piece = `Piece ${index + 1}`;
  if (!isObject(raw)) throw new Error(`${piece} needs a track type and position.`);
  const { typeId } = raw;
  if (typeof typeId !== 'string') throw new Error(`${piece} needs a track type.`);
  // A saved piece of a type that is gone can bring its own geometry.
  if (!tryGetPieceType(typeId)) {
    if (raw.geometry) return raw;
    throw new Error(`${piece} has an unknown track type "${typeId}".`);
  }
  return {
    ...makePlacedPiece(typeId, { x: 0, y: 0 }),
    x: undefined,
    y: undefined,
    ...raw,
  };
}

function fillLayout(raw: Json, table: Layout['table']): Json {
  if (!Array.isArray(raw.pieces)) {
    throw new Error('The layout needs a list of pieces.');
  }
  return {
    ...emptyLayout('Pasted layout'),
    table,
    ...raw,
    pieces: raw.pieces.map(fillPiece),
  };
}

/**
 * Read a layout written by an AI or copied from an export. Takes one layout, or a whole
 * workspace, of which only the active layout is used. Ids are made new, so it can never
 * replace a layout that is already there. Throws an error that can be shown.
 */
export function parseLayoutText(text: string, table: Layout['table']): Layout {
  const raw = readJson(text);
  if (!isObject(raw)) throw new Error('Paste a complete layout or workspace.');
  try {
    if ('format' in raw || 'layouts' in raw)
      return fresh(activeLayout(parseWorkspace(raw)));
    const filled = fillLayout(raw, table) as unknown as Layout;
    const given = Array.isArray(raw.connections) && raw.connections.length > 0;
    // Checked without joints first, as finding them needs sound pieces.
    const doc = createWorkspace(emptyLayout());
    const check = (layout: Layout) =>
      parseWorkspace({ ...doc, layouts: [layout], activeLayoutId: layout.id })
        .layouts[0]!;
    const layout = given ? check(filled) : check({ ...filled, connections: [] });
    return fresh({
      ...layout,
      connections: rebuildConnections(layout.pieces, layout.connections),
    });
  } catch (error) {
    throw pasteError(error, 'layouts' in raw);
  }
}

/** A copy with new ids, as piece ids must differ between the layouts of a workspace. */
function fresh(layout: Layout): Layout {
  const ids = new Map(layout.pieces.map((piece) => [piece.id, newId('p')]));
  const pieces: PlacedPiece[] = layout.pieces.map((piece) => {
    // It can name a product that this collection does not have.
    const { productId: _productId, ...rest } = piece;
    return { ...rest, id: ids.get(piece.id)! };
  });
  return {
    ...layout,
    id: newId('layout'),
    name: layout.name.trim().slice(0, 80) || 'Pasted layout',
    revision: 1,
    pieces,
    connections: layout.connections.map((joint) => ({
      ...joint,
      id: newId('c'),
      aPieceId: ids.get(joint.aPieceId)!,
      bPieceId: ids.get(joint.bPieceId)!,
    })),
    objects: layout.objects.map((object) => ({ ...object, id: newId('obj') })),
    trains: layout.trains.map((train) => ({ ...train, id: newId('train') })),
  };
}

/** Add the layout in `text` to a workspace and make it active. */
export function importLayoutText(
  doc: WorkspaceDocument,
  text: string,
): { doc: WorkspaceDocument; layout: Layout; issues: LayoutIssue[] } {
  const layout = parseLayoutText(text, activeLayout(doc).table);
  if (doc.layouts.length >= MAX_LAYOUTS) {
    throw new Error(
      `A workspace can hold at most ${MAX_LAYOUTS} layouts. Delete one first.`,
    );
  }
  return {
    doc: {
      ...doc,
      revision: doc.revision + 1,
      layouts: [...doc.layouts, layout],
      activeLayoutId: layout.id,
    },
    layout,
    issues: validateLayout(layout, doc.collection),
  };
}
