// @vitest-environment happy-dom
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handlePaletteClick } from '../src/editor/toolbar-actions';
import type { EditorRuntime } from '../src/editor/runtime';
import { usedCounts } from '../src/layout/collection';
import { createFirstRunWorkspace } from '../src/ui/first-run';
import { ISSUE_GROUP_CAP, renderIssues } from '../src/ui/shell-render';
import type { ShellState } from '../src/ui/shell';
import {
  groupIssues,
  piecesShort,
  type EditorIssue,
  type IssueCode,
  validateEditorLayout,
} from '../src/ui/validation';

function issue(
  code: IssueCode,
  id: string,
  extra: Partial<EditorIssue> = {},
): EditorIssue {
  return { code, message: `${code} at ${id}`, pieceIds: [id], x: 0, y: 0, ...extra };
}

function render(host: HTMLElement, issues: EditorIssue[]): void {
  renderIssues(host, { issues } as unknown as ShellState);
}

const groups = (host: HTMLElement) => [
  ...host.querySelectorAll<HTMLDetailsElement>('details[data-issue-group]'),
];
const group = (host: HTMLElement, code: IssueCode) =>
  host.querySelector<HTMLDetailsElement>(`details[data-issue-group="${code}"]`)!;

let host: HTMLElement;

beforeEach(() => {
  host = document.createElement('div');
  host.setAttribute('data-issues', '');
  document.body.replaceChildren(host);
});

describe('groupIssues', () => {
  it('puts structural groups first and shortages last', () => {
    const result = groupIssues([
      issue('shortfall', 's1'),
      issue('off-table', 'f1'),
      issue('unsupported', 'u1'),
      issue('gender', 'g1'),
      issue('open', 'o1'),
      issue('overlap', 'v1'),
      issue('open', 'o2'),
    ]);
    expect(result.map((g) => g.code)).toEqual([
      'overlap',
      'open',
      'gender',
      'unsupported',
      'off-table',
      'shortfall',
    ]);
    expect(
      result.find((g) => g.code === 'open')!.issues.map((i) => i.pieceIds[0]),
    ).toEqual(['o1', 'o2']);
    expect(result.map((g) => g.severity)).toEqual([
      'error',
      'error',
      'error',
      'error',
      'error',
      'warning',
    ]);
  });

  it('leaves out empty groups', () => {
    expect(groupIssues([])).toEqual([]);
    expect(groupIssues([issue('open', 'a')]).map((g) => g.label)).toEqual(['Open end']);
  });

  it('totals pieces short', () => {
    expect(
      piecesShort([issue('shortfall', 'a', { short: 3 }), issue('shortfall', 'b')]),
    ).toBe(4);
  });
});

describe('validateEditorLayout shortfall counts', () => {
  it('records how many of each piece are short', () => {
    const doc = createFirstRunWorkspace();
    const layout = doc.layouts[0]!;
    const shortages = validateEditorLayout(layout, { ...doc.collection, products: [] });
    const used = usedCounts(layout);
    expect(shortages.length).toBe(Object.keys(used).length);
    expect(piecesShort(shortages)).toBe(Object.values(used).reduce((a, b) => a + b, 0));
    for (const item of shortages) expect(item.code).toBe('shortfall');
  });
});

describe('renderIssues', () => {
  it('shows the empty state with no issues', () => {
    render(host, []);
    expect(host.textContent).toBe('No layout checks to fix.');
    expect(groups(host)).toHaveLength(0);
  });

  it('opens structural groups and collapses shortages at the bottom', () => {
    render(host, [
      issue('shortfall', 's1', { short: 2 }),
      issue('shortfall', 's2', { short: 1 }),
      issue('open', 'o1'),
      issue('overlap', 'v1'),
    ]);
    const all = groups(host);
    expect(all.map((d) => d.dataset.issueGroup)).toEqual([
      'overlap',
      'open',
      'shortfall',
    ]);
    expect(all.map((d) => d.open)).toEqual([true, true, false]);
    expect(group(host, 'open').className).toContain('error');
    expect(group(host, 'shortfall').className).toContain('warning');
    expect(group(host, 'shortfall').querySelector('summary')!.textContent).toBe(
      'Not enough owned · 2 types (3 pieces short)',
    );
    expect(group(host, 'overlap').querySelector('summary')!.textContent).toBe(
      'Overlap · 1',
    );
  });

  it('lists every short piece in the collapsed shortage group', () => {
    const shortages = Array.from({ length: 30 }, (_, i) => issue('shortfall', `s${i}`));
    render(host, [issue('open', 'o1'), ...shortages]);
    const rows = group(host, 'shortfall').querySelectorAll('[data-issue-piece]');
    expect(rows).toHaveLength(30);
    expect(group(host, 'open').querySelectorAll('[data-issue-piece]')).toHaveLength(1);
  });

  it('caps each structural group with a "+N more" note', () => {
    const opens = Array.from({ length: ISSUE_GROUP_CAP + 3 }, (_, i) =>
      issue('open', `o${i}`),
    );
    render(host, [...opens, issue('overlap', 'v1')]);
    const open = group(host, 'open');
    expect(open.querySelector('summary')!.textContent).toBe(
      `Open end · ${ISSUE_GROUP_CAP + 3}`,
    );
    expect(open.querySelectorAll('[data-issue-piece]')).toHaveLength(ISSUE_GROUP_CAP);
    expect(open.querySelector('.issue-more')!.textContent).toBe('+3 more');
    expect(group(host, 'overlap').querySelectorAll('[data-issue-piece]')).toHaveLength(1);
  });

  it('keeps a group the user toggled across re-renders', () => {
    const issues = [issue('open', 'o1'), issue('shortfall', 's1')];
    render(host, issues);
    group(host, 'shortfall').open = true;
    group(host, 'open').open = false;
    render(host, issues);
    expect(group(host, 'shortfall').open).toBe(true);
    expect(group(host, 'open').open).toBe(false);
  });

  it('selects the piece when a row is clicked', () => {
    render(host, [issue('overlap', 'v1'), issue('shortfall', 's1')]);
    const app = { selectedId: null, drawUi: vi.fn() } as unknown as EditorRuntime;
    const row = group(host, 'shortfall').querySelector<HTMLElement>(
      '[data-issue-piece]',
    )!;
    expect(row.dataset.issuePiece).toBe('s1');
    expect(handlePaletteClick(app, row)).toBe(true);
    expect(app.selectedId).toBe('s1');
    expect(app.drawUi).toHaveBeenCalledOnce();
  });

  it('ignores clicks on a group summary', () => {
    render(host, [issue('overlap', 'v1')]);
    const app = { selectedId: null, drawUi: vi.fn() } as unknown as EditorRuntime;
    const summary = group(host, 'overlap').querySelector<HTMLElement>('summary')!;
    expect(handlePaletteClick(app, summary)).toBe(false);
    expect(app.selectedId).toBeNull();
  });
});
