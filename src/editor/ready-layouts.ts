// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { replaceLayout } from '../commands/workspace';
import { READY_GROUPS, READY_LAYOUTS, type ReadyLayout } from '../presets/ready';
import { openModal } from '../ui/dialogs';
import { modalHeader, officialLine } from '../ui/shell';
import { previewSvg } from '../ui/suggest-view';
import { el } from './dom';
import type { EditorRuntime } from './runtime';

/** Show the ready-made layouts. The dialog is made for each opening and then removed. */
export function openReadyLayouts(app: EditorRuntime): void {
  const dialog = el('dialog', { class: 'modal wide', 'data-ready-layouts': '' });
  dialog.setAttribute('aria-labelledby', 'ready-layouts-title');
  const close = el('button', { type: 'button', class: 'primary' }, 'Close');
  const actions = el('div', { class: 'modal-actions' });
  actions.append(close);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());

  const groups = READY_GROUPS.map(({ id, title }) => {
    const headingId = `ready-group-${id}`;
    const section = el('section', { 'aria-labelledby': headingId });
    const list = el('div', { class: 'suggest-results ready-layouts' });
    for (const item of READY_LAYOUTS.filter((ready) => ready.group === id)) {
      list.append(
        card(item, async () => {
          dialog.close();
          await load(app, item);
        }),
      );
    }
    section.append(el('h3', { id: headingId }, title), list);
    return section;
  });
  dialog.append(
    modalHeader('ready-layouts-title', 'Ready-made layouts'),
    el(
      'p',
      { class: 'muted' },
      'Layouts pictured for boxed sets, and small railways built around classic destinations. Each opens as a new layout on a 49.5 × 33.5 inch play table, and your other layouts stay.',
    ),
    ...groups,
    actions,
  );
  app.root.append(dialog);
  // The heading takes focus, so the reader starts at the top rather than on a card.
  openModal(dialog);
}

function card(item: ReadyLayout, onLoad: () => Promise<void>): HTMLElement {
  const box = el('article', { class: 'suggest-card', 'data-ready-layout': item.id });
  const preview = el('div', { class: 'suggest-preview', 'aria-hidden': 'true' });
  preview.innerHTML = previewSvg(item.build());
  const text = el('div');
  text.append(el('strong', {}, item.name), el('p', { class: 'muted' }, item.description));
  if (item.group === 'official-set') text.append(officialLine(item.official));
  const button = el(
    'button',
    { type: 'button', 'aria-label': `Load ${item.name}` },
    'Load layout',
  );
  button.addEventListener('click', () => void onLoad());
  box.append(preview, text, button);
  return box;
}

async function load(app: EditorRuntime, item: ReadyLayout): Promise<void> {
  app.pushUndo();
  await app.commit(replaceLayout(app.workspace, item.build()), true);
  app.ui.toast.show(`Opened ${item.name}`);
}
