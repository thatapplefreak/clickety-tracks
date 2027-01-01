// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { Vec2 } from '../geometry/vec';

/** Peg (male) only mates with a hole (female). */
export type ConnectorGender = 'male' | 'female';

export type PieceCategory =
  | 'straight'
  | 'curve'
  | 'switch'
  | 'crossing'
  | 'ramp'
  | 'adapter'
  | 'buffer'
  | 'bridge'
  | 'riser'
  | 'turntable'
  | 'station'
  | 'tunnel';

/**
 * A connector in the piece's local millimetre frame.
 * `heading` is the outward direction: the way a train would leave the piece.
 */
export interface ConnectorDef {
  id: string;
  x: number;
  y: number;
  /** Local elevation of the mating face, millimetres. */
  z: number;
  heading: number;
  /** Track pitch at this end, radians. 0 is flat. */
  pitch: number;
  gender: ConnectorGender;
}

export interface LinePath {
  kind: 'line';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface ArcPath {
  kind: 'arc';
  cx: number;
  cy: number;
  radius: number;
  /** Start angle of the centreline, radians, atan2 convention. */
  startAngle: number;
  /** Signed sweep; positive is counter-clockwise. */
  sweep: number;
}

export type PathSeg = LinePath | ArcPath;

/** Stands for the end of a route that stops inside the piece, where there is no connector. */
export const DEAD_END = 'dead_end';

/**
 * One way a train can travel through a piece, from one connector to another.
 * Routes are stored in the travel direction `from` → `to`. The reverse is
 * derived when a train runs the other way.
 */
export interface RouteDef {
  id: string;
  from: string;
  to: string;
  segments: PathSeg[];
  /**
   * Switch pieces tag routes so the current switch state can pick one.
   * `through` is used by straights, curves, crossings, and ramps.
   */
  via: 'through' | 'main' | 'diverge' | 'left' | 'right';
}

/** Gap in the solid foot of a raised piece, along local X, that lower track fits through. */
export interface Underpass {
  fromMm: number;
  toMm: number;
}

/** Ground that a building on a piece covers, centred on the piece's origin. */
export interface PieceFootprint {
  widthMm: number;
  depthMm: number;
  /** Flat colour for views that draw only the footprint. */
  color: number;
  /** A part that stands beside that ground. It stays on its side when the piece is flipped. */
  annex?: { fromX: number; toX: number; fromY: number; toY: number; color: number };
}

export interface PieceType {
  id: string;
  name: string;
  /** Short palette label. */
  shortName: string;
  category: PieceCategory;
  /** Optional imperial nickname shown in the palette, not a brand name. */
  aka?: string;
  connectors: ConnectorDef[];
  routes: RouteDef[];
  /** True when the piece has a toggleable switch state. */
  switchable: boolean;
  defaultSwitch?: 'main' | 'diverge' | 'left' | 'right';
  /** Rise from the `a` end to the `b` end, millimetres. */
  riseMm?: number;
  /** Height of a hill's middle above the line between its ends, millimetres. */
  peakMm?: number;
  /** True for a hill and its end ramps, which are steep where they join each other. */
  steepJoint?: boolean;
  /** Kept so saved layouts still load, but no longer offered for new ones. */
  retired?: boolean;
  /**
   * Opening for track under a piece that is solid down to its foot, or null when it has
   * none a train fits through. Left out for pieces that are open underneath.
   */
  underpass?: Underpass | null;
  /** Set when a building reaches well past the piece's track. Not stored in layouts. */
  footprint?: PieceFootprint;
}

export interface BrandMapping {
  brand: string;
  sku: string;
  typeId: string;
  notes?: string;
}

/** Real-world product mapped onto generic 40 mm geometry. Text and wiki links only. */
export interface CatalogProduct {
  id: string;
  maker: string;
  name: string;
  itemNumber: string;
  typeId: string;
  /** Optional https page link. Never an image URL. */
  wikiUrl?: string;
  aliases?: string[];
  measured?: {
    lengthMm?: number;
    radiusMm?: number;
    overallMm?: number;
    notes?: string;
  };
  notes?: string;
}

/** One generic piece inside a boxed set or expansion pack. */
export interface CatalogSetPiece {
  typeId: string;
  quantity: number;
  productId?: string;
}

/**
 * A boxed set or expansion pack. Contents expand into generic piece counts.
 * Trains, figures, and scenery that are not track are listed in notes, not pieces.
 */
export interface CatalogSet {
  id: string;
  maker: string;
  name: string;
  itemNumber: string;
  wikiUrl?: string;
  aliases?: string[];
  pieces: CatalogSetPiece[];
  /** True when the source leaves counts, sizes or hands open. `notes` says which. */
  unconfirmed?: boolean;
  notes?: string;
}

export interface Catalog {
  version: 1;
  trackFamily: '40mm-wooden';
  pieceTypes: PieceType[];
  brandMappings: BrandMapping[];
  products: CatalogProduct[];
  sets: CatalogSet[];
}

export interface LocalConnector extends ConnectorDef {
  position: Vec2;
}
