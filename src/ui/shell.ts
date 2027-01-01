import { OBJECT_PRESETS } from '../layout/objects';
import type { Layout, PlacedPiece, TrainState, WorkspaceDocument } from '../layout/types';
import { clear, el } from '../editor/dom';
import { confirmDialog, promptDialog } from './dialogs';
import { PALETTE_CATEGORIES, paletteRows, type PaletteQuery } from './palette-model';
import { overuseWarnings } from './palette-model';
import type { UiPrefs } from './prefs';
import { SHORTCUTS } from './shortcuts';
import { pieceThumb } from './thumbs';
import { ToastHost } from './toasts';

export interface ShellState {
  workspace: WorkspaceDocument;
  layout: Layout;
  selected: PlacedPiece | null;
  placingTypeId: string | null;
  placingObjectId: string | null;
  view3d: boolean;
  playing: boolean;
  speedMmS: number;
  trains: TrainState[];
  palette: PaletteQuery;
  prefs: UiPrefs;
  canUndo: boolean;
  canRedo: boolean;
}

export interface EditorDom {
  canvas: HTMLCanvasElement;
  canvas3d: HTMLCanvasElement;
  view3dSlot: HTMLElement;
  fileInput: HTMLInputElement;
  playButton: HTMLButtonElement;
  speedInput: HTMLInputElement;
  status: HTMLElement;
  layoutSelect: HTMLSelectElement;
  searchInput: HTMLInputElement;
  render: (state: ShellState) => void;
  toast: ToastHost;
  confirm: (title: string, message: string, confirmLabel?: string) => Promise<boolean>;
  prompt: (title: string, label: string, value: string) => Promise<string | null>;
  setPaletteQuery: (query: Partial<PaletteQuery>) => void;
  getPaletteQuery: () => PaletteQuery;
}

function button(
  action: string,
  label: string,
  extra: Record<string, string> = {},
): HTMLButtonElement {
  return el('button', { type: 'button', 'data-action': action, ...extra }, label);
}

export function mountShell(root: HTMLElement): EditorDom {
  const canvas = el('canvas', { tabindex: '0', 'aria-label': '2D table view' });
  const canvas3d = el('canvas', {
    class: 'view3d',
    tabindex: '0',
    'aria-label': '3D table view',
  });
  const view3dSlot = el('div', {
    id: 'view3d-slot',
    class: 'view3d-slot hidden',
    'data-view3d-slot': '',
  });
  view3dSlot.append(canvas3d);

  const fileInput = el('input', {
    type: 'file',
    accept: 'application/json',
    hidden: '',
    'aria-hidden': 'true',
  });
  const playButton = button('play', 'Pause', { 'aria-pressed': 'true' });
  const speedInput = el('input', {
    type: 'range',
    min: '20',
    max: '240',
    value: '90',
    'aria-label': 'Train speed',
  });
  const status = el('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const layoutSelect = el('select', {
    'data-layouts': '',
    'aria-label': 'Active layout',
  });
  const searchInput = el('input', {
    type: 'search',
    placeholder: 'Search pieces',
    'aria-label': 'Search pieces',
    'data-palette-search': '',
  });

  let paletteQuery: PaletteQuery = { search: '', category: 'all', ownedOnly: false };

  const skip = el('a', { class: 'skip', href: '#stage' }, 'Skip to table');
  const top = el('header', { class: 'topbar' });
  const brand = el('div', { class: 'brand' });
  brand.append(el('strong', {}, 'Train Table'), el('span', {}, '40 mm wooden track'));
  const layoutTools = el('div', { class: 'tool-group' });
  layoutTools.append(
    layoutSelect,
    button('rename-layout', 'Rename'),
    button('dup-layout', 'Duplicate'),
    button('add-layout', 'New'),
    button('new', 'Clear'),
    button('delete-layout', 'Delete'),
  );
  const editTools = el('div', { class: 'tool-group' });
  editTools.append(
    button('undo', 'Undo', { 'data-undo': '' }),
    button('redo', 'Redo', { 'data-redo': '' }),
    button('close', 'Close loop'),
    button('export', 'Export'),
    button('import', 'Import'),
  );
  if (import.meta.env.DEV) editTools.append(button('reload-mcp', 'Reload MCP'));
  const viewToggle = el('div', {
    class: 'seg',
    role: 'group',
    'aria-label': 'View',
  });
  viewToggle.append(
    button('view2d', '2D', { 'aria-pressed': 'true' }),
    button('view3d', '3D', { 'aria-pressed': 'false' }),
  );
  const chromeTools = el('div', { class: 'tool-group' });
  chromeTools.append(
    button('toggle-left', 'Pieces', {
      'aria-controls': 'palette-panel',
      'aria-expanded': 'true',
    }),
    button('toggle-right', 'Inspect', {
      'aria-controls': 'inspect-panel',
      'aria-expanded': 'true',
    }),
    button('help', 'Shortcuts'),
    button('settings', 'Settings'),
  );
  top.append(brand, layoutTools, editTools, viewToggle, chromeTools, fileInput);

  const left = el('aside', {
    class: 'panel palette',
    id: 'palette-panel',
    'aria-label': 'Piece palette',
  });
  const filters = el('div', {
    class: 'filters',
    role: 'toolbar',
    'aria-label': 'Piece filters',
  });
  for (const category of PALETTE_CATEGORIES) {
    filters.append(
      el(
        'button',
        {
          type: 'button',
          'data-category': category.id,
          class: category.id === 'all' ? 'chip active' : 'chip',
        },
        category.label,
      ),
    );
  }
  const ownedOnly = el('label', { class: 'check' });
  const ownedBox = el('input', { type: 'checkbox', 'data-owned-only': '' });
  ownedOnly.append(ownedBox, document.createTextNode(' Owned only'));
  const palette = el('div', { class: 'palette-grid', 'data-palette': '' });
  const objects = el('div', { class: 'object-row' });
  for (const preset of OBJECT_PRESETS) {
    objects.append(
      el('button', { type: 'button', 'data-object': preset.id }, preset.name),
    );
  }
  left.append(
    el('h2', {}, 'Pieces'),
    el(
      'p',
      { class: 'muted' },
      'A peg joins a socket. Same-gender ends need an adapter.',
    ),
    searchInput,
    filters,
    ownedOnly,
    palette,
    el('h2', {}, 'Table objects'),
    objects,
  );

  const stage = el('main', { class: 'stage', id: 'stage' });
  const empty = el('div', { class: 'empty hidden', 'data-empty': '' });
  empty.append(
    el('h2', {}, 'Start a table'),
    el('p', {}, 'Load a sample, or pick a piece and click the table.'),
    button('oval', 'Oval loop'),
    button('figure8', 'Figure-8'),
    button('ramp', 'Ramp rise'),
    button('bridge', 'Ramp to bridge'),
    button('overunder', 'Over and under'),
    button('tunnel', 'Tunnel under bridge'),
    button('new', 'Blank table'),
  );
  const hint = el('div', { class: 'hint', 'data-hint': '' });
  hint.textContent =
    'Drag empty space to pan · pinch to zoom · R rotate · F flip · T switch · ? shortcuts';
  const dock = el('div', { class: 'train-dock', 'aria-label': 'Train controls' });
  const speedLabel = el('label', { class: 'speed' });
  speedLabel.append(el('span', {}, 'Speed'), speedInput);
  dock.append(
    playButton,
    speedLabel,
    button('add-train', 'Add train'),
    button('remove-train', 'Remove train'),
    button('rerail', 'Re-rail'),
    button('toggle-switch', 'Toggle switch'),
  );
  const toastRoot = el('div', { class: 'toasts', 'aria-live': 'polite' });
  stage.append(canvas, view3dSlot, empty, hint, dock, status, toastRoot);

  const right = el('aside', {
    class: 'panel inspect',
    id: 'inspect-panel',
    'aria-label': 'Inspector and collection',
  });
  const inspector = el('div', { class: 'inspector-actions', 'data-inspector': '' });
  const trainsBox = el('div', { 'data-trains': '' });
  const usage = el('div', { class: 'usage', 'data-usage': '' });
  const tableFields = el('div', { class: 'table-size' });
  const widthInput = el('input', {
    type: 'number',
    min: '400',
    max: '4000',
    step: '10',
    'data-table-width': '',
    'aria-label': 'Table width in millimetres',
  });
  const depthInput = el('input', {
    type: 'number',
    min: '400',
    max: '4000',
    step: '10',
    'data-table-depth': '',
    'aria-label': 'Table depth in millimetres',
  });
  tableFields.append(
    el('h2', {}, 'Table size'),
    labeled('Width mm', widthInput),
    labeled('Depth mm', depthInput),
    button('apply-table', 'Apply size'),
  );
  right.append(
    el('h2', {}, 'Selected piece'),
    inspector,
    el('h2', {}, 'Trains'),
    trainsBox,
    tableFields,
    el('h2', {}, 'My collection'),
    el('p', { class: 'muted' }, 'Used / owned. Over-used pieces are marked.'),
    usage,
  );

  const workspace = el('div', { class: 'workspace' });
  workspace.append(left, stage, right);
  const help = el('dialog', { class: 'modal', 'data-help': '' });
  help.append(el('h2', {}, 'Keyboard shortcuts'));
  const list = el('dl', { class: 'shortcut-list' });
  for (const row of SHORTCUTS) {
    list.append(el('dt', {}, row.keys), el('dd', {}, row.action));
  }
  help.append(list, button('close-help', 'Close'));
  const settings = el('dialog', { class: 'modal', 'data-settings': '' });
  settings.append(el('h2', {}, 'Settings'));
  const themeSelect = el('select', { 'data-theme': '', 'aria-label': 'Theme' });
  themeSelect.append(
    el('option', { value: 'warm' }, 'Warm wood'),
    el('option', { value: 'dusk' }, 'Dusk'),
  );
  const motion = el('input', { type: 'checkbox', 'data-reduced-motion': '' });
  const hints = el('input', { type: 'checkbox', 'data-show-hints': '' });
  settings.append(
    labeled('Theme', themeSelect),
    checkLabel('Reduce motion', motion),
    checkLabel('Show table hints', hints),
    button('close-settings', 'Done'),
  );

  const onboarding = el('dialog', { class: 'modal', 'data-onboarding': '' });
  onboarding.setAttribute('aria-labelledby', 'onboarding-title');
  onboarding.append(
    el('h2', { id: 'onboarding-title' }, 'Welcome to Train Table'),
    el(
      'p',
      {},
      'Build a 40 mm wooden track layout, keep a local collection, and run trains. Nothing leaves this browser.',
    ),
    el('ol', { class: 'onboard-steps' }),
  );
  const steps = onboarding.querySelector('ol')!;
  for (const text of [
    'Pick a piece from the palette. Pegs join sockets only.',
    'Click the table to place it, then drag pieces to snap them together.',
    'Use Play to run trains. Open ends derail; a buffer stop halts a train.',
    'On a tablet, drag to pan, pinch to zoom, and twist to rotate a selected piece.',
  ]) {
    steps.append(el('li', {}, text));
  }
  onboarding.append(button('dismiss-onboarding', 'Start building', { class: 'primary' }));

  const shell = el('div', { class: 'shell' });
  shell.append(skip, top, workspace, help, settings, onboarding);
  root.replaceChildren(shell);

  const toast = new ToastHost(toastRoot);

  function render(state: ShellState): void {
    renderLayouts(layoutSelect, state.workspace);
    renderPalette(palette, state);
    renderInspector(inspector, state);
    renderTrains(trainsBox, state);
    renderUsage(usage, state);
    playButton.textContent = state.playing ? 'Pause' : 'Play';
    playButton.setAttribute('aria-pressed', state.playing ? 'true' : 'false');
    speedInput.value = String(state.speedMmS);
    widthInput.value = String(state.layout.table.widthMm);
    depthInput.value = String(state.layout.table.depthMm);
    canvas.classList.toggle('hidden', state.view3d);
    view3dSlot.classList.toggle('hidden', !state.view3d);
    const view2dBtn = top.querySelector<HTMLButtonElement>('[data-action="view2d"]');
    const view3dBtn = top.querySelector<HTMLButtonElement>('[data-action="view3d"]');
    view2dBtn?.setAttribute('aria-pressed', state.view3d ? 'false' : 'true');
    view3dBtn?.setAttribute('aria-pressed', state.view3d ? 'true' : 'false');
    empty.classList.toggle(
      'hidden',
      state.layout.pieces.length > 0 || Boolean(state.placingTypeId) || state.view3d,
    );
    hint.classList.toggle('hidden', !state.prefs.showHints);
    left.classList.toggle('collapsed', !state.prefs.leftOpen);
    right.classList.toggle('collapsed', !state.prefs.rightOpen);
    top
      .querySelector('[data-action="toggle-left"]')
      ?.setAttribute('aria-expanded', state.prefs.leftOpen ? 'true' : 'false');
    top
      .querySelector('[data-action="toggle-right"]')
      ?.setAttribute('aria-expanded', state.prefs.rightOpen ? 'true' : 'false');
    if (!state.prefs.dismissedOnboarding && !onboarding.open) onboarding.showModal();
    if (state.prefs.dismissedOnboarding && onboarding.open) onboarding.close();
    const undoBtn = top.querySelector<HTMLButtonElement>('[data-undo]');
    const redoBtn = top.querySelector<HTMLButtonElement>('[data-redo]');
    if (undoBtn) undoBtn.disabled = !state.canUndo;
    if (redoBtn) redoBtn.disabled = !state.canRedo;
    themeSelect.value = state.prefs.theme;
    motion.checked = state.prefs.reducedMotion;
    hints.checked = state.prefs.showHints;
    ownedBox.checked = state.palette.ownedOnly;
    if (document.activeElement !== searchInput) {
      searchInput.value = state.palette.search;
    }
    for (const chip of filters.querySelectorAll<HTMLButtonElement>('[data-category]')) {
      chip.classList.toggle('active', chip.dataset.category === state.palette.category);
    }
    const warnings = overuseWarnings(state.layout, state.workspace.collection);
    if (warnings.length > 0) {
      status.dataset.kind = 'warn';
      status.textContent = `Using more than you own: ${warnings
        .map((row) => `${row.piece.shortName} ${row.used}/${row.owned}`)
        .join(', ')}`;
    } else if (status.dataset.kind === 'warn') {
      status.textContent = '';
      delete status.dataset.kind;
    }
  }

  return {
    canvas,
    canvas3d,
    view3dSlot,
    fileInput,
    playButton,
    speedInput,
    status,
    layoutSelect,
    searchInput,
    render,
    toast,
    confirm: (title, message, confirmLabel) =>
      confirmDialog(shell, title, message, confirmLabel),
    prompt: (title, label, value) => promptDialog(shell, title, label, value),
    setPaletteQuery: (query) => {
      paletteQuery = { ...paletteQuery, ...query };
    },
    getPaletteQuery: () => paletteQuery,
  };
}

function publicLabel(piece: { aka?: string; shortName: string }): string {
  const aka = piece.aka ?? '';
  if (!aka || /ikea|brio|thomas/i.test(aka)) return piece.shortName;
  return aka;
}

function labeled(text: string, control: HTMLElement): HTMLLabelElement {
  const label = el('label', { class: 'stack' });
  label.append(el('span', {}, text), control);
  return label;
}

function checkLabel(text: string, control: HTMLInputElement): HTMLLabelElement {
  const label = el('label', { class: 'check' });
  label.append(control, document.createTextNode(` ${text}`));
  return label;
}

function renderLayouts(select: HTMLSelectElement, doc: WorkspaceDocument): void {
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

function renderPalette(host: HTMLElement, state: ShellState): void {
  clear(host);
  const rows = paletteRows(state.layout, state.workspace.collection, state.palette);
  if (rows.length === 0) {
    host.append(el('p', { class: 'muted' }, 'No pieces match that search.'));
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
        { class: row.over ? 'count over' : 'count' },
        `${row.used}/${row.owned}`,
      ),
    );
    btn.append(pieceThumb(row.piece), meta);
    host.append(btn);
  }
}

function renderInspector(host: HTMLElement, state: ShellState): void {
  clear(host);
  if (!state.selected) {
    host.append(el('p', { class: 'muted' }, 'Select a piece on the table.'));
    return;
  }
  host.append(
    el('p', {}, state.selected.geometry.name),
    button('rotate', 'Rotate 45°'),
    button('reverse', 'Reverse ends'),
    button('flip', state.selected.geometry.category === 'ramp' ? 'Flip ramp' : 'Flip'),
    button('delete', 'Delete'),
  );
  if (state.selected.geometry.switchable) {
    host.append(
      button('toggle-switch', `Toggle switch (${state.selected.switchState ?? 'main'})`),
    );
  }
}

function renderTrains(host: HTMLElement, state: ShellState): void {
  clear(host);
  if (state.layout.trains.length === 0) {
    host.append(el('p', { class: 'muted' }, 'No trains on this table.'));
    return;
  }
  const list = el('ul', { class: 'train-list' });
  for (const def of state.layout.trains) {
    const live = state.trains.find((item) => item.id === def.id);
    const motion = live?.motion ?? 'running';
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
    const reverse = el(
      'button',
      { type: 'button', 'data-action': 'reverse-train', 'data-train': def.id },
      live?.direction === -1 ? 'Forward' : 'Reverse',
    );
    const remove = el(
      'button',
      { type: 'button', 'data-action': 'remove-train', 'data-train': def.id },
      'Remove',
    );
    item.append(
      el('strong', {}, def.name),
      el('span', { class: 'muted' }, motion),
      slider,
      reverse,
      remove,
    );
    list.append(item);
  }
  host.append(list);
}

function renderUsage(host: HTMLElement, state: ShellState): void {
  clear(host);
  const table = el('table', { class: 'usage-table' });
  const head = el('tr');
  head.append(el('th', {}, 'Piece'), el('th', {}, 'Used'), el('th', {}, 'Own'));
  table.append(head);
  for (const row of paletteRows(state.layout, state.workspace.collection, {
    search: '',
    category: 'all',
    ownedOnly: false,
  })) {
    const tr = el('tr', { class: row.over ? 'over' : '' });
    const input = el('input', {
      'data-qty': row.piece.id,
      type: 'number',
      min: '0',
      value: String(row.owned),
      'aria-label': `Owned ${row.piece.name}`,
    });
    const own = el('td');
    own.append(input);
    tr.append(el('td', {}, row.piece.name), el('td', {}, String(row.used)), own);
    table.append(tr);
  }
  host.append(table);
}

export function setStatus(
  status: HTMLElement,
  message: string,
  kind: 'info' | 'error' | 'warn' = 'info',
): void {
  status.textContent = message;
  status.dataset.kind = kind;
}
