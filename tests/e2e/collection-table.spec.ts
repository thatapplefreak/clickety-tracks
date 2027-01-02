import { activeLayout, expect, test } from './app';

test('the collection table lists used pieces, and every piece after Show all', async ({
  page,
  table,
}) => {
  const usage = page.locator('[data-usage]');
  const qty = usage.locator('input[data-qty]');
  const layout = activeLayout((await table.exportWorkspace()).workspace);
  const used = new Set(layout.pieces.map((piece) => piece.typeId));
  expect(used.size).toBeGreaterThan(0);
  await expect(qty).toHaveCount(used.size);
  expect(
    (await qty.evaluateAll((inputs) => inputs.map((i) => i.dataset.qty))).sort(),
  ).toEqual([...used].sort());

  const showAll = usage.getByRole('checkbox', { name: 'Show all' });
  await showAll.check();
  expect(await qty.count()).toBeGreaterThan(used.size);

  // The choice survives a reload.
  await page.reload();
  await expect(usage.getByRole('checkbox', { name: 'Show all' })).toBeChecked();
  expect(await qty.count()).toBeGreaterThan(used.size);

  await usage.getByRole('checkbox', { name: 'Show all' }).uncheck();
  await table.clearTable();
  await expect(qty).toHaveCount(0);
  await expect(usage.getByText('No pieces on the table yet')).toBeVisible();
});
