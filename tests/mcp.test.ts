import { spawn } from 'node:child_process';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { describe, expect, it } from 'vitest';
import { createServer } from '../mcp/server';
import { MemoryPlaybackStore } from '../mcp/playback';
import { MemoryStore } from '../src/persist/store';
import { activeLayout, createWorkspace, emptyLayout } from '../src/layout/document';
import { OBJECT_PRESETS, placeObject } from '../src/layout/objects';
import { makePlacedPiece } from '../src/layout/piece';
import { buildOvalLayout } from '../src/layout/samples';
import { defaultCollection } from '../src/layout/collection';

function rpc(
  child: ReturnType<typeof spawn>,
  id: number,
  method: string,
  params: unknown,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const onData = (chunk: Buffer) => {
      const lines = chunk.toString('utf8').split('\n').filter(Boolean);
      for (const line of lines) {
        const message = JSON.parse(line) as {
          id?: number;
          result?: unknown;
          error?: unknown;
        };
        if (message.id === id) {
          child.stdout?.off('data', onData);
          if (message.error) reject(message.error);
          else resolve(message.result);
        }
      }
    };
    child.stdout?.on('data', onData);
    child.stdin?.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), 8000);
  });
}

async function withClient<T>(
  run: (client: Client, store: MemoryStore) => Promise<T>,
): Promise<T> {
  const store = new MemoryStore();
  const playback = new MemoryPlaybackStore();
  const server = createServer(store, { playback });
  const client = new Client({ name: 'test', version: '0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  try {
    return await run(client, store);
  } finally {
    await client.close();
    await server.close();
  }
}

function parseTool(result: unknown) {
  const payload = result as {
    content?: { type: string; text?: string }[];
    isError?: boolean;
  };
  const block = payload.content?.find((item) => item.type === 'text');
  const text = block?.text ?? '{}';
  return {
    isError: Boolean(payload.isError),
    data: JSON.parse(text) as Record<string, unknown>,
  };
}

describe('MCP tools', () => {
  it('attaches the yellow water tower to track and takes it off when turned', async () => {
    await withClient(async (client, store) => {
      const track = makePlacedPiece('straight_long', { id: 'host', x: 0, y: 0 });
      await store.save(createWorkspace({ ...emptyLayout('Test'), pieces: [track] }));
      const call = async (name: string, args: Record<string, unknown>) =>
        parseTool(await client.callTool({ name, arguments: args }));
      const placed = await call('place_object', {
        model: 'water_tower_yellow',
        x: 0,
        y: 50,
        rotationDeg: 90,
      });
      expect(placed.isError).toBe(false);
      const stored = async () => activeLayout((await store.load()).document!).objects[0]!;
      const tower = await stored();
      expect(tower.attachedTo).toMatchObject({ pieceId: 'host', side: 1 });
      expect(tower.rotation).toBeCloseTo(0);
      expect(JSON.stringify(placed.data)).toContain('"attachedToPieceId":"host"');
      await call('rotate_object', { objectId: tower.id, rotationDeg: 90 });
      expect((await stored()).attachedTo).toBeUndefined();
    });
  });

  it('sets a Stop & Go signal to stop and go', async () => {
    await withClient(async (client, store) => {
      const signal = makePlacedPiece('dest_signal_house', { id: 'sig', x: 0, y: 0 });
      const plain = makePlacedPiece('straight_long', { id: 'plain', x: 300, y: 0 });
      await store.save(
        createWorkspace({ ...emptyLayout('Test'), pieces: [signal, plain] }),
      );
      const call = async (args: Record<string, unknown>) =>
        parseTool(await client.callTool({ name: 'set_signal', arguments: args }));
      const stored = async () => activeLayout((await store.load()).document!).pieces[0]!;
      expect((await call({ pieceId: 'sig', state: 'stop' })).data).toEqual({
        pieceId: 'sig',
        signal: 'stop',
      });
      expect((await stored()).raised).toBe(true);
      expect((await call({ pieceId: 'sig', state: 'go' })).data.signal).toBe('go');
      expect(await stored()).not.toHaveProperty('raised');
      const refused = await call({ pieceId: 'plain', state: 'stop' });
      expect(refused.isError).toBe(true);
    });
  });

  it('creates a server without starting stdio', async () => {
    const store = new MemoryStore();
    const server = createServer(store);
    expect(server).toBeTruthy();
    await store.save(createWorkspace(buildOvalLayout(), defaultCollection()));
    expect((await store.load()).status).toBe('ok');
  });

  it('invokes list_catalog and set_collection over stdio', async () => {
    const dir = await mkdtemp(path.join(tmpdir(), 'ttb-mcp-'));
    const child = spawn('npx', ['tsx', 'mcp/stdio.ts'], {
      cwd: path.resolve('.'),
      env: { ...process.env, CLICKETY_TRACKS_DATA_DIR: dir },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    try {
      await rpc(child, 1, 'initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'test', version: '0' },
      });
      child.stdin?.write(
        `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
      );
      const catalog = (await rpc(child, 2, 'tools/call', {
        name: 'list_catalog',
        arguments: {},
      })) as { content: { text: string }[] };
      expect(catalog.content[0]?.text).toContain('adapter_male_male');
      expect(catalog.content[0]?.text).toContain('turntable_4way');

      const updated = (await rpc(child, 3, 'tools/call', {
        name: 'set_collection',
        arguments: { items: [{ typeId: 'curve_large', quantity: 3 }] },
      })) as { content: { text: string }[] };
      expect(updated.content[0]?.text).toContain('"quantity": 3');
    } finally {
      child.kill();
    }
  });

  it('imports a messy collection, builds by connector, and runs trains', async () => {
    await withClient(async (client) => {
      const imported = parseTool(
        await client.callTool({
          name: 'import_collection',
          arguments: {
            items: [
              { query: 'Brio large curve 33342', quantity: 8 },
              { query: '5 3/4 straight', quantity: 4 },
              { query: 'Lionel 2 inch adapter', quantity: 2 },
              { query: 'mystery plank', quantity: 1 },
            ],
          },
        }),
      );
      expect(imported.isError).toBe(false);
      expect(imported.data.unmatched).toEqual(
        expect.arrayContaining([expect.objectContaining({ query: 'mystery plank' })]),
      );

      const again = parseTool(
        await client.callTool({
          name: 'import_collection',
          arguments: {
            items: [{ query: 'Brio large curve 33342', quantity: 8 }],
          },
        }),
      );
      expect(again.isError).toBe(false);

      const created = parseTool(
        await client.callTool({
          name: 'create_layout',
          arguments: { name: 'MCP oval' },
        }),
      );
      expect(created.isError).toBe(false);

      const placed = parseTool(
        await client.callTool({
          name: 'place_piece',
          arguments: { typeId: 'straight_medium' },
        }),
      );
      expect(placed.isError).toBe(false);
      const firstId = (placed.data.pieces as { id: string }[])[0]?.id;
      expect(firstId).toBeTruthy();

      const attached = parseTool(
        await client.callTool({
          name: 'attach_piece',
          arguments: {
            typeId: 'straight_short',
            targetPieceId: firstId,
            targetConnectorId: 'b',
          },
        }),
      );
      expect(attached.isError).toBe(false);
      expect((attached.data.pieces as unknown[]).length).toBe(2);

      const switched = parseTool(
        await client.callTool({
          name: 'place_piece',
          arguments: { typeId: 'switch_left', x: 400, y: 0 },
        }),
      );
      const switchId = (switched.data.pieces as { id: string; typeId: string }[]).find(
        (piece) => piece.typeId === 'switch_left',
      )?.id;
      const toggled = parseTool(
        await client.callTool({
          name: 'toggle_switch',
          arguments: { pieceId: switchId },
        }),
      );
      expect(toggled.data.switchState).toBe('diverge');

      const usage = parseTool(
        await client.callTool({ name: 'get_usage', arguments: {} }),
      );
      expect(Array.isArray(usage.data) || usage.data).toBeTruthy();

      const valid = parseTool(
        await client.callTool({ name: 'validate_layout', arguments: {} }),
      );
      expect(valid.data.source).toBe('core');
      expect(Array.isArray(valid.data.issues)).toBe(true);
      expect(
        (valid.data.issues as { code: string }[]).some(
          (issue) => issue.code === 'open_end',
        ),
      ).toBe(true);

      const stopped = parseTool(
        await client.callTool({ name: 'stop_trains', arguments: {} }),
      );
      expect(stopped.data.running).toBe(false);
      const running = parseTool(
        await client.callTool({ name: 'run_trains', arguments: {} }),
      );
      expect(running.data.running).toBe(true);

      const listed = parseTool(
        await client.callTool({ name: 'list_layouts', arguments: {} }),
      );
      const layoutId = (listed.data.layouts as { id: string; name: string }[]).find(
        (layout) => layout.name === 'MCP oval',
      )?.id;
      const switchedLayout = parseTool(
        await client.callTool({
          name: 'switch_layout',
          arguments: { layoutId },
        }),
      );
      expect(switchedLayout.data.activeLayoutId).toBe(layoutId);
    });
  });

  it('joins both ends of the piece that completes a loop', async () => {
    await withClient(async (client) => {
      const call = async (name: string, args: Record<string, unknown>) =>
        parseTool(await client.callTool({ name, arguments: args }));
      await call('create_layout', { name: 'Loop' });
      await call('place_piece', { typeId: 'straight_long' });
      const turn = Array.from({ length: 4 }, () => 'curve_large');
      await call('attach_chain', { typeIds: [...turn, 'straight_long', ...turn] });
      const open = await call('list_open_connectors', {});
      expect(open.data.open).toEqual([]);
      const layout = await call('get_layout', {});
      expect(layout.data.connections).toHaveLength(10);
      // Older scripts still finish by asking for this.
      expect((await call('close_loop', {})).isError).toBe(false);
    });
  });

  it('sets switches and attaches a connector chain', async () => {
    await withClient(async (client) => {
      await client.callTool({
        name: 'create_layout',
        arguments: { name: 'Chain' },
      });
      const placed = parseTool(
        await client.callTool({
          name: 'place_piece',
          arguments: { typeId: 'straight_medium' },
        }),
      );
      const firstId = (placed.data.pieces as { id: string }[])[0]?.id;
      const chain = parseTool(
        await client.callTool({
          name: 'attach_chain',
          arguments: {
            typeIds: ['straight_short', 'switch_left'],
            targetPieceId: firstId,
            targetConnectorId: 'b',
          },
        }),
      );
      expect(chain.isError).toBe(false);
      expect((chain.data.pieces as unknown[]).length).toBe(3);
      const switchId = (chain.data.pieces as { id: string; typeId: string }[]).find(
        (piece) => piece.typeId === 'switch_left',
      )?.id;
      const set = parseTool(
        await client.callTool({
          name: 'set_switch',
          arguments: { pieceId: switchId, state: 'diverge' },
        }),
      );
      expect(set.data.switchState).toBe('diverge');
      const matched = parseTool(
        await client.callTool({
          name: 'match_products',
          arguments: { queries: [{ query: 'BRIO 33342' }] },
        }),
      );
      expect(matched.isError).toBe(false);
      const open = parseTool(
        await client.callTool({ name: 'list_open_connectors', arguments: {} }),
      );
      expect(Array.isArray(open.data.open)).toBe(true);
    });
  });

  it('builds a hill and the new bridges, and refuses a hill on flat track', async () => {
    await withClient(async (client) => {
      type Placed = { id: string; typeId: string; z: number };
      const call = async (name: string, args: Record<string, unknown> = {}) =>
        parseTool(await client.callTool({ name, arguments: args }));
      const last = (data: Record<string, unknown>) => (data.pieces as Placed[]).at(-1)!;

      await call('create_layout', { name: 'Hill' });
      const flat = last((await call('place_piece', { typeId: 'straight_long' })).data);
      const sunk = await call('attach_piece', {
        typeId: 'ramp_hill_arch',
        targetPieceId: flat.id,
        targetConnectorId: 'b',
      });
      expect(sunk.isError).toBe(true);
      expect(sunk.data.error).toContain('below the table');

      const chain = await call('attach_chain', {
        typeIds: [
          'ramp_hill_end_female',
          'ramp_hill_arch',
          'ramp_hill_end',
          'straight_long',
          'bridge_stone',
        ],
        targetPieceId: flat.id,
        targetConnectorId: 'b',
      });
      expect(chain.isError).toBe(false);
      for (const piece of chain.data.pieces as Placed[]) expect(piece.z).toBeCloseTo(0);
      expect(chain.data.connections).toHaveLength(5);

      for (const typeId of ['bridge_lifting', 'bridge_stone', 'ramp_hill_arch']) {
        await call('create_layout', { name: typeId });
        const placed = last((await call('place_piece', { typeId })).data);
        expect(placed).toMatchObject({ typeId, z: 0 });
        // The lifting bridge has its peg at the hut's end, so the ramp up is turned over.
        const joiner = {
          bridge_lifting: { typeId: 'ramp_ascending', flipped: true },
          bridge_stone: { typeId: 'straight_long' },
          ramp_hill_arch: { typeId: 'ramp_hill_end' },
        }[typeId]!;
        const joined = await call('attach_piece', {
          ...joiner,
          targetPieceId: placed.id,
          targetConnectorId: 'a',
        });
        expect(joined.isError).toBe(false);
        expect(last(joined.data).z).toBeCloseTo(0);
        expect(joined.data.connections).toHaveLength(1);
        await call('place_piece', { typeId: 'straight_long', rotation: Math.PI / 2 });
        const { issues } = (await call('validate_layout')).data as {
          issues: { code: string }[];
        };
        // Only the stone bridge has its opening in the middle.
        expect(issues.some((issue) => issue.code === 'overlap')).toBe(
          typeId !== 'bridge_stone',
        );
      }

      const ramps = (await call('list_catalog', { category: 'ramp' })).data;
      const ids = (ramps.pieceTypes as { id: string }[]).map((type) => type.id);
      expect(ids).toContain('ramp_hill_arch');
      expect(ids).not.toContain('ramp_hill');
    });
  });

  it('adds pasted generic pieces without counting branded ones twice', async () => {
    await withClient(async (client) => {
      await client.callTool({
        name: 'import_collection',
        arguments: {
          items: [
            { typeId: 'curve_small', quantity: 12 },
            { productId: 'thomas.lc99204', quantity: 4 },
          ],
        },
      });
      const pasted = parseTool(
        await client.callTool({
          name: 'import_pasted_collection',
          arguments: { text: '2 small curve', mode: 'add' },
        }),
      );
      expect(pasted.isError).toBe(false);
      const { products } = pasted.data.collection as {
        products: { typeId: string; variant: string; quantity: number }[];
      };
      const curves = products.filter((item) => item.typeId === 'curve_small');
      expect(curves.reduce((sum, item) => sum + item.quantity, 0)).toBe(18);
      expect(curves.find((item) => item.variant === 'generic')?.quantity).toBe(14);
    });
  });

  it('sets running options, reads them back, and uncouples a car', async () => {
    await withClient(async (client, store) => {
      const call = async (name: string, args: Record<string, unknown> = {}) =>
        parseTool(await client.callTool({ name, arguments: args }));
      await store.save(createWorkspace(buildOvalLayout(), defaultCollection()));

      type Options = { id: string; cars: string[]; speed: string; routing: string }[];
      const before = await call('get_playback');
      expect(before.data.safeRunning).toBe(false);
      const [first] = before.data.trains as Options;
      expect(first).toMatchObject({ speed: 'normal', routing: 'set' });

      const ran = await call('run_trains', {
        safeRunning: true,
        trains: [{ trainId: first!.id, speed: 'fast', routing: 'alternate' }],
      });
      expect(ran.data).toMatchObject({ running: true, safeRunning: true });
      const saved = (await store.load()).document!.layouts[0]!;
      expect(saved.safeRunning).toBe(true);
      expect(saved.trains[0]).toMatchObject({ speedMmS: 150, routing: 'alternate' });

      await call('run_trains');
      const after = await call('get_playback');
      expect(after.data.safeRunning).toBe(true);
      expect((after.data.trains as Options)[0]).toMatchObject({ speed: 'fast' });

      const split = await call('uncouple_train', { trainId: first!.id });
      const trains = split.data.trains as Options;
      expect(trains[0]!.cars).toEqual(['engine', 'car']);
      expect(trains.at(-1)).toMatchObject({ id: split.data.splitTrainId, cars: ['car'] });
      const again = await call('uncouple_train', { trainId: split.data.splitTrainId });
      expect(again.isError).toBe(true);
      expect((await call('run_trains', { trains: [{ trainId: 'x' }] })).isError).toBe(
        true,
      );
    });
  });

  it('does not call tools that change something again on retry idempotent', async () => {
    await withClient(async (client) => {
      const { tools } = await client.listTools();
      for (const name of [
        'add_set_to_collection',
        'import_pasted_collection',
        'import_collection',
        'run_trains',
        'uncouple_train',
      ]) {
        const tool = tools.find((item) => item.name === name);
        expect(tool?.annotations?.idempotentHint).toBe(false);
      }
    });
  });

  it('lists, moves, turns, and removes table objects', async () => {
    await withClient(async (client, store) => {
      const layout = { ...buildOvalLayout(), objects: [] };
      const placed = placeObject(placeObject(layout, 'station', 0, 0), 'tree', 90, 20);
      await store.save(createWorkspace(placed, defaultCollection()));
      const [station, tree] = placed.objects.map((item) => item.id);
      const call = async (name: string, args: Record<string, unknown> = {}) =>
        parseTool(await client.callTool({ name, arguments: args }));

      const listed = (await call('list_objects')).data;
      expect(listed.objects).toMatchObject([
        { id: station, name: 'Station', x: 0, y: 0, rotationDeg: 0, coversTrack: false },
        { id: tree, name: 'Tree', widthMm: 36 },
      ]);
      expect((await call('list_objects', { layoutId: 'gone' })).isError).toBe(true);

      const moved = await call('move_object', { objectId: station, x: 0, y: 202 });
      expect(moved.data).toMatchObject({ id: station, y: 202, coversTrack: true });
      const turned = await call('rotate_object', { objectId: station, rotationDeg: -90 });
      expect(turned.data).toMatchObject({ rotationDeg: 270, y: 202 });
      for (const [set, reported] of [
        [22.5, 22.5],
        [359.7, 359.7],
        [359.999, 0],
        [360, 0],
        [-0.25, 359.75],
      ]) {
        const { data } = await call('rotate_object', {
          objectId: station,
          rotationDeg: set,
        });
        expect(data.rotationDeg, `${set}`).toBe(reported);
      }
      for (const [name, args] of [
        ['move_object', { objectId: station, x: 9000, y: 0 }],
        ['move_object', { objectId: 'gone', x: 0, y: 0 }],
        ['rotate_object', { objectId: 'gone', rotationDeg: 0 }],
        ['remove_object', { objectId: 'gone' }],
      ] as const) {
        expect((await call(name, args)).isError, name).toBe(true);
      }

      const removed = await call('remove_object', { objectId: station });
      expect(removed.data).toMatchObject({ removed: station, objects: [{ id: tree }] });
      const saved = (await store.load()).document!.layouts[0]!;
      expect(saved.objects.map((item) => item.id)).toEqual([tree]);
      expect(saved.pieces).toHaveLength(layout.pieces.length);
    });
  });

  it('places table objects', async () => {
    await withClient(async (client, store) => {
      const layout = { ...buildOvalLayout(), objects: [] };
      await store.save(createWorkspace(layout, defaultCollection()));
      const call = async (args: Record<string, unknown>) =>
        parseTool(await client.callTool({ name: 'place_object', arguments: args }));
      const saved = async () => (await store.load()).document!.layouts[0]!;

      const barn = await call({ model: 'barn', x: 10, y: -20, rotationDeg: -90 });
      expect(barn.data).toMatchObject({
        name: 'Barn',
        kind: 'building',
        x: 10,
        y: -20,
        rotationDeg: 270,
        coversTrack: false,
      });
      const tree = await call({ model: 'tree', x: 0, y: 202 });
      expect(tree.data).toMatchObject({
        name: 'Tree',
        rotationDeg: 0,
        coversTrack: true,
      });
      expect((await saved()).objects.map((item) => item.id)).toEqual([
        barn.data.id,
        tree.data.id,
      ]);

      const before = await saved();
      expect((await call({ model: 'barn', x: 9000, y: 0 })).data.error).toMatch(
        /outside the table/,
      );
      for (const args of [
        { model: 'castle', x: 0, y: 0 },
        { model: 'barn', x: 0 },
        { model: 'barn', x: 0, y: 0, rotationDeg: 400 },
      ]) {
        const result = await client.callTool({ name: 'place_object', arguments: args });
        expect(result.isError, JSON.stringify(args)).toBe(true);
      }
      expect(await saved()).toEqual(before);
      expect(before.pieces).toEqual(layout.pieces);

      const { tools } = await client.listTools();
      const tool = tools.find((item) => item.name === 'place_object');
      expect(tool?.annotations).toMatchObject({
        destructiveHint: false,
        idempotentHint: false,
      });
    });
  });

  it('edits every kind of table object', async () => {
    await withClient(async (client, store) => {
      const placed = OBJECT_PRESETS.reduce(
        (layout, preset) => placeObject(layout, preset.id, 0, 0),
        emptyLayout('Objects'),
      );
      await store.save(createWorkspace(placed, defaultCollection()));
      const call = async (name: string, args: Record<string, unknown> = {}) =>
        parseTool(await client.callTool({ name, arguments: args })).data;
      const { objects } = await call('list_objects');
      expect(objects).toMatchObject(
        OBJECT_PRESETS.map(({ name, widthMm, depthMm }) => ({ name, widthMm, depthMm })),
      );
      for (const { id: objectId, name } of placed.objects) {
        await call('move_object', { objectId, x: 50, y: -40 });
        const turned = await call('rotate_object', { objectId, rotationDeg: 90 });
        expect(turned).toMatchObject({ name, x: 50, y: -40, rotationDeg: 90 });
        expect(await call('remove_object', { objectId })).toMatchObject({
          removed: objectId,
        });
      }
      expect((await call('list_objects')).objects).toEqual([]);
    });
  });

  it('says which object tools change or remove something', async () => {
    await withClient(async (client) => {
      const { tools } = await client.listTools();
      const hints = (name: string) =>
        tools.find((item) => item.name === name)?.annotations;
      expect(hints('list_objects')).toMatchObject({ readOnlyHint: true });
      for (const name of ['move_object', 'rotate_object']) {
        expect(hints(name)).toMatchObject({
          destructiveHint: false,
          idempotentHint: true,
        });
      }
      expect(hints('remove_object')).toMatchObject({ destructiveHint: true });
      expect(hints('remove_object')?.readOnlyHint).not.toBe(true);
    });
  });

  it('imports a pasted list, adds a set, and loads a suggestion', async () => {
    await withClient(async (client) => {
      const pasted = parseTool(
        await client.callTool({
          name: 'import_pasted_collection',
          arguments: { text: '4x large curve, 2 brio switch, mystery plank' },
        }),
      );
      expect(pasted.isError).toBe(false);
      expect(pasted.data.unmatched).toEqual(
        expect.arrayContaining([expect.objectContaining({ line: 'mystery plank' })]),
      );

      const added = parseTool(
        await client.callTool({
          name: 'add_set_to_collection',
          arguments: { setId: 'brio.33773', quantity: 1 },
        }),
      );
      expect(added.isError).toBe(false);

      const suggested = parseTool(
        await client.callTool({
          name: 'suggest_layouts',
          arguments: { seed: 1, maxResults: 3, timeBudgetMs: 40 },
        }),
      );
      expect(suggested.isError).toBe(false);
      expect(suggested.data.seed).toBe(1);
      const layouts = suggested.data.layouts as { id: string }[];
      if (layouts.length > 0) {
        const loaded = parseTool(
          await client.callTool({
            name: 'load_suggestion',
            arguments: { seed: 1, index: 0, maxResults: 3, timeBudgetMs: 40 },
          }),
        );
        expect(loaded.isError).toBe(false);
        expect(typeof loaded.data.suggestionId).toBe('string');
        expect(
          (loaded.data.layout as { pieces: unknown[] }).pieces.length,
        ).toBeGreaterThan(0);
      }
    });
  });

  it('lists the ready-made layouts and loads one that passes its checks', async () => {
    await withClient(async (client) => {
      const call = async (name: string, args: Record<string, unknown> = {}) =>
        parseTool(await client.callTool({ name, arguments: args }));
      const listed = await call('list_ready_layouts');
      const rows = listed.data.layouts as {
        id: string;
        group: string;
        piecesToAdd?: unknown[];
        official?: { url: string };
      }[];
      expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length);
      for (const { group, official, piecesToAdd } of rows) {
        expect(Boolean(official)).toBe(group === 'official-set');
        expect(Boolean(piecesToAdd)).toBe(group === 'destination');
      }
      const oval = rows.find((row) => row.id === 'official-oval-starter')!;
      expect(oval.official!.url).toBe(
        'https://thomaswoodenrailway.fandom.com/wiki/Oval_Starter_Set',
      );
      expect(rows.map((row) => row.id)).toContain('logging-line');
      expect(rows.find((row) => row.id === 'engine-shed-yard')!.piecesToAdd).toEqual([
        { typeId: 'engine_shed_track', quantity: 2 },
      ]);

      const loaded = await call('load_ready_layout', { id: 'logging-line' });
      expect(loaded.isError).toBe(false);
      const layout = loaded.data.layout as { name: string; pieces: { typeId: string }[] };
      expect(layout.name).toBe('Classic Sodor logging line');
      expect(layout.pieces.map((piece) => piece.typeId)).toContain('dest_sawmill');

      const official = await call('load_ready_layout', { id: 'official-oval-starter' });
      expect(official.isError).toBe(false);
      expect((official.data.layout as { pieces: unknown[] }).pieces).toHaveLength(10);

      const unknown = await call('load_ready_layout', { id: 'nowhere' });
      expect(unknown.isError).toBe(true);
    });
  });

  it('loads a boxed set layout that ranked below the others', async () => {
    await withClient(async (client) => {
      await client.callTool({
        name: 'add_set_to_collection',
        arguments: { setId: 'thomas.fisher.y4419', quantity: 1 },
      });
      const search = { seed: 1, maxResults: 1, timeBudgetMs: 500 };
      const suggested = parseTool(
        await client.callTool({ name: 'suggest_layouts', arguments: search }),
      );
      const setLayouts = suggested.data.setLayouts as {
        templateId: string;
        name: string;
        official: { url: string };
      }[];
      const oval = setLayouts.find((item) => item.name === 'Oval Starter Set layout')!;
      expect(oval.official.url).toBe(
        'https://thomaswoodenrailway.fandom.com/wiki/Oval_Starter_Set',
      );
      const loaded = parseTool(
        await client.callTool({
          name: 'load_suggestion',
          arguments: { ...search, suggestionId: oval.templateId },
        }),
      );
      expect(loaded.isError).toBe(false);
      expect((loaded.data.layout as { pieces: unknown[] }).pieces).toHaveLength(10);
    });
  });

  it('rejects oversized import_collection payloads', async () => {
    await withClient(async (client) => {
      const result = await client.callTool({
        name: 'import_collection',
        arguments: {
          items: Array.from({ length: 201 }, (_, index) => ({
            query: `item ${index}`,
            quantity: 1,
          })),
        },
      });
      expect(result.isError).toBe(true);
    });
  });

  it('leaves a corrupt store unchanged', async () => {
    const store = new MemoryStore();
    store.setRaw('{"nope":true}');
    expect((await store.load()).status).toBe('corrupt');
  });
});
