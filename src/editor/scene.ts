// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import * as THREE from 'three';
import { outlinedRect, rect } from './plan-shapes';
import { destinationPlan } from '../catalog/destinations';
import { geometryOf } from '../catalog/geometry';
import { solidBodyOutline } from '../catalog/tswitchBody';
import { TRACK_WIDTH_MM } from '../catalog/dimensions';
import { worldConnectors } from '../geometry/pose';
import { pieceLengthMm, sampleElevatedRoute } from '../geometry/elevatedRoute';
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
import { SwitchDirectionLayer } from '../ui/switch-overlay';
import { drawLiftSpan } from './lift-span';
import { drawSawmill } from './sawmill-plan';
import { drawSignal } from './signal-plan';
import { deckBetween, isRaised, liftSpan } from '../layout/lifting';
import { isSignal, isSignalStop } from '../layout/signal';
import { isSawmill } from '../layout/sawmill';
import type { SawmillRuns } from '../train/sawmill';
import { hexToColor } from '../vehicles/parts';
import { catalogKind, getCatalogVehicle } from '../vehicles/registry';
import {
  COVERED,
  COVERED_ORDER,
  RIBBON_STEP_MM,
  SELECT,
  SNAP,
  TRAIN_ORDER,
  buildingGround,
  buildingLabel,
  clashMarker,
  coveredTrack,
  destinationMark,
  drawEnd,
  drawJoinedJoint,
  grooveLines,
  heightLabel,
  heightLabelAt,
  heightTick,
  makeMarker,
  rampShade,
  ribbonMesh,
  solidBodyMesh,
  trainMaterial,
  tunnelMark,
  whereCovered,
} from './plan-marks';

const WOOD = 0xc9955a;

// Scene z is height above the table in millimetres, so the depth test draws what is
// higher on top. These lifts order things at one height. Each must clear the rise of a
// ramp over the part's own length, and stay under the next level of track.
/** Each table object is drawn a little over the one behind it, by this much in all. */
const OBJECT_SPREAD = 2;
/** Trains, above the track, its markers, and the objects beside it. */
const TRAIN_LIFT = 24;
/** The preview of a piece being placed, above everything. */
const GHOST_LIFT = 5000;
const CAMERA_Z = 10_000;

/** Table colours for each theme in style.css. */
const SURFACES = {
  warm: { floor: 0xd9ccb4, table: 0xeee4d2, grid: 0xddd0b8, edge: 0x8a7057 },
  dusk: { floor: 0x1f1813, table: 0x463a2f, grid: 0x54473a, edge: 0x8a735c },
};

function planTheme(): 'warm' | 'dusk' {
  return document.documentElement.dataset.theme === 'dusk' ? 'dusk' : 'warm';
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
  /** Which way each switch is set, drawn over the track when turned on. */
  private readonly switchDirections = new SwitchDirectionLayer();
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
  /** How far up a lifting bridge, or round from go to stop a signal, is, 0 to 1. */
  liftShare: (piece: PlacedPiece) => number = (piece) =>
    isRaised(piece) || isSignalStop(piece) ? 1 : 0;
  /** Draw the way each switch is set over the track. */
  showSwitchDirections = false;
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
      this.switchDirections.root,
      this.liftRoot,
      this.sawmillRoot,
      this.trainRoot,
      this.ghostRoot,
    );
    this.scene.add(new THREE.AmbientLight(0xffffff, 1));
    this.resize();
  }

  /** The route each switch shows while switch directions are on, by piece id. */
  shownSwitchRoutes(): Record<string, string | null> {
    return this.switchDirections.shownRoutes();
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
    this.switchDirections.sync(layout, planTheme(), this.showSwitchDirections);
    this.clear(this.ghostRoot);
    this.clear(this.trainRoot);
    if (ghost) this.drawPiece(this.ghostRoot, ghost, snapOk, true);
    for (const item of trains) {
      this.drawTrain(layout, item.train, item.history, item.color ?? 0x3d6ea8);
    }
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Spans and signal arms are apart from the rest of the track, so one can move without
   * drawing it all.
   */
  private syncLifts(layout: Layout, selectedIds: readonly string[]): void {
    const spans = layout.pieces.filter((piece) => liftSpan(piece) || isSignal(piece));
    const key = spans
      .map((piece) =>
        [
          piece.id,
          piece.x,
          piece.y,
          piece.z,
          piece.rotation,
          piece.flipped,
          selectedIds.includes(piece.id),
          this.liftShare(piece),
        ].join(':'),
      )
      .join('|');
    if (key === this.lastLiftKey) return;
    this.lastLiftKey = key;
    this.clear(this.liftRoot);
    for (const piece of spans) {
      const share = this.liftShare(piece);
      const span = isSignal(piece)
        ? drawSignal(piece, share)
        : drawLiftSpan(piece, share, selectedIds.includes(piece.id));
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
    const theme = planTheme();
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
    const top = rect(hw * 2, hd * 2, surface.table);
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
      const body = rect(preset.widthMm, preset.depthMm, preset.color);
      body.position.set(object.x, object.y, z + (index / all.length) * OBJECT_SPREAD);
      body.rotation.z = object.rotation;
      group.add(body);
      if (selectedIds.includes(object.id)) {
        const outline = rect(preset.widthMm + 8, preset.depthMm + 8, SELECT);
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
    const outline = span ? null : solidBodyOutline(type);
    const opacity = ghost ? 0.55 : 1;
    if (outline && ribbons[0]?.[0]) {
      // One block of wood, with the grooves of every route drawn on it.
      const z = ribbons[0][0].z;
      parent.add(solidBodyMesh(piece, outline, z, color, opacity, selected && !ghost));
    }
    for (const points of ribbons) {
      if (!outline) {
        parent.add(
          ribbonMesh(points, TRACK_WIDTH_MM, color, opacity, selected && !ghost),
        );
      }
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
      const car = train.cars[index];
      const found =
        car?.kind === pose.kind ? getCatalogVehicle(car.vehicleId) : undefined;
      const catalog = found && catalogKind(found.role) === pose.kind ? found : undefined;
      const look = catalog?.silhouette2d;
      const length =
        catalog?.lengthMm ?? car?.lengthMm ?? (pose.kind === 'engine' ? 78 : 62);
      const width = 32;
      const shape = new THREE.Shape();
      shape.moveTo(-length / 2, -width / 2);
      shape.lineTo(length / 2 - 8, -width / 2);
      shape.lineTo(length / 2, 0);
      shape.lineTo(length / 2 - 8, width / 2);
      shape.lineTo(-length / 2, width / 2);
      shape.closePath();
      const geometry = new THREE.ShapeGeometry(shape);
      const color =
        car?.color ??
        (catalog
          ? hexToColor(look?.bodyColor ?? catalog.defaultColor, bodyColor)
          : pose.kind === 'engine'
            ? bodyColor
            : 0xc45c4a);
      const body = new THREE.Mesh(geometry, trainMaterial(color));
      body.position.z = 1.2;
      body.scale.y = (pose.squash ?? 1) * Math.cos(tipped);
      group.add(body);
      // A catalog vehicle seen from above: its roof down the middle, lined each side.
      if (look?.roofColor) {
        const roof = new THREE.Mesh(
          new THREE.PlaneGeometry(length * 0.62, width * 0.56),
          trainMaterial(hexToColor(look.roofColor)),
        );
        roof.position.set(-length * 0.08, 0, 1.24);
        roof.scale.y = body.scale.y;
        group.add(roof);
      }
      if (look?.accentColor) {
        for (const side of [-1, 1]) {
          const line = new THREE.Mesh(
            new THREE.PlaneGeometry(length * 0.8, 2.4),
            trainMaterial(hexToColor(look.accentColor)),
          );
          line.position.set(-length * 0.04, side * (width / 2 - 3) * body.scale.y, 1.26);
          group.add(line);
        }
      }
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
        nose.position.set(length / 2 - 5, 0, 1.3);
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
