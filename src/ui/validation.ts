// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { validateLayout, type LayoutIssue } from '../layout/validate';
import { quantityOf, usedCounts } from '../layout/collection';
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
  /** For `shortfall`: how many more of this piece the layout uses than are owned. */
  short?: number;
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
  let used: Record<string, number> | null = null;
  return validateLayout(layout, collection).map((issue) => {
    const mapped: EditorIssue = {
      code: CODE_MAP[issue.code],
      message: issue.message,
      pieceIds: issue.pieceId ? [issue.pieceId] : [],
      x: issue.x,
      y: issue.y,
    };
    if (issue.code === 'shortfall' && issue.typeId) {
      used ??= usedCounts(layout);
      const short = (used[issue.typeId] ?? 0) - quantityOf(collection, issue.typeId);
      if (short > 0) mapped.short = short;
    }
    return mapped;
  });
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

/** Checks panel groups, structural problems first and shortages last. */
export const ISSUE_GROUP_ORDER: readonly IssueCode[] = [
  'overlap',
  'open',
  'gender',
  'unsupported',
  'off-table',
  'shortfall',
];

export interface IssueGroup {
  code: IssueCode;
  label: string;
  issues: EditorIssue[];
  /** Structural groups are errors; "Not enough owned" is a warning. */
  severity: 'error' | 'warning';
}

/**
 * Splits issues into labelled groups in {@link ISSUE_GROUP_ORDER}, keeping each
 * group's issues in their original order. Empty groups are left out.
 */
export function groupIssues(issues: readonly EditorIssue[]): IssueGroup[] {
  const byCode = new Map<IssueCode, EditorIssue[]>();
  for (const issue of issues) {
    const list = byCode.get(issue.code);
    if (list) list.push(issue);
    else byCode.set(issue.code, [issue]);
  }
  return ISSUE_GROUP_ORDER.filter((code) => byCode.has(code)).map((code) => ({
    code,
    label: issueLabel(code),
    issues: byCode.get(code)!,
    severity: code === 'shortfall' ? 'warning' : 'error',
  }));
}

/** Total pieces short across shortfall issues (at least one per issue). */
export function piecesShort(issues: readonly EditorIssue[]): number {
  return issues.reduce((sum, issue) => sum + Math.max(1, issue.short ?? 1), 0);
}
