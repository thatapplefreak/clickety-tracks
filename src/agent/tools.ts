// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * The tools for AI agents in the browser. They are the MCP server's own definitions,
 * pointed at the open editor, and a few that only make sense there. This file is loaded
 * on demand, so a visitor without an agent does not download it.
 */
import * as z from 'zod/v4';
import { registerTools } from '../../mcp/server';
import { updatePiece } from '../commands/workspace';
import type { EditorRuntime } from '../editor/runtime';
import { activeLayout } from '../layout/document';
import type { PlacedPiece } from '../layout/types';
import { importLayoutText } from './import-layout';
import { applyToEditor, livePlayback, LiveStore } from './live-store';
import { readable } from './readable';
import type { AgentTool } from './types';

interface ToolConfig<Input> {
  title: string;
  description: string;
  inputSchema: z.ZodType<Input>;
  annotations?: { readOnlyHint?: boolean };
}

interface McpResult {
  content: { text: string }[];
  isError?: boolean;
}

/** The MCP texts for these speak of its data directory, which the browser has not. */
const BROWSER_DESCRIPTIONS: Record<string, string> = {
  run_trains:
    'Start the trains, and optionally change how they run on the active layout. Changed train options put the trains back at their starting places. Use get_playback for train ids. Trains always stop for a short time at station track.',
  stop_trains: 'Pause the trains.',
  get_playback:
    'Read whether the trains are running, and the running options of each train on the active layout.',
  import_workspace:
    'Replace everything, the collection and all layouts, from a workspace JSON document. To add one layout, use import_layout.',
};

function makeTool<Input>(
  name: string,
  config: ToolConfig<Input>,
  handle: (input: Input) => Promise<unknown>,
): AgentTool {
  const { $schema: _dialect, ...inputSchema } = z.toJSONSchema(config.inputSchema, {
    io: 'input',
  });
  return {
    name,
    title: config.title,
    description: BROWSER_DESCRIPTIONS[name] ?? config.description,
    inputSchema,
    readOnly: config.annotations?.readOnlyHint ?? false,
    async run(input = {}) {
      const parsed = config.inputSchema.safeParse(input);
      if (!parsed.success) {
        throw new Error(`Invalid input for ${name}. ${readable(parsed.error).message}`);
      }
      return handle(parsed.data);
    },
  };
}

/** The data in an MCP result. An error result is thrown. */
function unwrap(name: string, result: McpResult): unknown {
  const text = result.content[0]?.text ?? 'null';
  // Each piece's geometry follows from its type and is most of a layout's size.
  const slim = (key: string, value: unknown) =>
    key === 'geometry' && name !== 'export_workspace' ? undefined : value;
  const data = JSON.parse(text, slim) as unknown;
  if (result.isError) {
    throw new Error((data as { error?: string } | null)?.error ?? `${name} failed`);
  }
  return data;
}

function sharedTools(app: EditorRuntime): AgentTool[] {
  const tools: AgentTool[] = [];
  const host = {
    registerTool(
      name: string,
      config: ToolConfig<unknown>,
      handler: (input: unknown) => McpResult | Promise<McpResult>,
    ) {
      tools.push(
        makeTool(name, config, async (input) => unwrap(name, await handler(input))),
      );
    },
  };
  registerTools(
    // Only the calls made in registerTools matter, and they all have this form.
    host as unknown as Parameters<typeof registerTools>[0],
    new LiveStore(app),
    { playback: livePlayback(app) },
  );
  return tools;
}

function browserTools(app: EditorRuntime): AgentTool[] {
  return [
    makeTool(
      'update_piece',
      {
        title: 'Update piece',
        description:
          'Move, turn, or flip a piece on the active layout. x and y are its middle in millimetres from the table centre. rotation is in radians, counter-clockwise, and absolute. Ends that then meet are joined, and joints that no longer hold are undone.',
        inputSchema: z.object({
          pieceId: z.string(),
          x: z.number().optional(),
          y: z.number().optional(),
          rotation: z.number().optional(),
          flipped: z.boolean().optional(),
        }),
      },
      async ({ pieceId, x, y, rotation, flipped }) => {
        if (!app.layout().pieces.some((piece) => piece.id === pieceId)) {
          throw new Error('Piece not found');
        }
        const patch: Partial<PlacedPiece> = {
          ...(x !== undefined ? { x } : {}),
          ...(y !== undefined ? { y } : {}),
          ...(rotation !== undefined ? { rotation } : {}),
          ...(flipped !== undefined ? { flipped } : {}),
        };
        if (Object.keys(patch).length === 0) {
          throw new Error('Give at least one of x, y, rotation, or flipped');
        }
        const next = updatePiece(app.workspace, pieceId, patch);
        await applyToEditor(app, next);
        const piece = activeLayout(next).pieces.find((item) => item.id === pieceId)!;
        const { geometry: _geometry, ...rest } = piece;
        return rest;
      },
    ),
    makeTool(
      'import_layout',
      {
        title: 'Import layout',
        description:
          'Add a layout from JSON text and make it active. Other layouts stay. Each piece needs typeId, x, y, and rotation in radians; ends that meet are joined. Returns what validate_layout finds.',
        inputSchema: z.object({ json: z.string().min(1).max(1_500_000) }),
      },
      async ({ json }) => {
        const { doc, layout, issues } = importLayoutText(app.workspace, json);
        await applyToEditor(app, doc);
        return { layoutId: layout.id, name: layout.name, issues };
      },
    ),
    makeTool(
      'undo',
      {
        title: 'Undo',
        description:
          'Take back the last change to a layout or the collection, whether it was made by a tool or by the user. Use it only for a change you made, or when asked.',
        inputSchema: z.object({}),
      },
      async () => {
        if (!app.history.canUndo) throw new Error('Nothing to undo');
        await app.applyUndo();
        return { ok: true, canUndo: app.history.canUndo };
      },
    ),
  ];
}

export function createAgentTools(app: EditorRuntime): AgentTool[] {
  return [...sharedTools(app), ...browserTools(app)];
}
