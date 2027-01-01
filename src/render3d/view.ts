import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { consistPoses, poseOnTrain, type PathHistory } from '../train/follower';
import type { Layout, PlacedPiece, TrainState } from '../layout/types';
import { pieceToMesh } from './coords';
import { rampPitch } from './elevation';
import { ghostMaterial, selectMaterial } from './materials';
import {
  hitPiece,
  hitPlane,
  hitTable,
  hitWreckedVehicle,
  nearestPiece,
  placementPoint,
  pointerNdc,
  type LayoutHit,
  type PieceHit,
} from './picking';
import { createSceneObject, createTable } from './table';
import {
  createSupports,
  createTrackMesh,
  disposeSupports,
  trackBodyMaterial,
} from './trackMesh';
import {
  applyImpactToRoll,
  rememberImpacts,
  type ImpactMemory,
  type ViewSimEvent,
} from './events';
import { applyConsistPose, createCarMesh, createEngineMesh } from './trainMesh';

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
  beginDrag(id: string, x: number, y: number): void;
  dragTo(id: string, x: number, y: number): void;
  endDrag(): void;
  hoverPlace(x: number, y: number): void;
  placeAt(x: number, y: number): void;
  rerailAt(x: number, y: number): boolean;
}

export interface TrackView3DState {
  selectedId?: string | null;
  ghost?: PlacedPiece | null;
  snapOk?: boolean;
  events?: ViewSimEvent[];
}

/**
 * Interactive Three.js view of the millimetre layout.
 * Hosts call `render` each frame and may pass an editor to enable 3D tools.
 */
export class TrackView3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.PerspectiveCamera;
  readonly scene = new THREE.Scene();
  readonly controls: OrbitControls;
  private readonly trackRoot = new THREE.Group();
  private readonly trainRoot = new THREE.Group();
  private readonly ghostRoot = new THREE.Group();
  private readonly tableRoot = new THREE.Group();
  private lastKey = '';
  private lastGhostKey = '';
  private dragging: { id: string; heightMm: number } | null = null;
  private layout: Layout | null = null;
  private readonly bodyMaterial = trackBodyMaterial();
  private readonly selectedMaterial = selectMaterial();
  private fitted = false;
  private fittedLayoutId = '';
  private impacts = new Map<string, ImpactMemory>();

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly editor?: TrackView3DEditor,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xd7c4a4, 1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(46, 1, 2, 12000);
    this.camera.position.set(520, 420, 640);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 16, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.48;
    this.controls.minDistance = 80;
    this.controls.maxDistance = 4200;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.scene.fog = new THREE.Fog(0xd7c4a4, 1800, 5200);
    this.scene.add(this.tableRoot, this.trackRoot, this.ghostRoot, this.trainRoot);
    this.addLights();
    this.bindEditor();
    this.resize();
  }

  resize(): void {
    const width = this.canvas.clientWidth || 800;
    const height = this.canvas.clientHeight || 600;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  fitLayout(layout: Layout): void {
    let minX = -layout.table.widthMm / 2;
    let maxX = layout.table.widthMm / 2;
    let minY = -layout.table.depthMm / 2;
    let maxY = layout.table.depthMm / 2;
    if (layout.pieces.length > 0) {
      minX = Infinity;
      maxX = -Infinity;
      minY = Infinity;
      maxY = -Infinity;
      for (const piece of layout.pieces) {
        minX = Math.min(minX, piece.x);
        maxX = Math.max(maxX, piece.x);
        minY = Math.min(minY, piece.y);
        maxY = Math.max(maxY, piece.y);
      }
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const span = Math.max(maxX - minX, maxY - minY, 280) + 220;
    this.camera.position.set(cx + span * 0.55, span * 0.48, -cy + span * 0.62);
    this.controls.target.set(cx, 20, -cy);
    this.controls.update();
    this.fitted = true;
    this.fittedLayoutId = layout.id;
  }

  render(layout: Layout, trains: DrawnTrain[], state: TrackView3DState = {}): void {
    this.layout = layout;
    if (!this.fitted || this.fittedLayoutId !== layout.id) this.fitLayout(layout);
    this.controls.update();
    const selectedId = state.selectedId ?? this.editor?.selectedId() ?? null;
    const ghost = state.ghost ?? this.editor?.ghost() ?? null;
    const snapOk = state.snapOk ?? this.editor?.snapOk() ?? false;
    if (state.events && state.events.length > 0) {
      this.impacts = rememberImpacts(this.impacts, state.events);
    }
    const key = layoutKey(layout, selectedId);
    if (key !== this.lastKey) {
      this.lastKey = key;
      this.rebuild(layout, selectedId);
    }
    this.syncGhost(ghost, snapOk);
    this.syncTrains(layout, trains);
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.controls.dispose();
    this.renderer.dispose();
  }

  private addLights(): void {
    this.scene.add(new THREE.HemisphereLight(0xfff1dc, 0x8a7050, 0.72));
    const sun = new THREE.DirectionalLight(0xfff4e0, 1.15);
    sun.position.set(380, 720, 260);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 40;
    sun.shadow.camera.far = 2400;
    sun.shadow.camera.left = -900;
    sun.shadow.camera.right = 900;
    sun.shadow.camera.top = 900;
    sun.shadow.camera.bottom = -900;
    sun.shadow.bias = -0.0008;
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xdde7f2, 0.28);
    fill.position.set(-260, 240, -180);
    this.scene.add(fill);
  }

  private rebuild(layout: Layout, selectedId: string | null): void {
    disposeMeshes(this.tableRoot);
    clearGroup(this.tableRoot);
    disposeSupports(this.trackRoot);
    clearGroup(this.trackRoot);
    this.tableRoot.add(createTable(layout));
    for (const object of layout.objects) {
      this.tableRoot.add(createSceneObject(object));
    }
    for (const piece of layout.pieces) {
      const selected = piece.id === selectedId;
      const mesh = createTrackMesh(
        piece,
        selected ? this.selectedMaterial : this.bodyMaterial,
      );
      applyPieceTransform(mesh, piece);
      this.trackRoot.add(mesh);
      const supports = createSupports(piece, layout.pieces);
      if (supports) this.trackRoot.add(supports);
    }
  }

  private syncGhost(ghost: PlacedPiece | null, snapOk: boolean): void {
    const key = ghost
      ? `${ghost.typeId}:${ghost.x}:${ghost.y}:${ghost.z}:${ghost.rotation}:${ghost.flipped}:${snapOk}`
      : '';
    if (key === this.lastGhostKey) return;
    this.lastGhostKey = key;
    clearGroup(this.ghostRoot);
    if (!ghost) return;
    const mesh = createTrackMesh(ghost, ghostMaterial(snapOk));
    applyPieceTransform(mesh, ghost);
    this.ghostRoot.add(mesh);
  }

  private syncTrains(layout: Layout, trains: DrawnTrain[]): void {
    const needed = trains.reduce((sum, item) => sum + item.train.cars.length, 0);
    while (this.trainRoot.children.length > needed) {
      const child = this.trainRoot.children[this.trainRoot.children.length - 1]!;
      this.trainRoot.remove(child);
    }
    let index = 0;
    for (const item of trains) {
      const poses = consistPoses(layout, item.train, item.history);
      const pitch = trainPitch(layout, item.train);
      const motionNow = item.train.motion ?? 'running';
      if (
        (motionNow === 'derailing' || motionNow === 'crashing') &&
        !this.impacts.has(item.train.id)
      ) {
        const origin = item.train.wreck?.[0];
        if (origin) {
          this.impacts.set(item.train.id, {
            speedMmS: 90,
            heading: origin.heading,
            kind: motionNow === 'crashing' ? 'crash' : 'derail',
          });
        }
      }
      if (motionNow === 'running' || motionNow === 'stopped') {
        this.impacts.delete(item.train.id);
      }
      for (const pose of poses) {
        let group = this.trainRoot.children[index] as THREE.Group | undefined;
        const color = pose.kind === 'engine' ? (item.color ?? 0x3d6ea8) : 0xc45c4a;
        const stamp = `${item.train.id}:${pose.kind}:${color}`;
        if (!group || group.userData.stamp !== stamp) {
          if (group) this.trainRoot.remove(group);
          group = pose.kind === 'engine' ? createEngineMesh(color) : createCarMesh(color);
          group.userData.stamp = stamp;
          this.trainRoot.add(group);
        }
        const memory = this.impacts.get(item.train.id);
        const motion = item.train.motion ?? 'running';
        const roll =
          motion === 'derailing' || motion === 'crashing' || motion === 'toppled'
            ? applyImpactToRoll(pose.roll ?? 0, memory)
            : (pose.roll ?? 0);
        applyConsistPose(group, {
          ...pose,
          roll,
          pitch: roll ? 0 : pitch,
        });
        index += 1;
      }
    }
  }

  private bindEditor(): void {
    if (!this.editor) return;
    const editor = this.editor;
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    this.canvas.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.shiftKey) return;
      const ndc = pointerNdc(this.canvas, event.clientX, event.clientY);
      const table = hitTable(this.camera, ndc);
      const wreck = hitWreckedVehicle(this.camera, ndc, this.trainRoot) ?? table;
      if (wreck && editor.rerailAt(wreck.x, wreck.y)) {
        event.preventDefault();
        return;
      }
      if (editor.placingTypeId()) {
        const place = placementPoint(this.camera, ndc, this.trackRoot);
        if (place) {
          editor.hoverPlace(place.x, place.y);
          editor.placeAt(place.x, place.y);
        }
        this.controls.enabled = false;
        return;
      }
      const grab = this.grabPiece(ndc, table);
      if (grab) {
        editor.select(grab.id);
        editor.beginDrag(grab.id, grab.x, grab.y);
        this.dragging = { id: grab.id, heightMm: grab.z };
        this.controls.enabled = false;
        this.canvas.setPointerCapture(event.pointerId);
      } else {
        editor.select(null);
      }
    });
    this.canvas.addEventListener('pointermove', (event) => {
      const ndc = pointerNdc(this.canvas, event.clientX, event.clientY);
      if (editor.placingTypeId()) {
        const place = placementPoint(this.camera, ndc, this.trackRoot);
        if (place) editor.hoverPlace(place.x, place.y);
        return;
      }
      if (!this.dragging) return;
      const point = hitPlane(this.camera, ndc, this.dragging.heightMm);
      if (point) editor.dragTo(this.dragging.id, point.x, point.y);
    });
    const end = (): void => {
      if (this.dragging) editor.endDrag();
      this.dragging = null;
      this.controls.enabled = true;
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  /**
   * Piece under the pointer and the point it was grabbed at. The drag stays in the
   * horizontal plane through that point, so ramps, risers, and bridges, whose decks
   * sit above their own `z`, follow the pointer too.
   */
  private grabPiece(ndc: THREE.Vector2, table: LayoutHit | null): PieceHit | null {
    const hit = hitPiece(this.camera, ndc, this.trackRoot);
    if (hit) return hit;
    const near =
      table && this.layout ? nearestPiece(this.layout, table.x, table.y) : null;
    return near && table ? { id: near.id, x: table.x, y: table.y, z: 0 } : null;
  }
}

function applyPieceTransform(group: THREE.Group, piece: PlacedPiece): void {
  const pose = pieceToMesh(piece);
  group.position.set(pose.position.x, pose.position.y, pose.position.z);
  group.rotation.order = 'YXZ';
  group.rotation.y = pose.yaw;
  group.rotation.z = pose.pitch;
}

function trainPitch(layout: Layout, train: TrainState): number {
  const motion = train.motion ?? 'running';
  if (motion !== 'running' && motion !== 'stopped') return 0;
  const piece = layout.pieces.find((item) => item.id === train.pieceId);
  if (!piece) return 0;
  const pitch = rampPitch(piece);
  if (Math.abs(pitch) < 1e-4) return piece.pitch;
  const pose = poseOnTrain(layout, train);
  if (!pose) return 0;
  return train.direction > 0 ? pitch : -pitch;
}

function layoutKey(layout: Layout, selectedId: string | null): string {
  const pieces = layout.pieces
    .map(
      (piece) =>
        `${piece.id}:${piece.x}:${piece.y}:${piece.z}:${piece.rotation}:${piece.pitch}:${piece.flipped}:${piece.switchState ?? ''}`,
    )
    .join('|');
  const objects = layout.objects
    .map((object) => `${object.id}:${object.x}:${object.y}:${object.rotation}`)
    .join('|');
  return `${layout.id}:${layout.revision}:${layout.table.widthMm}:${layout.table.depthMm}:${selectedId ?? ''}:${pieces}:${objects}`;
}

/** Free meshes that share nothing, such as the table and its buildings. */
function disposeMeshes(root: THREE.Object3D): void {
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return;
    const mesh = node as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
}

function clearGroup(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0]!;
    group.remove(child);
  }
}

export function mountTrackView3D(
  canvas: HTMLCanvasElement,
  editor?: TrackView3DEditor,
): TrackView3D {
  return new TrackView3D(canvas, editor);
}
