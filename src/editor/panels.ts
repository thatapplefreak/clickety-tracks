import { replaceLayout } from '../commands/workspace';
import type { GoalWeights, LayoutSuggestion, UnlockSuggestion } from '../suggest';
import {
  addGenericPieces,
  applyPasteMatches,
  matchPaste,
  unmatchedPasteText,
} from '../ui/collection-model';
import {
  breakdownLines,
  defaultGoals,
  previewSvg,
  runSuggestions,
} from '../ui/suggest-view';
import type { EditorRuntime } from './runtime';

/** Paste import and layout suggestions: the dialogs that change the workspace. */
export class EditorPanels {
  private goals: GoalWeights = defaultGoals();
  private layouts: LayoutSuggestion[] = [];
  private unlocks: UnlockSuggestion[] = [];

  constructor(private readonly app: EditorRuntime) {}

  setGoal(key: keyof GoalWeights, value: number): void {
    this.goals = { ...this.goals, [key]: value };
  }

  openSuggest(): void {
    const { suggestDialog } = this.app.ui;
    const width = suggestDialog.querySelector<HTMLInputElement>('[data-suggest-width]');
    const depth = suggestDialog.querySelector<HTMLInputElement>('[data-suggest-depth]');
    const { table } = this.app.layout();
    if (width) width.value = String(table.widthMm);
    if (depth) depth.value = String(table.depthMm);
    suggestDialog.showModal();
  }

  applyPaste(): void {
    const { app } = this;
    const report = app.root.querySelector<HTMLElement>('[data-paste-report]');
    const result = matchPaste(app.ui.pasteBox.value);
    if (result.matched.length > 0) {
      app.history.pushCollection(app.workspace.collection);
      app.workspace = {
        ...app.workspace,
        revision: app.workspace.revision + 1,
        collection: applyPasteMatches(app.workspace.collection, result.matched, 'add'),
      };
      // Keep only what still needs fixing, so a second click cannot import twice.
      app.ui.pasteBox.value = unmatchedPasteText(result.unmatched);
      void app.persist();
      app.drawUi();
    }
    if (!report) return;
    report.replaceChildren();
    const matched = document.createElement('p');
    matched.textContent = `Matched ${result.matched.length} line(s).`;
    report.append(matched);
    if (result.unmatched.length === 0) {
      const ok = document.createElement('p');
      ok.textContent = 'Every line matched.';
      report.append(ok);
      return;
    }
    const heading = document.createElement('p');
    heading.textContent = 'Unmatched lines to fix:';
    const list = document.createElement('ul');
    for (const item of result.unmatched) {
      const li = document.createElement('li');
      const hint = item.match.candidates[0]
        ? ` Closest: ${item.match.candidates[0].name}`
        : '';
      li.textContent = `${item.line.raw}.${hint}`;
      list.append(li);
    }
    report.append(heading, list);
  }

  runSuggest(): void {
    const { app } = this;
    const { suggestDialog, suggestResults } = app.ui;
    const width = Number(
      suggestDialog.querySelector<HTMLInputElement>('[data-suggest-width]')?.value,
    );
    const depth = Number(
      suggestDialog.querySelector<HTMLInputElement>('[data-suggest-depth]')?.value,
    );
    const current = app.layout().table;
    const table = {
      widthMm: Number.isFinite(width) ? width : current.widthMm,
      depthMm: Number.isFinite(depth) ? depth : current.depthMm,
    };
    const pending = document.createElement('p');
    pending.textContent = 'Finding layouts…';
    suggestResults.replaceChildren(pending);
    window.setTimeout(() => {
      const result = runSuggestions(app.workspace.collection, table, this.goals);
      const seen = new Set<string>();
      this.layouts = result.layouts.filter((item) => {
        if (seen.has(item.name)) return false;
        seen.add(item.name);
        return true;
      });
      this.unlocks = result.unlocks;
      this.renderResults();
      suggestResults.scrollIntoView({ block: 'nearest' });
    }, 0);
  }

  async loadSuggestion(id: string | undefined): Promise<void> {
    const suggestion = this.layouts.find((item) => item.id === id);
    if (!suggestion) return;
    const ok = await this.app.ui.confirm(
      'Load suggestion',
      `Replace the current layout with ${suggestion.name}?`,
      'Load',
    );
    if (ok) await this.load(suggestion);
  }

  async addUnlock(index: number): Promise<void> {
    const { app } = this;
    const unlock = this.unlocks[index];
    if (!unlock) return;
    app.history.pushCollection(app.workspace.collection);
    app.workspace = {
      ...app.workspace,
      revision: app.workspace.revision + 1,
      collection: addGenericPieces(app.workspace.collection, unlock.add),
    };
    await app.persist();
    const ok = await app.ui.confirm(
      'Load unlock layout',
      'Those pieces are now in your collection. Load the layout they unlock?',
      'Load',
    );
    if (ok) await this.load(unlock.preview);
    else app.drawUi();
  }

  private async load(suggestion: LayoutSuggestion): Promise<void> {
    const { app } = this;
    app.pushUndo();
    await app.commit(
      replaceLayout(app.workspace, {
        ...suggestion.layout,
        id: app.layout().id,
        name: suggestion.name,
      }),
      true,
    );
    app.ui.suggestDialog.close();
  }

  private renderResults(): void {
    const { suggestResults } = this.app.ui;
    suggestResults.replaceChildren();
    if (this.layouts.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'No closed layout fits this collection and table.';
      suggestResults.append(empty);
    }
    for (const suggestion of this.layouts) {
      suggestResults.append(suggestionCard(suggestion, 'load-suggestion'));
    }
    const heading = document.createElement('h3');
    heading.textContent = 'Pieces to add';
    suggestResults.append(heading);
    if (this.unlocks.length === 0) {
      const none = document.createElement('p');
      none.className = 'muted';
      none.textContent = 'No extra pieces would unlock a better layout for this table.';
      suggestResults.append(none);
    }
    this.unlocks.forEach((unlock, index) => {
      const card = suggestionCard(unlock.preview, 'add-unlock');
      card.dataset.unlock = String(index);
      const reason = document.createElement('p');
      reason.textContent = `${unlock.reason} Add ${unlock.add
        .map((item) => `${item.quantity} ${item.typeId}`)
        .join(', ')}.`;
      card.prepend(reason);
      suggestResults.append(card);
    });
  }
}

function suggestionCard(suggestion: LayoutSuggestion, action: string): HTMLElement {
  const card = document.createElement('article');
  card.className = 'suggest-card';
  card.dataset.suggestion = suggestion.id;
  const title = document.createElement('strong');
  title.textContent = `${suggestion.name} · ${suggestion.score.toFixed(2)}`;
  const preview = document.createElement('div');
  preview.className = 'suggest-preview';
  preview.innerHTML = previewSvg(suggestion.layout);
  const scores = document.createElement('p');
  scores.className = 'muted';
  scores.textContent = breakdownLines(suggestion.breakdown).join(' · ');
  const load = document.createElement('button');
  load.type = 'button';
  load.dataset.action = action;
  load.textContent = action === 'add-unlock' ? 'Add pieces and load' : 'Load into editor';
  card.append(title, preview, scores, load);
  return card;
}
