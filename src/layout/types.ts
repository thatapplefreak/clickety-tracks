import type { ConnectorDef, PathSeg, PieceCategory, RouteDef } from '../catalog/types';

export type SwitchState = 'main' | 'diverge' | 'left' | 'right';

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
}

/** Saved consist definition. Live distance/heading is runtime-only. */
export interface TrainDef {
  id: string;
  name: string;
  cars: TrainCar[];
}

export interface TrainState {
  id: string;
  pieceId: string;
  routeId: string;
  distanceMm: number;
  direction: 1 | -1;
  cars: TrainCar[];
}

export interface TableSize {
  widthMm: number;
  depthMm: number;
}

export interface SceneObject {
  id: string;
  kind: 'building' | 'scenery' | 'destination';
  name: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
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
  revision: number;
  collection: Collection;
  layouts: Layout[];
  activeLayoutId: string;
}

export interface PathSegAlias {
  segments: PathSeg[];
}
