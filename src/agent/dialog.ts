// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { EditorRuntime } from '../editor/runtime';
import { el } from '../editor/dom';
import { openModal } from '../ui/dialogs';
import { modalHeader } from '../ui/shell';
import { importLayoutText } from './import-layout';
import { applyToEditor } from './live-store';
import { agentPrompt } from './prompt';

/** "Use with AI": a prompt to copy, and a box for a layout that an AI wrote. */
export function openAgentDialog(app: EditorRuntime, opener?: HTMLElement | null): void {
  const dialog = el('dialog', { class: 'modal wide', 'data-agent': '' });
  dialog.setAttribute('aria-labelledby', 'agent-title');
  dialog.addEventListener('close', () => dialog.remove());

  const siteUrl = new URL(import.meta.env.BASE_URL, window.location.href).href;
  const prompt = el('textarea', {
    rows: '8',
    readonly: '',
    'data-autofocus': '',
    'aria-label': 'Prompt for an AI',
  });
  prompt.value = agentPrompt(app.workspace.collection, siteUrl);
  const copied = el('p', { class: 'muted', role: 'status' });
  const copy = el('button', { type: 'button', class: 'primary' }, 'Copy prompt');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(prompt.value);
      copied.textContent = 'Copied. Paste it into your AI.';
    } catch {
      // No permission, or the page is not on https.
      prompt.focus();
      prompt.select();
      copied.textContent = 'Could not copy. The prompt is selected, so copy it by hand.';
    }
  });

  const box = el('textarea', {
    rows: '5',
    'aria-label': 'Layout JSON',
    'aria-describedby': 'agent-paste-error',
    spellcheck: 'false',
    placeholder: '{"name": "My layout", "pieces": [ … ]}',
  });
  const problem = el('p', {
    class: 'form-error',
    id: 'agent-paste-error',
    role: 'alert',
  });
  const load = el('button', { type: 'button' }, 'Load layout');
  load.addEventListener('click', async () => {
    problem.textContent = '';
    box.removeAttribute('aria-invalid');
    try {
      const { doc, layout, issues } = importLayoutText(app.workspace, box.value);
      await applyToEditor(app, doc);
      dialog.close();
      const checks =
        issues.length === 0
          ? ''
          : ` with ${issues.length} ${issues.length === 1 ? 'check' : 'checks'} to look at`;
      app.ui.toast.show(`Loaded ${layout.name}${checks}. Undo takes it back.`);
    } catch (error) {
      problem.textContent = `Could not load the layout. ${error instanceof Error ? error.message : 'Unknown error'}`;
      box.setAttribute('aria-invalid', 'true');
      box.focus();
    }
  });

  const close = el('button', { type: 'button', class: 'primary' }, 'Done');
  close.addEventListener('click', () => dialog.close());
  const actions = el('div', { class: 'modal-actions' });
  actions.append(close);
  dialog.append(
    modalHeader('agent-title', 'Use with AI'),
    el(
      'p',
      { class: 'muted' },
      'Give this prompt to an AI. One that can use your browser builds on this table while you watch. Any other can write a layout for you to paste below. The prompt lists the track you own; nothing is sent until you paste it somewhere.',
    ),
    prompt,
    copy,
    copied,
    el('h3', {}, 'Paste layout'),
    el(
      'p',
      { class: 'muted' },
      'Paste the layout JSON from the chat. It opens as a new layout, and your others stay.',
    ),
    box,
    load,
    problem,
    actions,
  );
  app.root.append(dialog);
  openModal(dialog, opener);
  // Opening focuses the prompt with the cursor at its end.
  prompt.setSelectionRange(0, 0);
  prompt.scrollTop = 0;
}
