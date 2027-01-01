import { activeLayout, expect, test } from './app';

test('loads the 2D editor without console errors', async ({ page, table }) => {
  await expect(table.canvas2d).toBeVisible();
  await expect(table.canvas3d).toBeHidden();
  await expect(page.getByRole('button', { name: '2D', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('complementary', { name: 'Piece palette' })).toBeVisible();
});

test('snaps pieces placed from the palette', async ({ table }) => {
  // The sample oval uses both piece types, so its export has their shapes.
  const shapes = (await table.exportWorkspace()).workspace.catalog!.pieces;
  const end = (typeId: string, id: string) =>
    shapes[typeId]!.connectors.find((item) => item.id === id)!;
  const straightIn = end('straight_long', 'a');
  const straightOut = end('straight_long', 'b');
  const curveIn = end('curve_large', 'a');
  const length = straightOut.x - straightIn.x;

  await table.clearTable();
  await table.pickPiece('Long straight');
  await table.clickTable(0, 0);
  // These clicks miss the joint by 10 mm. Pieces only join within 3 mm, so a joint
  // in the export means the piece snapped.
  await table.clickTable(length + 8, 6);
  await table.pickPiece('Large curve');
  await table.clickTable(length + straightOut.x - curveIn.x + 8, -curveIn.y - 6);

  const layout = activeLayout((await table.exportWorkspace()).workspace);
  expect(layout.pieces.map((piece) => piece.typeId)).toEqual([
    'straight_long',
    'straight_long',
    'curve_large',
  ]);
  const [a, b, c] = layout.pieces;
  expect(b!.x).toBeCloseTo(a!.x + length, 3);
  expect(b!.y).toBeCloseTo(a!.y, 3);
  expect(c!.x + curveIn.x).toBeCloseTo(b!.x + straightOut.x, 3);
  expect(c!.y + curveIn.y).toBeCloseTo(b!.y, 3);
  const pairs = layout.connections.map((joint) =>
    [joint.aPieceId, joint.bPieceId].sort().join(),
  );
  expect(pairs.sort()).toEqual(
    [[a!.id, b!.id].sort().join(), [b!.id, c!.id].sort().join()].sort(),
  );
});

test('runs the train when playing and holds it when paused', async ({ page, table }) => {
  await table.pause();
  const parked = await table.train();
  await page.waitForTimeout(300);
  expect(await table.train()).toEqual(parked);

  await table.play();
  await expect
    .poll(async () => {
      const now = await table.train();
      return Math.hypot(now.x - parked.x, now.y - parked.y);
    })
    .toBeGreaterThan(20);
  expect((await table.train()).motion).toBe('running');
});

test('derails the train when the piece under it is removed', async ({ page, table }) => {
  await table.pause();
  const before = await table.train();
  const start = activeLayout((await table.exportWorkspace()).workspace);
  const under = start.pieces.find((piece) => piece.id === before.pieceId)!;
  // Click the middle of the piece: the train itself may be right at a joint.
  await table.clickTable(under.x, under.y);
  await page.getByRole('button', { name: 'Delete piece', exact: true }).click();

  await expect(table.motionLabels.first()).toHaveText('derailing');
  const layout = activeLayout((await table.exportWorkspace()).workspace);
  expect(layout.pieces.map((piece) => piece.id)).not.toContain(before.pieceId);

  await table.play();
  await expect.poll(async () => (await table.train()).motion).toBe('toppled');
  await expect(table.motionLabels.first()).toHaveText('toppled');
});

test('restores an exported layout on import', async ({ table }) => {
  const saved = await table.exportWorkspace();
  const pieces = activeLayout(saved.workspace).pieces;
  expect(pieces.length).toBeGreaterThan(0);

  await table.clearTable();
  expect(activeLayout((await table.exportWorkspace()).workspace).pieces).toHaveLength(0);

  await table.importWorkspace(saved.path);
  const restored = activeLayout((await table.exportWorkspace()).workspace);
  expect(restored.pieces).toHaveLength(pieces.length);
  expect(restored.connections).toHaveLength(
    activeLayout(saved.workspace).connections.length,
  );
});

test('switches between the 2D and 3D views', async ({ page, table }) => {
  // Machines without a GPU draw 3D slowly: allow more time, and use a small window.
  test.slow();
  await page.setViewportSize({ width: 1000, height: 560 });
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await expect(table.canvas3d).toBeVisible();
  await expect(table.canvas2d).toBeHidden();
  // Let the 3D scene draw, so a rendering error reaches the console check.
  const start = await table.train();
  await expect
    .poll(async () => {
      const now = await table.train();
      return Math.hypot(now.x - start.x, now.y - start.y);
    })
    .toBeGreaterThan(5);

  await page.getByRole('button', { name: '2D', exact: true }).click();
  await expect(table.canvas2d).toBeVisible();
  await expect(table.canvas3d).toBeHidden();
});

test('fits the table again on resize until the view is zoomed', async ({
  page,
  table,
}) => {
  // Machines without a GPU can take a second to draw a 3D frame of this size, and a click
  // waits for several. Allow more time, hold the train, and use the keyboard in 3D.
  test.slow();
  await table.pause();
  const pieces = await page.evaluate(() => window.__trainTable!.layout().pieces);
  const canvas = async () => (await table.canvas2d.boundingBox())!;
  /** Pixels for 100 mm of table. */
  const scale = async () =>
    (await table.toScreen(100, 0)).x - (await table.toScreen(0, 0)).x;
  /** Millimetres of table from the top to the bottom of the canvas. */
  const viewHeight = async () => ((await canvas()).height / (await scale())) * 100;

  // The canvas is 840 px wide to start with, and 600 px in the narrow window.
  const wide = await scale();
  await page.setViewportSize({ width: 600, height: 900 });
  await expect.poll(scale).toBeLessThan(wide * 0.8);
  const { x: left, width } = await canvas();
  for (const piece of pieces) {
    const { x } = await table.toScreen(piece.x, piece.y);
    expect(x).toBeGreaterThan(left);
    expect(x).toBeLessThan(left + width);
  }

  // Resized while the 2D view is hidden, it fits when it is shown again.
  await page.getByRole('button', { name: '3D', exact: true }).click();
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.getByRole('button', { name: '2D', exact: true }).press('Enter');
  await expect.poll(scale).toBeCloseTo(wide, 1);

  await table.canvas2d.hover();
  await page.mouse.wheel(0, -100);
  await expect.poll(scale).toBeGreaterThan(wide * 1.02);
  const zoomed = await viewHeight();
  await page.setViewportSize({ width: 600, height: 900 });
  await expect.poll(async () => (await canvas()).width).toBe(600);
  // A fit would show about a third less of the table's height.
  await expect.poll(viewHeight).toBeCloseTo(zoomed, -1);
});

test('changes how trains run and leaves a car behind', async ({ page, table }) => {
  await page.getByRole('button', { name: 'Options for Blue train' }).click();
  await table.inspector.getByLabel('Blue train speed setting').selectOption('Slow');
  await table.inspector
    .getByLabel('Blue train at switches')
    .selectOption({ label: 'Take turns' });
  await table.inspector.getByLabel('Safe running').check();
  await page.getByRole('button', { name: 'Uncouple last car of Blue train' }).click();
  await expect(table.motionLabels).toHaveText(['running', 'running', 'parked']);

  const layout = activeLayout((await table.exportWorkspace()).workspace);
  expect(layout.safeRunning).toBe(true);
  expect(layout.trains[0]).toMatchObject({ speedMmS: 45, routing: 'alternate' });
  expect(layout.trains.map((train) => train.cars.length)).toEqual([2, 2, 1]);
});
