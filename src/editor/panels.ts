import { replaceLayout } from '../commands/workspace';
import type { TableSize } from '../layout/types';
import type {
  GoalWeights,
  LayoutSuggestion,
  OfficialCredit,
  TableNote,
  UnlockSuggestion,
} from '../suggest';
import { getCatalogSet } from '../catalog/api';
import {
  addCatalogSet,
  addGenericPieces,
  applyPasteMatches,
  matchPaste,
  unconfirmedNote,
  unmatchedPasteText,
} from '../ui/collection-model';
import {
  breakdownLines,
  defaultGoals,
  previewSvg,
  runSuggestions,
  suggestionFit,
} from '../ui/suggest-view';
import { unconfirmedLine } from '../ui/shell';
import type { EditorRuntime } from './runtime';

/** Paste import and layout suggestions: the dialogs that change the workspace. */
export class EditorPanels {
  private goals: GoalWeights = defaultGoals();
  private layouts: LayoutSuggestion[] = [];
  private setLayouts: LayoutSuggestion[] = [];
  private unlocks: UnlockSuggestion[] = [];
  private tableNotes: TableNote[] = [];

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

  openSets(): void {
    const { setsDialog } = this.app.ui;
    setsDialog.querySelector('[data-set-report]')!.textContent = '';
    setsDialog.showModal();
    this.app.drawUi();
  }

  /** Add one box of a set to the collection, with an undo. */
  addSet(setId: string | undefined): void {
    const { app } = this;
    const set = setId ? getCatalogSet(setId) : undefined;
    if (!set) return;
    app.history.pushCollection(app.workspace.collection);
    app.workspace = {
      ...app.workspace,
      revision: app.workspace.revision + 1,
      collection: addCatalogSet(app.workspace.collection, set.id),
    };
    const count = set.pieces.reduce((sum, piece) => sum + piece.quantity, 0);
    app.drawUi();
    // Sets can be added from either dialog. Drawing may have replaced the button.
    const { setsDialog, collectionDialog } = app.ui;
    const dialog = collectionDialog.open ? collectionDialog : setsDialog;
    dialog.querySelector('[data-set-report]')!.textContent =
      `Added ${set.name}: ${count} ${count === 1 ? 'piece' : 'pieces'}.`;
    dialog.querySelector<HTMLElement>(`[data-set="${CSS.escape(set.id)}"]`)?.focus();
    void app.persist();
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
    for (const item of result.matched) {
      const note = item.setId && unconfirmedNote(item.setId);
      if (!note) continue;
      const line = document.createElement('p');
      line.append(`${item.line.raw} `, unconfirmedLine(note));
      report.append(line);
    }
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
      this.setLayouts = result.setLayouts;
      this.unlocks = result.unlocks;
      this.tableNotes = result.tableNotes;
      this.renderResults();
      suggestResults.scrollIntoView({ block: 'nearest' });
    }, 0);
  }

  async loadSuggestion(id: string | undefined): Promise<void> {
    const suggestion = [...this.layouts, ...this.setLayouts].find(
      (item) => item.id === id,
    );
    if (!suggestion) return;
    const fit = suggestionFit(suggestion.layout, this.app.layout().table);
    const question = `Replace the current layout with ${suggestion.name}?`;
    const ok = await this.app.ui.confirm(
      'Load suggestion',
      fit.fits ? question : `${question} ${fit.note}`,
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
    const fit = suggestionFit(unlock.preview.layout, app.layout().table);
    const question =
      'Those pieces are now in your collection. Load the layout they unlock?';
    const ok = await app.ui.confirm(
      'Load unlock layout',
      fit.fits ? question : `${question} ${fit.note}`,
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
        table: suggestionFit(suggestion.layout, app.layout().table).table,
        id: app.layout().id,
        name: suggestion.name,
      }),
      true,
    );
    app.ui.suggestDialog.close();
  }

  private renderResults(): void {
    const { suggestResults } = this.app.ui;
    const { table } = this.app.layout();
    suggestResults.replaceChildren();
    if (this.layouts.length === 0) {
      const empty = document.createElement('p');
      empty.textContent = 'No closed layout fits this collection and table.';
      suggestResults.append(empty);
    }
    for (const suggestion of this.layouts) {
      suggestResults.append(suggestionCard(suggestion, table, 'load-suggestion'));
    }
    for (const note of this.tableNotes) {
      const line = document.createElement('p');
      line.className = 'muted';
      line.textContent = `${note.message}.`;
      suggestResults.append(line);
    }
    if (this.setLayouts.length > 0) {
      const sets = document.createElement('h3');
      sets.textContent = 'More layouts from boxed sets';
      suggestResults.append(sets);
      for (const suggestion of this.setLayouts) {
        suggestResults.append(suggestionCard(suggestion, table, 'load-suggestion'));
      }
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
      const card = suggestionCard(unlock.preview, table, 'add-unlock');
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

function suggestionCard(
  suggestion: LayoutSuggestion,
  table: TableSize,
  action: string,
): HTMLElement {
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
  const fit = suggestionFit(suggestion.layout, table);
  const size = document.createElement('p');
  size.className = fit.fits ? 'muted' : 'suggest-misfit';
  size.textContent = fit.note;
  const load = document.createElement('button');
  load.type = 'button';
  load.dataset.action = action;
  load.textContent = action === 'add-unlock' ? 'Add pieces and load' : 'Load into editor';
  card.append(title, preview);
  if (suggestion.official) card.append(officialLine(suggestion.official));
  card.append(size, scores, load);
  return card;
}

/** Names the boxed set a layout copies and links to the page that shows it. */
function officialLine(official: OfficialCredit): HTMLElement {
  const line = document.createElement('p');
  line.className = 'muted';
  const link = document.createElement('a');
  link.href = official.url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.textContent = 'Source';
  line.append(`As pictured for ${official.setName}. `, link);
  if (official.unconfirmed) line.append(unconfirmedLine(official.unconfirmed));
  return line;
}
