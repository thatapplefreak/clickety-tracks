// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import {
  GROOVE_SPACING_MM,
  GROOVE_WIDTH_MM,
  TRACK_HEIGHT_MM,
  TRACK_WIDTH_MM,
} from '../catalog/dimensions';

/** Groove depth for 40 mm wooden track, millimetres. */
export const GROOVE_DEPTH_MM = 3;
/** Softened top edge, which catches the light. */
export const EDGE_BEVEL_MM = 1.2;

export interface ProfilePoint {
  /** Lateral offset from the centreline, millimetres. Positive is local right. */
  s: number;
  /** Height above the piece bottom, millimetres. */
  h: number;
  groove: boolean;
}

/**
 * Closed 40 mm wooden-track cross-section with two running grooves.
 * Groove centres sit at ± GROOVE_SPACING/2, 6 mm wide and 3 mm deep.
 */
export function trackProfile(): ProfilePoint[] {
  const halfW = TRACK_WIDTH_MM / 2;
  const halfG = GROOVE_WIDTH_MM / 2;
  const left = -GROOVE_SPACING_MM / 2;
  const right = GROOVE_SPACING_MM / 2;
  const top = TRACK_HEIGHT_MM;
  const floor = TRACK_HEIGHT_MM - GROOVE_DEPTH_MM;

  return [
    { s: -halfW, h: 0, groove: false },
    { s: halfW, h: 0, groove: false },
    { s: halfW, h: top - EDGE_BEVEL_MM, groove: false },
    { s: halfW - EDGE_BEVEL_MM, h: top, groove: false },
    { s: right + halfG, h: top, groove: false },
    { s: right + halfG, h: floor, groove: true },
    { s: right - halfG, h: floor, groove: true },
    { s: right - halfG, h: top, groove: false },
    { s: left + halfG, h: top, groove: false },
    { s: left + halfG, h: floor, groove: true },
    { s: left - halfG, h: floor, groove: true },
    { s: left - halfG, h: top, groove: false },
    { s: -halfW + EDGE_BEVEL_MM, h: top, groove: false },
    { s: -halfW, h: top - EDGE_BEVEL_MM, groove: false },
  ];
}

export function profilePointCount(): number {
  return trackProfile().length;
}
