import { OBJECT_PRESETS } from '../layout/objects';
import { trainStatus } from '../train/roster';
import { safeRunningToggle, trainOptionControls } from './train-options';
import type { Layout, PlacedPiece, TrainState, WorkspaceDocument } from '../layout/types';
import { clear, el } from '../editor/dom';
import { confirmDialog, promptDialog } from './dialogs';
import { PALETTE_CATEGORIES, paletteRows, type PaletteQuery } from './palette-model';
import { overuseWarnings } from './palette-model';
import type { UiPrefs } from './prefs';
import { SHORTCUTS } from './shortcuts';
import { pieceThumb } from './thumbs';
import { ToastHost } from './toasts';
import { genericOwned, productRows } from './collection-model';
import { GOAL_SLIDERS, defaultGoals } from './suggest-view';
import { issueLabel, type EditorIssue } from './validation';
import { toppledCount } from './wreck-alerts';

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
  issues: EditorIssue[];
  productSearch: string;
}

export interface EditorDom {
  canvas: HTMLCanvasElement;
  overlay: HTMLCanvasElement;
  canvas3d: HTMLCanvasElement;
  pasteBox: HTMLTextAreaElement;
  suggestResults: HTMLElement;
  collectionDialog: HTMLDialogElement;
  suggestDialog: HTMLDialogElement;
  view3dSlot: HTMLElement;
  fileInput: HTMLInputElement;
  playButton: HTMLButtonElement;
  speedInput: HTMLInputElement;
  status: HTMLElement;
  layoutSelect: HTMLSelectElement;
  searchInput: HTMLInputElement;
  render: (state: ShellState) => void;
  /** Refresh only the motion labels and wreck badge, for changes between renders. */
  updateMotion: (trains: TrainState[]) => void;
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
    button('new', 'Clear', { 'aria-label': 'Clear table' }),
    button('delete-layout', 'Delete', { 'aria-label': 'Delete layout' }),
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
    button('open-collection', 'Collection'),
    button('open-suggest', 'Suggest'),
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
    button('rerail', 'Re-rail All'),
    button('toggle-switch', 'Toggle switch'),
  );
  const wreckBadge = el('div', {
    class: 'wreck-badge hidden',
    'data-wreck-badge': '',
    role: 'status',
  });
  const overlay = el('canvas', {
    class: 'issue-overlay',
    'data-issue-overlay': '',
    'aria-hidden': 'true',
  });
  const toastRoot = el('div', { class: 'toasts', 'aria-live': 'polite' });
  stage.append(
    canvas,
    overlay,
    view3dSlot,
    empty,
    hint,
    dock,
    wreckBadge,
    status,
    toastRoot,
  );

  const right = el('aside', {
    class: 'panel inspect',
    id: 'inspect-panel',
    'aria-label': 'Inspector and collection',
  });
  const inspector = el('div', { class: 'inspector-actions', 'data-inspector': '' });
  const trainsBox = el('div', { 'data-trains': '' });
  const usage = el('div', { class: 'usage', 'data-usage': '' });
  const issuesBox = el('div', { class: 'issue-list', 'data-issues': '' });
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
    el('h2', {}, 'Checks'),
    issuesBox,
    tableFields,
    el('h2', {}, 'My collection'),
    el('p', { class: 'muted' }, 'Used / owned. Over-used pieces are marked.'),
    usage,
    button('open-collection', 'Edit products'),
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

  const collectionDialog = el('dialog', {
    class: 'modal wide',
    'data-collection': '',
  });
  collectionDialog.setAttribute('aria-labelledby', 'collection-title');
  const productSearch = el('input', {
    type: 'search',
    'data-product-search': '',
    placeholder: 'Search maker, name, or item number',
    'aria-label': 'Search products',
  });
  const productList = el('div', { class: 'product-list', 'data-products': '' });
  const pasteBox = el('textarea', {
    'data-paste': '',
    rows: '5',
    placeholder: '12 long straight\n4 curve\n2 x 33341',
    'aria-label': 'Paste a collection list',
  });
  const pasteReport = el('div', { class: 'paste-report', 'data-paste-report': '' });
  collectionDialog.append(
    el('h2', { id: 'collection-title' }, 'Collection'),
    el(
      'p',
      { class: 'muted' },
      'Quantities are stored by product. Maker, item name, and item number are plain text. Generic types stay available when a product is not listed.',
    ),
    productSearch,
    productList,
    el('h3', {}, 'Paste a list'),
    pasteBox,
    button('import-paste', 'Add matched lines'),
    pasteReport,
    button('close-collection', 'Done'),
  );

  const suggestDialog = el('dialog', { class: 'modal wide', 'data-suggest': '' });
  suggestDialog.setAttribute('aria-labelledby', 'suggest-title');
  const suggestWidth = el('input', {
    type: 'number',
    min: '400',
    max: '4000',
    'data-suggest-width': '',
    'aria-label': 'Suggestion table width',
  });
  const suggestDepth = el('input', {
    type: 'number',
    min: '400',
    max: '4000',
    'data-suggest-depth': '',
    'aria-label': 'Suggestion table depth',
  });
  const goalBox = el('div', { class: 'goal-sliders' });
  const goals = defaultGoals();
  for (const goal of GOAL_SLIDERS) {
    const slider = el('input', {
      type: 'range',
      min: '0',
      max: '2',
      step: '0.1',
      value: String(goals[goal.key]),
      'data-goal': goal.key,
      'aria-label': goal.label,
    });
    goalBox.append(labeled(goal.label, slider));
  }
  const suggestResults = el('div', {
    class: 'suggest-results',
    'data-suggest-results': '',
  });
  suggestDialog.append(
    el('h2', { id: 'suggest-title' }, 'Layout suggestions'),
    labeled('Width mm', suggestWidth),
    labeled('Depth mm', suggestDepth),
    goalBox,
    button('run-suggest', 'Find layouts', { class: 'primary' }),
    suggestResults,
    button('close-suggest', 'Close'),
  );

  const shell = el('div', { class: 'shell' });
  shell.append(
    skip,
    top,
    workspace,
    help,
    settings,
    onboarding,
    collectionDialog,
    suggestDialog,
  );
  root.replaceChildren(shell);

  const toast = new ToastHost(toastRoot);

  function render(state: ShellState): void {
    renderLayouts(layoutSelect, state.workspace);
    renderPalette(palette, state);
    renderInspector(inspector, state);
    renderTrains(trainsBox, state);
    renderUsage(usage, state);
    renderProducts(productList, state);
    renderIssues(issuesBox, state);
    renderWreckBadge(wreckBadge, state.trains);
    overlay.classList.toggle('hidden', state.view3d);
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
    if (warnings.length === 0) {
      if (status.dataset.kind === 'overuse') clearStatus(status);
    } else if (!['warn', 'waiting'].includes(status.dataset.kind ?? '')) {
      const list = warnings.map(
        (row) => `${row.piece.shortName} ${row.used}/${row.owned}`,
      );
      setStatus(status, `Using more than you own: ${list.join(', ')}`, 'overuse');
    }
  }

  function updateMotion(trains: TrainState[]): void {
    const labels = trainsBox.querySelectorAll<HTMLElement>('[data-train-motion]');
    for (const label of labels) {
      const train = trains.find((item) => item.id === label.dataset.trainMotion);
      label.textContent = trainStatus(train);
    }
    renderWreckBadge(wreckBadge, trains);
  }

  return {
    canvas,
    overlay,
    canvas3d,
    pasteBox,
    suggestResults,
    collectionDialog,
    suggestDialog,
    view3dSlot,
    fileInput,
    playButton,
    speedInput,
    status,
    layoutSelect,
    searchInput,
    render,
    updateMotion,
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
    button('delete', 'Delete piece'),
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
      el(
        'span',
        { class: 'muted', 'data-testid': 'train-motion', 'data-train-motion': def.id },
        motion,
      ),
      slider,
      ...trainOptionControls(def, live, speed),
      reverse,
      remove,
    );
    list.append(item);
  }
  host.append(list);
}

function renderWreckBadge(badge: HTMLElement, trains: TrainState[]): void {
  const toppled = toppledCount(trains);
  badge.classList.toggle('hidden', toppled === 0);
  const text =
    toppled === 1
      ? '1 train is off the track. Click it to re-rail.'
      : `${toppled} trains are off the track. Click one, or use Re-rail All.`;
  // Screen readers announce every write to a status region, even the same text.
  if (badge.textContent !== text) badge.textContent = text;
}

function renderUsage(host: HTMLElement, state: ShellState): void {
  clear(host);
  const table = el('table', { class: 'usage-table' });
  const head = el('tr');
  head.append(el('th', {}, 'Piece'), el('th', {}, 'Used'), el('th', {}, 'Generic'));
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

function renderProducts(host: HTMLElement, state: ShellState): void {
  if (
    document.activeElement?.closest('[data-products]') &&
    document.activeElement instanceof HTMLInputElement
  ) {
    return;
  }
  clear(host);
  const rows = productRows(state.workspace.collection, state.productSearch);
  if (rows.length === 0) {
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
          },
          'Reference',
        ),
      );
    }
    item.append(input);
    host.append(item);
  }
}

function renderIssues(host: HTMLElement, state: ShellState): void {
  clear(host);
  if (state.issues.length === 0) {
    host.append(el('p', { class: 'muted' }, 'No layout checks to fix.'));
    return;
  }
  const list = el('ul', { class: 'issue-items' });
  for (const issue of state.issues.slice(0, 12)) {
    const item = el('li');
    const buttonEl = el(
      'button',
      {
        type: 'button',
        'data-issue-piece': issue.pieceIds[0] ?? '',
        class: 'issue-button',
      },
      `${issueLabel(issue.code)}: ${issue.message}`,
    );
    item.append(buttonEl);
    list.append(item);
  }
  if (state.issues.length > 12) {
    list.append(el('li', { class: 'muted' }, `${state.issues.length - 12} more`));
  }
  host.append(list);
}

/**
 * `warn` is a wreck message, `waiting` is safe running holding every train, and
 * `overuse` is redrawn from the collection.
 */
export type StatusKind = 'info' | 'error' | 'warn' | 'waiting' | 'overuse';

export function setStatus(
  status: HTMLElement,
  message: string,
  kind: StatusKind = 'info',
): void {
  status.textContent = message;
  status.dataset.kind = kind;
}

export function clearStatus(status: HTMLElement): void {
  status.textContent = '';
  delete status.dataset.kind;
}
