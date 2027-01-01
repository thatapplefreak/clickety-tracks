import { addPieces, countOf } from './inventory';
import type {
  Inventory,
  LayoutSuggestion,
  SuggestConstraints,
  UnlockSuggestion,
} from './types';

const UNLOCK_RECIPES: { add: { typeId: string; quantity: number }[]; reason: string }[] =
  [
    {
      add: [{ typeId: 'curve_large', quantity: 8 }],
      reason: 'Eight large curves complete a closed starter loop.',
    },
    {
      add: [{ typeId: 'curve_small', quantity: 8 }],
      reason: 'Eight short curves complete a compact closed loop.',
    },
    {
      add: [
        { typeId: 'crossing', quantity: 1 },
        { typeId: 'curve_large', quantity: 12 },
        { typeId: 'straight_medium', quantity: 4 },
      ],
      reason: 'A crossing plus curves and straights unlocks a figure-eight.',
    },
    {
      add: [
        { typeId: 'ramp_ascending', quantity: 2 },
        { typeId: 'adapter_female_female', quantity: 1 },
        { typeId: 'adapter_male_male', quantity: 1 },
        { typeId: 'curve_large', quantity: 8 },
        { typeId: 'straight_long', quantity: 2 },
        { typeId: 'straight_short', quantity: 1 },
      ],
      reason: 'A ramp pair and two adapters unlock a hill loop.',
    },
    {
      add: [
        { typeId: 'switch_left', quantity: 1 },
        { typeId: 'buffer_stop', quantity: 1 },
        { typeId: 'curve_large', quantity: 8 },
        { typeId: 'straight_medium', quantity: 3 },
        { typeId: 'straight_short', quantity: 1 },
      ],
      reason: 'A switch, medium straights, and a buffer unlock a station siding.',
    },
    {
      add: [
        { typeId: 'switch_y', quantity: 1 },
        { typeId: 'switch_left', quantity: 1 },
        { typeId: 'buffer_stop', quantity: 2 },
        { typeId: 'curve_large', quantity: 8 },
        { typeId: 'straight_medium', quantity: 3 },
      ],
      reason: 'A Y switch and two buffers unlock a two-stall yard.',
    },
    {
      add: [{ typeId: 'straight_long', quantity: 4 }],
      reason: 'Four long straights stretch a loop into a longer oval.',
    },
    {
      add: [{ typeId: 'curve_large_right', quantity: 8 }],
      reason: 'Eight right-hand large curves complete a closed loop.',
    },
    {
      add: [
        { typeId: 'bridge_arch', quantity: 1 },
        { typeId: 'straight_long', quantity: 1 },
        { typeId: 'curve_large', quantity: 8 },
      ],
      reason: 'A bridge deck and a matching straight unlock a bridge oval.',
    },
    {
      add: [
        { typeId: 'engine_shed_track', quantity: 1 },
        { typeId: 'switch_left', quantity: 1 },
        { typeId: 'curve_large', quantity: 8 },
        { typeId: 'straight_medium', quantity: 3 },
        { typeId: 'straight_short', quantity: 1 },
      ],
      reason: 'An engine-shed track unlocks a shed siding.',
    },
  ];

export function missingAdds(
  owned: Inventory,
  recipe: { typeId: string; quantity: number }[],
): { typeId: string; quantity: number }[] {
  const missing: { typeId: string; quantity: number }[] = [];
  for (const item of recipe) {
    const need = item.quantity - countOf(owned, item.typeId);
    if (need > 0) missing.push({ typeId: item.typeId, quantity: need });
  }
  return missing;
}

export function applyAdds(
  owned: Inventory,
  add: { typeId: string; quantity: number }[],
): Inventory {
  let next = { ...owned };
  for (const item of add) {
    next = addPieces(next, item.typeId, item.quantity);
  }
  return next;
}

export function rankUnlocks(
  owned: Inventory,
  currentBest: LayoutSuggestion | undefined,
  constraints: SuggestConstraints,
  suggest: (inventory: Inventory, constraints: SuggestConstraints) => LayoutSuggestion[],
): UnlockSuggestion[] {
  const baseline = currentBest?.score ?? 0;
  const unlocks: UnlockSuggestion[] = [];

  for (const recipe of UNLOCK_RECIPES) {
    const add = missingAdds(owned, recipe.add);
    if (add.length === 0) continue;
    const addedCount = add.reduce((sum, item) => sum + item.quantity, 0);
    if (addedCount > 16) continue;
    const preview = suggest(applyAdds(owned, add), {
      ...constraints,
      maxResults: 3,
    })[0];
    if (!preview) continue;
    const scoreGain = preview.score - baseline;
    if (scoreGain < 6 && currentBest) continue;
    unlocks.push({
      add,
      reason: recipe.reason,
      scoreGain,
      preview,
    });
  }

  unlocks.sort((a, b) => {
    const aCost = a.add.reduce((sum, item) => sum + item.quantity, 0);
    const bCost = b.add.reduce((sum, item) => sum + item.quantity, 0);
    const aValue = a.scoreGain / Math.max(1, aCost);
    const bValue = b.scoreGain / Math.max(1, bCost);
    return bValue - aValue || b.scoreGain - a.scoreGain;
  });

  return unlocks.slice(0, 4);
}
