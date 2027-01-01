// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
export interface PinchSample {
  distance: number;
  angle: number;
  midX: number;
  midY: number;
}

export function pinchSample(
  a: { x: number; y: number },
  b: { x: number; y: number },
): PinchSample {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    distance: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx),
    midX: (a.x + b.x) / 2,
    midY: (a.y + b.y) / 2,
  };
}

/** Pointer travel, in CSS pixels, below which a press is a tap and not a drag. */
export const DRAG_THRESHOLD_PX = 4;

export function isDrag(
  start: { x: number; y: number },
  now: { x: number; y: number },
): boolean {
  return Math.hypot(now.x - start.x, now.y - start.y) >= DRAG_THRESHOLD_PX;
}

export function pinchZoomFactor(previous: number, next: number): number {
  if (previous <= 0 || next <= 0) return 1;
  return previous / next;
}

export function pinchRotateDelta(previous: number, next: number): number {
  let delta = next - previous;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}
