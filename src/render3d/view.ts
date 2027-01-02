// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TRACK_HEIGHT_MM } from '../catalog/dimensions';
import { consistPoses, type PathHistory } from '../train/follower';
import type { Layout, PlacedPiece, TrainState } from '../layout/types';
import { isDrag } from '../ui/gestures';
import type { ThemeName } from '../ui/prefs';
import { activeTheme } from '../ui/theme';
import { SwitchDirectionLayer } from '../ui/switch-overlay';
import { batchMeshes, clearBatches } from './batch';
import {
  clampTarget,
  frameLayout,
  MAX_POLAR_RAD,
  MIN_DISTANCE_MM,
  type ViewFrame,
} from './camera';
import { addSceneLights, aimSun } from './lighting';
import {
  CAR_RED,
  ENGINE_BLUE,
  ghostMaterial,
  paintMaterial,
  selectMaterial,
} from './materials';
import {
  hitItem,
  hitPlane,
  hitTable,
  hitWreckedVehicle,
  nearestPiece,
  openConnectorHeights,
  placementPoint,
  pointerNdc,
  type LayoutHit,
  type PieceHit,
  type PlacementPoint,
} from './picking';
import { objectAt } from '../layout/objects';
import { isRaised } from '../layout/lifting';
import { isSignalStop } from '../layout/signal';
import { createLiftSpan, createStopSigns, LiftSpans } from './liftSpan';
import { disposeSharedRenderCaches } from './resources';
import { createSignalArms } from './signalArms';
import { createSawmillMoves, SawmillMoves, tipVehicle } from './sawmillMoves';
import { createSceneObject } from './scenery';
import { createStructure } from './structures';
import {
  createFloor,
  createTable,
  disposeTable,
  setFloorReach,
  setFloorTheme,
} from './table';
import {
  applyPieceTransform,
  createContact,
  createSupports,
  createTrackMesh,
} from './trackMesh';
import {
  applyImpactToRoll,
  rememberImpacts,
  type ImpactMemory,
  type ViewSimEvent,
} from './events';
import { applyConsistPose, applyToppledPose, syncVehicleMeshes } from './trainMesh';
import { vehicleStances } from './vehicleStance';
import type { SawmillRuns } from '../train/sawmill';

export interface DrawnTrain {
  train: TrainState;
  history?: PathHistory;
  color?: number;
}

export interface TrackView3DEditor {
  selectedId(): string | null;
  placingTypeId(): string | null;
  ghost(): PlacedPiece | null;
  snapOk(): boolean;
  select(id: string | null): void;
  /** Add a piece to the selection or take it out. False when `id` is not a piece. */
  toggleSelected(id: string): boolean;
  beginDrag(id: string, x: number, y: number): void;
  dragTo(id: string, x: number, y: number): void;
  endDrag(): void;
  /** A press on an item that ended without a drag. */
  tap?(id: string): void;
  /** Whether the piece being placed would join an open connector at height `z`. */
  snapsAt(x: number, y: number, z: number): boolean;
  /** `z` is the height of the joint aimed at. Without it, the lowest one wins. */
  hoverPlace(x: number, y: number, z?: number): void;
  placeAt(x: number, y: number, z?: number): void;
  /** Put down the chosen table object. False when none is being placed. */
  placeObjectAt(x: number, y: number): boolean;
  /** Stop placing a piece or object. False when none is being placed. */
  stopPlacing(): boolean;
  rerailAt(x: number, y: number): boolean;
  /** The user turned, panned or zoomed the view. Fitting the layout does not count. */
  viewMoved?(): void;
}

export interface TrackView3DState {
  selectedId?: string | null;
  /** Everything selected, when that can be more than one item. */
  selectedIds?: readonly string[];
  ghost?: PlacedPiece | null;
  snapOk?: boolean;
  events?: ViewSimEvent[];
  /**
   * How far up a lifting bridge, or round from go to stop a signal, is, 0 to 1. Left
   * out, it is where the layout says.
   */
  liftShare?: (piece: PlacedPiece) => number;
  /** Logs on their way through the sawmills. Left out, every sawmill is at rest. */
  sawmills?: SawmillRuns;
  /** Draw the way each switch is set on top of the track. Off when left out. */
  switchDirections?: boolean;
}

/** The marks lie on the top of the track, a little apart so each covers the last. */
const SWITCH_DIRECTION_LIFTS = {
  muted: TRACK_HEIGHT_MM + 0.4,
  casing: TRACK_HEIGHT_MM + 0.7,
  active: TRACK_HEIGHT_MM + 1,
};

/** The sky and fog behind the table, matched to the 2D stage of each theme. */
export const SCENE_BACKGROUNDS: Record<ThemeName, number> = {
  warm: 0xeee4d0,
  dusk: 0x1e1915,
};

/**
 * Interactive Three.js view of the millimetre layout.
 * Hosts call `render` each frame and may pass an editor to enable 3D tools.
 */
export class TrackView3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly scene = new THREE.Scene();
  readonly controls: OrbitControls;
  /** One mesh per piece part, for picking only. `batchRoot` draws the same meshes. */
  private readonly trackRoot = new THREE.Group();
  /** The same for table objects. */
  private readonly objectRoot = new THREE.Group();
  private readonly pickRoot = new THREE.Group();
  private readonly batchRoot = new THREE.Group();
  private readonly liftSpans = new LiftSpans();
  private readonly sawmillMoves = new SawmillMoves();
  private readonly trainRoot = new THREE.Group();
  private readonly ghostRoot = new THREE.Group();
  private readonly switchDirections = new SwitchDirectionLayer(SWITCH_DIRECTION_LIFTS);
  /** Turns the marks, drawn in layout millimetres with z up, to lie on the table. */
  private readonly switchDirectionRoot = new THREE.Group();
  private readonly tableRoot = new THREE.Group();
  private table: { mesh: THREE.Mesh; floor: THREE.Group; key: string } | null = null;
  private theme: ThemeName = 'warm';
  private readonly sun: THREE.DirectionalLight;
  private lastKey = '';
  private lastGhostKey = '';
  private lastTrainKey = '';
  private limitsKey = '';
  /** `start` is where the press began. It is dropped once the pointer has moved enough. */
  private dragging: {
    id: string;
    heightMm: number;
    start?: { x: number; y: number };
    /** Another finger came down, so this is not a tap. */
    pinched?: boolean;
  } | null = null;
  private layout: Layout | null = null;
  /** The last fit, while the user has not moved away from it. */
  private fit: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  /** Where the orbit target may go. Set with the other limits of the view. */
  private bounds = new THREE.Box3();
  private fittedLayoutId: string | null = null;
  /** The camera is being fitted to the layout, which is not the user's move. */
  private fitting = false;
  private size = { width: 0, height: 0 };
  private impacts = new Map<string, ImpactMemory>();
  private readonly ghostMaterials = {
    snapped: ghostMaterial(true),
    loose: ghostMaterial(false),
  };
  private readonly listeners = new AbortController();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly editor?: TrackView3DEditor,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // Shadows are drawn again only when something that casts one changes.
    this.renderer.shadowMap.autoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(36, 1, 10, 20000);
    this.camera.position.set(520, 420, 640);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 16, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = MAX_POLAR_RAD;
    this.controls.minDistance = MIN_DISTANCE_MM;
    // Panning slides along the table, so it cannot lift or sink the view.
    this.controls.screenSpacePanning = false;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.scene.fog = new THREE.Fog(SCENE_BACKGROUNDS.warm, 3000, 9000);
    this.setTheme(activeTheme());
    // Follows the page theme, so a switch in the settings shows at once.
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
      const themeWatch = new MutationObserver(() => this.setTheme(activeTheme()));
      themeWatch.observe(document.documentElement, { attributeFilter: ['data-theme'] });
      this.listeners.signal.addEventListener('abort', () => themeWatch.disconnect());
    }
    // Hidden meshes still answer to the raycaster.
    this.pickRoot.add(this.trackRoot, this.objectRoot);
    this.pickRoot.visible = false;
    this.pickRoot.matrixWorldAutoUpdate = false;
    // Layout (x, y, z) is Three (x, z, -y): a quarter turn about X. Not in `pickRoot`,
    // so the raycaster never sees the marks.
    this.switchDirectionRoot.rotation.x = -Math.PI / 2;
    this.switchDirectionRoot.add(this.switchDirections.root);
    this.scene.add(
      this.tableRoot,
      this.pickRoot,
      this.batchRoot,
      this.liftSpans.root,
      this.sawmillMoves.root,
      this.switchDirectionRoot,
      this.ghostRoot,
      this.trainRoot,
    );
    this.sun = addSceneLights(this.scene);
    this.watchUserMoves();
    this.bindEditor();
    // A restored context starts with an empty shadow map.
    canvas.addEventListener('webglcontextrestored', () => this.redrawShadows(), {
      signal: this.listeners.signal,
    });
    this.resize();
  }

  /**
   * Match the canvas size. The layout is fitted to the new shape unless the user has
   * moved the view, as in the 2D view. A hidden canvas has no size and waits.
   */
  resize(): void {
    const width = this.canvas.clientWidth || this.size.width || 800;
    const height = this.canvas.clientHeight || this.size.height || 600;
    if (width === this.size.width && height === this.size.height) return;
    const untouched = this.fit !== null && !this.viewMoved();
    this.size = { width, height };
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    if (!this.layout) return;
    if (untouched) this.fitLayout(this.layout);
    else this.setLimits(this.frame(this.layout));
  }

  /** Color the background, fog and floor for a theme. */
  setTheme(theme: ThemeName): void {
    this.theme = theme;
    const color = SCENE_BACKGROUNDS[theme];
    this.renderer.setClearColor(color, 1);
    (this.scene.fog as THREE.Fog).color.setHex(color);
    if (this.table) setFloorTheme(this.table.floor, theme);
  }

  /** The background color now in use. */
  backgroundColor(): number {
    return (this.scene.fog as THREE.Fog).color.getHex();
  }

  fitLayout(layout: Layout): void {
    const frame = this.frame(layout);
    this.setLimits(frame);
    this.camera.position.copy(frame.fit.position);
    this.controls.target.copy(clampTarget(frame.fit.target, frame.bounds));
    this.fitting = true;
    this.controls.update();
    this.fitting = false;
    this.fit = {
      position: this.camera.position.clone(),
      target: this.controls.target.clone(),
    };
    this.fittedLayoutId = layout.id;
  }

  private frame(layout: Layout): ViewFrame {
    return frameLayout(layout, this.camera.fov, this.camera.aspect);
  }

  /** Let the view reach all of the table and layout, without moving the camera. */
  private setLimits({ bounds, maxDistance, far }: ViewFrame): void {
    this.bounds = bounds;
    this.controls.maxDistance = maxDistance;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
    // The floor fades out before the far plane would cut it.
    const fog = this.scene.fog as THREE.Fog;
    fog.near = maxDistance;
    fog.far = far;
    if (this.table) setFloorReach(this.table.floor, far);
  }

  private redrawShadows(): void {
    this.renderer.shadowMap.needsUpdate = true;
  }

  private viewMoved(): boolean {
    if (!this.fit) return false;
    return (
      this.fit.position.distanceTo(this.camera.position) > 0.5 ||
      this.fit.target.distanceTo(this.controls.target) > 0.5
    );
  }

  /** Move the camera with the orbit, but keep its target over the table or layout. */
  private updateOrbit(): void {
    this.controls.update();
    const held = clampTarget(this.controls.target, this.bounds);
    this.camera.position.add(held.clone().sub(this.controls.target));
    this.controls.target.copy(held);
  }

  render(layout: Layout, trains: DrawnTrain[], state: TrackView3DState = {}): void {
    this.layout = layout;
    if (this.fittedLayoutId !== layout.id) this.fitLayout(layout);
    const selectedId = state.selectedId ?? this.editor?.selectedId() ?? null;
    const selectedIds = state.selectedIds ?? (selectedId === null ? [] : [selectedId]);
    const ghost = state.ghost ?? this.editor?.ghost() ?? null;
    const snapOk = state.snapOk ?? this.editor?.snapOk() ?? false;
    if (state.events && state.events.length > 0) {
      this.impacts = rememberImpacts(this.impacts, state.events);
    }
    const key = layoutKey(layout, selectedIds);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.rebuild(layout, selectedIds);
    }
    // Not during a drag: narrower limits could move the view under the pointer.
    if (key !== this.limitsKey && !this.dragging) {
      this.limitsKey = key;
      this.setLimits(this.frame(layout));
    }
    if (this.liftSpans.turn(state.liftShare ?? settledShare)) this.redrawShadows();
    const { sawmills } = state;
    if (this.sawmillMoves.move((id) => sawmills?.runOf(id) ?? null)) this.redrawShadows();
    this.switchDirections.sync(layout, this.theme, state.switchDirections ?? false);
    this.updateOrbit();
    this.syncGhost(ghost, snapOk);
    this.syncTrains(layout, trains, sawmills);
    this.renderer.render(this.scene, this.camera);
  }

  /** The engines and cars now in the scene, in drawing order. */
  drawnVehicles(): {
    trainId: string;
    kind: 'engine' | 'car';
    body?: string;
    vehicleId?: string;
  }[] {
    return this.trainRoot.children.map(({ userData }) => ({
      trainId: userData.trainId as string,
      kind: userData.kind as 'engine' | 'car',
      ...(userData.body ? { body: userData.body as string } : {}),
      ...(userData.vehicleId ? { vehicleId: userData.vehicleId as string } : {}),
    }));
  }

  /** The route each switch shows while switch directions are on, by piece id. */
  shownSwitchRoutes(): Record<string, string | null> {
    return this.switchDirections.shownRoutes();
  }

  /** Free every GPU resource and listener. The view cannot be used afterwards. */
  dispose(): void {
    this.listeners.abort();
    this.switchDirections.dispose();
    this.controls.dispose();
    if (this.table) disposeTable(this.table.mesh, this.table.floor);
    clearBatches(this.batchRoot);
    this.liftSpans.clear();
    this.sawmillMoves.clear();
    syncVehicleMeshes(this.trainRoot, []);
    for (const root of [this.tableRoot, this.pickRoot, this.ghostRoot]) root.clear();
    this.ghostMaterials.snapped.dispose();
    this.ghostMaterials.loose.dispose();
    // Shared by all views. Three.js uploads them again if another view still draws.
    disposeSharedRenderCaches();
    for (const light of this.scene.children) {
      if (light instanceof THREE.Light) light.dispose();
    }
    this.renderer.dispose();
  }

  private syncTable(layout: Layout): void {
    const key = `${layout.table.widthMm}:${layout.table.depthMm}`;
    if (this.table?.key === key) return;
    if (this.table) disposeTable(this.table.mesh, this.table.floor);
    this.tableRoot.clear();
    this.table = {
      mesh: createTable(layout.table),
      floor: createFloor(layout.table, this.theme),
      key,
    };
    setFloorReach(this.table.floor, this.camera.far);
    this.tableRoot.add(this.table.mesh, this.table.floor);
    aimSun(this.sun, layout.table);
  }

  private rebuild(layout: Layout, selectedIds: readonly string[]): void {
    this.syncTable(layout);
    this.trackRoot.clear();
    const decor = new THREE.Group();
    this.objectRoot.clear();
    for (const object of layout.objects) {
      const material = selectedIds.includes(object.id) ? selectMaterial : paintMaterial;
      this.objectRoot.add(createSceneObject(object, material));
    }
    for (const piece of layout.pieces) {
      const material = selectedIds.includes(piece.id) ? selectMaterial : paintMaterial;
      this.trackRoot.add(pieceGroup(piece, layout.pieces, material));
      const supports = createSupports(piece, layout.pieces, material);
      if (supports) this.trackRoot.add(supports);
      const contact = createContact(piece);
      if (!contact) continue;
      const shade = new THREE.Group().add(contact);
      applyPieceTransform(shade, piece);
      decor.add(shade);
    }
    clearBatches(this.batchRoot);
    this.batchRoot.add(...batchMeshes(decor), ...batchMeshes(this.pickRoot));
    this.liftSpans.adopt(this.trackRoot, layout.pieces);
    this.sawmillMoves.adopt(this.trackRoot, layout.pieces);
    this.redrawShadows();
  }

  private syncGhost(ghost: PlacedPiece | null, snapOk: boolean): void {
    const key = ghost
      ? `${ghost.typeId}:${ghost.x}:${ghost.y}:${ghost.z}:${ghost.rotation}:${ghost.flipped}:${snapOk}`
      : '';
    if (key === this.lastGhostKey) return;
    this.lastGhostKey = key;
    this.ghostRoot.clear();
    this.redrawShadows();
    if (!ghost) return;
    const { snapped, loose } = this.ghostMaterials;
    const pieces = this.layout?.pieces ?? [];
    this.ghostRoot.add(pieceGroup(ghost, pieces, snapOk ? snapped : loose));
  }

  private syncTrains(layout: Layout, trains: DrawnTrain[], sawmills?: SawmillRuns): void {
    const ids = new Set(trains.map((item) => item.train.id));
    for (const id of this.impacts.keys()) if (!ids.has(id)) this.impacts.delete(id);
    const drawn = trains.flatMap((item) => {
      this.trackImpact(item.train);
      const wrecked = isWrecked(item.train);
      const stances = wrecked ? [] : vehicleStances(layout, item.train, item.history);
      return consistPoses(layout, item.train, item.history).map((pose, index) => {
        const car = item.train.cars[index];
        return {
          train: item.train,
          pose: { ...pose, z: stances[index]?.z ?? pose.z },
          wrecked,
          pitch: stances[index]?.pitch ?? 0,
          cargo: wrecked ? null : (sawmills?.cargoState(item.train.id, index) ?? null),
          color:
            car?.color ??
            (pose.kind === 'engine' ? (item.color ?? ENGINE_BLUE) : CAR_RED),
          body: car?.kind === pose.kind ? car.body : undefined,
          vehicleId: car?.kind === pose.kind ? car.vehicleId : undefined,
        };
      });
    });
    const meshes = syncVehicleMeshes(
      this.trainRoot,
      drawn.map(({ train, pose, color, cargo, body, vehicleId }) => ({
        trainId: train.id,
        kind: pose.kind,
        color,
        empty: cargo?.empty ?? false,
        ...(body ? { body } : {}),
        ...(vehicleId ? { vehicleId } : {}),
      })),
    );
    drawn.forEach(({ train, pose, wrecked, pitch, cargo }, index) => {
      const mesh = meshes[index]!;
      mesh.userData.wreckAt = wrecked ? { x: pose.x, y: pose.y } : null;
      if (!wrecked) {
        applyConsistPose(mesh, { ...pose, pitch });
        const mill = cargo && layout.pieces.find(({ id }) => id === cargo.pieceId);
        if (mill && cargo.angle > 0) tipVehicle(mesh, mill, cargo.angle);
        return;
      }
      const roll = applyImpactToRoll(pose.roll ?? 0, this.impacts.get(train.id));
      applyToppledPose(mesh, { ...pose, roll }, layout);
    });
    const key = meshes
      .map(({ position, quaternion, userData }) =>
        [userData.stamp, ...position.toArray(), ...quaternion.toArray()].join(':'),
      )
      .join('|');
    if (key === this.lastTrainKey) return;
    this.lastTrainKey = key;
    this.redrawShadows();
  }

  private trackImpact(train: TrainState): void {
    if (!isWrecked(train)) {
      this.impacts.delete(train.id);
      return;
    }
    const origin = train.wreck?.[0];
    if (train.motion === 'toppled' || !origin || this.impacts.has(train.id)) return;
    this.impacts.set(train.id, {
      speedMmS: 90,
      heading: origin.heading,
      kind: train.motion === 'crashing' ? 'crash' : 'derail',
    });
  }

  /**
   * The orbit controls mark each press, wheel turn or key with `start` and `end`. Only a
   * camera change between the two is the user's doing: fits and clamps come outside.
   */
  private watchUserMoves(): void {
    const editor = this.editor;
    if (!editor?.viewMoved) return;
    let active = false;
    const start = (): void => {
      active = true;
    };
    const end = (): void => {
      active = false;
    };
    const change = (): void => {
      if (active && !this.fitting && this.controls.enabled && !this.dragging)
        editor.viewMoved?.();
    };
    this.controls.addEventListener('start', start);
    this.controls.addEventListener('end', end);
    this.controls.addEventListener('change', change);
    this.listeners.signal.addEventListener('abort', () => {
      this.controls.removeEventListener('start', start);
      this.controls.removeEventListener('end', end);
      this.controls.removeEventListener('change', change);
    });
  }

  private bindEditor(): void {
    if (!this.editor) return;
    const editor = this.editor;
    const { signal } = this.listeners;
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault(), {
      signal,
    });
    this.canvas.addEventListener(
      'pointerdown',
      (event) => {
        if (event.button === 2 && editor.stopPlacing()) {
          // The orbit controls would pan with this press.
          this.controls.enabled = false;
          return;
        }
        if (event.button !== 0 || event.shiftKey) return;
        if (this.dragging) {
          this.dragging.pinched = true;
          return;
        }
        const ndc = pointerNdc(this.canvas, event.clientX, event.clientY);
        const table = hitTable(this.camera, ndc);
        if (table && editor.placeObjectAt(table.x, table.y)) {
          event.preventDefault();
          this.controls.enabled = false;
          return;
        }
        const wreck = hitWreckedVehicle(this.camera, ndc, this.trainRoot, this.pickRoot);
        if (wreck && editor.rerailAt(wreck.x, wreck.y)) {
          event.preventDefault();
          return;
        }
        if (editor.placingTypeId()) {
          const place = this.placement(ndc, editor);
          if (place) {
            editor.hoverPlace(place.x, place.y, place.z);
            editor.placeAt(place.x, place.y, place.z);
          }
          this.controls.enabled = false;
          return;
        }
        const grab = this.grab(ndc, table);
        if (grab && (event.ctrlKey || event.metaKey) && editor.toggleSelected(grab.id)) {
          // The orbit controls would pan with this press.
          this.controls.enabled = false;
          return;
        }
        if (grab) {
          editor.select(grab.id);
          editor.beginDrag(grab.id, grab.x, grab.y);
          this.dragging = {
            id: grab.id,
            heightMm: grab.z,
            start: { x: event.clientX, y: event.clientY },
          };
          this.controls.enabled = false;
          this.canvas.setPointerCapture(event.pointerId);
        } else {
          editor.select(null);
        }
      },
      { signal },
    );
    this.canvas.addEventListener(
      'pointermove',
      (event) => {
        const ndc = pointerNdc(this.canvas, event.clientX, event.clientY);
        if (editor.placingTypeId()) {
          const place = this.placement(ndc, editor);
          if (place) editor.hoverPlace(place.x, place.y, place.z);
          return;
        }
        if (!this.dragging) return;
        const { start } = this.dragging;
        if (start) {
          if (!isDrag(start, { x: event.clientX, y: event.clientY })) return;
          delete this.dragging.start;
        }
        const point = hitPlane(this.camera, ndc, this.dragging.heightMm);
        if (point) editor.dragTo(this.dragging.id, point.x, point.y);
      },
      { signal },
    );
    const end = (event: PointerEvent): void => {
      const pressed = this.dragging;
      if (pressed) editor.endDrag();
      this.dragging = null;
      this.controls.enabled = true;
      const tapped = pressed?.start && !pressed.pinched && event.type === 'pointerup';
      if (tapped) editor.tap?.(pressed.id);
    };
    this.canvas.addEventListener('pointerup', end, { signal });
    this.canvas.addEventListener('pointercancel', end, { signal });
  }

  private placement(
    ndc: THREE.Vector2,
    editor: TrackView3DEditor,
  ): PlacementPoint | null {
    return placementPoint(
      this.camera,
      ndc,
      this.trackRoot,
      this.layout ? openConnectorHeights(this.layout) : [],
      (x, y, z) => editor.snapsAt(x, y, z),
    );
  }

  /**
   * Piece or object under the pointer and the point it was grabbed at. The drag stays in the
   * horizontal plane through that point, so ramps, risers, and bridges, whose decks
   * sit above their own `z`, follow the pointer too.
   */
  private grab(ndc: THREE.Vector2, table: LayoutHit | null): PieceHit | null {
    const hit = hitItem(this.camera, ndc, this.pickRoot);
    if (hit) {
      // Track on the table that shows through an object, such as under a shed's arch,
      // belongs to the object, as in 2D.
      const over =
        this.layout && hit.z <= TRACK_HEIGHT_MM + 1
          ? objectAt(this.layout, hit.x, hit.y)
          : null;
      return over ? { ...hit, id: over.id } : hit;
    }
    if (!table || !this.layout) return null;
    const near =
      objectAt(this.layout, table.x, table.y) ??
      nearestPiece(this.layout, table.x, table.y);
    return near ? { id: near.id, x: table.x, y: table.y, z: 0 } : null;
  }
}

function isWrecked(train: TrainState): boolean {
  const motion = train.motion ?? 'running';
  return motion === 'derailing' || motion === 'crashing' || motion === 'toppled';
}

function layoutKey(layout: Layout, selectedIds: readonly string[]): string {
  const pieces = layout.pieces
    .map(
      (piece) =>
        `${piece.id}:${piece.x}:${piece.y}:${piece.z}:${piece.rotation}:${piece.pitch}:${piece.flipped}:${piece.switchState ?? ''}:${isRaised(piece)}`,
    )
    .join('|');
  const objects = layout.objects
    .map(
      (object) =>
        `${object.id}:${object.kind}:${object.name}:${object.x}:${object.y}:${object.z}:${object.rotation}`,
    )
    .join('|');
  return `${layout.id}:${layout.revision}:${layout.table.widthMm}:${layout.table.depthMm}:${selectedIds.join()}:${pieces}:${objects}`;
}

/** Where a bridge or signal is when nothing says it is on its way. */
function settledShare(piece: PlacedPiece): number {
  return isRaised(piece) || isSignalStop(piece) ? 1 : 0;
}

/** Track and structure of a piece at its place in the layout. */
function pieceGroup(
  piece: PlacedPiece,
  pieces: PlacedPiece[],
  material: THREE.Material,
): THREE.Group {
  const group = createTrackMesh(piece, material);
  const structure = createStructure(piece, material);
  if (structure) group.add(structure);
  const span = createLiftSpan(piece, material);
  if (span) group.add(span, ...createStopSigns(piece, material));
  const arms = createSignalArms(piece, material);
  if (arms) group.add(arms);
  const moves = createSawmillMoves(piece, material);
  if (moves) group.add(moves);
  applyPieceTransform(group, piece);
  return group;
}

export function mountTrackView3D(
  canvas: HTMLCanvasElement,
  editor?: TrackView3DEditor,
): TrackView3D {
  return new TrackView3D(canvas, editor);
}
