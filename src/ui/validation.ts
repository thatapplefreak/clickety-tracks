// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { validateLayout, type LayoutIssue } from '../layout/validate';
import type { Collection, Layout } from '../layout/types';

/** Issue shape the editor overlay consumes, mapped from core `validateLayout`. */
export type IssueCode =
  'open' | 'gender' | 'unsupported' | 'overlap' | 'off-table' | 'shortfall';

export interface EditorIssue {
  code: IssueCode;
  message: string;
  pieceIds: string[];
  x: number;
  y: number;
}

const CODE_MAP: Record<LayoutIssue['code'], IssueCode> = {
  open_end: 'open',
  gender_mismatch: 'gender',
  unsupported_elevated: 'unsupported',
  overlap: 'overlap',
  off_table: 'off-table',
  shortfall: 'shortfall',
};

export function validateEditorLayout(
  layout: Layout,
  collection: Collection,
): EditorIssue[] {
  return validateLayout(layout, collection).map((issue) => ({
    code: CODE_MAP[issue.code],
    message: issue.message,
    pieceIds: issue.pieceId ? [issue.pieceId] : [],
    x: issue.x,
    y: issue.y,
  }));
}

/**
 * Validator that reuses its last result until the layout or collection changes.
 * Both are replaced rather than edited in place, so identity is enough.
 */
export function createLayoutValidator(
  validate: typeof validateEditorLayout = validateEditorLayout,
): typeof validateEditorLayout {
  let last: { layout: Layout; collection: Collection; issues: EditorIssue[] } | null =
    null;
  return (layout, collection) => {
    if (last?.layout !== layout || last.collection !== collection) {
      last = { layout, collection, issues: validate(layout, collection) };
    }
    return last.issues;
  };
}

export function issueLabel(code: IssueCode): string {
  switch (code) {
    case 'open':
      return 'Open end';
    case 'gender':
      return 'Needs adapter';
    case 'unsupported':
      return 'Unsupported';
    case 'overlap':
      return 'Overlap';
    case 'off-table':
      return 'Off table';
    case 'shortfall':
      return 'Not enough owned';
  }
}
