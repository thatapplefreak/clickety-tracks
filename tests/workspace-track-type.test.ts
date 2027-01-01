import { describe, expect, it } from 'vitest';
import { parseLayoutText } from '../src/agent/import-layout';
import { createEmptyWorkspace } from '../src/commands/workspace';
import {
  activeLayout,
  createWorkspace,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';

/** A saved workspace whose first layout has one real piece, changed by `edit`. */
function savedWith(
  edit: (piece: Record<string, unknown>) => void,
): Record<string, unknown> {
  const oval = JSON.parse(serializeWorkspace(createWorkspace(buildOvalLayout()))) as {
    layouts: { pieces: Record<string, unknown>[] }[];
  };
  const doc = JSON.parse(serializeWorkspace(createEmptyWorkspace())) as {
    layouts: { pieces: Record<string, unknown>[] }[];
  };
  const piece = { ...oval.layouts[0]!.pieces[0]! };
  edit(piece);
  doc.layouts[0]!.pieces = [piece];
  return doc as unknown as Record<string, unknown>;
}

const table = { widthMm: 1200, depthMm: 800 };

describe('workspace pieces with a missing or unknown track type', () => {
  it('names the missing track type when a file is imported', () => {
    const raw = savedWith((piece) => delete piece.typeId);
    expect(() => parseWorkspace(raw)).toThrow(
      'This file is not a valid Clickety Tracks workspace: layouts[0].pieces[0].typeId is missing.',
    );
  });

  it('names the missing track type when a workspace is pasted', () => {
    const text = JSON.stringify(savedWith((piece) => delete piece.typeId));
    let message = '';
    try {
      parseLayoutText(text, table);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('Layout 1’s piece 1’s track type is missing.');
    expect(message).not.toContain('undefined');
    expect(message).not.toContain('must be text');
  });

  it('says a track type must be text when it is the wrong kind of value', () => {
    const text = JSON.stringify(savedWith((piece) => (piece.typeId = 12)));
    let message = '';
    try {
      parseLayoutText(text, table);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('Layout 1’s piece 1’s track type must be text.');
  });

  it('names an unknown track type in plain words', () => {
    const raw = savedWith((piece) => (piece.typeId = 'rocket'));
    expect(() => parseWorkspace(raw)).toThrow(
      'A piece has an unknown track type "rocket".',
    );
    let message = '';
    try {
      parseLayoutText(JSON.stringify(raw), table);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toBe('A piece has an unknown track type "rocket".');
    expect(message).not.toContain('undefined');
    expect(message).toContain('track type');
  });

  it('still loads a piece of a retired type that the file describes', () => {
    const saved = JSON.parse(serializeWorkspace(createWorkspace(buildOvalLayout()))) as {
      catalog: { pieces: Record<string, { typeId: string }> };
      layouts: { pieces: { typeId: string }[] }[];
    };
    const geometry = { ...saved.catalog.pieces[saved.layouts[0]!.pieces[0]!.typeId]! };
    geometry.typeId = 'retired_piece';
    saved.catalog.pieces.retired_piece = geometry;
    saved.layouts[0]!.pieces[0]!.typeId = 'retired_piece';
    const layout = activeLayout(parseWorkspace(saved));
    expect(layout.pieces[0]?.geometry?.typeId).toBe('retired_piece');
  });
});
