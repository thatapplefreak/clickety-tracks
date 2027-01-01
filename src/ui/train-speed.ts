// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
export const MIN_TRAIN_SPEED = 20;
export const MAX_TRAIN_SPEED = 240;
export const DEFAULT_TRAIN_SPEED = 90;

export function clampTrainSpeed(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TRAIN_SPEED;
  return Math.min(MAX_TRAIN_SPEED, Math.max(MIN_TRAIN_SPEED, Math.round(value)));
}

export function snapRotation(radians: number, step = Math.PI / 4): number {
  return Math.round(radians / step) * step;
}
