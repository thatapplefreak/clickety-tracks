# Layout validation

`validateLayout(layout, collection?)` in `src/layout/validate.ts` is the shared checker for the editor and MCP. Call this instead of inventing a second pass. The editor calls it through `validateEditorLayout` in `src/ui/validation.ts`, which maps the codes to its own shorter names. Suggestions have a separate, stricter checker, `validateSuggestedLayout` in `src/suggest/validate.ts`.

## Signature

```ts
validateLayout(layout: Layout, collection?: Collection): LayoutIssue[]
```

`collection` is optional. When it is omitted, shortfall issues are skipped. An empty array means the layout has no reported issues.

## Issue shape

```ts
type LayoutIssueCode =
  | 'open_end'
  | 'gender_mismatch'
  | 'unsupported_elevated'
  | 'overlap'
  | 'off_table'
  | 'shortfall';

interface LayoutIssue {
  code: LayoutIssueCode;
  message: string;
  x: number;
  y: number;
  z: number;
  pieceId?: string;
  connectorId?: string;
  typeId?: string;
}
```

Every issue carries a table location in millimetres: `x`, `y`, and elevation `z`. Optional ids point at the piece, connector, or catalog type involved.

| Code                   | Meaning                                                                                       | Location                                  | Ids                                       |
| ---------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------- |
| `open_end`             | Unused connector that is not a buffer                                                         | The open connector                        | `pieceId`, `connectorId`                  |
| `gender_mismatch`      | Two nearby ends of the same gender; an adapter is required                                    | Midpoint of the pair                      | `pieceId`, `connectorId` of the first end |
| `unsupported_elevated` | Elevated track with no nearby riser                                                           | Piece origin                              | `pieceId`                                 |
| `overlap`              | Two unjoined pieces at one height have origins within 28 mm, or track runs through solid wood | Midpoint of the pair                      | `pieceId` of the first piece              |
| `off_table`            | Piece origin is outside the table rectangle                                                   | Piece origin                              | `pieceId`                                 |
| `shortfall`            | Layout uses more of a type than the collection owns                                           | One piece of that type, or origin if none | `typeId`, optional `pieceId`              |

Grade-separated pieces (height difference of at least 8 mm) are not overlaps and are not gender mismatches. Joined pieces are not overlaps. Hills, end ramps, the stone and lifting bridges, and risers are solid down to their foot. Track below one of them is an overlap unless it goes through the piece's `underpass`, the opening stored in its geometry along local X; `null` means no opening other track fits through. That includes the lifting bridge, whose own lower track fills its opening, except in layouts saved before it had one. `src/layout/underpass.ts` has the check, and the placing preview and the suggestion checker use it too. Buffer ends are not open ends.

A tunnel laid over track gets no `open_end`, `gender_mismatch`, or `overlap` issue of its own. `tunnelsOverTrack(layout)` in `src/layout/cover.ts` finds these, over straight or curved track: the tunnel's middle is on other track at the same height and runs along it (within 30°, since a tunnel turns in 45° steps and lies 22.5° off the middle of a curve), each end of the tunnel stands on that track (within the tunnel's 30 mm half width plus half a track width), and the tunnel is not joined to it. The track below is still checked, and two tunnels in one place still overlap.

Ramps, bridges, and risers count as self-supporting. Other elevated pieces need a nearby `riser` piece at the same height.

## Elevation helpers

`src/layout/elevation.ts`:

- `pieceHeightMm(piece)` average connector world `z`, plus `peakMm` for a hill or arched bridge
- `isElevated(piece)` height above 8 mm
- `gradeSeparated(a, b)` height difference at least 8 mm
- `supportingRisers(layout, piece)` nearby risers at the same height
- `restsOnRiser(piece, others)` a riser deck is directly under the piece; a dragged piece that is not snapped drops to the table without one
- `isSupported(layout, piece)`
- `levelMarks(layout)` one row per piece: `pieceId`, `heightMm`, `elevated`, `supported`, `riserIds`
- `isDescendingRamp(piece)` true when a ramp is flipped

## Descending ramps

There is no separate descending catalog type. A descending ramp is `ramp_ascending`, `ramp_end`, or a hill end ramp (`ramp_hill_end`, `ramp_hill_end_female`) with `flipped: true`.

Unflipped `ramp_ascending`: connector `a` is at 0 mm, connector `b` is at 64 mm.

Flipped: local connector `z` becomes `rise - z`, so `a` is at 64 mm and `b` is at 0 mm. Mate the high end of the flipped ramp to the elevated exit. Flip is allowed on ramps so a placed piece can become a descent. `updatePiece` keeps the joined end at its old height (`a` first, then `b`) and throws `CommandError` if a joint would break, so a ramp joined at both ends cannot be flipped. It also throws if the flip would put an end below the table, as when `a` is joined at table height.

Joints match connector world `z` within 2 mm. A ramp high end cannot join table-height track.
