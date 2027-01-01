// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { Layout, TrainDef, TrainRouting, TrainState } from '../layout/types';
import { el } from '../editor/dom';
import { hasEngine } from '../train/follower';
import { speedName } from '../train/roster';

const SPEED_LABELS = { slow: 'Slow', normal: 'Normal', fast: 'Fast' } as const;
const ROUTING_LABELS: Record<TrainRouting, string> = {
  set: 'As switches are set',
  alternate: 'Take turns',
  random: 'Random',
};

function select(
  attrs: Record<string, string>,
  options: Record<string, string>,
  value: string,
): HTMLSelectElement {
  const node = el('select', attrs);
  for (const [key, label] of Object.entries(options)) {
    node.append(el('option', { value: key }, label));
  }
  node.value = value;
  return node;
}

function row(text: string, control: HTMLElement): HTMLLabelElement {
  const label = el('label', { class: 'stack' });
  label.append(el('span', {}, text), control);
  return label;
}

/** The layout's safe running switch. */
export function safeRunningToggle(layout: Layout): HTMLElement {
  const box = el('input', { type: 'checkbox', 'data-safe-running': '' });
  box.checked = layout.safeRunning ?? false;
  const label = el('label', {
    class: 'check',
    title: 'Trains wait for track another train is using, instead of crashing',
  });
  label.append(box, el('span', {}, 'Safe running'));
  return label;
}

/** Show a speed set by slider, without drawing the train list again mid-drag. */
export function showTrainSpeed(
  root: HTMLElement,
  trainId: string,
  speedMmS: number,
): void {
  const slider = root.querySelector<HTMLInputElement>(`[data-train-speed="${trainId}"]`);
  if (slider) slider.value = String(speedMmS);
  const readout = root.querySelector(`[data-train-speed-value="${trainId}"]`);
  if (readout) readout.textContent = `${speedMmS} mm/s`;
  const pace = root.querySelector<HTMLSelectElement>(`[data-train-pace="${trainId}"]`);
  if (!pace) return;
  const value = speedName(speedMmS) ?? 'custom';
  if (![...pace.options].some((option) => option.value === value)) {
    pace.append(el('option', { value }, 'Custom'));
  }
  pace.value = value;
}

/** Leaves the last car of a train behind. */
export function uncoupleButton(
  def: TrainDef,
  live: TrainState | undefined,
): HTMLButtonElement {
  const button = el(
    'button',
    {
      type: 'button',
      'data-action': 'uncouple-train',
      'data-train': def.id,
      'aria-label': `Uncouple last car of ${def.name}`,
    },
    'Uncouple last car',
  );
  button.disabled = (live?.cars ?? def.cars).length < 2;
  return button;
}

/** Speed and route controls for one train card. */
export function trainOptionControls(
  def: TrainDef,
  live: TrainState | undefined,
  speedMmS: number,
): HTMLElement[] {
  const cars = live?.cars ?? def.cars;
  const named = speedName(speedMmS);
  const speeds = named ? SPEED_LABELS : { ...SPEED_LABELS, custom: 'Custom' };
  // Cars with no engine do not drive, so there is nothing else to set.
  if (!hasEngine({ cars })) return [];
  return [
    row(
      'Speed',
      select(
        { 'data-train-pace': def.id, 'aria-label': `${def.name} speed setting` },
        speeds,
        named ?? 'custom',
      ),
    ),
    row(
      'At switches',
      select(
        { 'data-train-routing': def.id, 'aria-label': `${def.name} at switches` },
        ROUTING_LABELS,
        def.routing ?? 'set',
      ),
    ),
  ];
}
