// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type {
  ConnectorDef,
  PathSeg,
  PieceCategory,
  RouteDef,
  Underpass,
} from '../catalog/types';

export type SwitchState = 'main' | 'diverge' | 'left' | 'right';
export type SwitchMode = 'manual' | 'alternate';

/** Frozen geometry so a later catalog edit cannot silently reshape a save. */
export interface PieceGeometry {
  typeId: string;
  name: string;
  category: PieceCategory;
  connectors: ConnectorDef[];
  routes: RouteDef[];
  switchable: boolean;
  defaultSwitch?: SwitchState;
  riseMm?: number;
  peakMm?: number;
  steepJoint?: boolean;
  underpass?: Underpass | null;
}

export interface Pose3 {
  x: number;
  y: number;
  z: number;
  rotation: number;
  pitch: number;
  flipped: boolean;
}

export interface PlacedPiece {
  id: string;
  typeId: string;
  productId?: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  pitch: number;
  flipped: boolean;
  switchState?: SwitchState;
  switchMode?: SwitchMode;
  /** A lifting bridge that is up. Missing means down. */
  raised?: boolean;
  geometry: PieceGeometry;
}

export interface Connection {
  id: string;
  aPieceId: string;
  aConnectorId: string;
  bPieceId: string;
  bConnectorId: string;
  /** Residual joint stretch recorded when the ends did not meet exactly. */
  flexMm: number;
  flexRad: number;
}

export interface TrainCar {
  kind: 'engine' | 'car';
  lengthMm: number;
  /**
   * Body shape from the train builder, such as `diesel` or `coach`. Missing, or one this
   * version does not know, means the plain tank engine or log wagon.
   */
  body?: string;
  /** Paint colour as 0xRRGGBB. Missing means the colour the editor gives it. */
  color?: number;
  /**
   * Vehicle from the collection catalog, drawn in place of the body. Missing, or one
   * this version does not know, means the plain body.
   */
  vehicleId?: string;
}

/** A vehicle in a saved train design. */
export interface DesignVehicle {
  body: string;
  color: number;
  /** Collection catalog vehicle. `body` is its fallback, for a version without it. */
  vehicleId?: string;
}

/** A train built in the train builder, saved on the workspace for every layout. */
export interface TrainDesign {
  id: string;
  name: string;
  engine: DesignVehicle;
  cars: DesignVehicle[];
}

/**
 * How a train picks a branch at a facing switch: the switch's own setting, each
 * branch in turn, or a random branch.
 */
export type TrainRouting = 'set' | 'alternate' | 'random';

/** Saved consist definition. Live distance/heading is runtime-only. */
export interface TrainDef {
  id: string;
  name: string;
  cars: TrainCar[];
  speedMmS?: number;
  direction?: 1 | -1;
  /** Missing means `set`. */
  routing?: TrainRouting;
  /** An engine split off a train, which stands still until it is given a speed. */
  parked?: boolean;
  /** The train design it was placed from. */
  designId?: string;
}

/** A place on the track, and the way a train there is heading along the route. */
export interface TrackSpot {
  pieceId: string;
  routeId: string;
  distanceMm: number;
  direction: 1 | -1;
}

/** A piece a train has been cleared to enter, and the end it will leave by. */
export interface TrackClaim {
  pieceId: string;
  exitConnectorId: string;
}

export type TrainMotion = 'running' | 'stopped' | 'derailing' | 'crashing' | 'toppled';

/** View-agnostic pose used by 2D and later 3D wreck animation. */
export interface WreckPose {
  kind: TrainCar['kind'];
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Roll onto the side, radians. 0 is upright. */
  roll: number;
  yaw: number;
  sideOffsetMm: number;
  squash: number;
  /** Fell through a raised bridge, so it lies on the table and not on the deck. */
  fell?: boolean;
}

export interface TrainState {
  id: string;
  pieceId: string;
  routeId: string;
  distanceMm: number;
  direction: 1 | -1;
  cars: TrainCar[];
  speedMmS?: number;
  targetSpeedMmS?: number;
  motion?: TrainMotion;
  wreckT?: number;
  wreck?: WreckPose[];
  wreckOrigin?: WreckPose[];
  knockX?: number;
  knockY?: number;
  /** Saved speed this train was placed with, to notice when the saved one changes. */
  savedSpeedMmS?: number;
  /** Held still until it is given a speed or reversed. */
  parked?: boolean;
  /** The station the train is stopped at, or has served and not yet left. */
  station?: { dwellS: number };
  /** Safe running is holding the train for another one. */
  waiting?: boolean;
  /** What it waits for is a raised bridge. */
  waitingForBridge?: boolean;
  /** Track ahead kept for this train by safe running. */
  claims?: TrackClaim[];
  /** Branches chosen for facing switches ahead, by piece id. */
  plannedBranches?: Record<string, SwitchState>;
  /** Branch last taken at each facing switch, by piece id. */
  lastBranches?: Record<string, SwitchState>;
}

export interface TableSize {
  widthMm: number;
  depthMm: number;
}

/** The side of a piece of track that an object's magnets hold on to. */
export interface TrackAttachment {
  pieceId: string;
  /**
   * 1 is left of the piece's first route and -1 is right, before any flip. A flip
   * mirrors the piece, so what is attached goes to the other side with its edge.
   */
  side: 1 | -1;
  /** Distance along the piece's first route. Missing means its middle. */
  alongMm?: number;
}

export interface SceneObject {
  id: string;
  kind: 'building' | 'scenery' | 'destination';
  name: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  /** Track this object is attached to and moves with. Missing means it stands free. */
  attachedTo?: TrackAttachment;
}

export interface Layout {
  id: string;
  name: string;
  revision: number;
  table: TableSize;
  pieces: PlacedPiece[];
  connections: Connection[];
  objects: SceneObject[];
  trains: TrainDef[];
  /** Trains wait for track held by another train. Missing means off. */
  safeRunning?: boolean;
}

export interface CollectionProduct {
  id: string;
  name: string;
  typeId: string;
  quantity: number;
  brand?: string;
  sku?: string;
  variant?: string;
  measured?: {
    lengthMm?: number;
    radiusMm?: number;
    notes?: string;
  };
}

export interface Collection {
  revision: number;
  products: CollectionProduct[];
}

export interface WorkspaceDocument {
  format: 'train-table-builder';
  version: 2;
  catalogRevision: string;
  catalog?: {
    revision: string;
    pieces: Record<string, PieceGeometry>;
  };
  revision: number;
  collection: Collection;
  layouts: Layout[];
  activeLayoutId: string;
  /** Trains built in the train builder. Missing means none. */
  trainDesigns?: TrainDesign[];
}

export interface PathSegAlias {
  segments: PathSeg[];
}
