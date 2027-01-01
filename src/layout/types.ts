export type SwitchState = 'main' | 'diverge' | 'left' | 'right';

export interface PlacedPiece {
  id: string;
  typeId: string;
  /** Local origin in layout millimetres. */
  x: number;
  y: number;
  /** Rotation of the local +x axis, radians, CCW from layout +x. */
  rotation: number;
  /** Mirror across the local x axis. Turns a left curve into a right curve. */
  flipped: boolean;
  switchState?: SwitchState;
}

export interface Connection {
  aPieceId: string;
  aConnectorId: string;
  bPieceId: string;
  bConnectorId: string;
}

export interface TrainCar {
  kind: 'engine' | 'car';
  /** Body length in millimetres, used only for drawing. */
  lengthMm: number;
}

export interface TrainState {
  pieceId: string;
  routeId: string;
  /** Distance from the route start, millimetres. */
  distanceMm: number;
  /** +1 travels route from→to; −1 travels the reverse. */
  direction: 1 | -1;
  cars: TrainCar[];
}

export interface Layout {
  id: string;
  name: string;
  pieces: PlacedPiece[];
  connections: Connection[];
  train: TrainState | null;
}

export interface CollectionItem {
  typeId: string;
  quantity: number;
}

export interface Collection {
  items: CollectionItem[];
}

export interface WorkspaceDocument {
  format: 'train-table-builder';
  version: 1;
  catalogVersion: 1;
  collection: Collection;
  layout: Layout;
}
