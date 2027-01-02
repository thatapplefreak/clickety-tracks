#!/usr/bin/env node
// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Contact sheet for one batch of catalog vehicles: each vehicle drawn in 3D with the
 * table's own meshes, next to its collection photo when there is one.
 *
 *   node scripts/render-vehicle-batch.mjs --batch 3 --photos ~/photos --out batch-3.png
 *
 * A photo is found by the vehicle's id or one of its source item ids as the file name,
 * in any case, as .jpg, .jpeg, .png or .webp (`thomas.jpg`, `ITEM-0042.png`).
 * Options: --columns <n> (default 2), --scale <n> device pixels per CSS pixel (2).
 */
import { readdirSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));

const { values } = parseArgs({
  options: {
    batch: { type: 'string' },
    photos: { type: 'string' },
    out: { type: 'string' },
    columns: { type: 'string', default: '2' },
    scale: { type: 'string', default: '2' },
    help: { type: 'boolean', short: 'h' },
  },
});

if (values.help || !values.batch || !values.out) {
  console.log(
    'Usage: node scripts/render-vehicle-batch.mjs --batch <1-9> --out <file.png> [--photos <dir>] [--columns 2] [--scale 2]',
  );
  process.exit(values.help ? 0 : 1);
}

const batch = Number(values.batch);
if (!Number.isInteger(batch) || batch < 1 || batch > 9) {
  console.error(`--batch must be a number from 1 to 9, not ${values.batch}.`);
  process.exit(1);
}
const columns = Math.max(1, Number(values.columns) || 2);
const scale = Math.max(1, Number(values.scale) || 2);
const out = path.resolve(values.out);

const PHOTO_TYPES = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp' };

/** Photos in the folder by lower-case name without extension. */
function photoIndex(dir) {
  const index = new Map();
  if (!dir) return index;
  let names;
  try {
    names = readdirSync(dir);
  } catch {
    console.warn(`No photos: cannot read ${dir}`);
    return index;
  }
  for (const name of names) {
    const ext = path.extname(name).toLowerCase();
    if (!(ext in PHOTO_TYPES)) continue;
    const key = path.basename(name, path.extname(name)).toLowerCase();
    if (!index.has(key)) index.set(key, path.join(dir, name));
  }
  return index;
}

function photoFor(index, vehicle) {
  for (const key of [vehicle.id, ...vehicle.sourceItemIds]) {
    const file = index.get(String(key).toLowerCase());
    if (!file) continue;
    const type = PHOTO_TYPES[path.extname(file).toLowerCase()];
    return `data:image/${type};base64,${readFileSync(file).toString('base64')}`;
  }
  return null;
}

const escape = (text) =>
  String(text).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

function sheetHtml(vehicles, photos) {
  const cards = vehicles
    .map((vehicle) => {
      const photo = photoFor(photos, vehicle);
      const meta = [vehicle.maker, vehicle.itemNumber, vehicle.role]
        .filter(Boolean)
        .map(escape)
        .join(' · ');
      const owned =
        vehicle.ownedQuantity > 0
          ? `<span class="owned">×${vehicle.ownedQuantity} owned</span>`
          : '';
      return `<figure class="card">
  <div class="pair">
    <div class="cell"><img src="${vehicle.image}" alt="3D model of ${escape(vehicle.name)}" /><span class="tag">3D model</span></div>
    <div class="cell">${
      photo
        ? `<img class="photo" src="${photo}" alt="Photo of ${escape(vehicle.name)}" />`
        : '<div class="nophoto">No collection photo</div>'
    }<span class="tag">Collection photo</span></div>
  </div>
  <figcaption>
    <strong>${escape(vehicle.name)}</strong> ${owned}
    <code>${escape(vehicle.id)}</code>
    <span class="meta">${meta} · ${vehicle.lengthMm}×${vehicle.widthMm}×${vehicle.heightMm} mm</span>
  </figcaption>
</figure>`;
    })
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
  body { margin: 0; padding: 32px; background: #faf8f4; font: 15px/1.35 system-ui, sans-serif; color: #2a2520; }
  h1 { margin: 0 0 20px; font-size: 24px; }
  .grid { display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: 20px; }
  .card { margin: 0; padding: 12px; background: #fff; border: 1px solid #e2dcd2; border-radius: 14px; }
  .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .cell { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: #f4f1ea; }
  .cell img { width: 100%; height: 100%; display: block; object-fit: contain; }
  .cell img.photo { object-fit: cover; }
  .nophoto { display: grid; place-items: center; height: 100%; color: #9a9186; }
  .tag { position: absolute; left: 8px; top: 8px; padding: 2px 8px; border-radius: 99px; background: rgb(255 255 255 / 0.85); font-size: 12px; }
  figcaption { display: grid; gap: 2px; padding: 10px 2px 0; }
  figcaption code { color: #6b6258; font-size: 13px; }
  .meta { color: #6b6258; font-size: 13px; }
  .owned { justify-self: start; margin-left: 0; padding: 0 8px; border-radius: 99px; background: #e4efe7; color: #2e6b45; font-size: 12px; }
  .empty { color: #6b6258; }
</style></head><body>
<h1>Vehicle catalog · batch ${batch} · ${vehicles.length} ${vehicles.length === 1 ? 'vehicle' : 'vehicles'}</h1>
${vehicles.length ? `<div class="grid">${cards}</div>` : `<p class="empty">Batch ${batch} has no vehicles yet.</p>`}
</body></html>`;
}

// Keep a developer's MCP workspace file and Vite cache apart from this run, as e2e does.
process.env.CLICKETY_TRACKS_DATA_DIR ??= path.join(
  repoRoot,
  'node_modules/.cache/vehicle-sheet-data',
);
process.env.CLICKETY_TRACKS_VITE_CACHE_DIR ??= path.join(
  repoRoot,
  'node_modules/.cache/vehicle-sheet-vite',
);

const server = await createServer({
  root: repoRoot,
  logLevel: 'error',
  server: { host: '127.0.0.1', port: 0, strictPort: false },
});
let browser;
try {
  await server.listen();
  const address = server.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 5173;
  browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  page.on('pageerror', (error) => console.error(`Page error: ${error.message}`));
  await page.goto(`http://127.0.0.1:${port}/scripts/vehicle-sheet.html`);
  await page.waitForSelector('body[data-ready="true"]', {
    state: 'attached',
    timeout: 60_000,
  });
  const vehicles = await page.evaluate((n) => window.renderVehicleBatch(n), batch);
  const photos = photoIndex(values.photos && path.resolve(values.photos));
  const missing = vehicles.filter((vehicle) => !photoFor(photos, vehicle));

  const sheet = await browser.newPage({
    viewport: { width: 760 * columns + 64, height: 800 },
    deviceScaleFactor: scale,
  });
  await sheet.setContent(sheetHtml(vehicles, photos), { waitUntil: 'load' });
  mkdirSync(path.dirname(out), { recursive: true });
  await sheet.screenshot({ path: out, fullPage: true });
  console.log(
    `Batch ${batch}: ${vehicles.length} vehicles, ${vehicles.length - missing.length} with photos -> ${out}`,
  );
  if (values.photos && missing.length) {
    console.log(`No photo for: ${missing.map((vehicle) => vehicle.id).join(', ')}`);
  }
} finally {
  await browser?.close();
  await server.close();
}
