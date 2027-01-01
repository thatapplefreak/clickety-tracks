// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { TrainDef } from '../layout/types';

/** Engine colours, in the order they are given out. */
export const TRAIN_COLORS = [0x3d6ea8, 0x3d8a5a, 0xb08a3c, 0x6b5b4b, 0xa15c38, 0x3d6b62];

/** Trains named after a colour get that one, also after a reload. */
const NAMED = ['Blue', 'Green', 'Amber', 'Slate', 'Clay', 'Pine'];

/**
 * Gives each train a colour that stays with it. Colours must not follow the position in
 * the list: with the first train removed, the next one would take its colour, and the
 * removed train would seem to be still on the table.
 */
export class TrainColors {
  private readonly slots = new Map<string, number>();

  /** The colour of each of these trains, which are all those on the table. */
  assign(ids: string[], defs: Pick<TrainDef, 'id' | 'name'>[]): number[] {
    const fresh = ids.filter((id) => !this.slots.has(id));
    for (const id of fresh) {
      const name = defs.find((def) => def.id === id)?.name ?? '';
      const named = NAMED.findIndex((color) => name === `${color} train`);
      if (named >= 0) this.slots.set(id, named);
    }
    for (const id of fresh) {
      if (this.slots.has(id)) continue;
      const taken = new Set(ids.map((other) => this.slots.get(other)));
      const free = TRAIN_COLORS.findIndex((_color, slot) => !taken.has(slot));
      this.slots.set(id, free >= 0 ? free : ids.indexOf(id) % TRAIN_COLORS.length);
    }
    return ids.map((id) => TRAIN_COLORS[this.slots.get(id)!]!);
  }
}
