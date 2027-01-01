import { readFile } from 'node:fs/promises';
import { expect, test as base, type Page } from '@playwright/test';
// Also types `window.__trainTable`.
import type { TrainSample } from '../../src/editor/test-hook';
import type { Layout, WorkspaceDocument } from '../../src/layout/types';

/** The first train, which these tests need to be on the table. */
export type PlacedTrain = Omit<TrainSample, 'position'> & { x: number; y: number };

export function activeLayout(workspace: WorkspaceDocument): Layout {
  const layout = workspace.layouts.find((item) => item.id === workspace.activeLayoutId);
  if (!layout) throw new Error('The exported workspace has no active layout');
  return layout;
}

/** Drives the app through its UI. Reads live state only where the UI has none. */
export class TrainTable {
  readonly canvas2d;
  readonly canvas3d;
  readonly inspector;
  /** One label for each train, such as "running" or "toppled". */
  readonly motionLabels;

  constructor(readonly page: Page) {
    this.canvas2d = page.getByLabel('2D table view');
    this.canvas3d = page.getByLabel('3D table view');
    this.inspector = page.getByRole('complementary', {
      name: 'Inspector and collection',
    });
    this.motionLabels = this.inspector.getByTestId('train-motion');
  }

  /** Use a command in the Layout menu. */
  async layoutCommand(name: string): Promise<void> {
    await this.page.getByRole('button', { name: 'Layout', exact: true }).click();
    await this.page
      .getByRole('group', { name: 'Layout', exact: true })
      .getByRole('button', { name, exact: true })
      .click();
  }

  /** Use a command in the More menu, which is laid out in the toolbar if it fits. */
  async moreCommand(name: string): Promise<void> {
    const more = this.page.getByRole('button', { name: 'More', exact: true });
    if (await more.isVisible()) await more.click();
    await this.page
      .getByRole('group', { name: 'More', exact: true })
      .getByRole('button', { name, exact: true })
      .click();
  }

  /** Switch to 3D and wait for the view, which loads the first time it is opened. */
  async open3d(): Promise<void> {
    await this.page.getByRole('button', { name: '3D', exact: true }).click();
    await expect(this.canvas3d).toBeVisible();
    await expect(this.page.locator('#view3d-slot')).toHaveAttribute(
      'aria-busy',
      'false',
      { timeout: 30_000 },
    );
  }

  async clearTable(): Promise<void> {
    await this.layoutCommand('Clear table');
    await this.page
      .getByRole('dialog', { name: 'Clear table' })
      .getByRole('button', { name: 'Clear', exact: true })
      .click();
    await expect(this.page.getByRole('heading', { name: 'Start a table' })).toBeVisible();
  }

  async pickPiece(name: string): Promise<void> {
    const card = this.page
      .getByRole('complementary', { name: 'Piece palette' })
      .getByRole('button', { name: `${name}, used` });
    await card.click();
    await expect(card).toHaveAttribute('aria-pressed', 'true');
  }

  /** Click the 2D table at a layout position in millimetres. */
  async clickTable(x: number, y: number): Promise<void> {
    const point = await this.toScreen(x, y);
    const box = await this.canvas2d.boundingBox();
    if (!box) throw new Error('The 2D table is not visible');
    await this.canvas2d.click({ position: { x: point.x - box.x, y: point.y - box.y } });
  }

  /** Page position of a layout point in the view now showing. */
  async toScreen(x: number, y: number): Promise<{ x: number; y: number }> {
    return this.page.evaluate(([px, py]) => window.__trainTable!.worldToScreen(px, py), [
      x,
      y,
    ] as const);
  }

  async exportWorkspace(): Promise<{ path: string; workspace: WorkspaceDocument }> {
    const download = this.page.waitForEvent('download');
    await this.layoutCommand('Export');
    const path = await (await download).path();
    const workspace = JSON.parse(await readFile(path, 'utf8')) as WorkspaceDocument;
    return { path, workspace };
  }

  async importWorkspace(path: string): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser');
    await this.layoutCommand('Import');
    await (await chooser).setFiles(path);
    await this.page
      .getByRole('dialog', { name: 'Import workspace' })
      .getByRole('button', { name: 'Import', exact: true })
      .click();
    await expect(this.page.getByText('Imported workspace').first()).toBeVisible();
  }

  async play(): Promise<void> {
    await this.page.getByRole('button', { name: 'Play', exact: true }).click();
    await expect(
      this.page.getByRole('button', { name: 'Pause', exact: true }),
    ).toBeVisible();
  }

  async pause(): Promise<void> {
    await this.page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(
      this.page.getByRole('button', { name: 'Play', exact: true }),
    ).toBeVisible();
  }

  async train(): Promise<PlacedTrain> {
    const [train] = await this.page.evaluate(() => window.__trainTable!.trains());
    if (!train) throw new Error('No train on the table');
    const { position, ...rest } = train;
    if (!position) throw new Error('The train has no position');
    return { ...rest, x: position.x, y: position.y };
  }
}

/**
 * Text about as wide as the widest system fonts, to check that the layout has room for
 * it. Run with `E2E_WIDE_TEXT=1`.
 */
const WIDE_TEXT = `:root { font-family: 'DejaVu Sans', Verdana, sans-serif !important; }
  body, button, input, select, textarea { letter-spacing: 0.03em !important; }`;

export const test = base.extend<{ problems: string[]; table: TrainTable }>({
  page: async ({ page }, use) => {
    if (process.env.E2E_WIDE_TEXT) {
      await page.addInitScript((css) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        document.adoptedStyleSheets = [sheet];
      }, WIDE_TEXT);
    }
    await use(page);
  },
  /** Console errors and uncaught exceptions. Any entry fails the test. */
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(`console: ${message.text()}`);
      });
      page.on('pageerror', (error) => problems.push(`uncaught: ${error.message}`));
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
  /** A fresh browser profile, past the welcome card, showing the sample layout. */
  table: async ({ page, problems: _problems }, use) => {
    await page.goto('/');
    await page
      .getByRole('dialog', { name: 'Welcome to Clickety Tracks' })
      .getByRole('button', { name: 'Start building' })
      .click();
    await page.waitForFunction(() => window.__trainTable !== undefined);
    await use(new TrainTable(page));
  },
});

export { expect };
