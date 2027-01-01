// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/** Deterministic mulberry32 generator. Same seed always yields the same sequence. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSeed(seed: number | undefined): number {
  if (seed === undefined || !Number.isFinite(seed)) return 1;
  return Math.floor(seed) >>> 0 || 1;
}

export function shuffleInPlace<T>(items: T[], rng: () => number): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const current = items[i]!;
    items[i] = items[j]!;
    items[j] = current;
  }
  return items;
}

/** Deterministic UUID-shaped ids so a seed rebuilds the same workspace. */
export function createIdFactory(seed: number): (prefix: string) => string {
  let n = 0;
  return (prefix: string) => {
    n += 1;
    const mixed = Math.imul(seed ^ n, 0x85ebca6b) >>> 0;
    const a = (mixed >>> 0).toString(16).padStart(8, '0');
    const b = (Math.imul(mixed, 0xc2b2ae35) >>> 0).toString(16).padStart(8, '0');
    const c = (Math.imul(n + seed, 0x27d4eb2d) >>> 0).toString(16).padStart(8, '0');
    const d = (Math.imul(n * 17 + seed, 0x165667b1) >>> 0).toString(16).padStart(8, '0');
    return `${prefix}_${a}${b.slice(0, 4)}-${b.slice(4, 8)}-4${c.slice(0, 3)}-8${c.slice(3, 6)}-${d}${a.slice(0, 4)}`;
  };
}
