import { replaceLayout } from '../commands/workspace';
import { DESTINATION_LAYOUTS, type DestinationLayout } from '../presets/destinations';
import { previewSvg } from '../ui/suggest-view';
import { el } from './dom';
import type { EditorRuntime } from './runtime';

/** Show the ready-made layouts. The dialog is made for each opening and then removed. */
export function openReadyLayouts(app: EditorRuntime): void {
  const dialog = el('dialog', { class: 'modal wide', 'data-ready-layouts': '' });
  dialog.setAttribute('aria-labelledby', 'ready-layouts-title');
  const list = el('div', { class: 'suggest-results ready-layouts' });
  const close = el('button', { type: 'button', class: 'primary' }, 'Close');
  const actions = el('div', { class: 'modal-actions' });
  actions.append(close);
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());

  for (const item of DESTINATION_LAYOUTS) {
    list.append(
      card(item, async () => {
        dialog.close();
        await load(app, item);
      }),
    );
  }
  dialog.append(
    el('h2', { id: 'ready-layouts-title' }, 'Ready-made layouts'),
    el(
      'p',
      { class: 'muted' },
      'Small railways built around classic destinations. Each opens as a new layout on a 49.5 × 33.5 inch play table, and your other layouts stay.',
    ),
    list,
    actions,
  );
  app.root.append(dialog);
  dialog.showModal();
}

function card(item: DestinationLayout, onLoad: () => Promise<void>): HTMLElement {
  const box = el('article', { class: 'suggest-card', 'data-ready-layout': item.id });
  const preview = el('div', { class: 'suggest-preview', 'aria-hidden': 'true' });
  preview.innerHTML = previewSvg(item.build());
  const text = el('div');
  text.append(el('strong', {}, item.name), el('p', { class: 'muted' }, item.description));
  const button = el(
    'button',
    { type: 'button', 'aria-label': `Load ${item.name}` },
    'Load layout',
  );
  button.addEventListener('click', () => void onLoad());
  box.append(preview, text, button);
  return box;
}

async function load(app: EditorRuntime, item: DestinationLayout): Promise<void> {
  app.pushUndo();
  await app.commit(replaceLayout(app.workspace, item.build()), true);
  app.ui.toast.show(`Opened ${item.name}`);
}
