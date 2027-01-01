import { writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test, type TrainTable } from './app';

// Machines without a GPU draw 3D slowly, so this uses a small window.
test.use({ viewport: { width: 1000, height: 560 } });

const raised = (page: Page) =>
  page.evaluate(() => window.__trainTable!.layout().pieces[0]!.raised ?? false);

async function placeBridge(table: TrainTable): Promise<void> {
  await table.pause();
  await table.clearTable();
  await table.pickPiece('Lifting bridge');
  await table.clickTable(0, 0);
  await table.page.keyboard.press('Escape');
}

test('raises the lifting bridge in 2D, with undo and redo', async ({ page, table }) => {
  // Each click waits for a frame, which is slow without a GPU.
  test.slow();
  await placeBridge(table);
  const at = await table.toScreen(21, 0);
  await page.mouse.dblclick(at.x, at.y);
  await expect.poll(() => raised(page)).toBe(true);
  await page.getByRole('button', { name: 'Lower bridge', exact: true }).click();
  await expect.poll(() => raised(page)).toBe(false);
  await page.keyboard.press('t');
  await expect.poll(() => raised(page)).toBe(true);
  await page.keyboard.press('Control+z');
  await expect.poll(() => raised(page)).toBe(false);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => raised(page)).toBe(true);
});

test('toggles a switch with a double-click in 2D', async ({ page, table }) => {
  test.slow();
  await table.pause();
  await table.clearTable();
  await table.pickPiece('Y switch');
  await table.clickTable(0, 0);
  await page.keyboard.press('Escape');
  const at = await table.toScreen(0, 0);
  await page.mouse.dblclick(at.x, at.y);
  await expect
    .poll(() => page.evaluate(() => window.__trainTable!.layout().pieces[0]!.switchState))
    .toBe('right');
});

test('exports a raised bridge, and a train comes off at it', async ({ page, table }) => {
  test.slow();
  await placeBridge(table);
  await page.getByRole('button', { name: 'Raise bridge', exact: true }).click();
  await expect.poll(() => raised(page)).toBe(true);
  const saved = await table.exportWorkspace();
  await table.clearTable();
  await table.importWorkspace(saved.path);
  expect(await raised(page)).toBe(true);

  await table.play();
  await expect(page.getByText('came off at the raised bridge').first()).toBeVisible();
  await expect.poll(async () => (await table.train()).motion).toBe('toppled');
});

test('raises and lowers the lifting bridge with a click in 3D', async ({
  page,
  table,
}) => {
  // CI runners have no GPU, so 3D frames are slow.
  test.slow();
  await placeBridge(table);
  await table.open3d();
  const click = async (x: number, z: number) => {
    const at = await page.evaluate(
      ([px, pz]) => window.__trainTable!.worldToScreen(px, 0, pz),
      [x, z] as const,
    );
    await page.mouse.click(at.x, at.y);
  };
  await click(21, 76);
  await expect.poll(() => raised(page)).toBe(true);
  // The fixed deck, as the span is no longer where it was.
  await click(-70, 76);
  await expect.poll(() => raised(page)).toBe(false);
});

test('runs a train under a raised bridge on its own lower track', async ({
  page,
  table,
}, testInfo) => {
  test.slow();
  await placeBridge(table);
  const { workspace } = await table.exportWorkspace();
  const layout = workspace.layouts.find(({ id }) => id === workspace.activeLayoutId)!;
  const bridge = { ...layout.pieces[0]!, x: 0, y: 0, rotation: 0, raised: true };
  const straight = (id: string, y: number, rotation: number) => {
    const { geometry: _geometry, ...pose } = bridge;
    return { ...pose, id, typeId: 'straight_long', x: 27, y, rotation, raised: false };
  };
  const joint = (id: string, end: string) => ({
    id: `joint-${id}`,
    aPieceId: id,
    aConnectorId: 'b',
    bPieceId: bridge.id,
    bConnectorId: end,
    flexMm: 0,
    flexRad: 0,
  });
  const edited = {
    ...workspace,
    layouts: [
      {
        ...layout,
        // The train starts on the first piece.
        pieces: [
          straight('south', -135, Math.PI / 2),
          bridge,
          straight('north', 135, -Math.PI / 2),
        ],
        connections: [joint('south', 'a_lower'), joint('north', 'b_lower')],
        trains: layout.trains.slice(0, 1),
      },
    ],
    activeLayoutId: layout.id,
  };
  const path = testInfo.outputPath('under.json');
  await writeFile(path, JSON.stringify(edited));
  await table.importWorkspace(path);
  await table.play();
  await expect
    .poll(async () => (await table.train()).pieceId, { timeout: 30_000 })
    .toBe('north');
  await expect(page.getByText('came off at the raised bridge')).toHaveCount(0);
});
