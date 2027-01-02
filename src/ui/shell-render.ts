// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { isRaised, liftSpan } from '../layout/lifting';
import { signalState } from '../layout/signal';
import { isSawmill } from '../layout/sawmill';
import { trainStatus } from '../train/roster';
import { safeRunningToggle, trainOptionControls, uncoupleButton } from './train-options';
import type { TrainState, WorkspaceDocument } from '../layout/types';
import { clear, el } from '../editor/dom';
import { paletteRows } from './palette-model';
import { genericOwned, productRows, setRows, type SetRow } from './collection-model';
import {
  groupIssues,
  piecesShort,
  type EditorIssue,
  type IssueGroup,
} from './validation';
import type { ShellState } from './shell';
import { button, checkLabel, unconfirmedLine } from './shell-dom';
import {
  collectionFilters,
  filterCollectionRows,
  loadCollectionShowAll,
  saveCollectionShowAll,
} from './collection-filter';
import { pieceThumb } from './thumbs';
import { toppledCount } from './wreck-alerts';

function publicLabel(piece: { aka?: string; shortName: string }): string {
  const aka = piece.aka ?? '';
  if (!aka || /ikea|brio|thomas/i.test(aka)) return piece.shortName;
  return aka;
}

export function renderLayouts(select: HTMLSelectElement, doc: WorkspaceDocument): void {
  const current = select.value;
  clear(select);
  for (const layout of doc.layouts) {
    const option = el('option', { value: layout.id }, layout.name);
    if (layout.id === doc.activeLayoutId) option.selected = true;
    select.append(option);
  }
  if (current && [...select.options].some((option) => option.value === current)) {
    select.value = doc.activeLayoutId;
  }
}

export function renderPalette(host: HTMLElement, state: ShellState): void {
  clear(host);
  const rows = paletteRows(state.layout, state.workspace.collection, state.palette);
  if (rows.length === 0) {
    const empty = el('div', { class: 'palette-empty', 'data-palette-empty': '' });
    empty.append(
      el(
        'p',
        { class: 'muted' },
        state.palette.ownedOnly
          ? 'No owned pieces match.'
          : 'No pieces match that search.',
      ),
      button('clear-palette-filters', 'Clear filters'),
    );
    host.append(empty);
    return;
  }
  for (const row of rows) {
    const btn = el('button', {
      type: 'button',
      'data-type': row.piece.id,
      class: [
        'piece-card',
        state.placingTypeId === row.piece.id ? 'active' : '',
        row.over ? 'over' : '',
      ]
        .filter(Boolean)
        .join(' '),
      'aria-pressed': state.placingTypeId === row.piece.id ? 'true' : 'false',
      'aria-label': `${row.piece.name}, used ${row.used} of ${row.owned} owned`,
    });
    const meta = el('span', { class: 'piece-meta' });
    meta.append(
      el('strong', {}, row.piece.name),
      el('span', { class: 'muted' }, publicLabel(row.piece)),
      el(
        'span',
        {
          class: row.over ? 'count over' : 'count',
          title: row.over
            ? `Used ${row.used}, own ${row.owned}: ${row.used - row.owned} more than you own`
            : `Used ${row.used} of ${row.owned} owned`,
        },
        `${row.used}/${row.owned}`,
      ),
    );
    btn.append(pieceThumb(row.piece), meta);
    host.append(btn);
  }
}

export function renderInspector(host: HTMLElement, state: ShellState): void {
  clear(host);
  if (state.selectedObject) {
    host.append(
      el('p', {}, state.selectedObject.name),
      button('rotate', 'Rotate 45°'),
      button('duplicate-object', 'Duplicate', { 'aria-label': 'Duplicate object' }),
      button('delete', 'Remove', { class: 'danger', 'aria-label': 'Delete object' }),
    );
    return;
  }
  if (state.selectedCount > 1) {
    host.append(
      el('p', {}, `${state.selectedCount} pieces selected`),
      button('duplicate-piece', 'Duplicate', { 'aria-label': 'Duplicate pieces' }),
      button('delete', 'Remove', { class: 'danger', 'aria-label': 'Delete pieces' }),
    );
    return;
  }
  if (!state.selected) {
    host.append(
      el(
        'p',
        { class: 'muted' },
        'Click a track piece or table object to inspect, rotate (R), or flip (F).',
      ),
    );
    return;
  }
  host.append(
    el('p', {}, state.selected.geometry.name),
    button('rotate', 'Rotate 45°'),
    button('flip', state.selected.geometry.category === 'ramp' ? 'Flip ramp' : 'Flip'),
    button('reverse', 'Reverse ends'),
    button('duplicate-piece', 'Duplicate', { 'aria-label': 'Duplicate piece' }),
  );
  if (liftSpan(state.selected)) {
    host.append(
      button('toggle-bridge', isRaised(state.selected) ? 'Lower bridge' : 'Raise bridge'),
    );
  }
  const signal = signalState(state.selected);
  if (signal) {
    host.append(button('toggle-signal', signal === 'stop' ? 'Set to go' : 'Set to stop'));
  }
  if (isSawmill(state.selected)) host.append(button('tip-log', 'Tip a log'));
  if (state.selected.geometry.switchable) {
    host.append(
      button('toggle-switch', `Toggle switch (${state.selected.switchState ?? 'main'})`, {
        'aria-label': `Toggle switch (${state.selected.switchState ?? 'main'}) on ${state.selected.geometry.name}`,
      }),
    );
  }
  host.append(
    button('delete', 'Remove', { class: 'danger', 'aria-label': 'Delete piece' }),
  );
}

export function renderTrains(host: HTMLElement, state: ShellState): void {
  // The list is drawn again after every change, so keep the open options open.
  const open = new Set(
    [...host.querySelectorAll<HTMLElement>('[data-train-options]:not(.hidden)')].map(
      (node) => node.dataset.trainOptions,
    ),
  );
  clear(host);
  if (state.layout.trains.length === 0) {
    host.append(el('p', { class: 'muted' }, 'No trains on this table.'));
    return;
  }
  host.append(safeRunningToggle(state.layout));
  const list = el('ul', { class: 'train-list' });
  for (const def of state.layout.trains) {
    const live = state.trains.find((item) => item.id === def.id);
    const motion = trainStatus(live);
    const item = el('li', { class: 'train-card' });
    const speed = live?.targetSpeedMmS ?? live?.speedMmS ?? state.speedMmS;
    const slider = el('input', {
      type: 'range',
      min: '20',
      max: '240',
      value: String(speed),
      'data-train-speed': def.id,
      'aria-label': `${def.name} speed`,
    });
    const turn = live?.direction === -1 ? 'Forward' : 'Reverse';
    const reverse = button('reverse-train', turn, {
      'data-train': def.id,
      'aria-label': `${turn} ${def.name}`,
    });
    const remove = button('remove-train', 'Remove', {
      'data-train': def.id,
      class: 'danger',
      'aria-label': `Remove ${def.name}`,
    });
    const actions = el('div', { class: 'train-actions' });
    const options = el('div', {
      class: open.has(def.id) ? 'train-options' : 'train-options hidden',
      id: `train-options-${def.id}`,
      'data-train-options': def.id,
    });
    options.append(...trainOptionControls(def, live, speed), uncoupleButton(def, live));
    const toggle = button('toggle-train-options', 'Options', {
      'data-train': def.id,
      'aria-label': `Options for ${def.name}`,
      'aria-controls': options.id,
      'aria-expanded': String(open.has(def.id)),
    });
    actions.append(reverse, toggle, remove);
    const head = el('div', { class: 'train-head' });
    head.append(
      el('strong', {}, def.name),
      el(
        'span',
        { class: 'muted', 'data-testid': 'train-motion', 'data-train-motion': def.id },
        motion,
      ),
    );
    const speedRow = el('div', { class: 'train-speed' });
    speedRow.append(
      el('span', {}, 'Speed'),
      slider,
      el('span', { 'data-train-speed-value': def.id }, `${speed} mm/s`),
    );
    item.append(head, speedRow, actions, options);
    list.append(item);
  }
  host.append(list);
}

export function renderWreckBadge(badge: HTMLElement, trains: TrainState[]): void {
  const toppled = toppledCount(trains);
  badge.classList.toggle('hidden', toppled === 0);
  const text =
    toppled === 1
      ? '1 train is off the track. Click it to re-rail.'
      : `${toppled} trains are off the track. Click one, or use Re-rail all.`;
  // Screen readers announce every write to a status region, even the same text.
  if (badge.textContent !== text) badge.textContent = text;
}

export function renderUsage(host: HTMLElement, state: ShellState): void {
  clear(host);
  const showAll = loadCollectionShowAll();
  const toggle = el('input', {
    type: 'checkbox',
    'data-collection-show-all': '',
  });
  toggle.checked = showAll;
  toggle.addEventListener('change', () => {
    saveCollectionShowAll(toggle.checked);
    renderUsage(host, state);
    host.querySelector<HTMLInputElement>('[data-collection-show-all]')?.focus();
  });
  const controls = el('div', { class: 'usage-controls' });
  controls.append(checkLabel('Show all', toggle));
  host.append(controls);
  const all = paletteRows(state.layout, state.workspace.collection, {
    search: '',
    category: 'all',
    ownedOnly: false,
  });
  const rows = filterCollectionRows(all, collectionFilters({ showAll }));
  if (rows.length === 0) {
    const onTable = all.some((row) => row.used > 0);
    host.append(
      el(
        'p',
        { class: 'muted usage-empty', 'data-usage-empty': '' },
        onTable
          ? 'No pieces to show.'
          : 'No pieces on the table yet. Tick Show all to set what you own.',
      ),
    );
    return;
  }
  const table = el('table', { class: 'usage-table' });
  const head = el('tr');
  head.append(el('th', {}, 'Piece'), el('th', {}, 'Used'), el('th', {}, 'Generic'));
  table.append(head);
  for (const row of rows) {
    const tr = el('tr', { class: row.over ? 'over' : '' });
    const input = el('input', {
      'data-qty': row.piece.id,
      type: 'number',
      min: '0',
      value: String(genericOwned(state.workspace.collection, row.piece.id)),
      'aria-label': `Generic owned ${row.piece.name}`,
    });
    const own = el('td');
    own.append(input);
    tr.append(
      el('td', {}, row.piece.name),
      el('td', {}, `${row.used}/${row.owned}`),
      own,
    );
    table.append(tr);
  }
  host.append(table);
}

export function renderProducts(host: HTMLElement, state: ShellState): void {
  if (
    document.activeElement?.closest('[data-products]') &&
    document.activeElement instanceof HTMLInputElement
  ) {
    return;
  }
  clear(host);
  const rows = productRows(state.workspace.collection, state.productSearch);
  const sets = state.productSearch.trim() ? setRows(state.productSearch) : [];
  if (rows.length === 0 && sets.length === 0) {
    host.append(
      el(
        'p',
        { class: 'muted' },
        state.productSearch
          ? 'No products match that search.'
          : 'Search to add a product, or paste a list below.',
      ),
    );
    return;
  }
  for (const row of rows) {
    const item = el('div', { class: 'product-row' });
    const text = el('div', { class: 'product-text' });
    text.append(
      el('span', {}, row.maker),
      el('span', {}, row.name),
      el('span', {}, row.itemNumber),
    );
    const input = el('input', {
      type: 'number',
      min: '0',
      value: String(row.quantity),
      'data-product-qty': row.productId,
      'aria-label': `Owned ${row.maker} ${row.name} ${row.itemNumber}`,
    });
    item.append(text);
    if (row.wikiUrl) {
      item.append(
        el(
          'a',
          {
            href: row.wikiUrl,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': `Reference for ${row.maker} ${row.name} ${row.itemNumber}`,
          },
          'Reference',
        ),
      );
    }
    item.append(input);
    host.append(item);
  }
  if (sets.length > 0) {
    host.append(el('h3', {}, 'Boxed sets'), ...sets.map(setCard));
  }
}

export function renderSets(host: HTMLElement, state: ShellState): void {
  // The catalog is fixed, so only a new search changes the list.
  if (host.dataset.search === state.setSearch) return;
  host.dataset.search = state.setSearch;
  clear(host);
  const rows = setRows(state.setSearch);
  if (rows.length === 0) {
    host.append(el('p', { class: 'muted' }, 'No sets match that search.'));
  }
  for (const row of rows) host.append(setCard(row));
}

function setCard(row: SetRow): HTMLElement {
  const item = el('div', { class: 'product-row', 'data-set-row': row.setId });
  const text = el('div', { class: 'set-text' });
  const title = el('div', { class: 'set-title' });
  title.append(el('strong', {}, row.name));
  text.append(
    title,
    el(
      'span',
      { class: 'muted' },
      `${row.maker} · ${row.itemNumber} · ${row.pieceCount} ${row.pieceCount === 1 ? 'piece' : 'pieces'}`,
    ),
    el('span', { class: 'muted set-contents' }, row.contents),
  );
  if (row.unconfirmedNote) text.append(unconfirmedLine(row.unconfirmedNote));
  item.append(
    text,
    button('add-set', 'Add', {
      'data-set': row.setId,
      'aria-label': `Add ${row.name}, ${row.maker} ${row.itemNumber}`,
    }),
  );
  return item;
}

/** Rows shown per structural Checks group before a "+N more" note. */
export const ISSUE_GROUP_CAP = 12;

function issueRow(issue: EditorIssue): HTMLLIElement {
  const item = el('li');
  item.append(
    el(
      'button',
      {
        type: 'button',
        'data-issue-piece': issue.pieceIds[0] ?? '',
        class: 'issue-button',
      },
      issue.message,
    ),
  );
  return item;
}

function groupSummary(group: IssueGroup): string {
  const count = group.issues.length;
  if (group.code !== 'shortfall') return `${group.label} · ${count}`;
  const short = piecesShort(group.issues);
  return `${group.label} · ${count} ${count === 1 ? 'type' : 'types'} (${short} ${short === 1 ? 'piece' : 'pieces'} short)`;
}

/**
 * Renders Checks as one `<details>` per issue group. Structural groups start
 * open and are capped so a flood of shortages never hides them; "Not enough
 * owned" starts collapsed at the bottom. A group the user opened or closed
 * keeps that state across re-renders.
 */
export function renderIssues(host: HTMLElement, state: ShellState): void {
  const wasOpen = new Map<string, boolean>();
  for (const details of host.querySelectorAll<HTMLDetailsElement>('[data-issue-group]')) {
    wasOpen.set(details.dataset.issueGroup ?? '', details.open);
  }
  clear(host);
  if (state.issues.length === 0) {
    host.append(el('p', { class: 'muted' }, 'No layout checks to fix.'));
    return;
  }
  for (const group of groupIssues(state.issues)) {
    const structural = group.code !== 'shortfall';
    const details = el('details', {
      class: `issue-group ${group.severity}`,
      'data-issue-group': group.code,
    });
    details.open = wasOpen.get(group.code) ?? structural;
    details.append(el('summary', { class: 'issue-summary' }, groupSummary(group)));
    const list = el('ul', { class: 'issue-items' });
    const shown = structural ? group.issues.slice(0, ISSUE_GROUP_CAP) : group.issues;
    for (const issue of shown) list.append(issueRow(issue));
    const hidden = group.issues.length - shown.length;
    if (hidden > 0)
      list.append(el('li', { class: 'muted issue-more' }, `+${hidden} more`));
    details.append(list);
    host.append(details);
  }
}
