import { listPieceTypes } from '../catalog/catalog';
import { createWorkspace, emptyLayout } from '../layout/document';
import { rebuildConnections } from '../layout/connections';
import {
  defaultCollection,
  quantityOf,
  setQuantity,
  usageRows,
} from '../layout/collection';
import { newId } from '../layout/ids';
import { buildFigureEightLayout, buildOvalLayout } from '../layout/samples';
import { applySnap, findSnap } from '../layout/snap';
import type { Layout, PlacedPiece, WorkspaceDocument } from '../layout/types';
import {
  downloadWorkspace,
  loadWorkspace,
  readWorkspaceFile,
  saveWorkspace,
} from '../persist/storage';
import { advanceTrain, ensureTrain } from '../train/follower';
import { TrackScene } from './scene';

const ROTATE_STEP = Math.PI / 4;

export function startApp(root: HTMLElement): void {
  const saved = loadWorkspace();
  let workspace: WorkspaceDocument =
    saved ?? createWorkspace(buildOvalLayout(), defaultCollection());
  let selectedId: string | null = workspace.layout.pieces[0]?.id ?? null;
  let placingTypeId: string | null = null;
  let ghost: PlacedPiece | null = null;
  let snapOk = false;
  let playing = true;
  let speedMmS = 90;
  let draggingPiece: { id: string; dx: number; dy: number } | null = null;
  let panning: { x: number; y: number } | null = null;
  let lastFrame = performance.now();

  root.innerHTML = `
    <div class="shell">
      <header class="topbar">
        <h1>Track Table</h1>
        <button data-action="oval">Load oval</button>
        <button data-action="figure8">Load figure-8</button>
        <button data-action="new">New layout</button>
        <button data-action="export">Export JSON</button>
        <button data-action="import">Import JSON</button>
        <input data-file type="file" accept="application/json" hidden />
      </header>
      <div class="workspace">
        <aside class="palette">
          <h2>Track pieces</h2>
          <p class="muted">Click a piece, then click the table. Nearby open ends snap together.</p>
          <div class="palette-grid" data-palette></div>
        </aside>
        <main class="stage">
          <canvas data-canvas></canvas>
          <div class="hint">Drag empty space to pan · wheel to zoom · R rotate · F flip · Del remove · Toggle switch in the side panel</div>
        </main>
        <aside class="panel right">
          <h2>Train</h2>
          <div class="stack">
            <div class="row">
              <button data-action="play">Pause</button>
              <label>Speed <input data-speed type="range" min="20" max="240" value="90" /></label>
            </div>
          </div>
          <h2>Selected piece</h2>
          <div class="stack">
            <button data-action="rotate">Rotate 45°</button>
            <button data-action="flip">Flip</button>
            <button data-action="delete">Delete</button>
            <button data-action="toggle-switch">Toggle switch</button>
          </div>
          <h2>My collection</h2>
          <p class="muted">Used / owned. Counts update as you build.</p>
          <table class="usage" data-usage></table>
        </aside>
      </div>
    </div>
  `;

  const canvas = root.querySelector<HTMLCanvasElement>('[data-canvas]')!;
  const palette = root.querySelector<HTMLElement>('[data-palette]')!;
  const usage = root.querySelector<HTMLElement>('[data-usage]')!;
  const fileInput = root.querySelector<HTMLInputElement>('[data-file]')!;
  const playButton = root.querySelector<HTMLButtonElement>('[data-action="play"]')!;
  const speedInput = root.querySelector<HTMLInputElement>('[data-speed]')!;
  const scene = new TrackScene(canvas);

  function layout(): Layout {
    return workspace.layout;
  }

  function setLayout(next: Layout): void {
    workspace = {
      ...workspace,
      layout: ensureTrain({ ...next, connections: rebuildConnections(next.pieces) }),
    };
    persist();
    drawUi();
  }

  function persist(): void {
    saveWorkspace(workspace);
  }

  function selected(): PlacedPiece | undefined {
    return layout().pieces.find((piece) => piece.id === selectedId);
  }

  function drawUi(): void {
    palette.innerHTML = listPieceTypes()
      .map((piece) => {
        const used = layout().pieces.filter((item) => item.typeId === piece.id).length;
        const owned = quantityOf(workspace.collection, piece.id);
        return `<button data-type="${piece.id}" class="${placingTypeId === piece.id ? 'active' : ''}">
          <span>${piece.shortName}${piece.aka ? ` · ${piece.aka}` : ''}</span>
          <span>${used}/${owned}</span>
        </button>`;
      })
      .join('');

    usage.innerHTML = `<tr><th>Piece</th><th>Used</th><th>Own</th></tr>${usageRows(
      workspace.collection,
      layout(),
    )
      .map((row) => {
        const over = row.used > row.owned ? 'over' : '';
        return `<tr class="${over}"><td>${row.name}</td><td>${row.used}</td><td>
          <input data-qty="${row.typeId}" type="number" min="0" value="${row.owned}" style="width:3.5rem" />
        </td></tr>`;
      })
      .join('')}`;
  }

  function placeGhost(world: { x: number; y: number }): void {
    if (!placingTypeId) {
      ghost = null;
      snapOk = false;
      return;
    }
    const type = listPieceTypes().find((piece) => piece.id === placingTypeId)!;
    const moving: PlacedPiece = {
      id: 'ghost',
      typeId: placingTypeId,
      x: world.x,
      y: world.y,
      rotation: ghost?.rotation ?? 0,
      flipped: ghost?.flipped ?? false,
    };
    if (type.defaultSwitch) moving.switchState = type.defaultSwitch;
    const snap = findSnap(moving, layout().pieces, layout().connections);
    ghost = snap ? applySnap(moving, snap) : moving;
    snapOk = Boolean(snap);
  }

  function commitGhost(): void {
    if (!ghost || !placingTypeId) return;
    const placed: PlacedPiece = { ...ghost, id: newId('p') };
    selectedId = placed.id;
    setLayout({ ...layout(), pieces: [...layout().pieces, placed] });
  }

  root.addEventListener('click', async (event) => {
    const target = event.target as HTMLElement;
    const typeButton = target.closest<HTMLButtonElement>('[data-type]');
    if (typeButton) {
      placingTypeId = typeButton.dataset.type ?? null;
      ghost = null;
      drawUi();
      return;
    }
    const action = target.closest<HTMLButtonElement>('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'oval') {
      setLayout(buildOvalLayout());
      scene.fitLayout(layout());
    } else if (action === 'figure8') {
      setLayout(buildFigureEightLayout());
      scene.fitLayout(layout());
    } else if (action === 'new') {
      setLayout(emptyLayout());
    } else if (action === 'export') {
      downloadWorkspace(workspace);
    } else if (action === 'import') {
      fileInput.click();
    } else if (action === 'play') {
      playing = !playing;
      playButton.textContent = playing ? 'Pause' : 'Play';
    } else if (action === 'rotate' && selected()) {
      updateSelected({ rotation: selected()!.rotation + ROTATE_STEP });
    } else if (action === 'flip' && selected()) {
      updateSelected({ flipped: !selected()!.flipped });
    } else if (action === 'delete' && selectedId) {
      setLayout({
        ...layout(),
        pieces: layout().pieces.filter((piece) => piece.id !== selectedId),
      });
      selectedId = layout().pieces[0]?.id ?? null;
    } else if (action === 'toggle-switch' && selected()) {
      toggleSwitch(selected()!);
    }
  });

  root.addEventListener('change', (event) => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.qty) {
      workspace = {
        ...workspace,
        collection: setQuantity(
          workspace.collection,
          input.dataset.qty,
          Number(input.value),
        ),
      };
      persist();
      drawUi();
    }
  });

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    workspace = await readWorkspaceFile(file);
    selectedId = workspace.layout.pieces[0]?.id ?? null;
    persist();
    drawUi();
    scene.fitLayout(layout());
  });

  speedInput.addEventListener('input', () => {
    speedMmS = Number(speedInput.value);
  });

  canvas.addEventListener('pointerdown', (event) => {
    const world = scene.screenToWorld(event.clientX, event.clientY);
    if (event.button === 1 || event.button === 2 || event.shiftKey) {
      panning = { x: event.clientX, y: event.clientY };
      return;
    }
    if (placingTypeId) {
      placeGhost(world);
      commitGhost();
      return;
    }
    const hit = scene.hitPiece(layout(), world.x, world.y);
    if (hit) {
      selectedId = hit.id;
      draggingPiece = { id: hit.id, dx: hit.x - world.x, dy: hit.y - world.y };
    } else {
      selectedId = null;
      panning = { x: event.clientX, y: event.clientY };
    }
  });

  canvas.addEventListener('pointermove', (event) => {
    const world = scene.screenToWorld(event.clientX, event.clientY);
    if (panning) {
      scene.panByPixels(event.clientX - panning.x, event.clientY - panning.y);
      panning = { x: event.clientX, y: event.clientY };
      return;
    }
    if (placingTypeId) {
      placeGhost(world);
      return;
    }
    if (draggingPiece) {
      const pieces = layout().pieces.map((piece) =>
        piece.id === draggingPiece!.id
          ? { ...piece, x: world.x + draggingPiece!.dx, y: world.y + draggingPiece!.dy }
          : piece,
      );
      const moving = pieces.find((piece) => piece.id === draggingPiece!.id)!;
      const others = pieces.filter((piece) => piece.id !== moving.id);
      const snap = findSnap(moving, others, rebuildConnections(others));
      const nextPieces = snap
        ? pieces.map((piece) =>
            piece.id === moving.id ? applySnap(moving, snap) : piece,
          )
        : pieces;
      workspace = {
        ...workspace,
        layout: {
          ...layout(),
          pieces: nextPieces,
          connections: rebuildConnections(nextPieces),
        },
      };
    }
  });

  canvas.addEventListener('pointerup', () => {
    if (draggingPiece) persist();
    draggingPiece = null;
    panning = null;
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      scene.zoomAt(event.clientX, event.clientY, event.deltaY > 0 ? 1.08 : 0.92);
    },
    { passive: false },
  );

  window.addEventListener('keydown', (event) => {
    if (event.key === 'r' || event.key === 'R') {
      if (ghost) ghost = { ...ghost, rotation: ghost.rotation + ROTATE_STEP };
      else if (selected())
        updateSelected({ rotation: selected()!.rotation + ROTATE_STEP });
    } else if (event.key === 'f' || event.key === 'F') {
      if (ghost) ghost = { ...ghost, flipped: !ghost.flipped };
      else if (selected()) updateSelected({ flipped: !selected()!.flipped });
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      if (selectedId) {
        setLayout({
          ...layout(),
          pieces: layout().pieces.filter((piece) => piece.id !== selectedId),
        });
        selectedId = null;
      }
    } else if (event.key === 'Escape') {
      placingTypeId = null;
      ghost = null;
      drawUi();
    }
  });

  window.addEventListener('resize', () => scene.resize());

  function updateSelected(patch: Partial<PlacedPiece>): void {
    if (!selectedId) return;
    setLayout({
      ...layout(),
      pieces: layout().pieces.map((piece) =>
        piece.id === selectedId ? { ...piece, ...patch } : piece,
      ),
    });
  }

  function toggleSwitch(piece: PlacedPiece): void {
    if (!getSwitchable(piece)) return;
    const next =
      piece.typeId === 'switch_y'
        ? piece.switchState === 'right'
          ? 'left'
          : 'right'
        : piece.switchState === 'diverge'
          ? 'main'
          : 'diverge';
    updateSelected({ switchState: next });
  }

  function frame(now: number): void {
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (playing && layout().train) {
      workspace = {
        ...workspace,
        layout: {
          ...layout(),
          train: advanceTrain(layout(), layout().train!, speedMmS * dt),
        },
      };
    }
    scene.render(layout(), selectedId, ghost, snapOk);
    requestAnimationFrame(frame);
  }

  drawUi();
  scene.fitLayout(layout());
  playButton.textContent = 'Pause';
  requestAnimationFrame(frame);
}

function getSwitchable(piece: PlacedPiece): boolean {
  return (
    piece.typeId === 'switch_left' ||
    piece.typeId === 'switch_right' ||
    piece.typeId === 'switch_y'
  );
}
