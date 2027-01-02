# Train builder: brainstorm and v1 plan

Status: brainstorm, with a small prototype on the `feat/train-builder` branch. Nothing here is decided until Byron answers the open questions at the end.

## What trains are today

Before designing anything, this is what the code does now.

- **Model.** A train is a `TrainDef` saved in each layout (`src/layout/types.ts`): `id`, `name`, `cars`, optional `speedMmS`, `direction`, `routing`, `parked`. Each car is a `TrainCar` with only `kind: 'engine' | 'car'` and `lengthMm`. Live position (`TrainState`) stays in editor memory and is never saved.
- **Where trains come from.** `addTrain` in `src/train/roster.ts` (editor "Add train" button, `src/editor/toolbar-actions.ts`) and in `src/ui/layout-ops.ts` always makes an engine of 78 mm and one car of 62 mm. `emptyLayout` in `src/layout/document.ts` starts with a "Blue train" (engine and two cars) and a "Green train" (engine and one car). Destination presets build their own consists (`src/presets/destinations.ts`).
- **Colour.** Nothing about colour is saved. `TrainColors` in `src/editor/train-colors.ts` gives each engine one of six colours for the session, and a train named "Blue train" and so on keeps that colour. Every car is red (`CAR_RED` in `src/render3d/materials.ts`, `0xc45c4a` in `src/editor/scene.ts`).
- **3D.** `src/render3d/trainMesh.ts` builds two parametric models from primitive parts (`block`, `turned`, `ball` from `src/render3d/model.ts`): a small tank engine with a **plain grey disc for a front** (`GREY_FRONT`) and an open log wagon. Models are cached per kind and colour in a `ModelCache`, and `syncVehicleMeshes` keeps one mesh per vehicle. `VEHICLE_SIZE` (`src/render3d/vehicleSize.ts`) fixes the engine at 78 mm and the car at 62 mm, and `topplePose.ts` uses it for wrecks.
- **2D.** `drawTrain` in `src/editor/scene.ts` draws each vehicle as a pointed flat shape, engine length 78 and car 62 by kind, with a grey nose disc on the engine.
- **Simulation.** The follower (`src/train/follower.ts`) already uses each car's own `lengthMm`: `consistLength` adds the car lengths and a 6 mm `COUPLER_GAP_MM`. Coupling (`src/train/couple.ts`) joins a slow train (at most 60 mm/s) to a standing one, and a loose car can be met at either end, in which case its cars are reversed. Uncoupling splits off the last car. Wrecks (`src/train/wreck.ts`) happen on head-on meetings, crossings, removed track and raised bridges; they also use each car's `lengthMm`. Nothing uses mass.
- **Persistence.** The workspace is one JSON document, `format: 'train-table-builder'`, `version: 2`, validated by the Zod schema in `src/layout/document.ts` and saved to IndexedDB with a localStorage fallback (`src/persist/store.ts`) or exported as a file (`src/persist/storage.ts`). Zod objects **strip unknown keys** by default, so an older app that opens a newer save ignores fields it does not know. It does not fail, but the fields are lost if the older app saves again.
- **Catalog and collection.** The catalog (`src/catalog`) and "My collection" (`Collection` in `types.ts`, `src/ui/collection-model.ts`) only hold track and facilities. There is no rolling stock in `products.json`.
- **MCP.** `mcp/tools/trains.ts` has `run_trains`, `stop_trains`, playback and uncoupling. Trains cannot be created or changed over MCP beyond speed and routing.

## User goals

1. **Recreate my real trains.** "My son has a green tank engine, a tender engine in blue, a coal truck and two coaches." The builder should get close enough in shape and colour that a child recognises them, without copying any character.
2. **Invent new ones.** Pick shapes and colours freely, give them names and numbers.
3. **Quickly assemble a consist.** Pick an engine, add three cars, put it on the table, in well under a minute. Reuse a saved train on any layout.

## Building blocks

All vehicles are "similar" wooden shapes in plain colours. **No faces**: the front of every engine is a plain grey disc or panel, as the tank engine already has.

### Engines

| Body          | Shape                                                          | Length class           | Wheels              |
| ------------- | -------------------------------------------------------------- | ---------------------- | ------------------- |
| Tank engine   | Boiler, cab, tanks on the frame (today's model)                | medium, 78 mm          | 3 axles             |
| Tender engine | Longer boiler and cab, no tanks; always has a tender behind it | medium, 78 mm + tender | 3 axles             |
| Diesel        | Box hood, cab at one end, grey front panel                     | long, about 84 mm      | 2 bogies or 2 axles |
| Electric      | Box body, cabs at both ends (grey front at each), a pantograph | long                   | 2 bogies            |
| Railcar       | Passenger body with its own motor, grey front panel            | long                   | 2 axles             |

### Tenders

A tender is a separate vehicle coupled behind a tender engine, as on real wooden trains. It is a car in the simulation (`kind: 'car'`), so it counts for length, coupling and wrecks. Open question: may it be uncoupled from its engine?

### Cars

| Body            | Notes                                  | Length class |
| --------------- | -------------------------------------- | ------------ |
| Log wagon       | Today's car; the sawmill tips its logs | short, 62 mm |
| Coal truck      | Open wagon with a black load           | short        |
| Barrel wagon    | Flat wagon with brown barrels          | short        |
| Passenger coach | Closed body, window band, roof         | long         |
| Brake van       | Short van with a veranda end           | short        |
| Flatbed         | Plain deck                             | short        |
| Tanker          | Round tank on a frame                  | short        |
| Crane car       | Deck with a jib                        | medium       |
| Mail van        | Closed van, no windows                 | medium       |

**Length classes.** Short (about 56–62 mm), medium (about 70–78 mm), long (about 84–90 mm). Each body has one default length, and the simulation already works with any length, so a per-vehicle "measured length" override (like `measured.lengthMm` on collection products) is cheap later.

**Wheel counts.** Render only: 2 axles for short wagons, 3 for small engines, 2 bogies for long vehicles. The simulation follows the track with the vehicle's centre and ignores wheels.

## Colour, livery, naming, numbering

- One **body colour** per vehicle in v1, from a colour picker with a short list of wooden-toy colours first (red, blue, green, yellow, black, brown, grey, natural wood).
- Later: a **second colour** for the roof, cab or stripe; a **number** painted on the side as plain text (no logos, no brand fonts, as the catalog already avoids).
- No faces at all. The front is always grey and not editable. Eyes, mouths and stickers are out.
- **Names.** Each saved design has a name ("Green tank engine"). A train placed from it takes that name, and gets " 2" if the layout already has one.
- Placing a design sets its colour on the engine, so `TrainColors` no longer picks one for it.

## Couplers and magnets

- Real wooden trains couple by magnets, and the two ends of a magnet attract or repel. In most sets the engine's back and the car's front attract, and two cars always attract front to back.
- Today `couple.ts` joins any two trains that touch slowly, at either end of a loose car. It has no polarity.
- Brainstorm: give each vehicle a polarity at each end (`N` / `S`), and let coupling refuse to join like poles: the slow train stops against the other one instead. Reversing a car in the builder swaps its ends. This is fun for older children and frustrating for younger ones, so it should be an option (see questions).
- Reversing a car on the table already happens when a loose car is met at its front (`cars` reversed in `coupleInto`). A `reversed` flag per car would let the 3D model turn round too; today only the engine has a front, and it always faces the direction of travel.

## Collection and catalog picker

- "My collection" today lists track. A **Trains** section would list saved designs, with a count "owned", in the same dialog or as a tab beside "Edit products".
- The **catalog picker** for trains is the builder's body list. A later "real products" list (BRIO item numbers for engines and cars, like the track in `products.json`) would start a design from the right shape and length, with plain-text maker names only.
- "Add train" keeps working as today. A train builder list ("Place on table") adds a saved design.

## Rendering

- **3D: parametric meshes.** Each body is a function of `(length, colour)` that returns `Part[]` from the existing primitives in `src/render3d/model.ts`, shares `runningGear` (frame, wheels, magnet at each end), and is cached in the same `ModelCache` by `body:colour:length`. No imported models, no textures: that keeps the bundle small and every body a wooden-toy look.
- **2D.** The flat shape in `scene.ts` takes each vehicle's own length and colour. Engines keep the grey nose disc. Later the flat shape can vary by body (square coach, round tanker).
- **Preview in the builder.** A side view in SVG: cheap, needs no WebGL, works on phones, and shows the grey front clearly. A spinning 3D preview can come later by reusing the 3D mesh functions in a small canvas.
- Wrecks and topple poses use `VEHICLE_SIZE` by kind. With lengths close to today's these look right. Long vehicles should later pass their own length to `topplePose.ts`.

## Simulation effects

- **Length** matters already: longer trains take more track, hold more track under safe running, and need longer sidings. Nothing new is needed.
- **Speed class.** Optional default speed per engine body (diesel fast, tank engine normal). The train list still sets speed; this only picks the starting one.
- **Weight.** Recommend not modelling it in v1. It could later slow long trains on ramps (`src/train/follower.ts` already knows the grade), but that adds tuning for little gain.
- **Crashes and derailing** stay exactly as they are: removed track derails, head-on meetings and level crossings crash.
- Bodies without an engine (cars only) are loose cars, as today.

## Save format and migration

v1 keeps workspace `version: 2` and adds only optional fields:

```ts
interface TrainCar {
  kind: 'engine' | 'car';
  lengthMm: number;
  body?: string; // 'tank' | 'tender_engine' | 'diesel' | 'tender' | 'coal' | ...
  color?: number; // 0xRRGGBB
}
interface TrainDef {
  // ...as today
  designId?: string; // the saved design it was placed from
}
interface TrainDesign {
  id: string;
  name: string;
  engine: { body: string; color: number };
  cars: { body: string; color: number }[];
}
interface WorkspaceDocument {
  // ...as today
  trainDesigns?: TrainDesign[];
}
```

- **Old saves in the new app**: every new field is optional. A car without `body` is the tank engine or log wagon it always was, and without `color` it takes today's colours.
- **New saves in an old app**: Zod strips unknown keys, so the old app loads them, shows the default models, and loses the new fields if it saves. No migration is needed, and there is no version bump.
- **Unknown bodies** (from a newer app) load and draw as the default model of their kind, instead of failing the whole file.
- The placed train stores its own expanded cars, so a layout runs the same even if its design is edited or deleted later. Designs live on the workspace, next to the collection, so they are shared by every layout.

## MCP tools

- `list_train_designs`: saved designs.
- `create_train_design` / `update_train_design` / `delete_train_design`: with the same validation as the builder.
- `place_train` (`designId`, optional name): adds a train to the active layout, like "Place on table".
- `create_train` as one call for agents: an engine body, a list of car bodies and colours, optional `place: true`.
- `get_playback` should return each train's bodies and colours, so an agent can describe the table.

## Sharing later

- Export and import a design as a small JSON file, or a URL fragment (`#train=`) small enough for a QR code.
- A gallery of community designs needs moderation and names; not before accounts exist.

## Open questions for Byron

Each can be asked on its own.

1. Should the grey front be a flat disc on every engine, or a flat panel on diesels and railcars?
2. Which five engine and car types matter most to your family's real trains?
3. Should a tender engine always come with its tender, or can the tender be left off or uncoupled?
4. Do you want magnet polarity, where some ends do not attach, or should every end always attach?
5. If polarity is in, should it be on for everyone or an option in Settings?
6. Is one colour per vehicle enough to start, or do you want a second colour (roof, cab, stripe) in the first version?
7. Should trains carry a painted number, or just a name?
8. Should saved trains be listed in "My collection" with an owned count, like track?
9. Should "Add train" open the builder, or stay a one-click default train?
10. Should vehicle length be editable in millimetres, or only picked by type?
11. Should each engine type have its own default speed?
12. Should long trains go slower up ramps?
13. Do you want to share trains with friends as a file or a link?
14. Should the real BRIO item numbers for engines and cars be in the catalog, like track?

## Recommended v1 scope

- A "Train builder" dialog from the Trains panel.
- Engine bodies: tank engine, tender engine (with tender), diesel.
- Car bodies: log wagon, coal truck, passenger coach, tanker, brake van.
- One colour per vehicle, a name per design.
- Add, remove and reorder cars; side-view preview.
- Save designs on the workspace; place one on the active layout; it runs with the existing simulator and shows its bodies and colours in 2D and 3D.
- Optional fields only; old saves load; old apps ignore the new fields.
- Not in v1: polarity, second colours, numbers, MCP tools, sharing, electric and railcar bodies, weight.
