import { describe, expect, it } from 'vitest';
import { validateLayout } from '../src/layout/validate';
import { DESTINATION_LAYOUTS, PLAY_TABLE } from '../src/presets/destinations';
import { READY_GROUPS, READY_LAYOUTS } from '../src/presets/ready';
import { OFFICIAL_LAYOUTS } from '../src/suggest';

describe('ready-made layouts', () => {
  it('lists both groups in full, with no layout twice', () => {
    expect(READY_LAYOUTS).toHaveLength(
      OFFICIAL_LAYOUTS.length + DESTINATION_LAYOUTS.length,
    );
    for (const key of ['id', 'name'] as const) {
      const values = READY_LAYOUTS.map((item) => item[key]);
      expect(new Set(values).size).toBe(values.length);
    }
    const groups = READY_GROUPS.map((group) => group.id);
    expect([...new Set(READY_LAYOUTS.map((item) => item.group))]).toEqual(groups);
  });

  it('names the brand of the two Classic Figure 8 sets, and keeps their ids', () => {
    const nameOf = (id: string) => READY_LAYOUTS.find((item) => item.id === id)?.name;
    expect(nameOf('official-twin-circles')).toBe('BRIO Classic Figure-8 Set layout');
    expect(nameOf('official-classic-figure-8')).toBe(
      'Thomas Classic Figure 8 Set layout',
    );
  });

  it.each(READY_LAYOUTS)('opens $id on the play table as a new layout', (item) => {
    const [layout, again] = [item.build(), item.build()];
    expect(layout.name).toBe(item.name);
    expect(layout.table).toEqual(PLAY_TABLE);
    expect(validateLayout(layout)).toEqual([]);
    expect(layout.trains.length).toBeGreaterThan(0);
    expect(again.id).not.toBe(layout.id);
  });
});
