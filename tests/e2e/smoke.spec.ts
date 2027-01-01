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
