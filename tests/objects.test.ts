import { describe, expect, it } from 'vitest';
import {
  createWorkspace,
  emptyLayout,
  parseWorkspace,
  serializeWorkspace,
} from '../src/layout/document';
import { OBJECT_PRESETS, placeObject, presetOf } from '../src/layout/objects';

describe('table object presets', () => {
  it.each(OBJECT_PRESETS)('finds the $id preset again after a save', (preset) => {
    const layout = placeObject(emptyLayout('Test'), preset.id, 30, -40);
    const saved = serializeWorkspace(createWorkspace(layout));
    const [object] = parseWorkspace(JSON.parse(saved)).layouts[0]!.objects;
    expect(object).toMatchObject({ kind: preset.kind, name: preset.name, x: 30, y: -40 });
    expect(presetOf(object!)).toBe(preset);
  });

  it('gives an object with an unknown name the usual preset for its kind', () => {
    expect(presetOf({ kind: 'building', name: 'Town hall' }).id).toBe('station');
    expect(presetOf({ kind: 'scenery', name: 'Bush' }).id).toBe('tree');
    expect(presetOf({ kind: 'destination', name: 'Halt' }).id).toBe('stop');
  });
});
