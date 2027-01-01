// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { tryGetPieceType } from '../catalog/catalog';
import {
  destinationPlan,
  type DestinationPlan,
  type PlanRect,
} from '../catalog/destinations';
import { footprintOf, geometryOf } from '../catalog/geometry';
import {
  PEG_DIAMETER_MM,
  PEG_LENGTH_MM,
  PEG_NECK_MM,
  SOCKET_DIAMETER_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';
import { localPoint, worldConnectors } from '../geometry/pose';
import {
  localHeightAt,
  pieceLengthMm,
  sampleElevatedRoute,
} from '../geometry/elevatedRoute';
import {
  levelMarks,
  pieceHeightMm,
  supportingRisers,
  TABLE_HEIGHT_MM,
  trackMiddles,
} from '../layout/elevation';
import { tunnelsOverTrack } from '../layout/cover';
import { objectsBackToFront, presetOf } from '../layout/objects';
import {
  connectorKey,
  nearbyLikeGenderPairs,
  occupiedConnectors,
} from '../layout/connections';
import type { RouteDef } from '../catalog/types';
import type { Layout, PlacedPiece } from '../layout/types';
import { OBJECT_LIFT_MM } from './pick';
import { consistPoses, type PathHistory } from '../train/follower';
import { fitView } from './fit';
import { drawLabel } from './label';
import { drawLiftSpan } from './lift-span';
import { drawSawmill } from './sawmill-plan';
import { deckBetween, isRaised, liftSpan } from '../layout/lifting';
import { isSawmill } from '../layout/sawmill';
import type { SawmillRuns } from '../train/sawmill';

const WOOD = 0xc9955a;
const WOOD_DARK = 0x8a6234;
const GROOVE = 0x5c4030;
const SELECT = 0x2f6fed;
const SNAP = 0x2e9d57;
const PEG = 0xd9a441;
const SOCKET = 0x6b8cae;
const CLASH = 0xb42318;
const COVERED = 0x3a2a1c;

// Scene z is height above the table in millimetres, so the depth test draws what is
// higher on top. These lifts order things at one height. Each must clear the rise of a
// ramp over the part's own length, and stay under the next level of track.
/** Pegs, sockets, and markers, above the track they belong to. */
const MARK_LIFT = 8;
/** Each table object is drawn a little over the one behind it, by this much in all. */
const OBJECT_SPREAD = 2;
/** Warnings, above the objects that may stand there. */
const WARNING_LIFT = OBJECT_LIFT_MM + 4;
/** Trains, above the track, its markers, and the objects beside it. */
const TRAIN_LIFT = 24;
/** The preview of a piece being placed, above everything. */
const GHOST_LIFT = 5000;
const CAMERA_Z = 10_000;
/** Distance between samples along the drawn track. */
const RIBBON_STEP_MM = 5;

// Drawing order of the see-through parts. Trains come after the faded copies, so a copy
// only shows through track and not through another train.
const COVERED_ORDER = 1;
const TRAIN_ORDER = 2;
const GHOST_ORDER = 3;

/** Table colours for each theme in style.css. */
const SURFACES = {
  warm: { floor: 0xd9ccb4, table: 0xeee4d2, grid: 0xddd0b8, edge: 0x8a7057 },
  dusk: { floor: 0x1f1813, table: 0x463a2f, grid: 0x54473a, edge: 0x8a735c },
};

interface TrackPoint {
  x: number;
  y: number;
  z: number;
}

export class TrackScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera: THREE.OrthographicCamera;
  readonly scene = new THREE.Scene();
  private readonly trackRoot = new THREE.Group();
  private readonly liftRoot = new THREE.Group();
  private readonly sawmillRoot = new THREE.Group();
  private readonly trainRoot = new THREE.Group();
  private readonly ghostRoot = new THREE.Group();
  private readonly pieceGroups = new Map<string, THREE.Group>();
  private grid: THREE.LineSegments | null = null;
  private viewHeight = 900;
  private panX = 80;
  private panY = 40;
  private lastTrackKey = '';
  private lastLiftKey = '';
  private lastSawmillKey = '';
  /** Logs on their way through the sawmills. Null leaves every sawmill at rest. */
  sawmills: SawmillRuns | null = null;
  /** How far up a lifting bridge is, 0 to 1. */
  liftShare: (piece: PlacedPiece) => number = (piece) => (isRaised(piece) ? 1 : 0);
  /** Pixels at the bottom of the canvas that the train controls cover. */
  coveredPx: () => number = () => 0;
  /** Canvas size at the last fit. Null once the view has been panned or zoomed. */
  private fittedSize: { width: number; height: number } | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(SURFACES.warm.floor, 1);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2 * CAMERA_Z);
    this.camera.position.set(0, 0, CAMERA_Z);
    this.ghostRoot.position.z = GHOST_LIFT;
    this.scene.add(
      this.trackRoot,
      this.liftRoot,
      this.sawmillRoot,
      this.trainRoot,
      this.ghostRoot,
    );
    this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    this.resize();
  }

  resize(): void {
    const width = this.canvas.clientWidth || 800;
    const height = this.canvas.clientHeight || 600;
    this.renderer.setSize(width, height, false);
    const aspect = width / height;
    const halfH = this.viewHeight / 2;
    const halfW = halfH * aspect;
    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(this.panX, this.panY, CAMERA_Z);
    this.camera.lookAt(this.panX, this.panY, 0);
  }

  screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ndcY = -(((clientY - rect.top) / rect.height) * 2 - 1);
    const vector = new THREE.Vector3(ndcX, ndcY, 0).unproject(this.camera);
    return { x: vector.x, y: vector.y };
  }

  panByPixels(dx: number, dy: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const worldPerPixel = this.viewHeight / rect.height;
    this.panX -= dx * worldPerPixel;
    this.panY += dy * worldPerPixel;
    if (dx !== 0 || dy !== 0) this.fittedSize = null;
    this.resize();
  }

  zoomAt(clientX: number, clientY: number, factor: number): void {
    const before = this.screenToWorld(clientX, clientY);
    this.viewHeight = Math.min(4000, Math.max(180, this.viewHeight * factor));
    this.resize();
    const after = this.screenToWorld(clientX, clientY);
    this.panX += before.x - after.x;
    this.panY += before.y - after.y;
    this.fittedSize = null;
    this.resize();
  }

  fitLayout(layout: Layout): void {
    const aspect = (this.canvas.clientWidth || 800) / (this.canvas.clientHeight || 600);
    const covered = this.coveredPx() / (this.canvas.clientHeight || 600);
    const view = fitView(layout, aspect, Math.min(0.4, covered));
    this.panX = view.centerX;
    this.panY = view.centerY;
    this.viewHeight = view.viewHeight;
    this.fittedSize = {
      width: this.canvas.clientWidth,
      height: this.canvas.clientHeight,
    };
    this.resize();
  }

  /**
   * Call when the canvas may have changed size. Fits the layout again, unless the
   * view has been panned or zoomed since the last fit.
   */
  refitOnResize(layout: Layout): void {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    const fitted = this.fittedSize;
    // The canvas has no size while the 3D view is showing.
    const resized = width > 0 && (fitted?.width !== width || fitted.height !== height);
    if (fitted && resized) this.fitLayout(layout);
    else this.resize();
  }

  focusJoint(layout: Layout): void {
    const connection = layout.connections[0];
    if (!connection) return;
    const piece = layout.pieces.find((item) => item.id === connection.aPieceId);
    if (!piece) return;
    const connector = worldConnectors(piece, geometryOf(piece)).find(
      (item) => item.connectorId === connection.aConnectorId,
    );
    if (!connector) return;
    this.panX = connector.position.x;
    this.panY = connector.position.y;
    this.viewHeight = 90;
    this.fittedSize = null;
    this.resize();
  }

  render(
    layout: Layout,
    selectedIds: readonly string[],
    ghost: PlacedPiece | null,
    snapOk: boolean,
    trains: {
      train: NonNullable<Parameters<typeof consistPoses>[1]>;
      history?: PathHistory;
      color?: number;
    }[],
  ): void {
    this.syncTrack(layout, selectedIds);
    this.syncLifts(layout, selectedIds);
    this.syncSawmills(layout);
    this.clear(this.ghostRoot);
    this.clear(this.trainRoot);
    if (ghost) this.drawPiece(this.ghostRoot, ghost, snapOk, true);
    for (const item of trains) {
      this.drawTrain(layout, item.train, item.history, item.color ?? 0x3d6ea8);
    }
    this.renderer.render(this.scene, this.camera);
  }

  /** Spans are apart from the rest of the track, so one can move without drawing it all. */
  private syncLifts(layout: Layout, selectedIds: readonly string[]): void {
    const spans = layout.pieces.filter(liftSpan);
    const key = spans
      .map((piece) =>
        [
          piece.id,
          piece.x,
          piece.y,
          piece.z,
          piece.rotation,
          selectedIds.includes(piece.id),
          this.liftShare(piece),
        ].join(':'),
      )
      .join('|');
    if (key === this.lastLiftKey) return;
    this.lastLiftKey = key;
    this.clear(this.liftRoot);
    for (const piece of spans) {
      const span = drawLiftSpan(
        piece,
        this.liftShare(piece),
        selectedIds.includes(piece.id),
      );
      if (span) this.liftRoot.add(span);
    }
  }

  /** Sawmills are drawn again on each frame only while a log goes through one. */
  private syncSawmills(layout: Layout): void {
    const mills = layout.pieces.filter(isSawmill);
    const runs = mills.map((piece) => this.sawmills?.runOf(piece.id) ?? null);
    const key = mills
      .map(({ id, x, y, z, rotation, flipped }, i) =>
        [id, x, y, z, rotation, flipped, runs[i]?.timeS].join(':'),
      )
      .join('|');
    if (key === this.lastSawmillKey) return;
    this.lastSawmillKey = key;
    this.clear(this.sawmillRoot);
    mills.forEach((piece, i) =>
      this.sawmillRoot.add(drawSawmill(piece, runs[i] ?? null, TRAIN_LIFT)),
    );
  }

  private syncTrack(layout: Layout, selectedIds: readonly string[]): void {
    let poseHash = layout.revision;
    for (const piece of layout.pieces) {
      poseHash =
        (poseHash * 33 +
          piece.x +
          piece.y * 3 +
          piece.rotation * 10 +
          piece.z * 5 +
          (piece.flipped ? 1 : 0)) %
        1_000_000_007;
    }
    const objects = layout.objects
      .map(
        (item) =>
          `${item.id}:${item.name}:${item.x}:${item.y}:${item.z}:${item.rotation}`,
      )
      .join('|');
    const theme = document.documentElement.dataset.theme === 'dusk' ? 'dusk' : 'warm';
    const key = `${theme}:${layout.table.widthMm}x${layout.table.depthMm}:${layout.id}:${selectedIds.join()}:${poseHash}:${layout.connections.length}:${objects}`;
    if (key === this.lastTrackKey) return;
    this.lastTrackKey = key;
    this.clear(this.trackRoot);
    this.pieceGroups.clear();
    const surface = SURFACES[theme];
    this.renderer.setClearColor(surface.floor, 1);
    this.drawTable(layout, surface);
    this.drawGrid(layout, surface.grid);
    this.drawObjects(layout, selectedIds);
    const occupied = occupiedConnectors(layout.connections);
    const covering =
      layout.objects.length > 0 ||
      layout.pieces.some((piece) =>
        trackMiddles(piece).some(({ z }) => z > TABLE_HEIGHT_MM),
      );
    for (const piece of layout.pieces) {
      const group = new THREE.Group();
      group.name = `track:${piece.id}`;
      this.drawPiece(group, piece, selectedIds.includes(piece.id), false);
      if (covering) group.add(coveredTrack(piece));
      this.drawConnectors(group, piece, occupied);
      this.trackRoot.add(group);
      this.pieceGroups.set(piece.id, group);
    }
    this.drawJoinedJoints(layout);
    this.drawSupports(layout);
    this.drawLevelHelper(layout);
    const covers = tunnelsOverTrack(layout);
    for (const pair of nearbyLikeGenderPairs(layout.pieces)) {
      if (covers.has(pair.a.pieceId) || covers.has(pair.b.pieceId)) continue;
      this.trackRoot.add(clashMarker(pair.a.position.x, pair.a.position.y, pair.a.z));
      this.trackRoot.add(clashMarker(pair.b.position.x, pair.b.position.y, pair.b.z));
    }
  }

  private drawTable(layout: Layout, surface: (typeof SURFACES)['warm']): void {
    const hw = layout.table.widthMm / 2;
    const hd = layout.table.depthMm / 2;
    const top = new THREE.Mesh(
      new THREE.PlaneGeometry(hw * 2, hd * 2),
      new THREE.MeshBasicMaterial({ color: surface.table }),
    );
    top.position.z = -0.3;
    this.trackRoot.add(top);
    const points = [
      -hw,
      -hd,
      -0.15,
      hw,
      -hd,
      -0.15,
      hw,
      -hd,
      -0.15,
      hw,
      hd,
      -0.15,
      hw,
      hd,
      -0.15,
      -hw,
      hd,
      -0.15,
      -hw,
      hd,
      -0.15,
      -hw,
      -hd,
      -0.15,
    ];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.trackRoot.add(
      new THREE.LineSegments(
        geometry,
        new THREE.LineBasicMaterial({ color: surface.edge }),
      ),
    );
  }

  private drawObjects(layout: Layout, selectedIds: readonly string[]): void {
    objectsBackToFront(layout).forEach((object, index, all) => {
      const preset = presetOf(object);
      const group = new THREE.Group();
      group.name = `object:${object.id}`;
      const z = object.z + OBJECT_LIFT_MM;
      const body = new THREE.Mesh(
        new THREE.PlaneGeometry(preset.widthMm, preset.depthMm),
        new THREE.MeshBasicMaterial({ color: preset.color }),
      );
      body.position.set(object.x, object.y, z + (index / all.length) * OBJECT_SPREAD);
      body.rotation.z = object.rotation;
      group.add(body);
      if (selectedIds.includes(object.id)) {
        const outline = new THREE.Mesh(
          new THREE.PlaneGeometry(preset.widthMm + 8, preset.depthMm + 8),
          new THREE.MeshBasicMaterial({ color: SELECT }),
        );
        // Under its own object but over the one behind, so a tree on a hill shows it.
        outline.position.copy(body.position);
        outline.position.z -= OBJECT_SPREAD / 2 / all.length;
        outline.rotation.z = object.rotation;
        group.add(outline);
      }
      const labelY = object.y + preset.depthMm / 2 + 8;
      group.add(heightLabelAt(object.x, labelY, object.name, z));
      this.trackRoot.add(group);
    });
  }

  private drawGrid(layout: Layout, color: number): void {
    const hw = layout.table.widthMm / 2;
    const hd = layout.table.depthMm / 2;
    const step = 54;
    const points: number[] = [];
    for (let x = -Math.floor(hw / step) * step; x <= hw; x += step) {
      points.push(x, -hd, -0.2, x, hd, -0.2);
    }
    for (let y = -Math.floor(hd / step) * step; y <= hd; y += step) {
      points.push(-hw, y, -0.2, hw, y, -0.2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    this.grid = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color }));
    this.trackRoot.add(this.grid);
  }

  private drawPiece(
    parent: THREE.Group,
    piece: PlacedPiece,
    selected: boolean,
    ghost: boolean,
  ): void {
    const type = geometryOf(piece);
    const color = ghost ? (selected ? SNAP : 0xb7c7b0) : WOOD;
    const ground = buildingGround(piece, selected, ghost);
    if (ground) parent.add(ground);
    if (ground && !ghost) parent.add(buildingLabel(piece));
    // The span of a lifting bridge is drawn by itself, but the preview shows it all.
    const span = ghost ? null : liftSpan(piece);
    const half = pieceLengthMm(piece) / 2;
    const ribbonOf = (route: RouteDef) =>
      sampleElevatedRoute(piece, route.segments, RIBBON_STEP_MM, route);
    const ribbons = span
      ? [
          deckBetween(piece, -half, span.fromMm),
          deckBetween(piece, span.toMm, half),
          ...type.routes.slice(1).map(ribbonOf),
        ]
      : type.routes.map(ribbonOf);
    for (const points of ribbons) {
      parent.add(
        ribbonMesh(points, TRACK_WIDTH_MM, color, ghost ? 0.55 : 1, selected && !ghost),
      );
      parent.add(grooveLines(points));
    }
    const height = pieceHeightMm(piece);
    if (type.category === 'buffer') {
      const bumper = outlinedRect(8, TRACK_WIDTH_MM + 6, 0x5c4030);
      bumper.position.set(
        piece.x + Math.cos(piece.rotation) * 24,
        piece.y + Math.sin(piece.rotation) * 24,
        height + 0.7,
      );
      bumper.rotation.z = piece.rotation + Math.PI / 2;
      parent.add(bumper);
    }
    for (const { x, y, z } of trackMiddles(piece)) {
      if (z > 8 || type.category === 'ramp' || type.category === 'riser') {
        parent.add(heightLabelAt(x, y + 22, `${Math.round(z)} mm`, z));
      }
    }
    if (type.category === 'ramp') {
      parent.add(heightTick(piece, 'a'));
      parent.add(heightTick(piece, 'b'));
      for (const connector of worldConnectors(piece, type)) {
        parent.add(
          heightLabel(piece, connector.connectorId, `${Math.round(connector.z)} mm`),
        );
      }
    }
    if (type.category === 'ramp' || type.peakMm !== undefined) {
      parent.add(rampShade(piece));
    }
    if (type.category === 'tunnel') {
      parent.add(tunnelMark(piece, height));
    }
    const plan = destinationPlan(piece.typeId);
    if (plan) parent.add(destinationMark(piece, plan, height, color, selected && !ghost));
    if (type.switchable) {
      parent.add(makeMarker(piece.x, piece.y, height, 0x8b3a3a));
    }
  }

  private drawConnectors(
    parent: THREE.Group,
    piece: PlacedPiece,
    occupied: Set<string>,
  ): void {
    for (const connector of worldConnectors(piece, geometryOf(piece))) {
      if (occupied.has(connectorKey(piece.id, connector.connectorId))) continue;
      parent.add(drawEnd(connector, false));
    }
  }

  private drawLevelHelper(layout: Layout): void {
    const marks = levelMarks(layout);
    // A piece with tracks on two levels counts for both.
    const heights = layout.pieces.flatMap(trackMiddles).map(({ z }) => z);
    if (!heights.some((z) => z > TABLE_HEIGHT_MM)) return;
    const levels = [...new Set(heights.map(Math.round))].sort((a, b) => a - b);
    this.trackRoot.add(
      heightLabelAt(
        layout.table.widthMm / 2 - 70,
        -layout.table.depthMm / 2 + 24,
        levels.map((level) => `${level}`).join(' / ') + ' mm',
      ),
    );
    for (const mark of marks) {
      if (mark.supported) continue;
      const piece = layout.pieces.find((item) => item.id === mark.pieceId);
      if (!piece) continue;
      this.trackRoot.add(clashMarker(piece.x, piece.y, mark.heightMm));
    }
  }

  private drawSupports(layout: Layout): void {
    for (const piece of layout.pieces) {
      const z = pieceHeightMm(piece) + 0.4;
      for (const riser of supportingRisers(layout, piece)) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          'position',
          new THREE.Float32BufferAttribute([piece.x, piece.y, z, riser.x, riser.y, z], 3),
        );
        this.trackRoot.add(
          new THREE.Line(geometry, new THREE.LineBasicMaterial({ color: 0x6b5344 })),
        );
      }
    }
  }

  private drawJoinedJoints(layout: Layout): void {
    for (const connection of layout.connections) {
      const aPiece = layout.pieces.find((piece) => piece.id === connection.aPieceId);
      const bPiece = layout.pieces.find((piece) => piece.id === connection.bPieceId);
      if (!aPiece || !bPiece) continue;
      const a = worldConnectors(aPiece, geometryOf(aPiece)).find(
        (connector) => connector.connectorId === connection.aConnectorId,
      );
      const b = worldConnectors(bPiece, geometryOf(bPiece)).find(
        (connector) => connector.connectorId === connection.bConnectorId,
      );
      if (!a || !b) continue;
      this.trackRoot.add(drawJoinedJoint(a, b));
    }
  }

  private drawTrain(
    layout: Layout,
    train: NonNullable<Parameters<typeof consistPoses>[1]>,
    history?: PathHistory,
    bodyColor = 0x3d6ea8,
  ): void {
    for (const [index, pose] of consistPoses(layout, train, history).entries()) {
      const tipped = this.sawmills?.cargoState(train.id, index)?.angle ?? 0;
      const group = new THREE.Group();
      group.name = `train:${train.id}`;
      group.position.set(pose.x, pose.y, pose.z + TRAIN_LIFT);
      group.rotation.z = pose.heading;
      const length = pose.kind === 'engine' ? 78 : 62;
      const width = 32;
      const shape = new THREE.Shape();
      shape.moveTo(-length / 2, -width / 2);
      shape.lineTo(length / 2 - 8, -width / 2);
      shape.lineTo(length / 2, 0);
      shape.lineTo(length / 2 - 8, width / 2);
      shape.lineTo(-length / 2, width / 2);
      shape.closePath();
      const geometry = new THREE.ShapeGeometry(shape);
      const color = pose.kind === 'engine' ? bodyColor : 0xc45c4a;
      const body = new THREE.Mesh(geometry, trainMaterial(color));
      body.position.z = 1.2;
      body.scale.y = (pose.squash ?? 1) * Math.cos(tipped);
      group.add(body);
      if ((pose.roll ?? 0) > 0.2) {
        const side = new THREE.Mesh(
          new THREE.PlaneGeometry(length * 0.92, 10 + (pose.roll ?? 0) * 8),
          trainMaterial(0x2b241c),
        );
        side.position.set(0, 10, 1.15);
        group.add(side);
      }
      if (pose.kind === 'engine') {
        const nose = new THREE.Mesh(
          new THREE.CircleGeometry(7, 12),
          trainMaterial(0x9aa0a6),
        );
        nose.position.set(34, 0, 1.3);
        group.add(nose);
      }
      for (const part of group.children) part.renderOrder = TRAIN_ORDER;
      const faded = new THREE.Mesh(
        geometry.clone(),
        new THREE.MeshBasicMaterial({ color, ...whereCovered(0.55) }),
      );
      const outline = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(shape.getPoints()),
        new THREE.LineBasicMaterial({ color: COVERED, ...whereCovered(0.9) }),
      );
      for (const part of [faded, outline]) {
        part.name = 'covered';
        part.position.z = body.position.z;
        part.scale.copy(body.scale);
        part.renderOrder = COVERED_ORDER;
        group.add(part);
      }
      this.trainRoot.add(group);
    }
  }

  private clear(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0]!;
      group.remove(child);
      child.traverse((node) => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
          node.geometry.dispose();
          const material = node.material;
          if (Array.isArray(material)) material.forEach((item) => item.dispose());
          else material.dispose();
        }
        if (node instanceof THREE.Sprite) {
          node.material.map?.dispose();
          node.material.dispose();
        }
      });
    }
  }
}

/** Material settings that draw only where something higher hides the part. */
function whereCovered(opacity: number) {
  return {
    transparent: true,
    opacity,
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
  } as const;
}

/** Solid, but sorted with the see-through parts so that it follows the faded copies. */
function trainMaterial(color: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: true });
}

/** Faint outline of a piece, seen where higher track or an object is over it. */
function coveredTrack(piece: PlacedPiece): THREE.LineSegments {
  const positions = geometryOf(piece).routes.flatMap((route) => {
    const points = sampleElevatedRoute(piece, route.segments, RIBBON_STEP_MM, route);
    return [-TRACK_WIDTH_MM / 2, TRACK_WIDTH_MM / 2].flatMap((offset) =>
      offsetLine(points, offset, MARK_LIFT + 2),
    );
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  const lines = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: COVERED, ...whereCovered(0.6) }),
  );
  lines.name = 'covered';
  lines.renderOrder = COVERED_ORDER;
  return lines;
}

function drawEnd(
  connector: ReturnType<typeof worldConnectors>[0],
  joined: boolean,
): THREE.Group {
  const group = new THREE.Group();
  group.position.z = connector.z + MARK_LIFT;
  const hx = Math.cos(connector.heading);
  const hy = Math.sin(connector.heading);
  if (connector.gender === 'male') {
    const neckLen = joined ? PEG_LENGTH_MM * 0.7 : 20;
    const neck = outlinedRect(neckLen, PEG_NECK_MM + 3.5, PEG);
    neck.position.set(
      connector.position.x + hx * (neckLen * 0.5),
      connector.position.y + hy * (neckLen * 0.5),
      0.62,
    );
    neck.rotation.z = connector.heading;
    const peg = outlinedCircle(PEG_DIAMETER_MM / 2 + 1.4, PEG);
    const pegOut = joined ? neckLen : 20;
    peg.position.set(
      connector.position.x + hx * pegOut,
      connector.position.y + hy * pegOut,
      0.8,
    );
    group.add(neck, peg);
  } else {
    const hole = new THREE.Mesh(
      new THREE.CircleGeometry(SOCKET_DIAMETER_MM / 2 + 0.2, 22),
      new THREE.MeshBasicMaterial({ color: 0x2a1c12 }),
    );
    const rim = new THREE.Mesh(
      new THREE.RingGeometry(
        SOCKET_DIAMETER_MM / 2 + 0.4,
        SOCKET_DIAMETER_MM / 2 + 5.4,
        22,
      ),
      new THREE.MeshBasicMaterial({ color: SOCKET, side: THREE.DoubleSide }),
    );
    const inset = joined ? 0 : 6;
    hole.position.set(
      connector.position.x - hx * inset,
      connector.position.y - hy * inset,
      0.58,
    );
    rim.position.copy(hole.position);
    rim.position.z = 0.74;
    group.add(hole, rim);
  }
  return group;
}

function drawJoinedJoint(
  a: ReturnType<typeof worldConnectors>[0],
  b: ReturnType<typeof worldConnectors>[0],
): THREE.Group {
  const male = a.gender === 'male' ? a : b;
  const female = a.gender === 'female' ? a : b;
  const group = new THREE.Group();
  group.position.z = Math.max(a.z, b.z) + MARK_LIFT;
  const hx = Math.cos(male.heading);
  const hy = Math.sin(male.heading);
  const jointX = (male.position.x + female.position.x) / 2;
  const jointY = (male.position.y + female.position.y) / 2;
  const neck = outlinedRect(22, PEG_NECK_MM + 3.5, PEG);
  neck.position.set(jointX - hx * 14, jointY - hy * 14, 0.88);
  neck.rotation.z = male.heading;
  const socket = new THREE.Mesh(
    new THREE.RingGeometry(
      SOCKET_DIAMETER_MM / 2 + 1.2,
      SOCKET_DIAMETER_MM / 2 + 5.2,
      24,
    ),
    new THREE.MeshBasicMaterial({ color: SOCKET, side: THREE.DoubleSide }),
  );
  socket.position.set(jointX, jointY, 0.82);
  const hole = new THREE.Mesh(
    new THREE.CircleGeometry(SOCKET_DIAMETER_MM / 2 + 1, 24),
    new THREE.MeshBasicMaterial({ color: 0x2a1c12 }),
  );
  hole.position.set(jointX, jointY, 0.78);
  const peg = outlinedCircle(PEG_DIAMETER_MM / 2 + 0.6, PEG);
  peg.position.set(jointX, jointY, 0.92);
  group.add(hole, socket, neck, peg);
  return group;
}

function outlinedCircle(radius: number, color: number): THREE.Group {
  const group = new THREE.Group();
  group.add(
    new THREE.Mesh(
      new THREE.CircleGeometry(radius + 1.1, 18),
      new THREE.MeshBasicMaterial({ color: 0x3a2a1c }),
    ),
  );
  const fill = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 18),
    new THREE.MeshBasicMaterial({ color }),
  );
  fill.position.z = 0.02;
  group.add(fill);
  return group;
}

function outlinedRect(width: number, height: number, color: number): THREE.Group {
  const group = new THREE.Group();
  group.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(width + 1.6, height + 1.6),
      new THREE.MeshBasicMaterial({ color: 0x3a2a1c }),
    ),
  );
  const fill = new THREE.Mesh(
    new THREE.PlaneGeometry(width, height),
    new THREE.MeshBasicMaterial({ color }),
  );
  fill.position.z = 0.02;
  group.add(fill);
  return group;
}

function clashMarker(x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(8, 11, 16),
    new THREE.MeshBasicMaterial({ color: CLASH, side: THREE.DoubleSide }),
  );
  mesh.position.set(x, y, z + WARNING_LIFT);
  return mesh;
}

/** Ground under the building of a piece, just below the track that lies on it. */
function buildingGround(
  piece: PlacedPiece,
  selected: boolean,
  ghost: boolean,
): THREE.Group | null {
  const footprint = footprintOf(piece);
  if (!footprint) return null;
  const { widthMm, depthMm, color, annex } = footprint;
  const ground = { widthMm, depthMm, color, x: 0, y: 0 };
  const grounds = annex
    ? [
        ground,
        {
          widthMm: annex.toX - annex.fromX,
          depthMm: annex.toY - annex.fromY,
          color: annex.color,
          x: (annex.fromX + annex.toX) / 2,
          y: (annex.fromY + annex.toY) / 2,
        },
      ]
    : [ground];
  const edge = selected ? (ghost ? SNAP : SELECT) : COVERED;
  const group = new THREE.Group();
  group.name = 'footprint';
  // The table is at -0.3, and its grid and edge are just above it.
  for (const { widthMm: width, depthMm: depth, color: fill, x, y } of grounds) {
    for (const [grow, paint, lift] of [
      [selected ? 8 : 3, edge, 0],
      [0, fill, 0.05],
    ] as const) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(width + grow, depth + grow),
        new THREE.MeshBasicMaterial({
          color: paint,
          transparent: ghost,
          opacity: ghost ? 0.55 : 1,
        }),
      );
      mesh.position.set(x, y, lift);
      if (ghost) mesh.renderOrder = GHOST_ORDER;
      group.add(mesh);
    }
  }
  group.position.set(piece.x, piece.y, piece.z - 0.1);
  group.rotation.z = piece.rotation;
  return group;
}

/** Name of a piece's building, just past the edge of its ground. */
function buildingLabel(piece: PlacedPiece): THREE.Sprite {
  const { widthMm, depthMm } = footprintOf(piece)!;
  const reach =
    (Math.abs(Math.cos(piece.rotation)) * depthMm +
      Math.abs(Math.sin(piece.rotation)) * widthMm) /
    2;
  return heightLabelAt(
    piece.x,
    piece.y + reach + 8,
    tryGetPieceType(piece.typeId)?.shortName ?? geometryOf(piece).name,
    piece.z,
  );
}

function tunnelMark(piece: PlacedPiece, height: number): THREE.Group {
  const group = new THREE.Group();
  const body = outlinedRect(28, TRACK_WIDTH_MM + 10, 0x5c5348);
  body.position.set(piece.x, piece.y, height + 0.55);
  body.rotation.z = piece.rotation;
  group.add(body);
  return group;
}

/** Ground plan and short name of a building that is one piece with its track. */
function destinationMark(
  piece: PlacedPiece,
  plan: DestinationPlan,
  height: number,
  wood: number,
  selected: boolean,
): THREE.Group {
  const group = new THREE.Group();
  const add = (rect: PlanRect, color: number, lift: number, edge: number): void => {
    const { fromX, toX, fromY, toY } = rect;
    const middle = localPoint(piece, { x: (fromX + toX) / 2, y: (fromY + toY) / 2 });
    const body = new THREE.Mesh(
      new THREE.PlaneGeometry(toX - fromX, toY - fromY),
      new THREE.MeshBasicMaterial({ color }),
    );
    body.position.set(middle.x, middle.y, height + lift);
    body.rotation.z = piece.rotation;
    body.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(body.geometry),
        new THREE.LineBasicMaterial({ color: edge }),
      ),
    );
    group.add(body);
  };
  for (const base of plan.bases) add(base, wood, 0.05, selected ? SELECT : WOOD_DARK);
  for (const building of plan.buildings) add(building, building.color, 0.3, WOOD_DARK);
  const first = plan.buildings[0];
  const name = tryGetPieceType(piece.typeId)?.shortName;
  if (first && name) {
    const at = localPoint(piece, { x: 0, y: (first.fromY + first.toY) / 2 });
    group.add(heightLabelAt(at.x, at.y, name, height));
  }
  return group;
}

/** Colour by height along a ramp or hill, dark at table level and light at the top. */
function rampShade(piece: PlacedPiece): THREE.Mesh {
  const route = geometryOf(piece).routes[0]!;
  // The same samples as the track ribbon, so the shade follows just above its curve.
  const points = sampleElevatedRoute(piece, route.segments, RIBBON_STEP_MM, route);
  const heights = points.map((_, i) =>
    localHeightAt(piece, i / (points.length - 1), route),
  );
  const top = Math.max(...heights, 1);
  const low = new THREE.Color(0.45, 0.32, 0.18);
  const high = new THREE.Color(0.95, 0.82, 0.45);
  const nx = -Math.sin(piece.rotation) * 16;
  const ny = Math.cos(piece.rotation) * 16;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  points.forEach((point, i) => {
    const color = low.clone().lerp(high, heights[i]! / top);
    const z = point.z + 0.2;
    positions.push(point.x + nx, point.y + ny, z, point.x - nx, point.y - ny, z);
    colors.push(...color.toArray(), ...color.toArray());
    if (i === 0) return;
    const at = i * 2;
    indices.push(at - 2, at - 1, at, at - 1, at + 1, at);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 }),
  );
}

function heightLabel(
  piece: PlacedPiece,
  connectorId: string,
  text: string,
): THREE.Sprite {
  const connector = worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === connectorId,
  )!;
  return heightLabelAt(
    connector.position.x,
    connector.position.y + 18,
    text,
    connector.z,
  );
}

function heightLabelAt(x: number, y: number, text: string, z = 0): THREE.Sprite {
  const canvas = document.createElement('canvas');
  const size = drawLabel(canvas, text);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture }));
  sprite.position.set(x, y, z + MARK_LIFT + 2);
  sprite.scale.set(size.widthMm, size.heightMm, 1);
  return sprite;
}

function heightTick(piece: PlacedPiece, connectorId: string): THREE.Mesh {
  const connector = worldConnectors(piece, geometryOf(piece)).find(
    (item) => item.connectorId === connectorId,
  )!;
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(4 + connector.z / 16, 12),
    new THREE.MeshBasicMaterial({ color: connector.z > 1 ? 0x2f6fed : 0x3d5c4a }),
  );
  mesh.position.set(connector.position.x, connector.position.y, connector.z + MARK_LIFT);
  return mesh;
}

function ribbonMesh(
  points: TrackPoint[],
  width: number,
  color: number,
  opacity: number,
  selected = false,
): THREE.Mesh {
  const half = width / 2;
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * half;
    const ny = (dx / len) * half;
    const point = points[i]!;
    const z = point.z + 0.1;
    vertices.push(point.x + nx, point.y + ny, z, point.x - nx, point.y - ny, z);
    if (i < points.length - 1) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: opacity < 1,
    opacity,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  if (opacity < 1) mesh.renderOrder = GHOST_ORDER;
  mesh.add(
    new THREE.LineSegments(
      new THREE.EdgesGeometry(geometry),
      new THREE.LineBasicMaterial({ color: selected ? SELECT : WOOD_DARK }),
    ),
  );
  return mesh;
}

/** Line segments along a piece, `offset` to one side and `lift` above the track. */
function offsetLine(points: TrackPoint[], offset: number, lift: number): number[] {
  const positions: number[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * offset;
    const ny = (dx / len) * offset;
    positions.push(a.x + nx, a.y + ny, a.z + lift, b.x + nx, b.y + ny, b.z + lift);
  }
  return positions;
}

function grooveLines(points: TrackPoint[]): THREE.LineSegments {
  const positions = [-13, 13].flatMap((offset) => offsetLine(points, offset, 0.25));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: GROOVE }));
}

function makeMarker(x: number, y: number, z: number, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.CircleGeometry(6, 12),
    new THREE.MeshBasicMaterial({ color }),
  );
  mesh.position.set(x, y, z + 0.5);
  return mesh;
}
