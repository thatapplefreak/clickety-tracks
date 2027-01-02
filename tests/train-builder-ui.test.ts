// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import type { TrainDesign } from '../src/layout/types';
import {
  designSummary,
  hexColor,
  parseHexColor,
  TrainBuilder,
  trainSideView,
} from '../src/ui/train-builder';

let designs: TrainDesign[];
let placed: TrainDesign[];
let builder: TrainBuilder;

const byLabel = <T extends HTMLElement>(label: string): T =>
  builder.dialog.querySelector<T>(`[aria-label="${label}"]`)!;
const buttonNamed = (text: string): HTMLButtonElement =>
  [...builder.dialog.querySelectorAll('button')].find(
    (node) => node.textContent === text,
  )!;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  designs = [];
  placed = [];
  builder = new TrainBuilder({
    designs: () => designs,
    save: async (design) => {
      designs = [...designs.filter((item) => item.id !== design.id), design];
    },
    remove: async (id) => {
      designs = designs.filter((item) => item.id !== id);
    },
    place: async (design) => {
      placed.push(design);
    },
  });
  document.body.replaceChildren(builder.dialog);
  builder.open();
});

describe('train builder dialog', () => {
  it('builds, colours, reorders and saves a train', async () => {
    const name = byLabel<HTMLInputElement>('Train name');
    name.value = 'Night mail';
    name.dispatchEvent(new Event('input'));
    const engine = byLabel<HTMLSelectElement>('Engine');
    engine.value = 'diesel';
    engine.dispatchEvent(new Event('change'));
    const color = byLabel<HTMLInputElement>('Engine colour');
    color.value = '#112233';
    color.dispatchEvent(new Event('input'));

    const add = byLabel<HTMLSelectElement>('Car to add');
    add.value = 'brake_van';
    buttonNamed('Add car').click();
    byLabel<HTMLButtonElement>('Move car 3 forward').click();
    byLabel<HTMLButtonElement>('Remove car 1').click();
    const carColor = byLabel<HTMLInputElement>('Colour of car 1');
    carColor.value = '#445566';
    carColor.dispatchEvent(new Event('input'));

    expect(builder.current()).toMatchObject({
      name: 'Night mail',
      engine: { body: 'diesel', color: 0x112233 },
      cars: [
        { body: 'brake_van', color: 0x445566 },
        { body: 'coach', color: expect.any(Number) },
      ],
    });
    const preview = builder.dialog.querySelector('[data-builder-preview] svg')!;
    expect(preview.getAttribute('aria-label')).toBe(
      'Preview: Diesel, Brake van, Passenger coach',
    );

    buttonNamed('Save train').click();
    await settle();
    expect(designs.map((item) => item.name)).toEqual(['Night mail']);
    expect(builder.dialog.textContent).toContain('Diesel and 2 cars');
  });

  it('keeps the first car from moving forward and the last from moving back', () => {
    expect(byLabel<HTMLButtonElement>('Move car 1 forward').disabled).toBe(true);
    expect(byLabel<HTMLButtonElement>('Move car 2 back').disabled).toBe(true);
    expect(byLabel<HTMLButtonElement>('Move car 1 back').disabled).toBe(false);
  });

  it('says what is wrong instead of saving a train with no name', async () => {
    const name = byLabel<HTMLInputElement>('Train name');
    name.value = ' ';
    name.dispatchEvent(new Event('input'));
    buttonNamed('Save train').click();
    await settle();
    expect(designs).toEqual([]);
    expect(builder.dialog.querySelector('[role="status"]')!.textContent).toBe(
      'Give the train a name.',
    );
  });

  it('saves and places a train, then closes', async () => {
    buttonNamed('Save and place').click();
    await settle();
    expect(designs).toHaveLength(1);
    expect(placed.map((item) => item.id)).toEqual([designs[0]!.id]);
    expect(builder.dialog.open).toBe(false);
  });

  it('places, edits and deletes saved trains from the list', async () => {
    buttonNamed('Save train').click();
    await settle();
    const saved = designs[0]!;
    byLabel<HTMLButtonElement>(`Place ${saved.name} on the table`).click();
    await settle();
    expect(placed).toHaveLength(1);
    buttonNamed('New train').click();
    expect(builder.current().id).not.toBe(saved.id);
    expect(builder.current().name).toBe('My train 2');
    byLabel<HTMLButtonElement>(`Edit ${saved.name}`).click();
    expect(builder.current().id).toBe(saved.id);
    byLabel<HTMLButtonElement>(`Delete ${saved.name}`).click();
    await settle();
    expect(designs).toEqual([]);
  });
});

describe('builder helpers', () => {
  it('converts colours both ways', () => {
    expect(hexColor(0x0a0b0c)).toBe('#0a0b0c');
    expect(parseHexColor('#0A0B0C')).toBe(0x0a0b0c);
    expect(parseHexColor('red')).toBeNull();
  });

  it('summarises a design', () => {
    const design: TrainDesign = {
      id: 'd',
      name: 'x',
      engine: { body: 'tank', color: 0 },
      cars: [{ body: 'coal', color: 0 }],
    };
    expect(designSummary(design)).toBe('Tank engine and 1 car');
    expect(designSummary({ ...design, cars: [] })).toBe('Tank engine');
  });

  it('draws a tender in the side view behind a tender engine', () => {
    const svg = trainSideView({
      id: 'd',
      name: 'x',
      engine: { body: 'tender_engine', color: 0x3d6ea8 },
      cars: [],
    });
    const bodies = [...svg.querySelectorAll('g')].map((node) => node.dataset.body);
    expect(bodies).toEqual(['tender_engine', 'tender']);
  });
});
