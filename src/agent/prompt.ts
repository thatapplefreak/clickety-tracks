// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { listPieceTypes } from '../catalog/catalog';
import { quantityOf } from '../layout/collection';
import type { Collection } from '../layout/types';

/** "8 curve_large, 2 switch_left", or a plain statement that there is none. */
export function ownedTrack(collection: Collection): string {
  const owned = listPieceTypes()
    .map((type) => ({ id: type.id, count: quantityOf(collection, type.id) }))
    .filter((row) => row.count > 0)
    .map((row) => `${row.count} ${row.id}`);
  return owned.join(', ') || 'none yet';
}

/** What a person copies and gives to an AI, whether or not it can reach the page. */
export function agentPrompt(collection: Collection, siteUrl: string): string {
  return `You are helping me build a wooden train layout on Clickety Tracks: ${siteUrl}
It is a free builder and simulator for 40 mm wooden train track. It runs entirely in my browser, with no account and no server, so work in the tab I have open. Full guide: ${new URL('llms.txt', siteUrl).href}

How to read and change the table, best way first:
1. WebMCP. If your browser gives you this page's tools, use them.
2. Page JavaScript. await clicketyTracks.tools() lists the tools with their inputs. await clicketyTracks.call(name, input) runs one.
3. Clicks. Pick a piece in the "Piece palette", then click the table. Every control has a name.
4. If you can only chat, write the layout as JSON (below). I will paste it under More > Use with AI > Paste layout.

With the tools: get_collection reads what I own and get_usage compares it with the table. get_layout reads the table, list_catalog the piece types, list_open_connectors the free ends. suggest_layouts and list_ready_layouts give complete layouts. Build with create_layout, place_piece for the first piece, then attach_piece or attach_chain. Finish with validate_layout. undo takes back a change.

Rules:
- This is 40 mm wooden track. Each end is male (peg) or female (socket), and only male joins female. Two like ends need an adapter.
- Use only track I own, unless I ask for more.
- Ends that meet join by themselves. Leave no open ends unless I want a siding.
- Start a new layout instead of changing mine, unless I ask. Do not clear or replace my work without asking.

Track I own now: ${ownedTrack(collection)}

Layout JSON, for when you can only chat:
{"name": "My layout", "pieces": [{"typeId": "straight_long", "x": 0, "y": 0, "rotation": 0}, {"typeId": "straight_long", "x": 216, "y": 0, "rotation": 0}]}
x and y are the middle of the piece in mm from the table centre, and rotation is in radians, counter-clockwise. The guide lists where the ends of common pieces are.`;
}
