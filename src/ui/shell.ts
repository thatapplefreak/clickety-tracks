// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { tryGetPieceType } from '../catalog/catalog';
import { OBJECT_PRESETS } from '../layout/objects';
import { trainStatus } from '../train/roster';
import type {
  Layout,
  PlacedPiece,
  SceneObject,
  TrainState,
  WorkspaceDocument,
} from '../layout/types';
import { el } from '../editor/dom';
import { confirmDialog, promptDialog } from './dialogs';
import { PALETTE_CATEGORIES, type PaletteQuery } from './palette-model';
import { overuseWarnings } from './palette-model';
import { icon } from './icons';
import { legalLine, legalLink } from './legal';
import { menu } from './menu';
import { phoneTabs, syncPhoneTabs } from './phone-tabs';
import { visiblePanels, type UiPrefs } from './prefs';
import { watchRoom } from './room';
import { shortfallBadge } from './shortfall';
import { ToastHost } from './toasts';
import { HintBubble } from './hint-bubble';
import { PASTE_EXAMPLE } from './collection-model';
import { GOAL_SLIDERS, defaultGoals } from './suggest-view';
import { type EditorIssue } from './validation';
import {
  button,
  checkLabel,
  iconButton,
  labeled,
  modalActions,
  modalHeader,
  shortcutSections,
} from './shell-dom';
import {
  renderInspector,
  renderIssues,
  renderLayouts,
  renderPalette,
  renderProducts,
  renderSets,
  renderTrains,
  renderUsage,
  renderWreckBadge,
} from './shell-render';

export {
  clearStatus,
  modalHeader,
  officialLine,
  setStatus,
  unconfirmedLine,
  type StatusKind,
} from './shell-dom';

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
  /** The user panned or zoomed the table, so the navigation hint is no longer needed. */
  viewMovedByUser: () => void;
}

const HINT_2D =
  'Drag to pan · scroll to zoom · R rotate · F flip · T switch · ? all shortcuts';
const HINT_3D =
  'Drag to look around · right-drag to pan · scroll to zoom · ? all shortcuts';

/** Name of the item being placed. Null when nothing is. */
function placingName(state: ShellState): string | null {
  return state.placingTypeId
    ? (tryGetPieceType(state.placingTypeId)?.name ?? null)
    : (OBJECT_PRESETS.find((preset) => preset.id === state.placingObjectId)?.name ??
        null);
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
  const shortfall = shortfallBadge();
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
  const panelToggles = el('div', { class: 'tool-group panel-toggles', role: 'group' });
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
  // Works in both views, so it sits with the view buttons. Kept in step with Settings.
  const directionsButton = button('toggle-switch-directions', '', {
    'aria-pressed': 'false',
    'aria-label': 'Show switch directions',
    title: 'Show switch directions',
    class: 'directions-toggle',
  });
  directionsButton.append(
    icon('route'),
    el('span', { class: 'btn-label' }, 'Directions'),
  );
  viewToggle.append(directionsButton);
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
  // A plain group: each chip is its own Tab stop, so there is no arrow-key toolbar.
  const filters = el('div', {
    class: 'filters',
    role: 'group',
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
  // Search and filters stay at the top of the panel while the pieces scroll.
  const paletteControls = el('div', { class: 'palette-controls' });
  paletteControls.append(searchInput, filters, ownedOnly);
  left.append(
    el('h2', {}, 'Pieces'),
    el(
      'p',
      { class: 'muted' },
      'A peg joins a socket. Same-gender ends need an adapter.',
    ),
    paletteControls,
    el(
      'p',
      { class: 'muted palette-legend' },
      'Each card shows used / owned. Red means more are used than you own.',
    ),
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
  const compactHint = el('span', { class: 'compact-hint' });
  doneButton.setAttribute('aria-label', 'Done placing');
  doneButton.replaceChildren('Done', el('span', {}, ' placing'));
  const hintView = { showHints: true, placing: false, view3d: false };
  const hintBubble = new HintBubble(() => {
    const focused = document.activeElement === hintBubble.close;
    syncHint();
    // The button is gone now, so keyboard focus moves to the table.
    if (focused) (hintView.view3d ? canvas3d : canvas).focus();
  });
  const hintPair = el('div', { class: 'hint-bubble' });
  hintPair.append(hint, hintBubble.close);
  hintBar.append(hintPair, compactHint, doneButton);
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
  const notices = el('div', { class: 'stage-notices' });
  notices.append(shortfall.element, status, wreckBadge);
  stage.append(canvas, overlay, view3dSlot, empty, hintBar, dock, notices, toastRoot);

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
    button('open-train-builder', 'Train builder'),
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
  const tabs = phoneTabs();
  const help = el('dialog', { class: 'modal wide', 'data-help': '' });
  help.setAttribute('aria-labelledby', 'help-title');
  help.append(
    modalHeader('help-title', 'Keyboard shortcuts'),
    shortcutSections(),
    modalActions(button('close-help', 'Done', { class: 'primary' })),
  );
  const settings = el('dialog', { class: 'modal', 'data-settings': '' });
  settings.setAttribute('aria-labelledby', 'settings-title');
  settings.append(modalHeader('settings-title', 'Settings'));
  const themeSelect = el('select', { 'data-theme': '', 'aria-label': 'Theme' });
  themeSelect.append(
    el('option', { value: 'warm' }, 'Light (warm wood)'),
    el('option', { value: 'dusk' }, 'Dark (dusk)'),
  );
  const motion = el('input', { type: 'checkbox', 'data-reduced-motion': '' });
  const hints = el('input', { type: 'checkbox', 'data-show-hints': '' });
  const directions = el('input', { type: 'checkbox', 'data-show-switch-directions': '' });
  // Turning hints on in the settings shows the navigation hint again, even if closed.
  hints.addEventListener('change', () => {
    if (hints.checked) hintBubble.restore();
  });
  settings.append(
    labeled('Theme', themeSelect),
    checkLabel('Reduce motion', motion),
    checkLabel('Show table hints', hints),
    checkLabel('Show switch directions', directions),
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
    modalHeader('collection-title', 'Collection'),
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
    modalHeader('suggest-title', 'Layout suggestions'),
    suggestSize,
    goalBox,
    button('run-suggest', 'Find layouts', { class: 'primary' }),
    suggestResults,
    modalActions(button('close-suggest', 'Done', { class: 'primary' })),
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
    modalHeader('sets-title', 'Load a boxed set'),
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
    tabs,
    help,
    settings,
    collectionDialog,
    suggestDialog,
    setsDialog,
  );
  root.replaceChildren(shell);
  watchRoom(shell, top, stage, dock);

  const toast = new ToastHost(toastRoot);

  /** The navigation hint shows until dismissed. What is being placed always shows. */
  function syncHint(): void {
    const { showHints, placing } = hintView;
    const shown = showHints && (placing || !hintBubble.dismissed);
    hint.classList.toggle('hidden', !shown);
    hintBubble.close.classList.toggle('hidden', !shown || placing);
    hintPair.classList.toggle('closable', shown && !placing);
    hints.checked = showHints && !hintBubble.dismissed;
  }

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
    hintView.showHints = state.prefs.showHints;
    hintView.placing = placing;
    hintView.view3d = state.view3d;
    syncHint();
    const name = placingName(state);
    compactHint.textContent = name ? `Placing ${name}` : '';
    hint.textContent = name
      ? `Placing ${name}. Click to place. Esc or Done to stop.`
      : state.view3d
        ? HINT_3D
        : HINT_2D;
    const panels = visiblePanels(state.prefs, isNarrow());
    left.classList.toggle('collapsed', !panels.left);
    right.classList.toggle('collapsed', !panels.right);
    top
      .querySelector('[data-action="toggle-left"]')
      ?.setAttribute('aria-expanded', String(panels.left));
    top
      .querySelector('[data-action="toggle-right"]')
      ?.setAttribute('aria-expanded', String(panels.right));
    syncPhoneTabs(tabs, panels);
    onboarding.classList.toggle('hidden', state.prefs.dismissedOnboarding);
    const undoBtn = top.querySelector<HTMLButtonElement>('[data-undo]');
    const redoBtn = top.querySelector<HTMLButtonElement>('[data-redo]');
    if (undoBtn) undoBtn.disabled = !state.canUndo;
    if (redoBtn) redoBtn.disabled = !state.canRedo;
    themeSelect.value = state.prefs.theme;
    motion.checked = state.prefs.reducedMotion;
    directions.checked = state.prefs.showSwitchDirections;
    directionsButton.setAttribute(
      'aria-pressed',
      String(state.prefs.showSwitchDirections),
    );
    ownedBox.checked = state.palette.ownedOnly;
    if (document.activeElement !== searchInput) {
      searchInput.value = state.palette.search;
    }
    for (const chip of filters.querySelectorAll<HTMLButtonElement>('[data-category]')) {
      const chosen = chip.dataset.category === state.palette.category;
      chip.classList.toggle('active', chosen);
      chip.setAttribute('aria-pressed', String(chosen));
    }
    shortfall.draw(overuseWarnings(state.layout, state.workspace.collection));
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
    viewMovedByUser: () => hintBubble.dismiss(),
  };
}
