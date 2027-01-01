// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { isRaised, liftSpan } from '../layout/lifting';
import { tryGetPieceType } from '../catalog/catalog';
import { isSawmill } from '../layout/sawmill';
import { OBJECT_PRESETS } from '../layout/objects';
import { trainStatus } from '../train/roster';
import { safeRunningToggle, trainOptionControls, uncoupleButton } from './train-options';
import type {
  Layout,
  PlacedPiece,
  SceneObject,
  TrainState,
  WorkspaceDocument,
} from '../layout/types';
import type { OfficialCredit } from '../suggest';
import { clear, el } from '../editor/dom';
import { confirmDialog, promptDialog } from './dialogs';
import { PALETTE_CATEGORIES, paletteRows, type PaletteQuery } from './palette-model';
import { overuseWarnings } from './palette-model';
import { icon } from './icons';
import { legalLine, legalLink } from './legal';
import { menu } from './menu';
import { visiblePanels, type UiPrefs } from './prefs';
import { watchRoom } from './room';
import { shortfallWarning } from './shortfall';
import { POINTER_HELP, SHORTCUTS } from './shortcuts';
import { pieceThumb } from './thumbs';
import { ToastHost } from './toasts';
import {
  PASTE_EXAMPLE,
  genericOwned,
  productRows,
  setRows,
  type SetRow,
} from './collection-model';
import { GOAL_SLIDERS, defaultGoals } from './suggest-view';
import { issueLabel, type EditorIssue } from './validation';
import { toppledCount } from './wreck-alerts';

export interface ShellState {
  workspace: WorkspaceDocument;
  layout: Layout;
  /** The selected piece of track, if it is the only one. */
  selected: PlacedPiece | null;
  /** How many pieces of track are selected. */
  selectedCount: number;
  selectedObject: SceneObject | null;
  placingTypeId: string | null;
  placingObjectId: string | null;
  view3d: boolean;
  /** The 3D view's code is on its way. */
  loading3d: boolean;
  playing: boolean;
  speedMmS: number;
  trains: TrainState[];
  palette: PaletteQuery;
  prefs: UiPrefs;
  canUndo: boolean;
  canRedo: boolean;
  issues: EditorIssue[];
  productSearch: string;
  setSearch: string;
}

export interface EditorDom {
  canvas: HTMLCanvasElement;
  overlay: HTMLCanvasElement;
  canvas3d: HTMLCanvasElement;
  pasteBox: HTMLTextAreaElement;
  suggestResults: HTMLElement;
  collectionDialog: HTMLDialogElement;
  suggestDialog: HTMLDialogElement;
  setsDialog: HTMLDialogElement;
  view3dSlot: HTMLElement;
  fileInput: HTMLInputElement;
  playButton: HTMLButtonElement;
  speedInput: HTMLInputElement;
  status: HTMLElement;
  dock: HTMLElement;
  welcome: HTMLElement;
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

/** A button whose text can be hidden where space is short. Its name stays the same. */
function iconButton(
  action: string,
  label: string,
  name: 'undo' | 'redo',
  extra: Record<string, string> = {},
): HTMLButtonElement {
  const node = button(action, '', { ...extra, title: label });
  node.append(icon(name), el('span', { class: 'btn-label' }, label));
  return node;
}

const HINT_2D =
  'Drag to pan · scroll to zoom · R rotate · F flip · T switch · ? all shortcuts';
const HINT_3D =
  'Drag to look around · right-drag to pan · scroll to zoom · ? all shortcuts';

/** What is being placed and how to stop. Null when nothing is. */
function placingHint(state: ShellState): string | null {
  const name = state.placingTypeId
    ? tryGetPieceType(state.placingTypeId)?.name
    : OBJECT_PRESETS.find((preset) => preset.id === state.placingObjectId)?.name;
  return name ? `Placing ${name}. Click to place. Esc or Done to stop.` : null;
}

/** Matches the one-panel layout in style.css. */
const NARROW = '(max-width: 600px)';

export function isNarrow(): boolean {
  return window.matchMedia?.(NARROW).matches ?? false;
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
  const view3dLoading = el(
    'p',
    { class: 'view3d-loading hidden', 'data-view3d-loading': '', role: 'status' },
    'Loading 3D view…',
  );
  view3dSlot.append(canvas3d, view3dLoading);

  const fileInput = el('input', {
    type: 'file',
    accept: 'application/json',
    hidden: '',
    'aria-hidden': 'true',
  });
  const playButton = button('play', 'Pause', { class: 'primary play' });
  const speedInput = el('input', {
    type: 'range',
    min: '20',
    max: '240',
    value: '90',
    'aria-label': 'Train speed',
  });
  const status = el('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const drawShortfall = shortfallWarning(status);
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
  const brandText = el('div', { class: 'brand-text' });
  brandText.append(
    el('strong', {}, 'Clickety Tracks'),
    el('span', {}, '40 mm wooden track'),
  );
  brand.append(icon('train'), brandText);
  const panelToggles = el('div', { class: 'tool-group', role: 'group' });
  panelToggles.setAttribute('aria-label', 'Side panels');
  panelToggles.append(
    button('toggle-left', 'Pieces', {
      'aria-controls': 'palette-panel',
      'aria-expanded': 'true',
    }),
    button('toggle-right', 'Inspect', {
      'aria-controls': 'inspect-panel',
      'aria-expanded': 'true',
    }),
  );
  const viewToggle = el('div', {
    class: 'seg',
    role: 'group',
    'aria-label': 'View',
  });
  viewToggle.append(
    button('view2d', '2D', { 'aria-pressed': 'true' }),
    button('view3d', '3D', { 'aria-pressed': 'false' }),
  );
  const layoutTools = el('div', { class: 'tool-group layout-tools' });
  const layoutItems = [
    button('add-layout', 'New'),
    button('open-ready-layouts', 'Ready-made layouts'),
    button('rename-layout', 'Rename'),
    button('dup-layout', 'Duplicate'),
    button('import', 'Import'),
    button('export', 'Export'),
    button('new', 'Clear table'),
    button('delete-layout', 'Delete layout', { class: 'danger' }),
  ];
  if (import.meta.env.DEV) {
    layoutItems.splice(-2, 0, button('reload-mcp', 'Reload MCP'));
  }
  layoutTools.append(layoutSelect, menu('layout-menu', 'Layout', 'chevron', layoutItems));
  const editTools = el('div', { class: 'tool-group' });
  editTools.append(
    iconButton('undo', 'Undo', 'undo', { 'data-undo': '' }),
    iconButton('redo', 'Redo', 'redo', { 'data-redo': '' }),
  );
  const chromeTools = menu(
    'more-menu',
    'More',
    'more',
    [
      button('open-sets', 'Load a set'),
      button('open-collection', 'Collection'),
      button('open-suggest', 'Suggest'),
      button('open-agent', 'Use with AI'),
      button('help', 'Shortcuts'),
      button('settings', 'Settings'),
      legalLink('Privacy', 'privacy/'),
      legalLink('Terms', 'terms/'),
      legalLink('Licenses', 'licenses/'),
      legalLink('Legal'),
    ],
    'more-tools',
  );
  top.append(
    brand,
    panelToggles,
    viewToggle,
    layoutTools,
    editTools,
    chromeTools,
    fileInput,
  );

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
    if (preset.retired) continue;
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
    button('open-ready-layouts', 'More layouts'),
  );
  const hint = el('div', { class: 'hint', 'data-hint': '' });
  const doneButton = button('done-placing', 'Done placing', { class: 'primary hidden' });
  const hintBar = el('div', { class: 'hint-bar' });
  hintBar.append(hint, doneButton);
  const dock = el('div', {
    class: 'train-dock',
    role: 'group',
    'aria-label': 'Train controls',
  });
  const speedLabel = el('label', { class: 'speed' });
  speedLabel.append(el('span', {}, 'Speed'), speedInput);
  dock.append(
    playButton,
    speedLabel,
    button('add-train', 'Add train'),
    button('remove-train', 'Remove train', {
      class: 'wide-only',
      'aria-label': 'Remove train added last',
    }),
    button('rerail', 'Re-rail all'),
    button('toggle-switch', 'Toggle switch', {
      class: 'wide-only',
      'aria-label': 'Toggle switch selected on the table',
    }),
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
    hintBar,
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
  const selectedHeading = el('h2', {}, 'Selected piece');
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
    selectedHeading,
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
  const help = el('dialog', { class: 'modal wide', 'data-help': '' });
  help.setAttribute('aria-labelledby', 'help-title');
  help.append(
    el('h2', { id: 'help-title' }, 'Keyboard shortcuts'),
    shortcutSections(),
    modalActions(button('close-help', 'Close', { class: 'primary' })),
  );
  const settings = el('dialog', { class: 'modal', 'data-settings': '' });
  settings.setAttribute('aria-labelledby', 'settings-title');
  settings.append(el('h2', { id: 'settings-title' }, 'Settings'));
  const themeSelect = el('select', { 'data-theme': '', 'aria-label': 'Theme' });
  themeSelect.append(
    el('option', { value: 'warm' }, 'Light (warm wood)'),
    el('option', { value: 'dusk' }, 'Dark (dusk)'),
  );
  const motion = el('input', { type: 'checkbox', 'data-reduced-motion': '' });
  const hints = el('input', { type: 'checkbox', 'data-show-hints': '' });
  settings.append(
    labeled('Theme', themeSelect),
    checkLabel('Reduce motion', motion),
    checkLabel('Show table hints', hints),
    modalActions(
      button('show-welcome', 'Show welcome card'),
      button('open-agent', 'Use with AI'),
      button('close-settings', 'Done', { class: 'primary' }),
    ),
  );

  // Not modal: the trains keep running beside it, and every control stays usable.
  const onboarding = el('section', {
    class: 'welcome hidden',
    role: 'dialog',
    tabindex: '-1',
    'aria-modal': 'false',
    'aria-labelledby': 'onboarding-title',
    'data-onboarding': '',
  });
  const steps = el('dl', { class: 'welcome-steps' });
  for (const [term, text] of [
    ['Place track', 'Pick a piece, then click the table. Pegs snap into sockets.'],
    ['Run trains', 'Play, pause, and set the speed in the bar below the table.'],
    ['2D / 3D', 'Build from above, or switch views to look around the table.'],
    ['Load a set', 'Add a boxed set you own, then get layouts it can build.'],
  ] as const) {
    steps.append(el('dt', {}, term), el('dd', {}, text));
  }
  onboarding.append(
    el('h2', { id: 'onboarding-title' }, 'Welcome to Clickety Tracks'),
    el(
      'p',
      { class: 'muted' },
      'The table is yours to change. Your work is saved in this browser only.',
    ),
    steps,
    modalActions(
      button('open-sets', 'Load a set'),
      button('dismiss-onboarding', 'Start building', { class: 'primary' }),
    ),
    legalLine(),
  );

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
    placeholder: PASTE_EXAMPLE,
    'aria-label': 'Paste a collection list',
  });
  const pasteReport = el('div', { class: 'paste-report', 'data-paste-report': '' });
  collectionDialog.append(
    el('h2', { id: 'collection-title' }, 'Collection'),
    el(
      'p',
      { class: 'muted' },
      'Count the track you own, by product. For a boxed set, use Load a set to add everything in it at once.',
    ),
    productSearch,
    productList,
    button('open-sets', 'Load a set'),
    el('h3', {}, 'Paste a list'),
    pasteBox,
    button('import-paste', 'Add matched lines'),
    pasteReport,
    modalActions(button('close-collection', 'Done', { class: 'primary' })),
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
  const suggestSize = el('div', { class: 'field-row' });
  suggestSize.append(
    labeled('Width mm', suggestWidth),
    labeled('Depth mm', suggestDepth),
  );
  const suggestResults = el('div', {
    class: 'suggest-results',
    'data-suggest-results': '',
  });
  suggestDialog.append(
    el('h2', { id: 'suggest-title' }, 'Layout suggestions'),
    suggestSize,
    goalBox,
    button('run-suggest', 'Find layouts', { class: 'primary' }),
    suggestResults,
    modalActions(button('close-suggest', 'Close')),
  );

  const setsDialog = el('dialog', { class: 'modal wide', 'data-sets': '' });
  setsDialog.setAttribute('aria-labelledby', 'sets-title');
  const setSearch = el('input', {
    type: 'search',
    'data-set-search': '',
    placeholder: 'Search maker, set name, or item number',
    'aria-label': 'Search boxed sets',
  });
  const setList = el('div', { class: 'product-list set-list', 'data-set-list': '' });
  const setReport = () =>
    el('p', { class: 'set-report', 'data-set-report': '', role: 'status' });
  collectionDialog.querySelector('[data-products]')!.after(setReport());
  setsDialog.append(
    el('h2', { id: 'sets-title' }, 'Load a boxed set'),
    el(
      'p',
      { class: 'muted' },
      'Adds the track in the box to your collection. Then ask for layouts you can build with it.',
    ),
    setSearch,
    setList,
    setReport(),
    modalActions(
      button('sets-to-suggest', 'Suggest layouts'),
      button('close-sets', 'Done', { class: 'primary' }),
    ),
  );

  const shell = el('div', { class: 'shell' });
  shell.append(
    skip,
    // Early in the page, so the keyboard reaches it before the toolbar.
    onboarding,
    top,
    workspace,
    help,
    settings,
    collectionDialog,
    suggestDialog,
    setsDialog,
  );
  root.replaceChildren(shell);
  watchRoom(shell, top, stage, dock);

  const toast = new ToastHost(toastRoot);

  function render(state: ShellState): void {
    renderLayouts(layoutSelect, state.workspace);
    renderPalette(palette, state);
    selectedHeading.textContent = state.selectedObject
      ? 'Selected object'
      : 'Selected piece';
    renderInspector(inspector, state);
    for (const choice of objects.querySelectorAll<HTMLButtonElement>('[data-object]')) {
      const placing = choice.dataset.object === state.placingObjectId;
      choice.setAttribute('aria-pressed', String(placing));
    }
    renderTrains(trainsBox, state);
    renderUsage(usage, state);
    renderProducts(productList, state);
    renderSets(setList, state);
    renderIssues(issuesBox, state);
    renderWreckBadge(wreckBadge, state.trains);
    overlay.classList.toggle('hidden', state.view3d);
    playButton.replaceChildren(
      icon(state.playing ? 'pause' : 'play'),
      state.playing ? 'Pause' : 'Play',
    );
    speedInput.value = String(state.speedMmS);
    widthInput.value = String(state.layout.table.widthMm);
    depthInput.value = String(state.layout.table.depthMm);
    canvas.classList.toggle('hidden', state.view3d);
    view3dSlot.classList.toggle('hidden', !state.view3d);
    view3dSlot.setAttribute('aria-busy', String(state.loading3d));
    view3dLoading.classList.toggle('hidden', !state.loading3d);
    const view2dBtn = top.querySelector<HTMLButtonElement>('[data-action="view2d"]');
    const view3dBtn = top.querySelector<HTMLButtonElement>('[data-action="view3d"]');
    view2dBtn?.setAttribute('aria-pressed', state.view3d ? 'false' : 'true');
    view3dBtn?.setAttribute('aria-pressed', state.view3d ? 'true' : 'false');
    const placing = Boolean(state.placingTypeId || state.placingObjectId);
    hintBar.classList.toggle('placing', placing);
    doneButton.classList.toggle('hidden', !placing);
    empty.classList.toggle(
      'hidden',
      state.layout.pieces.length > 0 || placing || state.view3d,
    );
    hint.classList.toggle('hidden', !state.prefs.showHints);
    hint.textContent = placingHint(state) ?? (state.view3d ? HINT_3D : HINT_2D);
    const panels = visiblePanels(state.prefs, isNarrow());
    left.classList.toggle('collapsed', !panels.left);
    right.classList.toggle('collapsed', !panels.right);
    top
      .querySelector('[data-action="toggle-left"]')
      ?.setAttribute('aria-expanded', String(panels.left));
    top
      .querySelector('[data-action="toggle-right"]')
      ?.setAttribute('aria-expanded', String(panels.right));
    onboarding.classList.toggle('hidden', state.prefs.dismissedOnboarding);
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
      const chosen = chip.dataset.category === state.palette.category;
      chip.classList.toggle('active', chosen);
      chip.setAttribute('aria-pressed', String(chosen));
    }
    const warnings = overuseWarnings(state.layout, state.workspace.collection);
    if (warnings.length === 0) {
      if (status.dataset.kind === 'overuse') clearStatus(status);
    } else if (!['warn', 'waiting'].includes(status.dataset.kind ?? '')) {
      drawShortfall(warnings);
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
    setsDialog,
    view3dSlot,
    fileInput,
    playButton,
    speedInput,
    status,
    dock,
    welcome: onboarding,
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
  if (state.selectedObject) {
    host.append(
      el('p', {}, state.selectedObject.name),
      button('rotate', 'Rotate 45°'),
      button('duplicate-object', 'Duplicate object'),
      button('delete', 'Delete object', { class: 'danger' }),
    );
    return;
  }
  if (state.selectedCount > 1) {
    host.append(
      el('p', {}, `${state.selectedCount} pieces selected`),
      button('duplicate-piece', 'Duplicate pieces'),
      button('delete', 'Delete pieces', { class: 'danger' }),
    );
    return;
  }
  if (!state.selected) {
    host.append(el('p', { class: 'muted' }, 'Select a piece or an object on the table.'));
    return;
  }
  host.append(
    el('p', {}, state.selected.geometry.name),
    button('rotate', 'Rotate 45°'),
    button('reverse', 'Reverse ends'),
    button('flip', state.selected.geometry.category === 'ramp' ? 'Flip ramp' : 'Flip'),
    button('duplicate-piece', 'Duplicate piece'),
    button('delete', 'Delete piece', { class: 'danger' }),
  );
  if (liftSpan(state.selected)) {
    host.append(
      button('toggle-bridge', isRaised(state.selected) ? 'Lower bridge' : 'Raise bridge'),
    );
  }
  if (isSawmill(state.selected)) host.append(button('tip-log', 'Tip a log'));
  if (state.selected.geometry.switchable) {
    host.append(
      button('toggle-switch', `Toggle switch (${state.selected.switchState ?? 'main'})`, {
        'aria-label': `Toggle switch (${state.selected.switchState ?? 'main'}) on ${state.selected.geometry.name}`,
      }),
    );
  }
}

function renderTrains(host: HTMLElement, state: ShellState): void {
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
    actions.append(reverse, remove, toggle);
    const head = el('div', { class: 'train-head' });
    head.append(
      el('strong', {}, def.name),
      el(
        'span',
        { class: 'muted', 'data-testid': 'train-motion', 'data-train-motion': def.id },
        motion,
      ),
    );
    item.append(head, slider, actions, options);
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
      : `${toppled} trains are off the track. Click one, or use Re-rail all.`;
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

function renderSets(host: HTMLElement, state: ShellState): void {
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

/** Marks a catalog entry whose source leaves something open, and says what. */
export function unconfirmedLine(note: string): HTMLElement {
  const line = el('span', { class: 'unconfirmed' });
  line.append(el('span', { class: 'badge' }, 'Unconfirmed'), ` ${note}`);
  return line;
}

/** Names the boxed set a layout copies and links to the page that shows it. */
export function officialLine(official: OfficialCredit): HTMLElement {
  const line = el('p', { class: 'muted' });
  const link = el(
    'a',
    { href: official.url, target: '_blank', rel: 'noreferrer' },
    'Source',
  );
  line.append(`As pictured for ${official.setName}. `, link);
  if (official.unconfirmed) line.append(unconfirmedLine(official.unconfirmed));
  return line;
}

/** Help panel content, from the same list the key handler uses. */
function shortcutSections(): HTMLElement {
  const groups = [...new Set(SHORTCUTS.map((row) => row.group))];
  const sections = groups.map((group) => {
    const list = el('dl', { class: 'shortcut-list' });
    for (const row of SHORTCUTS.filter((item) => item.group === group)) {
      const keys = el('dt');
      row.keys.forEach((combo, index) => {
        if (index > 0) keys.append(' or ');
        combo.forEach((key, part) => {
          if (part > 0) keys.append('+');
          keys.append(el('kbd', {}, key));
        });
      });
      list.append(keys, el('dd', {}, row.action));
    }
    return helpSection(group, list);
  });
  const pointer = el('dl', { class: 'shortcut-list' });
  for (const row of POINTER_HELP) {
    pointer.append(el('dt', {}, row.input), el('dd', {}, row.action));
  }
  const columns = el('div', { class: 'help-columns' });
  columns.append(...sections, helpSection('Mouse and touch in 2D', pointer));
  return columns;
}

function helpSection(title: string, list: HTMLElement): HTMLElement {
  const section = el('section');
  section.append(el('h3', {}, title), list);
  return section;
}

function modalActions(...buttons: HTMLElement[]): HTMLElement {
  const row = el('div', { class: 'modal-actions' });
  row.append(...buttons);
  return row;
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
