// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { emptyLayout, MAX_LAYOUTS } from '../layout/document';
import { newId } from '../layout/ids';
import type { Layout, TrainDef, WorkspaceDocument } from '../layout/types';

export const TABLE_MIN_MM = 400;
export const TABLE_MAX_MM = 4000;
export const MAX_TRAINS = 6;

export function clampTableMm(value: number): number {
  if (!Number.isFinite(value)) return TABLE_MIN_MM;
  return Math.min(TABLE_MAX_MM, Math.max(TABLE_MIN_MM, Math.round(value)));
}

function bump(
  doc: WorkspaceDocument,
  layouts: Layout[],
  activeLayoutId: string,
): WorkspaceDocument {
  return {
    ...doc,
    layouts,
    activeLayoutId,
    revision: doc.revision + 1,
  };
}

export function addLayout(doc: WorkspaceDocument, name?: string): WorkspaceDocument {
  if (doc.layouts.length >= MAX_LAYOUTS) {
    throw new Error(`A workspace can hold at most ${MAX_LAYOUTS} layouts`);
  }
  const created = emptyLayout(name?.trim() || `Layout ${doc.layouts.length + 1}`);
  return bump(doc, [...doc.layouts, created], created.id);
}

export function renameLayout(
  doc: WorkspaceDocument,
  layoutId: string,
  name: string,
): WorkspaceDocument {
  const next = name.trim();
  if (!next) throw new Error('Layout name cannot be empty');
  if (!doc.layouts.some((item) => item.id === layoutId)) {
    throw new Error('Layout not found');
  }
  return bump(
    doc,
    doc.layouts.map((item) =>
      item.id === layoutId ? { ...item, name: next, revision: item.revision + 1 } : item,
    ),
    doc.activeLayoutId,
  );
}

export function duplicateLayout(
  doc: WorkspaceDocument,
  layoutId: string,
): WorkspaceDocument {
  if (doc.layouts.length >= MAX_LAYOUTS) {
    throw new Error(`A workspace can hold at most ${MAX_LAYOUTS} layouts`);
  }
  const source = doc.layouts.find((item) => item.id === layoutId);
  if (!source) throw new Error('Layout not found');
  const copy: Layout = {
    ...structuredClone(source),
    id: newId('layout'),
    name: `${source.name} copy`,
    revision: 1,
  };
  return bump(doc, [...doc.layouts, copy], copy.id);
}

export function deleteLayout(
  doc: WorkspaceDocument,
  layoutId: string,
): WorkspaceDocument {
  if (doc.layouts.length <= 1) throw new Error('Keep at least one layout');
  const remaining = doc.layouts.filter((item) => item.id !== layoutId);
  if (remaining.length === doc.layouts.length) throw new Error('Layout not found');
  const active = doc.activeLayoutId === layoutId ? remaining[0]!.id : doc.activeLayoutId;
  return bump(doc, remaining, active);
}

export function setTableSize(
  doc: WorkspaceDocument,
  widthMm: number,
  depthMm: number,
): WorkspaceDocument {
  const table = { widthMm: clampTableMm(widthMm), depthMm: clampTableMm(depthMm) };
  return bump(
    doc,
    doc.layouts.map((item) =>
      item.id === doc.activeLayoutId
        ? { ...item, table, revision: item.revision + 1 }
        : item,
    ),
    doc.activeLayoutId,
  );
}

const TRAIN_NAMES = [
  'Blue train',
  'Green train',
  'Amber train',
  'Slate train',
  'Clay train',
  'Pine train',
];

export function addTrain(doc: WorkspaceDocument): WorkspaceDocument {
  const layout = doc.layouts.find((item) => item.id === doc.activeLayoutId);
  if (!layout) throw new Error('Layout not found');
  if (layout.trains.length >= MAX_TRAINS) {
    throw new Error(`A layout can run at most ${MAX_TRAINS} trains`);
  }
  const train: TrainDef = {
    id: newId('train'),
    name: TRAIN_NAMES[layout.trains.length] ?? `Train ${layout.trains.length + 1}`,
    cars: [
      { kind: 'engine', lengthMm: 78 },
      { kind: 'car', lengthMm: 62 },
    ],
  };
  return bump(
    doc,
    doc.layouts.map((item) =>
      item.id === layout.id
        ? { ...item, trains: [...item.trains, train], revision: item.revision + 1 }
        : item,
    ),
    doc.activeLayoutId,
  );
}

export function removeTrain(doc: WorkspaceDocument, trainId?: string): WorkspaceDocument {
  const layout = doc.layouts.find((item) => item.id === doc.activeLayoutId);
  if (!layout) throw new Error('Layout not found');
  if (layout.trains.length === 0) throw new Error('No trains to remove');
  const id = trainId ?? layout.trains[layout.trains.length - 1]!.id;
  const trains = layout.trains.filter((item) => item.id !== id);
  if (trains.length === layout.trains.length) throw new Error('Train not found');
  return bump(
    doc,
    doc.layouts.map((item) =>
      item.id === layout.id ? { ...item, trains, revision: item.revision + 1 } : item,
    ),
    doc.activeLayoutId,
  );
}
