// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createServer } from '../mcp/server';
import { startAgentAccess } from '../src/agent';
import { importLayoutText } from '../src/agent/import-layout';
import { createPageApi } from '../src/agent/page-api';
import { agentPrompt } from '../src/agent/prompt';
import { createAgentTools } from '../src/agent/tools';
import type { AgentTool } from '../src/agent/types';
import { registerWebMcp } from '../src/agent/webmcp';
import { getPieceType } from '../src/catalog/catalog';
import { EditorRuntime } from '../src/editor/runtime';
import { quantityOf } from '../src/layout/collection';
import { createWorkspace, emptyLayout, MAX_LAYOUTS } from '../src/layout/document';
import { buildOvalLayout } from '../src/layout/samples';
import type { Layout } from '../src/layout/types';
import { MemoryStore } from '../src/persist/store';

// WebGL is not available here. Everything else is the real editor.
vi.mock('../src/editor/scene', async () => {
  const { createFakeEditorScene } = await import('./fakes/editor-scene');
  return { TrackScene: createFakeEditorScene().TrackScene };
});

let app: EditorRuntime;
let tools: AgentTool[];

const call = (name: string, input?: unknown) =>
  tools.find((tool) => tool.name === name)!.run(input) as Promise<never>;

beforeEach(async () => {
  localStorage.clear();
  vi.stubGlobal('requestAnimationFrame', () => 0);
  const root = document.createElement('div');
  document.body.replaceChildren(root);
  app = await EditorRuntime.create(root);
  app.start();
  tools = createAgentTools(app);
});
afterEach(() => vi.unstubAllGlobals());

describe('agent tools', () => {
  it('have the names and schemas of the MCP tools, and a few more', async () => {
    const server = createServer(new MemoryStore());
    const client = new Client({ name: 'test', version: '0' });
    const [near, far] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(far), client.connect(near)]);
    const mcp = (await client.listTools()).tools;
    await client.close();
    await server.close();

    const byName = new Map(tools.map((tool) => [tool.name, tool]));
    for (const tool of mcp) {
      const { $schema: _dialect, ...schema } = tool.inputSchema;
      expect(byName.get(tool.name)?.inputSchema, tool.name).toEqual(schema);
      byName.delete(tool.name);
    }
    expect([...byName.keys()]).toEqual(['update_piece', 'import_layout', 'undo']);
  });

  it('builds on the open table, saves it, and can be undone step by step', async () => {
    const first = app.layout();
    await call('create_layout', { name: 'Loop' });
    await call('place_piece', { typeId: 'curve_large' });
    await call('attach_chain', { typeIds: Array(7).fill('curve_large') });
    expect(app.layout().name).toBe('Loop');
    expect(app.layout().pieces).toHaveLength(8);
    expect(app.layout().connections).toHaveLength(8);
    const saved = await app.store.load();
    expect(saved.document?.activeLayoutId).toBe(app.layout().id);

    await call('undo');
    expect(app.layout().pieces).toHaveLength(1);
    await app.applyUndo();
    expect(app.layout().pieces).toHaveLength(0);
    await app.applyUndo();
    expect(app.workspace.layouts).toEqual([first]);
    for (let step = 0; step < 3; step += 1) await app.applyRedo();
    expect(app.layout().pieces).toHaveLength(8);
  });

  it('undoes a collection change and a replaced workspace', async () => {
    const owned = quantityOf(app.workspace.collection, 'curve_large');
    await call('set_collection', { items: [{ typeId: 'curve_large', quantity: 99 }] });
    expect(quantityOf(app.workspace.collection, 'curve_large')).toBe(99);
    await app.applyUndo();
    expect(quantityOf(app.workspace.collection, 'curve_large')).toBe(owned);

    const before = app.workspace.layouts;
    const other = createWorkspace(buildOvalLayout());
    await call('import_workspace', { json: JSON.stringify(other) });
    expect(app.layout().id).toBe(other.activeLayoutId);
    await app.applyUndo();
    expect(app.workspace.layouts).toEqual(before);
  });

  it('moves a piece, and leaves no undo step when a call fails', async () => {
    await call('create_layout', { name: 'One' });
    await call('place_piece', { typeId: 'straight_long' });
    const { id } = app.layout().pieces[0]!;
    await expect(
      call('update_piece', { pieceId: id, x: 50, rotation: 1 }),
    ).resolves.toMatchObject({ id, x: 50, rotation: 1 });
    await app.applyUndo();
    expect(app.layout().pieces[0]!.x).toBe(0);

    const before = app.workspace;
    await expect(call('update_piece', { pieceId: 'no', x: 1 })).rejects.toThrow(
      'Piece not found',
    );
    await expect(call('place_piece', { typeId: 'nope' })).rejects.toThrow('nope');
    await expect(call('place_piece', {})).rejects.toThrow(
      /^Invalid input for place_piece. typeId: /,
    );
    await expect(call('place_piece', 'text')).rejects.toThrow('Invalid input');
    expect(app.workspace).toBe(before);
  });

  it('derails a train when its track is removed', async () => {
    const { pieceId } = app.trains[0]!;
    await call('remove_piece', { pieceId });
    expect(app.trains[0]!.motion).toBe('derailing');
  });

  it('starts and stops the trains', async () => {
    await call('stop_trains');
    expect(app.playing).toBe(false);
    await expect(call('get_playback')).resolves.toMatchObject({ running: false });
    const trainId = app.layout().trains[0]!.id;
    await call('run_trains', { trains: [{ trainId, speed: 'fast' }] });
    expect(app.playing).toBe(true);
    expect(app.trains[0]!.speedMmS).toBe(app.layout().trains[0]!.speedMmS);
  });

  it('refuses a change that could not be loaded again', async () => {
    for (let count = app.workspace.layouts.length; count < MAX_LAYOUTS; count += 1) {
      await call('create_layout', { name: `Layout ${count}` });
    }
    await expect(call('create_layout', { name: 'Too many' })).rejects.toThrow('layouts');
    expect(app.workspace.layouts).toHaveLength(MAX_LAYOUTS);
  });

  it('leaves the geometry out of layouts, but not out of an export', async () => {
    const layout = (await call('get_layout')) as Layout;
    expect(layout.pieces[0]).not.toHaveProperty('geometry');
    const all = (await call('export_workspace')) as { layouts: Layout[] };
    expect(all.layouts[0]!.pieces[0]).toHaveProperty('geometry');
  });
});

describe('pasted layouts', () => {
  const doc = createWorkspace(emptyLayout('Mine'));
  const load = (text: string) => importLayoutText(doc, text);
  const guide = readFileSync('public/llms.txt', 'utf8');
  const example = /```json\n[^]*?```/.exec(guide)![0];

  it('loads the example in the guide as a closed loop, next to the other layouts', () => {
    const { doc: next, layout, issues } = load(`Here it is:\n${example}\nEnjoy!`);
    expect(layout.connections).toHaveLength(8);
    expect(issues).toEqual([]);
    expect(next.layouts.map((item) => item.name)).toEqual(['Mine', 'Circle']);
    expect(next.activeLayoutId).toBe(layout.id);
  });

  it('loads a layout from an export twice without shared ids', () => {
    const text = JSON.stringify(createWorkspace(buildOvalLayout()));
    const once = load(text).doc;
    const twice = importLayoutText(once, text).doc;
    const ids = twice.layouts.flatMap((layout) => layout.pieces.map((piece) => piece.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(twice.layouts[2]!.connections).toHaveLength(12);
  });

  it.each([
    ['', 'Paste a layout first.'],
    ['{"pieces": [', 'Check that you copied the entire layout, including the braces.'],
    ['[1]', 'Paste a complete layout or workspace.'],
    ['{"name": "x"}', 'The layout needs a list of pieces.'],
    ['{"pieces": [null]}', 'Piece 1 needs a track type and position.'],
    ['{"pieces": [{}]}', 'Piece 1 needs a track type.'],
    ['{"pieces": [{"typeId": "rocket"}]}', 'Piece 1 has an unknown track type "rocket".'],
    [
      '{"pieces": [{"typeId": "curve_large", "y": 0}]}',
      'Piece 1’s x position is missing.',
    ],
    [
      '{"pieces": [{"typeId":"curve_large","x":0,"y":0},{"typeId":"curve_large","x":0,"y":1e999}]}',
      'Piece 2’s y position must be a number.',
    ],
    [
      JSON.stringify({ ...doc, activeLayoutId: 'missing' }),
      'The selected layout is missing from this workspace.',
    ],
    ['{"format": "other"}', 'This file is not a Clickety Tracks workspace'],
  ])('refuses %s', (text, message) => {
    expect(() => load(text)).toThrow(message);
    expect(() => load(text)).not.toThrow(/typeId|pieces\[|activeLayoutId|Invalid input/);
  });
});

describe('page API', () => {
  it('lists and calls tools, and says what is wrong', async () => {
    const api = createPageApi(async () => tools, '/llms.txt');
    const listed = await api.tools();
    expect(listed.map((tool) => tool.name)).toEqual(tools.map((tool) => tool.name));
    expect(() => structuredClone(listed)).not.toThrow();
    await expect(api.call('list_layouts')).resolves.toHaveProperty('activeLayoutId');
    await expect(api.call('fly')).rejects.toThrow('Unknown tool "fly". Tools: list_cat');
  });

  it('is on the window until it is stopped', () => {
    const stop = startAgentAccess(app);
    expect(window.clicketyTracks?.docs).toBe('/llms.txt');
    stop();
    expect(window.clicketyTracks).toBeUndefined();
  });
});

describe('WebMCP', () => {
  interface Registered {
    name: string;
    execute: (input: unknown) => Promise<unknown>;
  }

  /** A browser's tool list. `signalOf` finds the signal in the arguments. */
  function fakeHost(signalOf: (tool: never, options: never) => AbortSignal) {
    const registered = new Map<string, Registered>();
    const registerTool = vi.fn((tool: Registered, options?: unknown) => {
      registered.set(tool.name, tool);
      signalOf(tool as never, options as never).addEventListener('abort', () =>
        registered.delete(tool.name),
      );
    });
    return { registered, registerTool };
  }
  const second = (_tool: never, options: { signal: AbortSignal }) => options.signal;
  const loaded = async () => tools;

  it('registers each tool on document.modelContext, and aborting takes them away', async () => {
    const host = fakeHost(second);
    const old = fakeHost(second);
    const controller = new AbortController();
    const page = { document: { modelContext: host }, navigator: { modelContext: old } };
    expect(await registerWebMcp(loaded, controller.signal, page)).toBe(tools.length);
    expect(old.registerTool).not.toHaveBeenCalled();
    expect(host.registerTool.mock.calls[0]![0]).toMatchObject({
      name: 'list_catalog',
      inputSchema: { type: 'object' },
      annotations: { readOnlyHint: true },
    });
    const layouts = await host.registered.get('list_layouts')!.execute({});
    expect(layouts).toMatchObject({ activeLayoutId: app.workspace.activeLayoutId });
    await expect(host.registered.get('place_piece')!.execute({})).rejects.toThrow(
      'typeId',
    );
    controller.abort();
    expect(host.registered.size).toBe(0);
  });

  it('falls back to navigator.modelContext, then window.toolManager', async () => {
    const { signal } = new AbortController();
    const old = fakeHost(second);
    await registerWebMcp(loaded, signal, {
      document: {},
      navigator: { modelContext: old },
    });
    expect(old.registered.size).toBe(tools.length);

    const draft = fakeHost((tool: { signal: AbortSignal }) => tool.signal);
    const waitForToolsUntil = vi.fn();
    const controller = new AbortController();
    await registerWebMcp(loaded, controller.signal, {
      document: {},
      navigator: {},
      toolManager: { ...draft, waitForToolsUntil },
    });
    expect(waitForToolsUntil).toHaveBeenCalledOnce();
    expect(draft.registered.get('undo')).toMatchObject({
      naturalLanguageProperties: {
        title: 'Undo',
        annotations: { effectHint: 'modifies' },
      },
    });
    controller.abort();
    expect(draft.registered.size).toBe(0);
  });

  it('does not even load the tools without WebMCP, and never rejects', async () => {
    const load = vi.fn(loaded);
    const { signal } = new AbortController();
    expect(await registerWebMcp(load, signal, { document: {}, navigator: {} })).toBe(0);
    expect(load).not.toHaveBeenCalled();

    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const refusing = { registerTool: () => Promise.reject(new Error('no')) };
    const page = { document: { modelContext: refusing }, navigator: {} };
    expect(await registerWebMcp(loaded, signal, page)).toBe(0);
    const offline = () => Promise.reject(new Error('offline'));
    expect(await registerWebMcp(offline, signal, page)).toBe(0);
    warn.mockRestore();
  });
});

describe('texts for agents', () => {
  const guide = readFileSync('public/llms.txt', 'utf8');

  it('is the same guide at both addresses, and names every tool', () => {
    expect(readFileSync('public/agents.md', 'utf8')).toBe(guide);
    // Tools that the MCP server gains later are listed by `tools()`.
    const named = [...guide.matchAll(/^- [A-Z][^:\n]*: (`[a-z_]+`.*)$/gm)].flatMap(
      (row) => [...row[1]!.matchAll(/`([a-z_]+)`/g)].map((match) => match[1]!),
    );
    const names = tools.map((tool) => tool.name);
    expect(named.length).toBeGreaterThan(35);
    expect(named.filter((name) => !names.includes(name))).toEqual([]);
  });

  it('gives the true ends of the pieces it lists', () => {
    const rows = [...guide.matchAll(/^\| `(\w+)`\s+\| (.*?)\s+\|$/gm)];
    expect(rows.length).toBeGreaterThan(15);
    for (const [, typeId, ends] of rows) {
      const real = getPieceType(typeId!).connectors;
      const listed = [...ends!.matchAll(/(\w+) (\w+) \((-?[\d.]+), (-?[\d.]+)/g)];
      expect(listed, typeId).toHaveLength(real.length);
      listed.forEach(([, id, gender, x, y], index) => {
        expect(real[index]).toMatchObject({ id, gender });
        expect(Number(x)).toBeCloseTo(real[index]!.x, 0);
        expect(Number(y)).toBeCloseTo(real[index]!.y, 0);
      });
    }
  });

  it('tells an AI the address, the ways in, and the track owned', () => {
    const prompt = agentPrompt(app.workspace.collection, 'https://example.test/trains/');
    expect(prompt).toContain('https://example.test/trains/llms.txt');
    expect(prompt).toContain('clicketyTracks.call');
    expect(prompt).toMatch(/Track I own now: .*\d+ curve_large/);
    const json = /^\{"name".*$/m.exec(prompt)![0];
    expect(importLayoutText(app.workspace, json).layout.connections).toHaveLength(1);
  });
});
