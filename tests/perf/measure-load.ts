/**
 * Times the first visit to production builds, so two versions can be compared.
 *
 *   npx vite build --outDir /tmp/after
 *   npm run measure:load -- before=/tmp/before after=/tmp/after
 *
 * Builds take turns, each load has an empty cache, and the median is printed.
 * Set RUNS for more loads (7 by default) and E2E_PORT to change the first port.
 */
import path from 'node:path';
import { chromium, type Browser } from '@playwright/test';
import { preview } from 'vite';

interface Marks {
  table?: number;
  moving?: number;
  clicked?: number;
  view3d?: number;
}

declare global {
  interface Window {
    __marks: Marks;
  }
}

const NETWORKS = {
  'local, no throttling': null,
  // The slow 4G profile that Lighthouse uses.
  'slow 4G (1.6 Mbit/s, 150 ms)': {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  },
};
type Network = (typeof NETWORKS)[keyof typeof NETWORKS];

/**
 * Runs in the page. Production builds have no test hook, so this reads each canvas
 * right after the app draws it. The train is the only thing that moves by itself.
 */
function watchCanvases(): void {
  const marks: Marks = {};
  window.__marks = marks;
  const copy = document.createElement('canvas');
  copy.width = 400;
  copy.height = 300;
  const ctx = copy.getContext('2d', { willReadFrequently: true })!;
  /** A hash of what the canvas shows, or null while it is a single colour. */
  const look = (label: string): number | null => {
    const source = document.querySelector<HTMLCanvasElement>(
      `canvas[aria-label="${label}"]`,
    );
    if (!source?.width || !source.checkVisibility()) return null;
    ctx.clearRect(0, 0, copy.width, copy.height);
    ctx.drawImage(source, 0, 0, copy.width, copy.height);
    const pixels = new Uint32Array(
      ctx.getImageData(0, 0, copy.width, copy.height).data.buffer,
    );
    let hash = 0;
    let varied = false;
    for (const pixel of pixels) {
      hash = (Math.imul(hash, 31) + pixel) | 0;
      if (pixel !== pixels[0]) varied = true;
    }
    return varied ? hash : null;
  };
  let last: number | null = null;
  let changes: number[] = [];
  let sampled = 0;
  const check = (frame: number): void => {
    const now = performance.now();
    if (marks.moving === undefined) {
      const hash = look('2D table view');
      // Playwright asks for frames too. Look at each frame once, after it is drawn.
      if (hash === null || frame === sampled) return;
      sampled = frame;
      marks.table ??= now;
      if (last !== null) changes = hash === last ? [] : [...changes, now];
      last = hash;
      // Several changes in a row, so one late layout change does not count.
      if (changes.length === 3) marks.moving = changes[0]!;
    } else if (marks.clicked !== undefined && marks.view3d === undefined) {
      if (look('3D table view') !== null) marks.view3d = now;
    }
  };
  const original = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    original((time) => {
      callback(time);
      check(time);
    });
}

async function visit(browser: Browser, url: string, network: Network) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 560 } });
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    if (network) await cdp.send('Network.emulateNetworkConditions', network);
    let bytes = 0;
    cdp.on('Network.loadingFinished', (event) => (bytes += event.encodedDataLength));
    page.setDefaultTimeout(15_000);
    page.on('pageerror', (error) => console.error(`In the page: ${error.message}`));
    // tsx names functions with a helper that the page does not have.
    await page.addInitScript('globalThis.__name = (fn) => fn;');
    await page.addInitScript(watchCanvases);
    await page.goto(url);
    await page.waitForFunction(() => window.__marks.moving !== undefined);
    const transferred = bytes / 1000;
    await page.evaluate(() => {
      window.__marks.clicked = performance.now();
      document.querySelector<HTMLButtonElement>('[data-action="view3d"]')!.click();
    });
    await page.waitForFunction(() => window.__marks.view3d !== undefined);
    const marks = await page.evaluate(() => ({
      ...window.__marks,
      paint: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? NaN,
    }));
    return {
      'transferred kB': transferred,
      'first paint ms': marks.paint,
      'table drawn ms': marks.table!,
      'train moving ms': marks.moving!,
      '3D after click ms': marks.view3d! - marks.clicked!,
    };
  } finally {
    await context.close();
  }
}

type Result = Awaited<ReturnType<typeof visit>>;

function medians(results: Result[]): Record<string, number> {
  return Object.fromEntries(
    (Object.keys(results[0]!) as (keyof Result)[]).map((key) => {
      const sorted = results.map((item) => item[key]).sort((a, b) => a - b);
      return [key, Math.round(sorted[Math.floor(sorted.length / 2)]!)];
    }),
  );
}

const builds = process.argv.slice(2).map((arg) => {
  const [label, dir] = arg.split('=');
  if (!label || !dir) throw new Error('Give each build as label=directory');
  return { label, outDir: path.resolve(dir) };
});
if (builds.length === 0) builds.push({ label: 'dist', outDir: path.resolve('dist') });
const runs = Number(process.env.RUNS ?? 7);
const firstPort = Number(process.env.E2E_PORT ?? 5283);

const servers = await Promise.all(
  builds.map(({ outDir }, index) =>
    preview({
      configFile: false,
      logLevel: 'warn',
      build: { outDir },
      preview: { host: '127.0.0.1', port: firstPort + index, strictPort: true },
    }),
  ),
);
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  for (const [name, network] of Object.entries(NETWORKS)) {
    const results = builds.map((): Result[] => []);
    // One at a time: loads side by side would slow each other down.
    for (let run = 0; run < runs; run += 1) {
      for (const index of builds.keys()) {
        results[index]!.push(
          await visit(browser, `http://127.0.0.1:${firstPort + index}/`, network),
        );
      }
    }
    console.log(`\n${name}, median of ${runs}`);
    console.table(
      Object.fromEntries(builds.map(({ label }, i) => [label, medians(results[i]!)])),
    );
  }
} finally {
  await browser.close();
  await Promise.all(servers.map((server) => server.close()));
}
