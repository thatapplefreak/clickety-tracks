import { readFile } from 'node:fs/promises';
import { expect, test as base, type JSHandle, type Page } from '@playwright/test';
import type { EditorRuntime } from '../../src/editor/runtime';
import type { Layout, TrainMotion, WorkspaceDocument } from '../../src/layout/types';

export interface TrainSample {
  pieceId: string;
  motion: TrainMotion;
  x: number;
  y: number;
}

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

  constructor(
    readonly page: Page,
    private readonly runtime: JSHandle<EditorRuntime>,
  ) {
    this.canvas2d = page.getByLabel('2D table view');
    this.canvas3d = page.getByLabel('3D table view');
    this.inspector = page.getByRole('complementary', {
      name: 'Inspector and collection',
    });
  }

  async clearTable(): Promise<void> {
    await this.page.getByRole('button', { name: 'Clear', exact: true }).first().click();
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
    const box = await this.canvas2d.boundingBox();
    if (!box) throw new Error('The 2D table is not visible');
    // The 2D camera is orthographic, so two corners give the whole mapping.
    const [a, b] = await this.runtime.evaluate(
      (app, r) => [
        app.scene.screenToWorld(r.x, r.y),
        app.scene.screenToWorld(r.x + r.width, r.y + r.height),
      ],
      box,
    );
    await this.canvas2d.click({
      position: {
        x: ((x - a!.x) / (b!.x - a!.x)) * box.width,
        y: ((y - a!.y) / (b!.y - a!.y)) * box.height,
      },
    });
  }

  async exportWorkspace(): Promise<{ path: string; workspace: WorkspaceDocument }> {
    const download = this.page.waitForEvent('download');
    await this.page.getByRole('button', { name: 'Export', exact: true }).click();
    const path = await (await download).path();
    const workspace = JSON.parse(await readFile(path, 'utf8')) as WorkspaceDocument;
    return { path, workspace };
  }

  async importWorkspace(path: string): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser');
    await this.page.getByRole('button', { name: 'Import', exact: true }).click();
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

  async train(): Promise<TrainSample> {
    return this.runtime.evaluate(async (app) => {
      const url = '/src/train/follower.ts';
      const { poseOnTrain } = (await import(
        url
      )) as typeof import('../../src/train/follower');
      const train = app.trains[0];
      if (!train) throw new Error('No train on the table');
      const pose = train.wreck?.[0] ?? poseOnTrain(app.layout(), train);
      if (!pose) throw new Error('The train has no position');
      return {
        pieceId: train.pieceId,
        motion: train.motion ?? 'running',
        x: pose.x,
        y: pose.y,
      };
    });
  }
}

/**
 * The app does not expose its state. The Vite dev server hands out the same module
 * instance the app uses, so borrow the runtime from its next call to layout(),
 * which the frame loop makes on every frame.
 */
async function findRuntime(page: Page): Promise<JSHandle<EditorRuntime>> {
  return page.evaluateHandle(async () => {
    const url = '/src/editor/runtime.ts';
    const { EditorRuntime } = (await import(
      url
    )) as typeof import('../../src/editor/runtime');
    const original = EditorRuntime.prototype.layout;
    return new Promise<EditorRuntime>((resolve, reject) => {
      const timer = setTimeout(() => {
        EditorRuntime.prototype.layout = original;
        reject(new Error('EditorRuntime.layout() was not called within 5 s'));
      }, 5000);
      EditorRuntime.prototype.layout = function (this: EditorRuntime) {
        clearTimeout(timer);
        EditorRuntime.prototype.layout = original;
        resolve(this);
        return original.call(this);
      };
    });
  });
}

export const test = base.extend<{ problems: string[]; table: TrainTable }>({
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
  /** A fresh browser profile, past the welcome dialog, showing the sample oval. */
  table: async ({ page, problems: _problems }, use) => {
    await page.goto('/');
    await page
      .getByRole('dialog', { name: 'Welcome to Train Table' })
      .getByRole('button', { name: 'Start building' })
      .click();
    await use(new TrainTable(page, await findRuntime(page)));
  },
});

export { expect };
