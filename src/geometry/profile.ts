// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Side profile of a piece: its height along a route, millimetres. Real ascending track
 * is a smooth S, level at both ends, and a hill is a smooth bump. Trains, the 3D wood,
 * and the 2D shading all use this one curve.
 */
export interface SideProfile {
  /** Heights of the two ends. */
  startMm: number;
  endMm: number;
  /** Extra height in the middle of a hill. */
  peakMm?: number;
  /**
   * True for a hill and its end ramps, which are steep where they join. Their curves are
   * parabolas: a ramp is level at its low end only, and a hill at its top only.
   */
  steepJoint?: boolean;
}

/** S-curve from 0 to 1 that is level at both ends. */
function ease(t: number): number {
  return t * t * (3 - 2 * t);
}

function easeSlope(t: number): number {
  return 6 * t * (1 - t);
}

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

/** Share of the way up a ramp that is level at its low end only. */
function steepRise(t: number, climbs: boolean): number {
  return climbs ? t * t : 1 - (1 - t) * (1 - t);
}

/** Height at `t`, a share of the route's length from 0 to 1. */
export function profileHeight(profile: SideProfile, t: number): number {
  const at = clamp01(t);
  const { startMm, endMm, peakMm = 0 } = profile;
  if (profile.steepJoint) {
    const rise = (endMm - startMm) * steepRise(at, endMm >= startMm);
    return startMm + rise + peakMm * (1 - (2 * at - 1) ** 2);
  }
  const bump = peakMm === 0 ? 0 : peakMm * ease(1 - Math.abs(2 * at - 1));
  return startMm + (endMm - startMm) * ease(at) + bump;
}

/** Climb at `t` as an angle in radians, for a route of this length. */
export function profilePitch(profile: SideProfile, t: number, lengthMm: number): number {
  if (lengthMm <= 0) return 0;
  const at = clamp01(t);
  const { startMm, endMm, peakMm = 0 } = profile;
  if (profile.steepJoint) {
    const rise = (endMm - startMm) * 2 * (endMm >= startMm ? at : 1 - at);
    return Math.atan2(rise - 4 * peakMm * (2 * at - 1), lengthMm);
  }
  const bump = peakMm * 2 * (at < 0.5 ? 1 : -1) * easeSlope(1 - Math.abs(2 * at - 1));
  return Math.atan2((endMm - startMm) * easeSlope(at) + bump, lengthMm);
}
