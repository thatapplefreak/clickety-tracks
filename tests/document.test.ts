import { describe, expect, it } from 'vitest';
import {
  addQuantity,
  defaultCollection,
  quantityOf,
  setProductQuantity,
  setQuantity,
  upsertProduct,
  usageRows,
} from '../src/layout/collection';
import {
  activeLayout,
  createWorkspace,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { pasteError } from '../src/agent/readable';
import { buildOvalLayout } from '../src/layout/samples';
import { MemoryStore, parseStored } from '../src/persist/store';
import { pasteError } from '../src/agent/readable';
import type { Connection } from '../src/layout/types';

describe('workspace document', () => {
  it('round-trips collection and layout JSON', () => {
    const workspace = createWorkspace(buildOvalLayout(), defaultCollection());
    const parsed = parseWorkspace(JSON.parse(serializeWorkspace(workspace)) as unknown);
    expect(activeLayout(parsed).pieces).toHaveLength(12);
    expect(activeLayout(parsed).connections).toHaveLength(12);
    expect(quantityOf(parsed.collection, 'curve_large')).toBe(24);
  });

  it('keeps train options and safe running', () => {
    const layout = buildOvalLayout();
    layout.safeRunning = true;
    layout.trains[0]!.routing = 'alternate';
    const saved = serializeWorkspace(createWorkspace(layout));
    const parsed = activeLayout(parseWorkspace(JSON.parse(saved) as unknown));
    expect(parsed.safeRunning).toBe(true);
    expect(parsed.trains[0]?.routing).toBe('alternate');
  });

  it('migrates a v1 workspace', () => {
    const v1 = {
      format: 'train-table-builder',
      version: 1,
      catalogVersion: 1,
      collection: { items: [{ typeId: 'curve_large', quantity: 9 }] },
      layout: {
        id: 'layout_old',
        name: 'Old',
        pieces: [
          {
            id: 'p1',
            typeId: 'straight_mini',
            x: 0,
            y: 0,
            rotation: 0,
            flipped: false,
          },
        ],
        connections: [],
        train: null,
      },
    };
    const parsed = parseWorkspace(v1);
    expect(parsed.version).toBe(2);
    expect(activeLayout(parsed).pieces[0]?.geometry.connectors).toHaveLength(2);
    expect(quantityOf(parsed.collection, 'curve_large')).toBe(9);
    expect(quantityOf(parsed.collection, 'straight_long')).toBe(0);
    expect(quantityOf(parsed.collection, 'adapter_male_male')).toBe(0);
  });

  it('rejects missing coordinates, duplicate ids, and bad quantities', () => {
    const workspace = createWorkspace(buildOvalLayout(), defaultCollection());
    const raw = JSON.parse(serializeWorkspace(workspace)) as {
      layouts: { pieces: { id: string; x?: number }[] }[];
      collection: { products: { quantity: number }[] };
    };
    delete raw.layouts[0]!.pieces[0]!.x;
    expect(() => parseWorkspace(raw)).toThrow();

    const dup = JSON.parse(serializeWorkspace(workspace)) as {
      layouts: { pieces: { id: string }[] }[];
    };
    dup.layouts[0]!.pieces[1]!.id = dup.layouts[0]!.pieces[0]!.id;
    expect(() => parseWorkspace(dup)).toThrow(/same identifier/);

    const badQty = JSON.parse(serializeWorkspace(workspace)) as {
      collection: { products: { quantity: number }[] };
    };
    badQty.collection.products[0]!.quantity = -3;
    expect(() => parseWorkspace(badQty)).toThrow();
  });

  it('words duplicate identifiers and missing products plainly', () => {
    type Raw = {
      layouts: {
        id: string;
        name: string;
        pieces: { id: string; productId?: string }[];
      }[];
    };
    const workspace = createWorkspace(buildOvalLayout(), defaultCollection());
    const fresh = () => JSON.parse(serializeWorkspace(workspace)) as Raw;
    const messageOf = (raw: unknown) => {
      try {
        parseWorkspace(raw);
      } catch (error) {
        return { file: (error as Error).message, paste: pasteError(error, true).message };
      }
      throw new Error('expected parseWorkspace to fail');
    };

    const dupPiece = fresh();
    const layout = dupPiece.layouts[0]!;
    layout.pieces[1]!.id = layout.pieces[0]!.id;
    const pieceMessage = `Two pieces have the same identifier. Check the layout "${layout.name}".`;
    expect(messageOf(dupPiece)).toEqual({ file: pieceMessage, paste: pieceMessage });

    const dupLayout = fresh();
    dupLayout.layouts.push({ ...dupLayout.layouts[0]!, pieces: [] });
    const layoutMessage = 'Two layouts have the same identifier.';
    expect(messageOf(dupLayout)).toEqual({ file: layoutMessage, paste: layoutMessage });

    const missing = fresh();
    missing.layouts[0]!.pieces[0]!.productId = 'nope';
    const productMessage = `A piece in the layout "${layout.name}" refers to a product that is not in the collection.`;
    expect(messageOf(missing)).toEqual({ file: productMessage, paste: productMessage });

    for (const result of [
      messageOf(dupPiece),
      messageOf(dupLayout),
      messageOf(missing),
    ]) {
      expect(result.file).not.toContain(layout.pieces[0]!.id);
      expect(result.file).not.toContain(layout.id);
      expect(result.file).not.toContain('nope');
    }
  });

  it('words duplicate piece identifiers in an older file plainly', () => {
    const piece = { typeId: 'straight_mini', x: 0, y: 0, rotation: 0, flipped: false };
    const v1 = {
      format: 'train-table-builder',
      version: 1,
      layout: {
        id: 'layout_old',
        name: 'Old',
        pieces: [
          { ...piece, id: 'p1' },
          { ...piece, id: 'p1' },
        ],
        connections: [],
      },
    };
    expect(() => parseWorkspace(v1)).toThrow(
      /^Two pieces in this older saved file have the same identifier\.$/,
    );
  });

  it('reports used versus owned counts', () => {
    const layout = buildOvalLayout();
    const rows = usageRows(defaultCollection(), layout);
    expect(rows.find((row) => row.typeId === 'curve_large')!.used).toBe(8);
    expect(rows.find((row) => row.typeId === 'straight_long')!.used).toBe(4);
  });

  it('adds to a collection quantity and rejects a negative result', () => {
    const next = addQuantity(defaultCollection(), 'crossing', 3);
    expect(quantityOf(next, 'crossing')).toBe(5);
    expect(() => addQuantity(defaultCollection(), 'crossing', -9)).toThrow();
  });

  it('explains a bad quantity in plain words', () => {
    const collection = defaultCollection();
    const product = collection.products[0]!;
    const message = 'A quantity must be a number that is 0 or more.';
    for (const quantity of [-1, NaN, Infinity]) {
      expect(() => setQuantity(collection, 'crossing', quantity)).toThrow(message);
      expect(() => setProductQuantity(collection, product.id, quantity)).toThrow(message);
      expect(() => upsertProduct(collection, { ...product, quantity })).toThrow(message);
    }
    expect(() => addQuantity(collection, 'crossing', NaN)).toThrow(
      'The change in quantity must be a number.',
    );
  });

  it('words a schema failure plainly for import and for a stored save', () => {
    const raw = JSON.parse(serializeWorkspace(createWorkspace(buildOvalLayout()))) as {
      layouts: { pieces: { x: unknown }[] }[];
    };
    raw.layouts[0]!.pieces[0]!.x = 'ten';
    const expected =
      'This file is not a valid Clickety Tracks workspace: layouts[0].pieces[0].x should be a number.';
    expect(() => parseWorkspace(raw)).toThrow(expected);
    const stored = parseStored(JSON.stringify(raw));
    expect(stored.status).toBe('corrupt');
    expect(stored.error).toBe(expected);
    expect(stored.error).not.toMatch(/"code"|"path"|\n/);
  });

  it('words a broken joint plainly without its internal id', () => {
    const cases: [keyof Connection, string][] = [
      ['aPieceId', 'A joint refers to a piece that is missing from the layout.'],
      ['aConnectorId', 'A joint refers to an end that is missing from its piece.'],
    ];
    for (const [field, message] of cases) {
      const raw = JSON.parse(serializeWorkspace(createWorkspace(buildOvalLayout()))) as {
        layouts: { connections: Record<string, unknown>[] }[];
      };
      const joint = raw.layouts[0]!.connections[0]!;
      joint[field] = 'gone';
      let thrown: unknown;
      try {
        parseWorkspace(raw);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Error);
      const imported = (thrown as Error).message;
      expect(imported).toBe(message);
      expect(imported).not.toMatch(/Connection/);
      expect(imported).not.toContain(String(joint.id));
      // The "Use with AI" paste dialog shows the same sentence.
      expect(pasteError(thrown, true).message).toBe(message);
    }
  });

  it('says when a required part is missing', () => {
    const raw = JSON.parse(serializeWorkspace(createWorkspace())) as Record<
      string,
      unknown
    >;
    delete raw.activeLayoutId;
    expect(() => parseWorkspace(raw)).toThrow(
      /^This file is not a valid Clickety Tracks workspace: activeLayoutId is missing\.$/,
    );
  });

  it('explains problems in an older file in plain words', () => {
    const v1 = { format: 'train-table-builder', version: 1 };
    expect(() => parseWorkspace(v1)).toThrow(
      /^This older saved file is missing its layout\.$/,
    );
    const piece = { id: 'p1', x: 0, y: 0, rotation: 0 };
    const unknown = { ...piece, typeId: 'rocket' };
    expect(() => parseWorkspace({ ...v1, layout: { pieces: [unknown] } })).toThrow(
      /^This older saved file has a piece with an unknown track type "rocket"\.$/,
    );
    expect(() => parseWorkspace({ ...v1, layout: { pieces: [piece] } })).toThrow(
      /^This older saved file has a piece with no track type\.$/,
    );
  });

  it('does not treat a corrupt save as a fresh default', async () => {
    const store = new MemoryStore();
    store.setRaw('{not json');
    const loaded = await store.load();
    expect(loaded.status).toBe('corrupt');
    expect(loaded.document).toBeUndefined();
  });
});
