// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import type { ObjectModel } from '../layout/objects';
import type { TrainRouting } from '../layout/types';
import type { TrackLine } from './track-line';

/** Preset id, the middle of the object in millimetres, and a turn in degrees. */
type Thing = [preset: ObjectModel, x: number, y: number, degrees?: number];

export interface TrainPlan {
  name: string;
  cars: number;
  routing?: TrainRouting;
}

export interface Plan {
  id: string;
  name: string;
  description: string;
  /** Pieces that few collections of this kind have. The description names them too. */
  piecesToAdd: { typeId: string; quantity: number }[];
  track: (line: TrackLine) => TrackLine;
  /** Tunnels that stand over laid track: type, middle, and a turn in degrees. */
  tunnels?: [typeId: string, x: number, y: number, degrees?: number][];
  things: Thing[];
  trains: TrainPlan[];
}

export const PLANS: Plan[] = [
  {
    id: 'logging-line',
    name: 'Classic Sodor logging line',
    description:
      'A loop through the pines with a log siding. Set the switch to send the log train in to the sawmill.',
    piecesToAdd: [],
    track: (line) =>
      line
        .lay(
          [
            ['8in', 'start'],
            '8in',
            '6in',
            'left',
            'left',
            '5.75in',
            '3in',
            'left',
            'left',
            '8in',
            '8in',
            '6in',
            'left',
            'left',
            ['split left', 'siding'],
            '3in',
            'left',
            'left',
          ],
          { to: 'start.a' },
        )
        .lay(['left', '8in', 'two sockets', '2in', ['sawmill', 'mill']], {
          from: 'siding.diverge',
        })
        .closeSawmillTracks('mill'),
    things: [
      ['pine', -190, 60],
      ['pine', -130, 110],
      ['pine', -50, 100],
      ['pine', 20, 120],
      ['tree', -40, 160],
      ['hill', 320, 170],
      ['pine', 190, 190],
      ['pine', 120, 220],
      ['tree', -320, 180],
      ['pine', -250, 240],
      ['station', -60, -249],
      ['sign_crossing', 360, -60],
      ['pine', 340, -200],
      ['tree', 250, -210],
      ['pine', 570, 350],
      ['tree', -575, -350],
      ['pine', -580, 350],
      ['pine', 575, -350],
    ],
    trains: [{ name: 'Log train', cars: 2 }],
  },
  {
    id: 'cargo-yard',
    name: 'Classic Sodor cargo yard',
    description:
      'A harbour line pinched in the middle, so the cargo crane stands over both of its tracks. Trains load under the crane on the way out and again on the way back.',
    piecesToAdd: [],
    track: (line) =>
      line
        // Both lanes carry the line: it leaves the crane on one lane, turns back round a
        // loop at the far end, and comes under the crane again on the other lane.
        .lay(
          [
            ['crane', 'crane'],
            'right',
            'signal house',
            'left',
            'small left',
            'small left',
            'two pegs',
            '6in',
            'small left',
            'small left',
            'left',
            '4in',
            'right',
          ],
          { to: 'crane.b2' },
        )
        .lay(
          [
            'right',
            'water tower',
            'left',
            'small left',
            'small left',
            'two pegs',
            '6in',
            'small left',
            'small left',
            'left',
            '4in',
            'right',
          ],
          { from: 'crane.a2', to: 'crane.a1' },
        ),
    things: [
      ['barrel_loader', 395, -314, 270],
      ['station', -459, 0, 270],
      ['stop', 190, -185],
      ['sign_light', 0, -90],
      ['hill', 400, 60],
      ['tree', 420, -110],
      ['tree', -200, 0],
      ['pine', -330, 90],
      ['pine', -270, 40],
      ['tree', 200, 0],
      ['tree', -590, 370],
      ['pine', 590, -370],
    ],
    trains: [
      { name: 'Cargo train', cars: 2 },
      { name: 'Barrel train', cars: 1 },
    ],
  },
  {
    id: 'airfield-run',
    name: 'Classic Sodor airfield run',
    description:
      'An L-shaped loop that wraps round the airfield, with a station where passengers change for their plane.',
    piecesToAdd: [],
    track: (line) =>
      line.lay(
        [
          ['8in', 'start'],
          '8in',
          '4in',
          'left',
          'left',
          'left',
          'left',
          'signal house',
          '4in',
          'small right',
          'small right',
          'left',
          'left',
          'left',
          'left',
          '8in',
          'water tower',
          'left',
          'left',
        ],
        { to: 'start.a' },
      ),
    things: [
      ['airfield', 200, 172],
      ['stop', 76, 84],
      ['station', 0, -295],
      ['hill', -270, 160],
      ['tree', -180, 60],
      ['pine', -360, 30],
      ['tree', 400, 210],
      ['tree', 470, 290],
      ['pine', 330, 330],
      ['tree', 60, 330],
      ['pine', 120, 290],
      ['sign_light', 560, -330],
      ['sign_crossing', 560, 90],
      ['tree', 130, -140],
    ],
    trains: [{ name: 'Airfield express', cars: 2 }],
  },
  {
    id: 'farm-line',
    name: 'Classic Sodor farm and grain line',
    description:
      'Two small loops that share a middle track. Trains load under the grain mill, then call at the dairy farm.',
    piecesToAdd: [],
    track: (line) =>
      line
        .lay(
          [
            ['grain mill', 'start'],
            'two pegs',
            ['T split left', 'south'],
            '6in',
            'left',
            'left',
            '3in',
            'left',
            'left',
            '4in',
            'two sockets',
            ['T merge from left', 'north'],
            'two pegs',
            '5.75in',
            'left',
            'left',
            '3in',
            'left',
            'left',
          ],
          { to: 'start.a' },
        )
        .lay(['8in', 'two pegs'], { from: 'south.diverge', to: 'north.diverge' }),
    things: [
      ['barn', 215, -141],
      ['water_tower_yellow', 86, 20],
      ['station', -210, 179, 180],
      ['tree', -330, 60],
      ['tree', -250, 20],
      ['pine', -120, -60],
      ['hill', 315, 80],
      ['tree', 190, 170],
      ['tree', 120, 170],
      ['sign_crossing', -60, -130],
      ['tree', -500, 320],
      ['pine', 500, 330],
      ['pine', 350, 360],
      ['tree', -350, -370],
      ['tree', 540, -330],
    ],
    trains: [{ name: 'Farm train', cars: 2, routing: 'alternate' }],
  },
  {
    id: 'station-passing-loop',
    name: 'Classic Sodor station with passing loop',
    description:
      'A station stands between two tracks, so a slow train can wait while the express goes through. The stop and go signal house guards the way in.',
    piecesToAdd: [],
    track: (line) =>
      line
        .lay(
          [
            ['split left', 'in'],
            '2in',
            'signal house',
            '8in',
            'two sockets',
            ['merge from left', 'out'],
            'left',
            'left',
            'two pegs',
            '4in',
            'left',
            'left',
            '8in',
            '8in',
            '5.75in',
            '5.75in',
            'left',
            'left',
            'water tower',
            '2in',
            'left',
            'left',
          ],
          { to: 'in.stem' },
        )
        .lay(['right', '3in', 'two sockets', 'right'], {
          from: 'in.diverge',
          to: 'out.diverge',
        }),
    things: [
      ['station', 18, -219],
      ['stop', 90, -106],
      ['hill', 260, 60],
      ['tree', 150, 150],
      ['pine', 360, 160],
      ['tree', -200, 120],
      ['tree', -290, 60],
      ['pine', -380, 150],
      ['sign_stop', -400, -130],
      ['sign_light', 330, -190],
      ['sign_crossing', 470, 120],
      ['tree', 590, -370],
      ['pine', -590, 370],
    ],
    trains: [
      { name: 'Express', cars: 2 },
      { name: 'Local train', cars: 1, routing: 'alternate' },
    ],
  },
  {
    id: 'engine-shed-yard',
    name: 'Classic Sodor engine shed yard',
    description:
      'A loop with a Y switch that leads to two engine sheds. Set the switches to put an engine to bed. Pieces to add: 2 engine shed tracks.',
    piecesToAdd: [{ typeId: 'engine_shed_track', quantity: 2 }],
    track: (line) =>
      line
        .lay(
          [
            ['8in', 'start'],
            '8in',
            '6in',
            'left',
            'left',
            '5.75in',
            '3in',
            'left',
            'left',
            '8in',
            '8in',
            '6in',
            'left',
            'left',
            ['split left', 'yard'],
            '3in',
            'left',
            'left',
          ],
          { to: 'start.a' },
        )
        .lay(
          [
            'left',
            'signal house',
            'water tower',
            ['Y split', 'Y'],
            'small right',
            'shed track',
          ],
          {
            from: 'yard.diverge',
          },
        )
        .lay(['small left', 'shed track'], { from: 'Y.right' }),
    things: [
      ['station', 60, -249],
      ['hill', 250, 170],
      ['tree', 120, 130],
      ['tree', -60, 180],
      ['pine', -170, 130],
      ['pine', -260, 200],
      ['sign_stop', -60, -40],
      ['sign_light', -330, -170],
      ['tree', 570, 340],
      ['pine', -570, -350],
    ],
    trains: [{ name: 'Shed train', cars: 1 }],
  },
  {
    id: 'turntable-yard',
    name: 'Classic Sodor turntable yard',
    description:
      'A short branch leaves the main loop for a turntable with three engine sheds round it, past a water tower. A barrel loader stands by the main line. Pieces to add: 3 engine shed tracks.',
    piecesToAdd: [{ typeId: 'engine_shed_track', quantity: 3 }],
    track: (line) =>
      line
        .lay(
          [
            ['8in', 'start'],
            '8in',
            '8in',
            'left',
            'left',
            '6in',
            'signal house',
            '4in',
            'left',
            'left',
            '8in',
            '8in',
            '8in',
            'left',
            'left',
            ['split left', 'yard'],
            '8in',
            'left',
            'left',
          ],
          { to: 'start.a' },
        )
        .lay(['left', '3in', ['turntable', 'table'], 'shed track'], {
          from: 'yard.diverge',
        })
        .lay(['shed track'], { from: 'table.s' })
        .lay(['two pegs', 'shed track'], { from: 'table.n' }),
    things: [
      ['barrel_loader', 120, -279, 90],
      ['water_tower_yellow', -300, 60],
      ['station', -220, -317],
      ['hill', 270, 250],
      ['tree', 120, 260],
      ['pine', -20, 270],
      ['pine', -250, 190],
      ['tree', -320, 270],
      ['sign_stop', 60, -80],
      ['sign_light', -60, -140],
      ['tree', 330, -200],
      ['tree', 250, -120],
      ['pine', 400, -60],
    ],
    trains: [{ name: 'Yard train', cars: 1 }],
  },
  {
    id: 'stone-bridge-eight',
    name: 'Classic Sodor stone bridge over and under',
    description:
      'A figure eight that climbs over itself on the arched stone bridge, so two trains can run without a level crossing.',
    piecesToAdd: [],
    track: (line) =>
      line.lay(
        [
          ['stone bridge', 'bridge'],
          '3in',
          'small left',
          'small left',
          'left',
          'left',
          '2in',
          'small left',
          'small left',
          'water tower',
          '8in',
          'signal house',
          'small right',
          'small right',
          '2in',
          'right',
          'right',
          'small right',
          'small right',
          '3in',
        ],
        { to: 'bridge.a' },
      ),
    things: [
      ['station', -160, -242],
      ['hill', -290, 250],
      ['hill', 280, -240],
      ['pine', -170, 330],
      ['tree', -120, 180],
      ['tree', -400, 180],
      ['pine', 120, -330],
      ['tree', 130, -120],
      ['tree', 420, -120],
      ['pine', 210, 190],
      ['tree', 260, 130],
      ['tree', -270, -130],
      ['pine', 500, 330],
      ['pine', -500, -340],
      ['sign_light', 50, -60],
      ['sign_crossing', -50, 60],
    ],
    trains: [
      { name: 'Bridge train', cars: 2 },
      { name: 'Valley train', cars: 1 },
    ],
  },
  {
    id: 'mountain-line',
    name: 'Classic Sodor mountain line',
    description:
      'Over the arched hill, through the tunnel, and across the stone bridge in one trip round.',
    piecesToAdd: [],
    track: (line) =>
      line.lay(
        [
          ['hill up', 'start'],
          'hill',
          'hill down',
          '8in',
          '4in',
          'left',
          'left',
          '6in',
          'left',
          'left',
          'water tower',
          'stone bridge',
          '8in',
          'left',
          'left',
          'signal house',
          '2in',
          'left',
          'left',
        ],
        { to: 'start.a' },
      ),
    tunnels: [
      ['tunnel_straight', 184, -278],
      ['tunnel_portal', 534, 0, 90],
    ],
    things: [
      ['hill', 190, -150],
      ['hill', 410, -60],
      ['station', -236, 217, 180],
      ['pine', 60, -130],
      ['pine', 60, -190],
      ['pine', 300, -170],
      ['pine', 320, 40],
      ['tree', -250, -90],
      ['tree', -150, -160],
      ['tree', -80, -60],
      ['pine', 150, 60],
      ['tree', -330, 60],
      ['tree', 300, 150],
      ['pine', 590, 370],
      ['pine', -590, -370],
    ],
    trains: [{ name: 'Mountain train', cars: 2 }],
  },
  {
    id: 'water-stop-loop',
    name: 'Classic Sodor water stop loop',
    description:
      'A level figure eight with a water tower on each side of the crossing, for thirsty steam engines.',
    piecesToAdd: [],
    track: (line) =>
      line
        .lay(
          [
            ['crossing', 'cross'],
            '2in',
            'water tower',
            '2in',
            'signal house',
            'small left',
            'small left',
            'left',
            'left',
            '6in',
            'small left',
            'small left',
            '5.75in',
          ],
          { to: 'cross.n' },
        )
        .lay(
          [
            '5.75in',
            'small right',
            'small right',
            '6in',
            'right',
            'right',
            'small right',
            'small right',
            '6in',
            '6in',
          ],
          { from: 'cross.s', to: 'cross.w' },
        ),
    things: [
      ['water_tower_yellow', -200, -58, 180],
      ['water_tower_yellow', 180, 252, 180],
      ['sign_crossing', 42, -42],
      ['sign_crossing', -42, 42],
      ['station', -190, -249],
      ['hill', -290, 220],
      ['hill', 300, -210],
      ['tree', -150, 130],
      ['pine', -420, 120],
      ['tree', -120, 300],
      ['tree', 140, -140],
      ['pine', 120, -310],
      ['tree', 470, -140],
      ['pine', 340, 190],
      ['tree', -350, -160],
      ['sign_stop', 90, 48],
    ],
    trains: [{ name: 'Water train', cars: 2 }],
  },
  {
    id: 'lifting-bridge-harbour',
    name: 'Classic Sodor lifting bridge harbour',
    description:
      'The line climbs to the lifting bridge, drops to the quay, and passes back underneath.',
    piecesToAdd: [],
    track: (line) =>
      line
        // The bridge has its peg at the hut's end, where the line comes onto it.
        .lay([
          ['up to a socket', 'start'],
          ['lifting bridge', 'bridge'],
        ])
        .lay(
          [
            'down',
            'two pegs',
            'small left',
            'small left',
            'left',
            'left',
            '5.75in',
            'small left',
            'small left',
            'signal house',
            '3in',
          ],
          { from: 'bridge.b', to: 'bridge.b_lower' },
        )
        .lay(
          [
            '2in',
            '3in',
            '2in',
            'small right',
            'small right',
            'two pegs',
            ['crane', 'crane'],
            'right',
            'right',
            'small right',
            'small right',
          ],
          { from: 'bridge.a_lower', to: 'start.b' },
        )
        .closeCraneLane('crane'),
    things: [
      ['barrel_loader', -190, -233, 90],
      ['station', 240, 190],
      ['hill', -290, 230],
      ['tree', -120, 150],
      ['tree', -430, 120],
      ['pine', -160, 300],
      ['tree', 120, -150],
      ['tree', 300, -130],
      ['hill', 320, -260],
      ['pine', 180, -310],
      ['tree', 490, -260],
      ['tree', -340, -150],
      ['sign_light', 50, -60],
      ['sign_stop', -52, 60],
    ],
    trains: [
      { name: 'Harbour train', cars: 2 },
      { name: 'Quay train', cars: 1 },
    ],
  },
  {
    id: 'whole-island',
    name: 'Classic Sodor whole island',
    description:
      'The big one, for a whole play table: a cut-off runs under the stone bridge and back to the loop, past a short siding where the cargo crane stands against the sawmill. A second siding turns back off the top of the loop and climbs a ramp to the top level of the sawmill. Also a passing loop, tunnel, grain mill, airfield, farm, station, and water towers.',
    piecesToAdd: [],
    track: (line) =>
      line
        .lay(
          [
            ['signal house', 'start'],
            ['T split left', 'south'],
            'water tower',
            '4in',
            '5.75in',
            '3in',
            '2in',
            'left',
            'left',
            'grain mill',
            ['merge from left', 'rejoin'],
            'long two pegs',
            'left',
            'left',
            ['small split left', 'in'],
            '5.75in',
            ['small join from left', 'out'],
            ['small split left', 'climb'],
            ['T split left', 'north'],
            '4in',
            'left',
            'left',
            'mini',
            ['split left', 'cutoff'],
            'medium',
            'left',
            'left',
          ],
          { to: 'start.a' },
        )
        .lay(['small right', '2in', 'small right'], {
          from: 'in.diverge',
          to: 'out.diverge',
        })
        .lay(['stone bridge', '2in', 'two pegs', '3in'], {
          from: 'south.diverge',
          to: 'north.diverge',
        })
        // The cut-off runs under the stone bridge and rejoins the loop.
        .lay(
          [
            'left',
            'long',
            '3in',
            ['small split left', 'spur'],
            'two sockets',
            '5.75in',
            '5.75in',
            '2in',
            'left',
          ],
          { from: 'cutoff.diverge', to: 'rejoin.diverge' },
        )
        // The crane stands against the sawmill, one lane into each of its low tracks.
        .lay(['2in', 'small right', ['crane', 'crane'], ['sawmill', 'mill']], {
          from: 'spur.diverge',
        })
        .lay(['buffer'], { from: 'crane.a2' })
        // A siding turns back off the top of the loop and climbs to the sawmill's top
        // level. The far end of that level stops at a buffer.
        .lay(['small left', 'small left', 'small left', 'up'], {
          from: 'climb.diverge',
          to: 'mill.a_upper',
        })
        .lay(['riser', 'buffer'], { from: 'mill.b_upper' }),
    tunnels: [['tunnel_straight', 150, -373]],
    things: [
      ['airfield', 330, -225],
      ['barn', 20, -215],
      ['station', 213, 252],
      ['barrel_loader', -330, 273, 270],
      ['water_tower_yellow', -410, -300],
      ['water_tower_yellow', -500, 80],
      ['hill', -350, 100],
      ['tree', 480, -120],
      ['tree', 500, -175],
      ['tree', -420, -180],
      ['pine', -250, -180],
      ['pine', -330, -140],
      ['pine', -460, 200],
      ['pine', -250, 220],
      ['pine', -125, 200],
      ['pine', 20, 200],
      ['sign_crossing', -60, 40],
      ['sign_stop', 40, 90],
      ['sign_light', -130, -200],
      ['tree', 130, -135],
      ['pine', 590, 395],
      ['tree', -590, -385],
    ],
    trains: [
      { name: 'Island express', cars: 2, routing: 'alternate' },
      { name: 'Goods train', cars: 1 },
    ],
  },
  {
    id: 'knapford-station',
    name: 'Classic Sodor Knapford station',
    description:
      'Two Y switches face each other to put a track on each side of Knapford station, so two trains can call at once. Pieces to add: 1 Y switch with socket branches.',
    piecesToAdd: [{ typeId: 'switch_y_sockets', quantity: 1 }],
    track: (line) =>
      line
        .lay(
          [
            ['Y split', 'in'],
            'small right',
            'signal house',
            '4in',
            '4in',
            'water tower',
            'small right',
            ['Y join', 'out'],
            'left',
            'left',
            '4in',
            'left',
            'left',
            '8in',
            '8in',
            '8in',
            '4in',
            'left',
            'left',
            '4in',
            'left',
            'left',
          ],
          { to: 'in.stem' },
        )
        .lay(['small left', '8in', '8in', 'small left'], {
          from: 'in.right',
          to: 'out.left',
        }),
    things: [
      ['station', -60, -221],
      ['station', 60, -221],
      ['stop', -40, -90],
      ['hill', 250, 60],
      ['barn', -220, 60],
      ['tree', -60, 120],
      ['tree', 60, 40],
      ['pine', 120, 180],
      ['tree', -380, 40],
      ['sign_crossing', -400, -300],
      ['sign_light', 400, -300],
      ['pine', 580, 370],
      ['tree', -580, 370],
    ],
    trains: [
      { name: 'Express', cars: 2, routing: 'alternate' },
      { name: 'Branch train', cars: 1, routing: 'alternate' },
    ],
  },
  {
    id: 'tidmouth-sheds',
    name: 'Classic Sodor Tidmouth sheds',
    description:
      'Two switches face each other, so engines can leave the loop from either side for a turntable with three sheds. Pieces to add: 1 short switch with socket branches and 3 engine shed tracks.',
    piecesToAdd: [
      { typeId: 'switch_right_short_sockets', quantity: 1 },
      { typeId: 'engine_shed_track', quantity: 3 },
    ],
    track: (line) =>
      line
        .lay(
          [
            ['8in', 'start'],
            ['small split left', 'west'],
            '3in',
            ['small join from left', 'east'],
            'water tower',
            '4in',
            'left',
            'left',
            '8in',
            'left',
            'left',
            '8in',
            '5.75in',
            '5.75in',
            'signal house',
            '4in',
            'left',
            'left',
            '8in',
            'left',
            'left',
          ],
          { to: 'start.a' },
        )
        .lay(['two sockets', ['Y up', 'Y']], { from: 'west.diverge' })
        .lay(['2in'], { from: 'Y.left', to: 'east.diverge' })
        .lay([['turntable up', 'table'], 'two pegs', 'shed track'], { from: 'Y.stem' })
        .lay(['shed track'], { from: 'table.e' })
        .lay(['two pegs', 'shed track'], { from: 'table.w' }),
    things: [
      ['shed', 290, -77, 90],
      ['shed', -340, -77, 90],
      ['barrel_loader', -292, 204, 270],
      ['hill', 250, 160],
      ['station', -230, -245],
      ['sign_stop', 110, -170],
      ['sign_light', -110, -170],
      ['tree', -400, 60],
      ['tree', 390, 60],
      ['pine', -100, 200],
      ['pine', 100, 200],
      ['pine', 590, 390],
      ['tree', -590, -390],
    ],
    trains: [{ name: 'Shed train', cars: 1 }],
  },
  {
    id: 'quarry-line',
    name: 'Classic Sodor quarry line',
    description:
      'A passing loop runs round the inside of the oval and up beside the main line, so the double-track cargo crane spans both tracks. Stone trains load on one side while trains pass on the other, then run through the tunnel.',
    piecesToAdd: [],
    track: (line) =>
      line
        .lay(
          [
            ['split left', 'in'],
            '4in',
            'signal house',
            '5.75in',
            '5.75in',
            'left',
            'left',
            '3in',
            '2in',
            ['crane', 'crane'],
            '3in',
            '2in',
            'left',
            'left',
            '5.75in',
            '5.75in',
            ['merge from left', 'rejoin'],
            '8in',
            'left',
            'left',
            'water tower',
            '8in',
            'two pegs',
            'left',
            'left',
          ],
          { to: 'in.stem' },
        )
        .lay(['right', '8in', '4in', 'left', 'left'], {
          from: 'in.diverge',
          to: 'crane.a2',
        })
        .lay(['left', 'left', '4in', 'right'], {
          from: 'crane.b2',
          to: 'rejoin.diverge',
        }),
    tunnels: [['tunnel_straight', 174, 378]],
    things: [
      ['hill', -330, 0],
      ['hill', -130, 40],
      ['hill', 80, 0],
      ['barrel_loader', 165, -158, 90],
      ['sign_stop', 575, -100],
      ['sign_crossing', -470, -60],
      ['pine', -380, 160],
      ['pine', -250, 170],
      ['pine', 300, 60],
      ['tree', -20, 170],
      ['tree', -590, 370],
      ['pine', 590, 370],
    ],
    trains: [
      { name: 'Quarry train', cars: 2, routing: 'alternate' },
      { name: 'Stone train', cars: 1 },
    ],
  },
];
