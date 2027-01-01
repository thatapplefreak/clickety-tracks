# Clickety Tracks

> A free browser builder and simulator for 40 mm wooden train track, at https://clicketytracks.app/. People lay peg-and-socket track on a table, run trains on it, and keep a list of the track they own. Everything runs and is saved in the visitor's own browser. There is no account, no server, and no remote API.

This guide is for AI agents. To help someone with their table, work in the browser tab they have open: a different browser has a different table.

## Ways to use the page, best first

1. **WebMCP.** In a browser that supports it, the page registers the tools below.
2. **Page JavaScript.** `window.clicketyTracks` has the same tools. It is there once the page has loaded.
3. **Clicks.** Every control has an accessible name. Pick a piece in "Piece palette", then click the "2D table view". "Layout" and "More" are menus.
4. **Chat only.** Write the layout JSON described below. The user pastes it in **More > Use with AI > Paste layout**.

## Page API

```js
await clicketyTracks.tools(); // [{ name, title, description, inputSchema, readOnly }]
await clicketyTracks.call('get_collection');
await clicketyTracks.call('create_layout', { name: 'Small loop' });
await clicketyTracks.call('place_piece', { typeId: 'curve_large' });
await clicketyTracks.call('attach_chain', { typeIds: Array(7).fill('curve_large') });
await clicketyTracks.call('validate_layout');
```

Both functions return promises. `call` resolves with plain JSON and rejects with an `Error` that says what was wrong. Changes show on the table at once and are saved. The user can take each one back with Undo.

## Tools

`clicketyTracks.tools()` has the full descriptions and input schemas.

- Track the user owns: `get_collection`, `set_collection`, `import_collection`, `import_pasted_collection`, `list_sets`, `add_set_to_collection`, `get_usage`
- Piece types and products: `list_catalog`, `list_products`, `match_products`
- Layouts: `list_layouts`, `get_layout`, `create_layout`, `switch_layout`, `import_layout`
- Complete layouts: `suggest_layouts`, `load_suggestion`, `list_ready_layouts`, `load_ready_layout`
- Track: `list_open_connectors`, `place_piece`, `attach_piece`, `attach_chain`, `update_piece`, `remove_piece`, `toggle_switch`, `set_switch`, `close_loop`
- Buildings and trees: `list_objects`, `place_object`, `move_object`, `rotate_object`, `remove_object`
- Trains: `run_trains`, `stop_trains`, `get_playback`, `uncouple_train`
- Checks and the whole workspace: `validate_layout`, `validate_workspace`, `export_workspace`, `import_workspace` (replaces everything), `undo`

A good order: read `get_collection` and `get_layout`, then `create_layout`, `place_piece` for the first piece, `attach_piece` or `attach_chain` for the rest, and `validate_layout` at the end. The `attach` tools need no coordinates. `suggest_layouts` already uses only owned track.

## Rules

- This is 40 mm wooden track. Each end is male (a peg) or female (a socket). Only male joins female. Two like ends need an adapter.
- Use only track the user owns, unless they ask for more. `get_usage` and `validate_layout` show what is missing.
- Ends that meet join by themselves, and a small gap in a loop is shared out. `close_loop` is rarely needed.
- Trains derail at open ends and where track is removed. A buffer stop ends a siding safely.
- Make a new layout rather than change the user's, unless they ask. Ask before you remove or replace their work.
- Lengths are millimetres. Positions are from the table centre, x to the right and y up. `rotation` is in radians, counter-clockwise.

## Layout JSON

`import_layout` and the Paste layout box take this. It opens as a new layout. Only `pieces` is required, and each piece needs `typeId`, `x`, and `y`. `rotation` (0), `flipped` (false), `z` (0), `name`, and `table` (`{"widthMm": 1200, "depthMm": 800}`) are optional. `x` and `y` are the middle of the piece. Leave out `connections`: ends that meet are joined. This is a full circle:

```json
{
  "name": "Circle",
  "pieces": [
    { "typeId": "curve_large", "x": 71.4, "y": -172.4, "rotation": 0 },
    { "typeId": "curve_large", "x": 172.4, "y": -71.4, "rotation": 0.7854 },
    { "typeId": "curve_large", "x": 172.4, "y": 71.4, "rotation": 1.5708 },
    { "typeId": "curve_large", "x": 71.4, "y": 172.4, "rotation": 2.3562 },
    { "typeId": "curve_large", "x": -71.4, "y": 172.4, "rotation": 3.1416 },
    { "typeId": "curve_large", "x": -172.4, "y": 71.4, "rotation": 3.927 },
    { "typeId": "curve_large", "x": -172.4, "y": -71.4, "rotation": 4.7124 },
    { "typeId": "curve_large", "x": -71.4, "y": -172.4, "rotation": 5.4978 }
  ]
}
```

To place the next piece by hand, turn and move it until one of its ends is at the same point as a free end of the other gender, and the two face opposite ways. These are the ends of common pieces at rotation 0, as position from the middle and the direction the end faces. `list_catalog` names every piece type.

| typeId                  | Ends                                                                                  |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `straight_long`         | a female (-108, 0) 180°; b male (108, 0) 0°                                           |
| `straight_medium`       | a female (-72, 0) 180°; b male (72, 0) 0°                                             |
| `straight_short`        | a female (-54, 0) 180°; b male (54, 0) 0°                                             |
| `straight_mini`         | a female (-27, 0) 180°; b male (27, 0) 0°                                             |
| `curve_large`           | a female (-71.4, -29.6) 180°; b male (71.4, 29.6) 45°                                 |
| `curve_large_right`     | a female (-71.4, 29.6) 180°; b male (71.4, -29.6) -45°                                |
| `curve_small`           | a female (-38.9, -16.1) 180°; b male (38.9, 16.1) 45°                                 |
| `curve_small_right`     | a female (-38.9, 16.1) 180°; b male (38.9, -16.1) -45°                                |
| `switch_left`           | stem female (-72, 0) 180°; main male (72, 0) 0°; diverge male (70.8, 59.2) 45°        |
| `switch_right`          | stem female (-72, 0) 180°; main male (72, 0) 0°; diverge male (70.8, -59.2) -45°      |
| `switch_left_short`     | stem female (-54, 0) 180°; main male (54, 0) 0°; diverge male (23.8, 32.2) 45°        |
| `switch_right_short`    | stem female (-54, 0) 180°; main male (54, 0) 0°; diverge male (23.8, -32.2) -45°      |
| `switch_y`              | stem female (0, 0) 180°; left male (77.8, 32.2) 45°; right male (77.8, -32.2) -45°    |
| `crossing`              | w female (-54, 0) 180°; e male (54, 0) 0°; s male (0, -54) -90°; n female (0, 54) 90° |
| `adapter_male_male`     | a male (-27, 0) 180°; b male (27, 0) 0°                                               |
| `adapter_female_female` | a female (-27, 0) 180°; b female (27, 0) 0°                                           |
| `station_track`         | a female (-72, 0) 180°; b male (72, 0) 0°                                             |
| `buffer_stop`           | a female (-27, 0) 180°                                                                |
| `ramp_ascending`        | a female (-108, 0) 180°; b male (108, 0, 64 up) 0°                                    |

## More

- Source code, LGPL-3.0: https://github.com/thatapplefreak/clickety-tracks
- The repository also has a local MCP server, which works on a file instead of the open page.
- Privacy: https://clicketytracks.app/legal/privacy/
