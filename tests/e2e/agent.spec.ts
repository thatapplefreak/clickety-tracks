import { expect, test } from './app';

test('an agent builds on the open table through the page API', async ({
  page,
  table,
}) => {
  const result = await page.evaluate(async () => {
    const api = window.clicketyTracks!;
    const names = (await api.tools()).map((tool) => tool.name);
    await api.call('create_layout', { name: 'From an agent' });
    await api.call('place_piece', { typeId: 'curve_large' });
    const error = await api.call('place_piece', { typeId: 7 }).catch(String);
    return { names, error };
  });
  expect(result.names).toContain('attach_piece');
  expect(result.error).toContain('Invalid input for place_piece. typeId');
  await expect(page.getByLabel('Active layout').locator('option:checked')).toHaveText(
    'From an agent',
  );
  const pieces = () => page.evaluate(() => window.__trainTable!.layout().pieces.length);
  expect(await pieces()).toBe(1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect.poll(pieces).toBe(0);

  // The change is saved like any other.
  await page.reload();
  await expect(page.getByLabel('Active layout').locator('option:checked')).toHaveText(
    'From an agent',
  );
  await expect(table.canvas2d).toBeVisible();
});

test('copies a prompt, and loads a pasted layout', async ({ page, context, table }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await table.moreCommand('Use with AI');
  const dialog = page.getByRole('dialog', { name: 'Use with AI' });
  await dialog.getByRole('button', { name: 'Copy prompt' }).click();
  await expect(dialog.getByRole('status')).toHaveText(/^Copied/);
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain('clicketyTracks.call');

  const box = dialog.getByLabel('Layout JSON');
  const load = dialog.getByRole('button', { name: 'Load layout' });
  await box.fill('{"pieces": [{"typeId": "rocket", "x": 0, "y": 0}]}');
  await load.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    'Could not load the layout. Piece 1 has an unknown track type "rocket".',
  );
  await box.fill('not json');
  await load.click();
  await expect(dialog.getByRole('alert')).toHaveText(
    /Check that you copied the entire layout/,
  );

  const active = page.getByLabel('Active layout').locator('option:checked');
  const before = (await active.textContent())!;
  // The guide's own example, as a chat would show it.
  const guide = await (await page.request.get('/llms.txt')).text();
  await box.fill(/```json\n[^]*?```/.exec(guide)![0]);
  await load.click();
  await expect(dialog).toBeHidden();
  await expect(active).toHaveText('Circle');
  await expect(page.getByText('Loaded Circle. Undo takes it back.')).toBeVisible();
  expect(
    await page.evaluate(() => window.__trainTable!.layout().connections.length),
  ).toBe(8);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(active).toHaveText(before);
});

test('opens the AI dialog from Settings', async ({ page, table }) => {
  await table.moreCommand('Settings');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await settings.getByRole('button', { name: 'Use with AI' }).click();
  await expect(settings).toBeHidden();
  const dialog = page.getByRole('dialog', { name: 'Use with AI' });
  await expect(dialog.getByLabel('Prompt for an AI')).toHaveValue(/40 mm wooden track/);
  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toBeHidden();
});

test('gives every control a name', async ({ page, table }) => {
  await page.getByRole('button', { name: 'Options for' }).first().click();
  await table.moreCommand('Use with AI');
  const unnamed = await page.evaluate(() =>
    [...document.querySelectorAll('button, input, select, textarea, a[href], canvas')]
      .filter((node) => node.getAttribute('aria-hidden') !== 'true')
      .filter((node) => {
        const labels = (node as HTMLInputElement).labels;
        const text =
          node.getAttribute('aria-label') ??
          (labels?.length ? labels[0]!.textContent : node.textContent);
        return !text?.trim();
      })
      .map((node) => node.outerHTML.slice(0, 120)),
  );
  expect(unnamed).toEqual([]);
});
