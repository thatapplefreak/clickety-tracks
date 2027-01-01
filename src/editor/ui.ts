import { listPieceTypes } from '../catalog/catalog';
import { quantityOf, usageRows } from '../layout/collection';
import type { Layout, WorkspaceDocument } from '../layout/types';
import { clear, el } from './dom';

export interface EditorDom {
  canvas: HTMLCanvasElement;
  canvas3d: HTMLCanvasElement;
  palette: HTMLElement;
  usage: HTMLElement;
  fileInput: HTMLInputElement;
  playButton: HTMLButtonElement;
  speedInput: HTMLInputElement;
  status: HTMLElement;
  layoutSelect: HTMLSelectElement;
}

export function mountShell(root: HTMLElement): EditorDom {
  const canvas = el('canvas');
  const canvas3d = el('canvas', { class: 'view3d hidden' });
  const palette = el('div', { class: 'palette-grid' });
  const usage = el('table', { class: 'usage' });
  const fileInput = el('input', { type: 'file', accept: 'application/json', hidden: '' });
  const playButton = el('button', { 'data-action': 'play' }, 'Pause');
  const speedInput = el('input', { type: 'range', min: '20', max: '240', value: '90' });
  const status = el('div', { class: 'status' });
  const layoutSelect = el('select', { 'data-layouts': '' });

  const top = el('header', { class: 'topbar' });
  top.append(
    el('h1', {}, 'Track Table'),
    layoutSelect,
    button('oval', 'Load oval'),
    button('figure8', 'Load figure-8'),
    button('ramp', 'Load ramp'),
    button('new', 'New layout'),
    button('add-layout', 'Add layout'),
    button('delete-layout', 'Delete layout'),
    button('close', 'Close loop'),
    button('undo', 'Undo'),
    button('export', 'Export JSON'),
    button('import', 'Import JSON'),
    ...(import.meta.env.DEV ? [button('reload-mcp', 'Reload MCP file')] : []),
    button('view3d', '3D view'),
    fileInput,
  );

  const left = el('aside', { class: 'palette' });
  left.append(
    el('h2', {}, 'Track pieces'),
    el(
      'p',
      { class: 'muted' },
      'Pegs join sockets only. Male-male or female-female needs an adapter.',
    ),
    palette,
    el('h2', {}, 'Table objects'),
    objectButton('station', 'Station'),
    objectButton('shed', 'Engine shed'),
    objectButton('stop', 'Stop'),
  );

  const stage = el('main', { class: 'stage' });
  stage.append(
    canvas,
    canvas3d,
    el(
      'div',
      { class: 'hint' },
      'Drag empty space to pan · wheel to zoom · R rotate · F flip · Del remove',
    ),
    status,
  );

  const right = el('aside', { class: 'panel right' });
  const speedLabel = el('label');
  speedLabel.append(document.createTextNode('Speed '), speedInput);
  const trainRow = el('div', { class: 'row' });
  trainRow.append(playButton, speedLabel, button('rerail', 'Re-rail'));
  right.append(
    el('h2', {}, 'Train'),
    trainRow,
    el('p', { class: 'muted' }, 'Click a toppled train to put it back on the track.'),
    el('h2', {}, 'Selected piece'),
    button('rotate', 'Rotate 45°'),
    button('reverse', 'Reverse ends'),
    button('flip', 'Flip'),
    button('delete', 'Delete'),
    button('toggle-switch', 'Toggle switch'),
    el('h2', {}, 'My collection'),
    el('p', { class: 'muted' }, 'Used / owned. Counts update as you build.'),
    usage,
  );

  const workspace = el('div', { class: 'workspace' });
  workspace.append(left, stage, right);
  const shell = el('div', { class: 'shell' });
  shell.append(top, workspace);
  root.replaceChildren(shell);

  return {
    canvas,
    canvas3d,
    palette,
    usage,
    fileInput,
    playButton,
    speedInput,
    status,
    layoutSelect,
  };
}

function button(action: string, label: string): HTMLButtonElement {
  return el('button', { 'data-action': action }, label);
}

function objectButton(id: string, label: string): HTMLButtonElement {
  return el('button', { 'data-object': id }, label);
}

export function renderPalette(
  palette: HTMLElement,
  layout: Layout,
  doc: WorkspaceDocument,
  placingTypeId: string | null,
): void {
  clear(palette);
  for (const piece of listPieceTypes()) {
    const used = layout.pieces.filter((item) => item.typeId === piece.id).length;
    const owned = quantityOf(doc.collection, piece.id);
    const btn = el('button', {
      'data-type': piece.id,
      class: placingTypeId === piece.id ? 'active' : '',
    });
    btn.append(
      el('span', {}, `${piece.shortName}${piece.aka ? ` · ${piece.aka}` : ''}`),
      el('span', {}, `${used}/${owned}`),
    );
    palette.append(btn);
  }
}

export function renderUsage(
  table: HTMLElement,
  doc: WorkspaceDocument,
  layout: Layout,
): void {
  clear(table);
  const head = el('tr');
  head.append(el('th', {}, 'Piece'), el('th', {}, 'Used'), el('th', {}, 'Own'));
  table.append(head);
  for (const row of usageRows(doc.collection, layout)) {
    const tr = el('tr', { class: row.used > row.owned ? 'over' : '' });
    const input = el('input', {
      'data-qty': row.typeId,
      type: 'number',
      min: '0',
      value: String(row.owned),
    });
    input.style.width = '3.5rem';
    const own = el('td');
    own.append(input);
    tr.append(el('td', {}, row.name), el('td', {}, String(row.used)), own);
    table.append(tr);
  }
}

export function renderLayouts(select: HTMLSelectElement, doc: WorkspaceDocument): void {
  clear(select);
  for (const layout of doc.layouts) {
    const option = el('option', { value: layout.id }, layout.name);
    if (layout.id === doc.activeLayoutId) option.selected = true;
    select.append(option);
  }
}

export function setStatus(
  status: HTMLElement,
  message: string,
  kind: 'info' | 'error' = 'info',
): void {
  status.textContent = message;
  status.dataset.kind = kind;
}
