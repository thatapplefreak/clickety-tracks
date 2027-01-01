# Performance

The newest numbers come first. The older ones below them show what loading the 3D view on demand changed.

## 2027-01-01

"31 Dec" is commit `e03e494`, the build the older numbers below describe. "Base" is commit `64babce`, and "Now" adds the moving lifting bridge to it. All three were built and measured again together.

JavaScript in kB, as Vite reports it.

|                                  | 31 Dec raw | 31 Dec gzip | Base raw | Base gzip | Now raw | Now gzip |
| -------------------------------- | ---------: | ----------: | -------: | --------: | ------: | -------: |
| First load                       |      924.9 |       241.9 |    952.0 |     252.5 |   957.3 |    254.4 |
| Loaded when 3D is opened         |       63.7 |        20.6 |     80.7 |      27.7 |    82.6 |     28.5 |
| Loaded for ready-made layouts    |          – |           – |     17.4 |       5.7 |    17.4 |      5.7 |
| Largest chunk (Vite warns > 500) |      359.4 |        85.9 |    359.5 |      86.0 |   359.5 |     86.0 |

The first load now:

| Chunk            |   Raw | Gzip | Contents                                                      |
| ---------------- | ----: | ---: | ------------------------------------------------------------- |
| `three-renderer` | 359.5 | 86.0 | Three.js WebGL renderer                                       |
| `three-core`     | 236.6 | 63.9 | Three.js geometry, materials, and maths                       |
| `index`          | 173.6 | 55.6 | The editor                                                    |
| `zod`            |  89.1 | 24.9 | Checks saved and imported workspaces                          |
| `connections`    |  73.6 | 15.0 | Catalog and geometry code that the 2D and 3D views share      |
| `objects`        |  17.2 |  6.2 | Table objects and the lifting bridge, shared with the 3D view |
| `document`       |   7.7 |  2.9 | Workspace format, shared with the ready-made layouts          |

First visit, measured as in the 31 December section below. Median of 7 loads, in milliseconds.

| Network                     | Build  | First paint | 2D table drawn | Train moving | 3D drawn after click |
| --------------------------- | ------ | ----------: | -------------: | -----------: | -------------------: |
| Local, no throttling        | 31 Dec |         308 |            192 |          303 |                  129 |
| Local, no throttling        | Base   |         344 |            210 |          342 |                  158 |
| Local, no throttling        | Now    |         344 |            206 |          341 |                  153 |
| Slow 4G, 1.6 Mbit/s, 150 ms | 31 Dec |        1788 |           1692 |         1786 |                  352 |
| Slow 4G, 1.6 Mbit/s, 150 ms | Base   |        1908 |           1771 |         1905 |                  424 |
| Slow 4G, 1.6 Mbit/s, 150 ms | Now    |        1896 |           1767 |         1901 |                  430 |

- The lifting bridge adds 1.9 kB gzip to the first load and 0.8 kB to the 3D view. The times do not show it.
- Since 31 December the first load has grown by 12.5 kB gzip, and first paint on slow 4G is about 0.1 s later.

## 2026-12-31

Measured on 2026-12-31. "Before" is commit `8a9c487`. "After" loads the 3D view on demand and splits the libraries into their own chunks.

### Bundle size

JavaScript in kB, as Vite reports it.

|                                  | Before raw | Before gzip | After raw | After gzip |
| -------------------------------- | ---------: | ----------: | --------: | ---------: |
| First load                       |      985.9 |       259.8 |     925.1 |      242.1 |
| Loaded when 3D is opened         |          – |           – |      63.8 |       20.6 |
| Largest chunk (Vite warns > 500) |      985.9 |       259.8 |     359.4 |       85.9 |

The first load after the change:

| Chunk            |   Raw | Gzip | Contents                                                 |
| ---------------- | ----: | ---: | -------------------------------------------------------- |
| `three-renderer` | 359.4 | 85.9 | Three.js WebGL renderer                                  |
| `three-core`     | 236.5 | 63.8 | Three.js geometry, materials, and maths                  |
| `index`          | 170.5 | 53.3 | The editor                                               |
| `zod`            |  89.1 | 24.9 | Checks saved and imported workspaces                     |
| `connections`    |  69.6 | 14.0 | Catalog and geometry code that the 2D and 3D views share |

**The first load is only about 7% smaller, because the 2D table is also drawn with Three.js** (`src/editor/scene.ts`). Three.js is about 150 kB of the 242 kB gzip. Drawing the 2D table with the Canvas 2D API instead would take it out of the first load, leaving about 92 kB. That is a rewrite of the 2D renderer and has not been done.

The library chunks do not make a first visit smaller. They keep the same file name until the library changes, so a returning visitor can reuse them after an app release if the host allows long caching of `/assets`.

### First visit

Median of 7 loads with an empty cache, in headless Chromium at 1000 × 560 with software WebGL. Times are in milliseconds from the start of navigation, except the last column.

| Network                     | Build  | First paint | 2D table drawn | Train moving | 3D drawn after click |
| --------------------------- | ------ | ----------: | -------------: | -----------: | -------------------: |
| Local, no throttling        | Before |         328 |            231 |          323 |                   78 |
| Local, no throttling        | After  |         288 |            182 |          280 |                  127 |
| Slow 4G, 1.6 Mbit/s, 150 ms | Before |        1872 |           1772 |         1866 |                   77 |
| Slow 4G, 1.6 Mbit/s, 150 ms | After  |        1780 |           1676 |         1771 |                  353 |

- "2D table drawn" is when the app finishes drawing the canvas. The browser shows it a moment later, which is why first paint is the larger number.
- The first switch to 3D is now slower, as its code is fetched then. The view shows "Loading 3D view…" meanwhile. Later switches do not load anything.
- Compare times only within one machine and one run.

## Measure again

```bash
npx vite build --outDir /tmp/before   # on the old commit
npx vite build --outDir /tmp/after    # on the new one
npm run measure:load -- before=/tmp/before after=/tmp/after
```

It takes about a minute. `RUNS=3` is quicker and less steady.

## What keeps it this way

- `tests/bundle.test.ts` builds the app and fails if a chunk passes 500 kB, if code only the 3D view uses gets into the first load, or if the test hook ships.
- Import from `src/editor/scene3d.ts` or `src/render3d` with `import type` in the 2D editor. A normal import of the view would put it back in the first load.
