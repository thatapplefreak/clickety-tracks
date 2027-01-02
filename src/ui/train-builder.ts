// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { clear, el } from '../editor/dom';
import type { TrainDesign } from '../layout/types';
import {
  BODIES,
  CAR_BODIES,
  designCars,
  designProblems,
  ENGINE_BODIES,
  knownBody,
  MAX_DESIGN_CARS,
  moveCar,
  newDesign,
  type VehicleBody,
} from '../train/designs';
import { openModal } from './dialogs';
import { modalActions, modalHeader } from './shell-dom';

/** What the train builder needs from the editor. Each call may throw a plain message. */
export interface TrainBuilderHost {
  designs(): TrainDesign[];
  save(design: TrainDesign): Promise<void>;
  remove(designId: string): Promise<void>;
  place(design: TrainDesign): Promise<void>;
}

const GREY_FRONT = '#9aa0a6';
const DARK = '#33291f';
const GLASS = '#a9d3e4';
const WOOD = '#d9ad72';
const SVG_NS = 'http://www.w3.org/2000/svg';

export function hexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

export function parseHexColor(value: string): number | null {
  return /^#[0-9a-f]{6}$/i.test(value) ? Number.parseInt(value.slice(1), 16) : null;
}

/** "Tank engine and 2 cars". */
export function designSummary(design: TrainDesign): string {
  const engine = BODIES[knownBody(design.engine.body) ?? 'tank'].label;
  const count = design.cars.length;
  if (count === 0) return engine;
  return `${engine} and ${count} ${count === 1 ? 'car' : 'cars'}`;
}

/** The train builder dialog: pick an engine and cars, colour and name them, save. */
export class TrainBuilder {
  readonly dialog: HTMLDialogElement;
  private draft: TrainDesign = newDesign();
  private readonly nameInput: HTMLInputElement;
  private readonly engineSelect: HTMLSelectElement;
  private readonly engineColor: HTMLInputElement;
  private readonly carList: HTMLOListElement;
  private readonly addSelect: HTMLSelectElement;
  private readonly addButton: HTMLButtonElement;
  private readonly preview: HTMLElement;
  private readonly report: HTMLElement;
  private readonly saved: HTMLElement;

  constructor(private readonly host: TrainBuilderHost) {
    this.dialog = el('dialog', {
      class: 'modal wide train-builder',
      'data-train-builder': '',
    });
    this.dialog.setAttribute('aria-labelledby', 'train-builder-title');

    this.nameInput = el('input', {
      type: 'text',
      maxlength: '40',
      'data-autofocus': '',
      'aria-label': 'Train name',
    });
    this.nameInput.addEventListener('input', () => {
      this.draft = { ...this.draft, name: this.nameInput.value };
    });
    this.engineSelect = el('select', { 'aria-label': 'Engine' });
    for (const body of ENGINE_BODIES) {
      this.engineSelect.append(el('option', { value: body }, BODIES[body].label));
    }
    this.engineSelect.addEventListener('change', () => {
      const body = this.engineSelect.value as VehicleBody;
      this.draft = {
        ...this.draft,
        engine: { body, color: this.draft.engine.color },
      };
      this.draw();
    });
    this.engineColor = el('input', { type: 'color', 'aria-label': 'Engine colour' });
    this.engineColor.addEventListener('input', () => {
      const color = parseHexColor(this.engineColor.value);
      if (color === null) return;
      this.draft = { ...this.draft, engine: { ...this.draft.engine, color } };
      this.drawPreview();
    });

    this.carList = el('ol', { class: 'builder-cars', 'aria-label': 'Cars' });
    this.addSelect = el('select', { 'aria-label': 'Car to add' });
    for (const body of CAR_BODIES) {
      this.addSelect.append(el('option', { value: body }, BODIES[body].label));
    }
    this.addButton = el('button', { type: 'button' }, 'Add car');
    this.addButton.addEventListener('click', () => {
      const body = this.addSelect.value as VehicleBody;
      if (this.draft.cars.length >= MAX_DESIGN_CARS) return;
      this.draft = {
        ...this.draft,
        cars: [...this.draft.cars, { body, color: BODIES[body].color }],
      };
      this.draw();
    });

    this.preview = el('div', { class: 'builder-preview', 'data-builder-preview': '' });
    this.report = el('p', { class: 'builder-report', role: 'status' });
    this.saved = el('div', { class: 'builder-saved', 'data-builder-saved': '' });

    const save = el('button', { type: 'button' }, 'Save train');
    save.addEventListener('click', () => void this.saveDraft(false));
    const place = el('button', { type: 'button', class: 'primary' }, 'Save and place');
    place.addEventListener('click', () => void this.saveDraft(true));
    const fresh = el('button', { type: 'button' }, 'New train');
    fresh.addEventListener('click', () => {
      this.draft = newDesign(this.freeName());
      this.report.textContent = '';
      this.draw();
      this.nameInput.focus();
    });
    const done = el('button', { type: 'button' }, 'Done');
    done.addEventListener('click', () => this.dialog.close());

    const nameRow = el('label', { class: 'builder-field' });
    nameRow.append(el('span', {}, 'Name'), this.nameInput);
    const engineRow = el('div', { class: 'builder-row' });
    const engineLabel = el('label', { class: 'builder-field' });
    engineLabel.append(el('span', {}, 'Engine'), this.engineSelect);
    const engineColorLabel = el('label', { class: 'builder-field' });
    engineColorLabel.append(el('span', {}, 'Colour'), this.engineColor);
    engineRow.append(engineLabel, engineColorLabel);
    const addRow = el('div', { class: 'builder-row' });
    addRow.append(this.addSelect, this.addButton);

    const editor = el('section', { class: 'builder-editor', 'aria-label': 'Train' });
    editor.append(
      nameRow,
      engineRow,
      el('h3', {}, 'Cars'),
      this.carList,
      addRow,
      el('h3', {}, 'Preview'),
      this.preview,
      this.report,
    );
    const library = el('section', {
      class: 'builder-library',
      'aria-label': 'My trains',
    });
    library.append(el('h3', {}, 'My trains'), this.saved);
    const body = el('div', { class: 'builder-body' });
    body.append(editor, library);
    this.dialog.append(
      modalHeader('train-builder-title', 'Train builder'),
      el(
        'p',
        { class: 'muted' },
        'Pick an engine and cars, colour them, and put the train on the table. Fronts stay plain grey.',
      ),
      body,
      modalActions(fresh, save, place, done),
    );
  }

  open(opener?: HTMLElement | null): void {
    if (!this.host.designs().some((item) => item.id === this.draft.id)) {
      // Start a new train unless the last one opened is still being edited.
      this.draft = newDesign(this.freeName());
    }
    this.report.textContent = '';
    this.draw();
    openModal(this.dialog, opener);
  }

  /** The train being edited. */
  current(): TrainDesign {
    return structuredClone(this.draft);
  }

  private freeName(): string {
    const names = new Set(this.host.designs().map((item) => item.name));
    if (!names.has('My train')) return 'My train';
    let number = 2;
    while (names.has(`My train ${number}`)) number += 1;
    return `My train ${number}`;
  }

  private async saveDraft(place: boolean): Promise<void> {
    const draft = { ...this.draft, name: this.nameInput.value };
    const problems = designProblems(draft);
    if (problems.length > 0) {
      this.report.textContent = problems[0]!;
      return;
    }
    try {
      await this.host.save(draft);
      this.draft = draft;
      if (place) {
        await this.host.place(draft);
        this.report.textContent = `Saved ${draft.name.trim()} and put it on the table.`;
        this.dialog.close();
        return;
      }
      this.report.textContent = `Saved ${draft.name.trim()}.`;
    } catch (error) {
      this.report.textContent =
        error instanceof Error ? error.message : 'Could not save the train.';
    }
    this.draw();
  }

  private draw(): void {
    const focused = document.activeElement;
    const focusLabel =
      focused instanceof HTMLElement && this.dialog.contains(focused)
        ? focused.getAttribute('aria-label')
        : null;
    this.nameInput.value = this.draft.name;
    this.engineSelect.value = knownBody(this.draft.engine.body) ?? 'tank';
    this.engineColor.value = hexColor(this.draft.engine.color);
    this.drawCars();
    this.drawPreview();
    this.drawSaved();
    const full = this.draft.cars.length >= MAX_DESIGN_CARS;
    this.addButton.disabled = full;
    this.addButton.title = full ? `At most ${MAX_DESIGN_CARS} cars` : '';
    if (focusLabel && !this.dialog.contains(document.activeElement)) {
      const match = [...this.dialog.querySelectorAll<HTMLElement>('[aria-label]')].find(
        (node) => node.getAttribute('aria-label') === focusLabel,
      );
      (match && !(match as HTMLButtonElement).disabled ? match : this.addButton).focus();
    }
  }

  private drawCars(): void {
    clear(this.carList);
    const count = this.draft.cars.length;
    if (count === 0) {
      this.carList.append(el('li', { class: 'muted' }, 'No cars yet.'));
      return;
    }
    this.draft.cars.forEach((car, index) => {
      const number = index + 1;
      const label = BODIES[knownBody(car.body) ?? 'log'].label;
      const row = el('li', { class: 'builder-car', 'data-builder-car': car.body });
      const color = el('input', {
        type: 'color',
        value: hexColor(car.color),
        'aria-label': `Colour of car ${number}`,
      });
      color.addEventListener('input', () => {
        const value = parseHexColor(color.value);
        if (value === null) return;
        this.draft = {
          ...this.draft,
          cars: this.draft.cars.map((item, at) =>
            at === index ? { ...item, color: value } : item,
          ),
        };
        this.drawPreview();
      });
      const up = this.carButton('↑', `Move car ${number} forward`, index === 0, () =>
        moveCar(this.draft, index, index - 1),
      );
      const down = this.carButton(
        '↓',
        `Move car ${number} back`,
        index === count - 1,
        () => moveCar(this.draft, index, index + 1),
      );
      const remove = this.carButton('Remove', `Remove car ${number}`, false, () => ({
        ...this.draft,
        cars: this.draft.cars.filter((_item, at) => at !== index),
      }));
      remove.classList.add('danger');
      row.append(
        el('span', { class: 'builder-car-name' }, label),
        color,
        up,
        down,
        remove,
      );
      this.carList.append(row);
    });
  }

  private carButton(
    text: string,
    label: string,
    disabled: boolean,
    change: () => TrainDesign,
  ): HTMLButtonElement {
    const node = el(
      'button',
      { type: 'button', 'aria-label': label, title: label },
      text,
    );
    node.disabled = disabled;
    node.addEventListener('click', () => {
      this.draft = change();
      this.draw();
    });
    return node;
  }

  private drawPreview(): void {
    this.preview.replaceChildren(trainSideView(this.draft));
  }

  private drawSaved(): void {
    clear(this.saved);
    const designs = this.host.designs();
    if (designs.length === 0) {
      this.saved.append(el('p', { class: 'muted' }, 'No saved trains yet.'));
      return;
    }
    const list = el('ul', { class: 'builder-saved-list' });
    for (const design of designs) {
      const item = el('li', { class: 'builder-saved-item' });
      const text = el('div', {});
      text.append(
        el('strong', {}, design.name),
        el('span', { class: 'muted' }, designSummary(design)),
      );
      const edit = el(
        'button',
        { type: 'button', 'aria-label': `Edit ${design.name}` },
        'Edit',
      );
      edit.addEventListener('click', () => {
        this.draft = structuredClone(design);
        this.report.textContent = '';
        this.draw();
        this.nameInput.focus();
      });
      const place = el(
        'button',
        { type: 'button', 'aria-label': `Place ${design.name} on the table` },
        'Place',
      );
      place.addEventListener('click', () => {
        void this.host
          .place(design)
          .then(() => {
            this.report.textContent = `Put ${design.name} on the table.`;
          })
          .catch((error: unknown) => {
            this.report.textContent =
              error instanceof Error ? error.message : 'Could not place the train.';
          });
      });
      const remove = el(
        'button',
        { type: 'button', class: 'danger', 'aria-label': `Delete ${design.name}` },
        'Delete',
      );
      remove.addEventListener('click', () => {
        void this.host.remove(design.id).then(() => {
          this.report.textContent = `Deleted ${design.name}. Trains already on a table stay.`;
          this.draw();
        });
      });
      const actions = el('div', { class: 'builder-saved-actions' });
      actions.append(edit, place, remove);
      item.append(text, actions);
      list.append(item);
    }
    this.saved.append(list);
  }
}

type Shape =
  | { rect: [x: number, y: number, w: number, h: number]; fill: string; r?: number }
  | { circle: [x: number, y: number, r: number]; fill: string };

/**
 * Side view of one vehicle, facing left, in millimetres from its front and from the
 * rail. Shapes only, in the vehicle's colour; the front is plain grey, with no face.
 */
function sideShapes(body: VehicleBody, color: string, length: number): Shape[] {
  const wheels = (xs: number[]): Shape[] =>
    xs.map((x) => ({ circle: [x, -6, 6], fill: DARK }));
  const frame: Shape = { rect: [3, -14, length - 6, 5], fill: DARK };
  const magnets: Shape[] = [
    { rect: [0, -12, 3, 4], fill: '#c3c7cb' },
    { rect: [length - 3, -12, 3, 4], fill: '#c3c7cb' },
  ];
  const gear = [frame, ...magnets];
  const paint = (x: number, y: number, w: number, h: number, r = 2): Shape => ({
    rect: [x, y, w, h],
    fill: color,
    r,
  });
  switch (body) {
    case 'tank':
    case 'tender_engine': {
      const cab = body === 'tank' ? 24 : 20;
      return [
        ...gear,
        paint(4, -17, length - 8, 4, 1),
        paint(6, -32, length - cab - 10, 17, 8),
        { rect: [3, -31, 3, 15], fill: GREY_FRONT, r: 1 },
        { rect: [14, -42, 8, 11], fill: DARK, r: 1 },
        paint(length - cab - 6, -40, cab, 26),
        { rect: [length - cab - 2, -36, cab - 8, 8], fill: GLASS, r: 1 },
        { rect: [length - cab - 8, -42, cab + 4, 3], fill: DARK, r: 1 },
        ...wheels([17, 39, 61]),
      ];
    }
    case 'diesel':
      return [
        ...gear,
        paint(5, -29, length - 32, 16),
        { rect: [3, -27, 2.4, 12], fill: GREY_FRONT, r: 0.5 },
        paint(length - 28, -38, 24, 25),
        { rect: [length - 24, -34, 16, 8], fill: GLASS, r: 1 },
        { rect: [length - 29, -41, 26, 3], fill: DARK, r: 1 },
        ...wheels([12, 24, length - 24, length - 12]),
      ];
    case 'tender':
      return [
        ...gear,
        paint(2, -24, length - 4, 14),
        { rect: [5, -27, length - 10, 4], fill: DARK, r: 2 },
        ...wheels([11, length - 11]),
      ];
    case 'coal':
      return [
        ...gear,
        paint(3, -22, length - 6, 13),
        { rect: [6, -25, length - 12, 4], fill: DARK, r: 2 },
        ...wheels([14, length - 14]),
      ];
    case 'coach':
      return [
        ...gear,
        paint(2, -32, length - 4, 21),
        { rect: [8, -28, length - 16, 6], fill: GLASS, r: 1 },
        { rect: [1, -35, length - 2, 3], fill: DARK, r: 1.5 },
        ...wheels([14, length - 14]),
      ];
    case 'tanker':
      return [
        ...gear,
        paint(6, -35, length - 12, 22, 10),
        paint(length / 2 - 4, -39, 8, 4, 1),
        ...wheels([14, length - 14]),
      ];
    case 'brake_van':
      return [
        ...gear,
        paint(2, -17, length - 4, 4, 1),
        paint(length / 2 - 13, -32, 36, 18),
        { rect: [length / 2 - 8, -28, 8, 6], fill: GLASS, r: 1 },
        { rect: [length / 2 - 15, -35, 40, 3], fill: DARK, r: 1 },
        ...wheels([13, length - 13]),
      ];
    case 'log':
    default:
      return [
        ...gear,
        paint(3, -22, length - 6, 13),
        ...[-27, -31].map((y): Shape => ({
          rect: [5, y, length - 10, 5],
          fill: WOOD,
          r: 2.5,
        })),
        ...wheels([14, length - 14]),
      ];
  }
}

/** The whole train side on, engine first on the left. */
export function trainSideView(design: TrainDesign): SVGSVGElement {
  const cars = designCars(design);
  const gap = 6;
  const height = 48;
  const total =
    cars.reduce((sum, car) => sum + car.lengthMm, 0) + gap * (cars.length - 1);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `-4 ${-height} ${total + 8} ${height + 4}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute(
    'aria-label',
    `Preview: ${cars.map((car) => BODIES[knownBody(car.body) ?? 'log'].label).join(', ')}`,
  );
  const rail = document.createElementNS(SVG_NS, 'rect');
  rail.setAttribute('x', '-4');
  rail.setAttribute('y', '0');
  rail.setAttribute('width', String(total + 8));
  rail.setAttribute('height', '3');
  rail.setAttribute('fill', WOOD);
  svg.append(rail);
  let x = 0;
  for (const car of cars) {
    const body = knownBody(car.body) ?? (car.kind === 'engine' ? 'tank' : 'log');
    const group = document.createElementNS(SVG_NS, 'g');
    group.setAttribute('transform', `translate(${x} 0)`);
    group.dataset.body = body;
    for (const shape of sideShapes(
      body,
      hexColor(car.color ?? BODIES[body].color),
      car.lengthMm,
    )) {
      if ('rect' in shape) {
        const node = document.createElementNS(SVG_NS, 'rect');
        const [rx, ry, w, h] = shape.rect;
        node.setAttribute('x', String(rx));
        node.setAttribute('y', String(ry));
        node.setAttribute('width', String(w));
        node.setAttribute('height', String(h));
        node.setAttribute('rx', String(shape.r ?? 0));
        node.setAttribute('fill', shape.fill);
        group.append(node);
      } else {
        const node = document.createElementNS(SVG_NS, 'circle');
        const [cx, cy, r] = shape.circle;
        node.setAttribute('cx', String(cx));
        node.setAttribute('cy', String(cy));
        node.setAttribute('r', String(r));
        node.setAttribute('fill', shape.fill);
        group.append(node);
      }
    }
    svg.append(group);
    x += car.lengthMm + gap;
  }
  return svg;
}
