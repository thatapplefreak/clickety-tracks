// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { createEmptyWorkspace, placePiece, replaceLayout } from '../commands/workspace';
import { activeLayout } from '../layout/document';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../layout/types';
import { IndexedDbStore } from '../persist/store';
import { PathHistory } from '../train/follower';
import { BridgeLifts } from '../train/lifts';
import { SawmillRuns, type LiveTrain } from '../train/sawmill';
import { rerailAll } from '../train/wreck';
import { everyTrainWaiting, trainStatus } from '../train/roster';
import {
  currentLayout,
  derailMissingPieces,
  saveIfEnabled,
  seedHistories,
  spawnTrains,
} from './session';
import type { SimEvent } from '../train/events';
import { playbackFrame } from './playback';
import { TrackScene } from './scene';
import type { TrackScene3D } from './scene3d';
import type { TrainState } from '../layout/types';
import { createFirstRunWorkspace } from '../ui/first-run';
import { EditorHistory } from '../ui/history';
import { loadPrefs, savePrefs, watchSystemTheme, type UiPrefs } from '../ui/prefs';
import { applyTheme } from '../ui/theme';
import {
  clearStatus,
  mountShell,
  setStatus,
  type EditorDom,
  type ShellState,
} from '../ui/shell';
import { drawIssueOverlay } from '../ui/overlay';
import { createLayoutValidator } from '../ui/validation';
import { allWaitingText, toppledCount, wreckAlert } from '../ui/wreck-alerts';
import { flipPiece } from './flip';
import { ghostPose, type GhostTarget } from './ghost';
import { EditorPanels } from './panels';
import { bindToolbar } from './toolbar';
import { bindInput } from './input';
import { selectedObject } from './objects';
import { selectedPieces } from './selection';
import { bindTrainControls } from './train-controls';
import { TrainColors } from './train-colors';
import { createEditor3D } from './editor3d';

export { ROTATE_STEP } from './rotate';

/** How long every train must wait before the editor says so. */
const ALL_WAITING_S = 1;

export class EditorRuntime {
  readonly root: HTMLElement;
  readonly store: IndexedDbStore;
  readonly ui: EditorDom;
  readonly scene: TrackScene;
  /** Null until the 3D view is first opened, as its code is loaded then. */
  scene3d: TrackScene3D | null = null;
  readonly history = new EditorHistory();
  readonly panels = new EditorPanels(this);
  readonly pointers = new Map<number, { x: number; y: number }>();

  workspace: WorkspaceDocument;
  prefs: UiPrefs;
  view3d = false;
  placingObjectId: string | null = null;
  /** What is selected: pieces of track, or one table object. The last was picked last. */
  selectedIds: string[] = [];
  placingTypeId: string | null = null;
  ghost: PlacedPiece | null = null;
  /** Height of the joint the ghost was last aimed at, if the view knew it. */
  ghostAimZ: number | undefined;
  snapOk = false;
  playing = true;
  speedMmS = 90;
  /** `moved` is set once the drag has changed the layout and has an undo entry. */
  dragging: { id: string; dx: number; dy: number; z: number; moved?: boolean } | null =
    null;
  panning: { x: number; y: number } | null = null;
  pinch: { distance: number; angle: number } | null = null;
  pinchRotated = false;
  trains: TrainState[];
  lastEvents: SimEvent[] = [];
  lastWreckAlert = '';
  productSearch = '';
  setSearch = '';
  histories: PathHistory[];
  readonly lifts = new BridgeLifts();
  readonly sawmills = new SawmillRuns();
  savesEnabled: boolean;
  private readonly trainColors = new TrainColors();
  private readonly validate = createLayoutValidator();
  private lastFrame = performance.now();
  private lastMotions = '';
  private allWaitingS = 0;
  private loading3d = false;

  /** The item picked last. Setting it selects that item alone. */
  get selectedId(): string | null {
    return this.selectedIds.at(-1) ?? null;
  }

  set selectedId(id: string | null) {
    this.selectedIds = id === null ? [] : [id];
  }

  private constructor(
    root: HTMLElement,
    store: IndexedDbStore,
    workspace: WorkspaceDocument,
    warning: string,
    savesEnabled: boolean,
  ) {
    this.root = root;
    this.store = store;
    this.workspace = workspace;
    this.savesEnabled = savesEnabled;
    this.ui = mountShell(root);
    this.scene = new TrackScene(this.ui.canvas);
    this.scene.coveredPx = () => this.ui.dock.offsetHeight + 12;
    this.prefs = loadPrefs();
    applyTheme(this.prefs.theme, this.prefs.reducedMotion);
    this.selectedId = activeLayout(workspace).pieces[0]?.id ?? null;
    const spawned = spawnTrains(activeLayout(workspace));
    this.trains = spawned.trains.map((item) => ({
      ...item,
      speedMmS: item.speedMmS ?? this.speedMmS,
      targetSpeedMmS: item.targetSpeedMmS ?? this.speedMmS,
    }));
    this.histories = spawned.histories;
    if (warning) {
      setStatus(this.ui.status, warning, 'error');
      this.ui.toast.show(warning, 'error', 8000);
    }
  }

  static async create(root: HTMLElement): Promise<EditorRuntime> {
    const store = new IndexedDbStore();
    const loaded = await store.load();
    let workspace: WorkspaceDocument;
    let warning = '';
    if (loaded.status === 'ok' && loaded.document) {
      workspace = loaded.document;
    } else if (loaded.status === 'corrupt') {
      workspace = createEmptyWorkspace();
      warning = `Saved workspace could not be read and was left unchanged: ${loaded.error}`;
    } else if (loaded.status === 'unreadable') {
      workspace = loaded.document ?? createEmptyWorkspace();
      const shown = loaded.document ? 'This is an older copy. ' : '';
      warning = `Browser storage could not be read. ${shown}Changes are not being saved. Reload to try again: ${loaded.error}`;
    } else {
      workspace = createFirstRunWorkspace();
    }
    const runtime = new EditorRuntime(
      root,
      store,
      workspace,
      warning,
      loaded.status === 'ok' || loaded.status === 'empty',
    );
    // Show the sample as it is, with no piece highlighted.
    if (loaded.status === 'empty') runtime.selectedId = null;
    return runtime;
  }

  start(): void {
    bindToolbar(this);
    bindInput(this);
    bindTrainControls(this);
    this.followSystemTheme();
    this.drawUi();
    this.scene.fitLayout(this.layout());
    requestAnimationFrame((now) => this.frame(now));
    this.bindMcpHotReload();
  }

  layout(): Layout {
    return currentLayout(this.workspace);
  }

  /** Until a theme is picked in Settings, switch with the device's light or dark mode. */
  private followSystemTheme(): void {
    watchSystemTheme((theme) => {
      if (this.prefs.themeChosen || this.prefs.theme === theme) return;
      // Not saved: this is not a pick, and the next load reads the device again.
      this.prefs = { ...this.prefs, theme };
      applyTheme(theme, this.prefs.reducedMotion);
      this.drawUi();
    });
  }

  /** Show or hide the way each switch is set, and remember it. */
  setSwitchDirections(show: boolean): void {
    if (show === this.prefs.showSwitchDirections) return;
    this.prefs = { ...this.prefs, showSwitchDirections: show };
    this.persistPrefs();
    this.drawUi();
  }

  persistPrefs(): void {
    savePrefs(this.prefs);
    applyTheme(this.prefs.theme, this.prefs.reducedMotion);
  }

  showWelcome(): void {
    this.prefs = { ...this.prefs, dismissedOnboarding: false };
    this.persistPrefs();
    this.drawUi();
    this.ui.welcome.focus();
  }

  dismissWelcome(): void {
    // Hiding the card drops focus that is inside it. Focus elsewhere stays put.
    const active = document.activeElement;
    const moveFocus =
      !active || active === document.body || this.ui.welcome.contains(active);
    this.prefs = { ...this.prefs, dismissedOnboarding: true };
    this.persistPrefs();
    this.drawUi();
    if (moveFocus) (this.view3d ? this.ui.canvas3d : this.ui.canvas).focus();
  }

  pushUndo(): void {
    this.history.pushLayout(this.layout());
  }

  async applyUndo(): Promise<void> {
    const next = this.history.undo(this.workspace);
    if (!next) return;
    this.workspace = next;
    this.refreshTrain();
    this.drawUi();
    await this.persist();
  }

  async applyRedo(): Promise<void> {
    const next = this.history.redo(this.workspace);
    if (!next) return;
    this.workspace = next;
    this.refreshTrain();
    this.drawUi();
    await this.persist();
  }

  async persist(): Promise<void> {
    await saveIfEnabled(this.store, this.workspace, this.savesEnabled);
  }

  refreshTrain(): void {
    const previous = new Map(this.trains.map((item) => [item.id, item]));
    const spawned = spawnTrains(this.layout());
    this.trains = spawned.trains.map((item) => {
      const prior = previous.get(item.id);
      // A speed saved since then, such as by an MCP tool, replaces the live one.
      const kept = prior?.savedSpeedMmS === item.savedSpeedMmS ? prior : undefined;
      const next: TrainState = {
        ...item,
        speedMmS: kept?.speedMmS ?? item.speedMmS ?? this.speedMmS,
        targetSpeedMmS: kept?.targetSpeedMmS ?? item.targetSpeedMmS ?? this.speedMmS,
        direction: prior?.direction ?? item.direction,
      };
      // Reversing a parked engine starts it, and that is not saved.
      if (kept?.parked === false) delete next.parked;
      return next;
    });
    this.histories = spawned.histories;
  }

  rerailAll(): void {
    this.trains = rerailAll(this.layout(), this.trains);
    this.histories = seedHistories(this.layout(), this.trains);
    this.lastWreckAlert = '';
    this.drawUi();
  }

  /** The selected piece. Null when several are, as most tools work on one. */
  selectedPiece(): PlacedPiece | null {
    const pieces = selectedPieces(this);
    return pieces.length === 1 ? pieces[0]! : null;
  }

  /** Flip the selected piece. A refused ramp flip leaves the undo history alone. */
  async flipSelected(): Promise<void> {
    const piece = this.selectedPiece();
    if (!piece) return;
    let next: WorkspaceDocument;
    try {
      next = flipPiece(this.workspace, this.history, piece.id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not flip piece';
      setStatus(this.ui.status, message, 'error');
      this.ui.toast.show(message, 'error');
      return;
    }
    await this.commit(next);
  }

  drawUi(): void {
    // The wreck message stays up until every train is back on the track.
    const { status } = this.ui;
    if (status.dataset.kind === 'warn' && toppledCount(this.trains) === 0) {
      clearStatus(status);
    }
    this.ui.render(this.shellState());
  }

  async commit(next: WorkspaceDocument, refit = false): Promise<void> {
    this.workspace = next;
    if (selectedPieces(this).length === 0 && !selectedObject(this)) {
      // What was selected went. Selecting something else would let a held or repeated
      // Delete take more off the table.
      this.selectedId = null;
    }
    if (refit || this.trains.length === 0) {
      this.refreshTrain();
    } else {
      this.trains = derailMissingPieces(this.layout(), this.trains, this.histories);
    }
    this.drawUi();
    await this.persist();
    if (refit) {
      this.scene.fitLayout(this.layout());
      this.scene3d?.fitLayout(this.layout());
    }
  }

  setView(next3d: boolean): void {
    this.view3d = next3d;
    // The height was aimed at in the other view.
    this.ghostAimZ = undefined;
    if (next3d && !this.scene3d) void this.load3d();
    this.drawUi();
    requestAnimationFrame(() => {
      if (this.view3d) {
        this.scene3d?.resize();
        this.scene3d?.fitLayout(this.layout());
      } else this.scene.refitOnResize(this.layout());
    });
  }

  /** Load the 3D view's code. If that fails, go back to 2D and say why. */
  private async load3d(): Promise<void> {
    if (this.loading3d) return;
    this.loading3d = true;
    try {
      const { TrackScene3D } = await import('./scene3d');
      const scene = new TrackScene3D(this.ui.canvas3d, createEditor3D(this));
      scene.resize();
      scene.fitLayout(this.layout());
      this.scene3d = scene;
    } catch (error) {
      console.warn('The 3D view did not load', error);
      const message = 'Could not open the 3D view. Check your connection and try again.';
      setStatus(this.ui.status, message, 'error');
      this.ui.toast.show(message, 'error');
      if (this.view3d) this.setView(false);
    } finally {
      this.loading3d = false;
      this.drawUi();
    }
  }

  async loadSample(builder: () => Layout, label: string): Promise<void> {
    const ok = await this.ui.confirm(
      'Replace layout',
      `Replace the current layout with the ${label} sample?`,
      'Replace',
    );
    if (!ok) return;
    this.pushUndo();
    await this.commit(replaceLayout(this.workspace, builder()), true);
  }

  placeGhost(world: GhostTarget): void {
    this.ghostAimZ = world.z;
    if (!this.placingTypeId) {
      this.ghost = null;
      this.snapOk = false;
      return;
    }
    const next = ghostPose(this.layout(), this.placingTypeId, world, this.ghost);
    this.ghost = next.ghost;
    this.snapOk = next.snapOk;
    if (next.overlap) setStatus(this.ui.status, next.overlap, 'error');
  }

  /** Go back to moving and selecting. False when nothing is being placed. */
  stopPlacing(): boolean {
    if (!this.placingTypeId && !this.placingObjectId) return false;
    this.placingTypeId = null;
    this.placingObjectId = null;
    this.ghost = null;
    this.snapOk = false;
    this.drawUi();
    return true;
  }

  async commitGhost(): Promise<void> {
    if (!this.ghost || !this.placingTypeId) return;
    this.pushUndo();
    const next = placePiece(
      this.workspace,
      this.placingTypeId,
      this.ghost.x,
      this.ghost.y,
      this.ghost.rotation,
      this.ghost.flipped,
      this.ghost.z,
    );
    // Selected before the commit, which draws the inspector.
    this.selectedId = currentLayout(next).pieces.at(-1)?.id ?? this.selectedId;
    await this.commit(next);
  }

  async reloadMcpFile(): Promise<void> {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}mcp-workspace.json`);
      if (!response.ok) {
        const message =
          'No MCP workspace at /mcp-workspace.json. Export from MCP and use Import JSON.';
        setStatus(this.ui.status, message, 'error');
        this.ui.toast.show(message, 'error');
        return;
      }
      const ok = await this.ui.confirm(
        'Load MCP file',
        'Load the MCP workspace file and replace the current workspace?',
        'Load',
      );
      if (!ok) return;
      const text = await response.text();
      const { parseWorkspace } = await import('../layout/document');
      this.pushUndo();
      await this.commit(parseWorkspace(JSON.parse(text) as unknown, text.length), true);
      setStatus(this.ui.status, 'Loaded MCP workspace', 'info');
      this.ui.toast.show('Loaded MCP workspace');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load MCP file';
      setStatus(this.ui.status, message, 'error');
      this.ui.toast.show(message, 'error');
    }
  }

  async switchLayout(layoutId: string): Promise<void> {
    this.workspace = { ...this.workspace, activeLayoutId: layoutId };
    this.refreshTrain();
    this.drawUi();
    this.scene.fitLayout(this.layout());
    await this.persist();
  }

  private shellState(): ShellState {
    return {
      workspace: this.workspace,
      layout: this.layout(),
      selected: this.selectedPiece(),
      selectedCount: selectedPieces(this).length,
      selectedObject: selectedObject(this),
      placingTypeId: this.placingTypeId,
      placingObjectId: this.placingObjectId,
      view3d: this.view3d,
      loading3d: this.loading3d,
      playing: this.playing,
      speedMmS: this.speedMmS,
      trains: this.trains,
      palette: this.ui.getPaletteQuery(),
      prefs: this.prefs,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      issues: this.validate(this.layout(), this.workspace.collection),
      productSearch: this.productSearch,
      setSearch: this.setSearch,
    };
  }

  private frame(now: number): void {
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;
    this.lifts.step(this.layout(), dt, this.prefs.reducedMotion);
    if (this.playing) {
      const stepped = playbackFrame(
        this.workspace,
        this.layout(),
        this.trains,
        this.histories,
        this.speedMmS,
        dt,
        { isOpen: this.lifts.isOpen, isTipping: this.sawmills.isTipping },
      );
      const coupled = stepped.events.some((event) => event.type === 'couple');
      // Coupling takes a train off the saved layout, so keep the one from before it.
      if (coupled) this.pushUndo();
      this.trains = stepped.trains;
      this.lastEvents = stepped.events;
      this.workspace = stepped.workspace;
      for (const event of stepped.events) {
        if (event.type === 'dump') this.startSawmill(event.pieceId);
      }
      if (coupled) {
        this.ui.toast.show('Trains coupled');
        this.drawUi();
        void this.persist();
      }
    }
    this.sawmills.step(this.layout(), this.liveTrains(), dt);
    const alert = wreckAlert(this.lastEvents);
    if (alert && alert !== this.lastWreckAlert) {
      this.ui.toast.show(alert, 'warn', 6000);
      setStatus(this.ui.status, alert, 'warn');
      this.drawUi();
    }
    this.lastWreckAlert = alert ?? '';
    this.showAllWaiting(this.playing ? dt : 0);
    // Only the labels change, so a speed slider being dragged is not replaced.
    const motions = this.trains.map(trainStatus).join();
    if (motions !== this.lastMotions) {
      this.lastMotions = motions;
      this.ui.updateMotion(this.trains);
    }
    const colors = this.trainColors.assign(
      this.trains.map((item) => item.id),
      this.layout().trains,
    );
    const drawn = this.trains.map((item, index) => {
      const entry: {
        train: TrainState;
        history?: PathHistory;
        color: number;
      } = {
        train: item,
        color: colors[index]!,
      };
      const historyItem = this.histories[index];
      if (historyItem) entry.history = historyItem;
      return entry;
    });
    if (this.view3d) {
      this.scene3d?.render(this.layout(), drawn, {
        selectedIds: this.selectedIds,
        ghost: this.ghost,
        snapOk: this.snapOk,
        events: this.lastEvents.filter(
          (event) => event.type !== 'couple' && event.type !== 'dump',
        ),
        liftShare: this.lifts.share,
        sawmills: this.sawmills,
        switchDirections: this.prefs.showSwitchDirections,
      });
    } else {
      this.scene.liftShare = this.lifts.share;
      this.scene.sawmills = this.sawmills;
      this.scene.showSwitchDirections = this.prefs.showSwitchDirections;
      this.scene.render(this.layout(), this.selectedIds, this.ghost, this.snapOk, drawn);
      drawIssueOverlay(
        this.ui.overlay,
        this.scene,
        this.ui.canvas,
        this.validate(this.layout(), this.workspace.collection),
      );
    }
    requestAnimationFrame((next) => this.frame(next));
  }

  private liveTrains(): LiveTrain[] {
    return this.trains.map((train, index) => {
      const history = this.histories[index];
      return history ? { train, history } : { train };
    });
  }

  /** Tip the tray of a sawmill, unless a train is in the way. */
  startSawmill(pieceId: string): ReturnType<SawmillRuns['start']> {
    const piece = this.layout().pieces.find((item) => item.id === pieceId)!;
    return this.sawmills.start(this.layout(), piece, this.liveTrains(), {
      paused: !this.playing,
      instant: this.prefs.reducedMotion,
    });
  }

  /** Say so while safe running holds every train, as none of them can then move on. */
  private showAllWaiting(dt: number): void {
    const { status } = this.ui;
    if (!everyTrainWaiting(this.trains)) {
      this.allWaitingS = 0;
      if (status.dataset.kind === 'waiting') {
        clearStatus(status);
        this.drawUi();
      }
      return;
    }
    const before = this.allWaitingS;
    this.allWaitingS += dt;
    if (this.allWaitingS < ALL_WAITING_S) return;
    // A wreck message stays up, and later messages may replace this one.
    const { kind } = status.dataset;
    const starting = before < ALL_WAITING_S && kind !== 'warn';
    if (starting || !kind || kind === 'overuse') {
      setStatus(status, allWaitingText(this.trains, this.layout()), 'waiting');
    }
  }

  private bindMcpHotReload(): void {
    if (!(import.meta.env.DEV && import.meta.hot)) return;
    const applyWorkspace = async () => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}mcp-workspace.json`);
        if (!response.ok) return;
        const text = await response.text();
        const { parseWorkspace } = await import('../layout/document');
        await this.commit(parseWorkspace(JSON.parse(text) as unknown, text.length), true);
        setStatus(this.ui.status, 'MCP workspace updated', 'info');
      } catch (error) {
        setStatus(
          this.ui.status,
          error instanceof Error ? error.message : 'Could not apply MCP workspace',
          'error',
        );
      }
    };
    const applyPlayback = async () => {
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}mcp-playback.json`);
        if (!response.ok) return;
        const state = (await response.json()) as { running?: boolean };
        this.playing = state.running !== false;
        this.drawUi();
        setStatus(
          this.ui.status,
          this.playing ? 'MCP started trains' : 'MCP stopped trains',
          'info',
        );
      } catch {
        // Playback is optional until the MCP server writes the file.
      }
    };
    import.meta.hot.on('mcp-workspace', () => {
      void applyWorkspace();
    });
    import.meta.hot.on('mcp-playback', () => {
      void applyPlayback();
    });
  }
}
