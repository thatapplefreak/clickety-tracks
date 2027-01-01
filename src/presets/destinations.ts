// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
import { emptyLayout } from '../layout/document';
import { newId } from '../layout/ids';
import { addScenery, setObjectRotation, type ObjectModel } from '../layout/objects';
import { makePlacedPiece } from '../layout/piece';
import type { Layout, TrainDef, TrainRouting } from '../layout/types';
import { TrackLine } from './track-line';

/** Classic play table, about 49.5 by 33.5 inches. Every layout here fits on it. */
export const PLAY_TABLE = { widthMm: 1257, depthMm: 851 };

/** Preset id, the middle of the object in millimetres, and a turn in degrees. */
type Thing = [preset: ObjectModel, x: number, y: number, degrees?: number];

interface TrainPlan {
  name: string;
  cars: number;
  routing?: TrainRouting;
}

interface Plan {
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

export interface DestinationLayout {
  id: string;
  name: string;
  description: string;
  piecesToAdd: { typeId: string; quantity: number }[];
  build: () => Layout;
}

const PLANS: Plan[] = [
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
        .lay(['left', '8in', 'two sockets', '8in', '4in', 'buffer'], {
          from: 'siding.diverge',
        }),
    things: [
      ['sawmill', 150, -10],
      ['pine', -190, 60],
      ['pine', -130, 110],
      ['pine', -50, 60],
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
      'A harbour loop with a goods siding. The cargo crane stands over the siding, so one train can load while another goes by.',
    piecesToAdd: [],
    track: (line) =>
      line
        .lay(
          [
            ['split left', 'in'],
            '8in',
            '6in',
            'two sockets',
            ['merge from left', 'out'],
            'two pegs',
            'left',
            'left',
            '6in',
            'left',
            'left',
            '8in',
            '8in',
            '8in',
            '3in',
            '3in',
            'left',
            'left',
            '6in',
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
      ['crane', -28, -160],
      ['barrel_loader', 110, 206, 180],
      ['station', -210, 217, 180],
      ['signal_house', -350, -208],
      ['water_tower', -512, 0],
      ['sign_light', 270, -110],
      ['stop', 90, -90],
      ['hill', 400, 60],
      ['tree', 300, 170],
      ['tree', -40, 20],
      ['pine', -330, 90],
      ['pine', -270, 40],
      ['tree', 180, 30],
      ['tree', -590, 370],
      ['pine', 590, -370],
    ],
    trains: [
      { name: 'Cargo train', cars: 2, routing: 'alternate' },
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
          '8in',
          'small right',
          'small right',
          'left',
          'left',
          'left',
          'left',
          '8in',
          '4in',
          'left',
          'left',
        ],
        { to: 'start.a' },
      ),
    things: [
      ['airfield', 200, 172],
      ['stop', 76, 84],
      ['station', 0, -295],
      ['water_tower', -300, -60],
      ['signal_house', 300, -70, 180],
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
            ['6in', 'start'],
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
            '4in',
            'left',
            'left',
            '3in',
            'left',
            'left',
          ],
          { to: 'start.a' },
        )
        .lay(['8in', 'two sockets'], { from: 'south.diverge', to: 'north.diverge' }),
    things: [
      ['grain_mill', -190, -238],
      ['barn', 215, -141],
      ['water_tower_yellow', 64, 20],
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
            '8in',
            '6in',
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
            '6in',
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
      ['station', 5, -219],
      ['signal_house', -330, -205],
      ['water_tower', -20, -98],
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
        .lay(['left', '8in', ['Y split', 'Y'], 'small right', 'shed track'], {
          from: 'yard.diverge',
        })
        .lay(['small left', 'shed track'], { from: 'Y.right' }),
    things: [
      ['water_tower', -170, -34],
      ['signal_house', -350, 20],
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
      'A branch runs from the main loop on to a turntable, with two engine sheds and a buffer stop round it. Pieces to add: 2 engine shed tracks.',
    piecesToAdd: [{ typeId: 'engine_shed_track', quantity: 2 }],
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
            '8in',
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
        .lay(['left', '8in', ['turntable', 'table'], 'shed track'], {
          from: 'yard.diverge',
        })
        .lay(['shed track'], { from: 'table.s' })
        .lay(['buffer'], { from: 'table.n' }),
    things: [
      ['barrel_loader', 82, 104],
      ['water_tower_yellow', -200, 32],
      ['station', -220, -317],
      ['signal_house', 330, 90],
      ['hill', 270, 250],
      ['tree', 120, 260],
      ['pine', -80, 270],
      ['pine', -200, 190],
      ['tree', -300, 270],
      ['sign_stop', 60, -80],
      ['sign_light', -120, -90],
      ['tree', 300, -230],
      ['tree', 200, -290],
      ['pine', 400, -160],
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
          '4in',
          '8in',
          '4in',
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
      ['water_tower', 66, 120],
      ['hill', -290, 250],
      ['hill', 280, -240],
      ['signal_house', -190, 62],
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
          '4in',
          'stone bridge',
          '8in',
          'left',
          'left',
          '6in',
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
      ['signal_house', -380, -100],
      ['water_tower', 40, 200, 180],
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
            '6in',
            '6in',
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
      ['water_tower', 200, 58],
      ['water_tower_yellow', -200, -58, 180],
      ['water_tower_yellow', 180, 252, 180],
      ['sign_crossing', 42, -42],
      ['sign_crossing', -42, 42],
      ['station', -190, -249],
      ['signal_house', 320, 60],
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
            '4in',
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
            '5.75in',
            'right',
            'right',
            'small right',
            'small right',
          ],
          { from: 'bridge.a_lower', to: 'start.b' },
        ),
    things: [
      ['crane', 180, 312],
      ['barrel_loader', -190, -242],
      ['signal_house', 150, 62],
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
      'The big one, for a whole play table: sawmill siding under the stone bridge, passing loop, tunnel, grain mill, cargo crane, airfield, farm, station, and water towers.',
    piecesToAdd: [],
    track: (line) =>
      line
        .lay(
          [
            ['6in', 'start'],
            ['T split left', 'south'],
            '8in',
            '6in',
            'left',
            'left',
            '5.75in',
            '6in',
            '3in',
            'left',
            'left',
            ['small split left', 'in'],
            '4in',
            'two sockets',
            ['small merge from left', 'out'],
            ['T merge from left', 'north'],
            'two pegs',
            '4in',
            'left',
            'left',
            ['split left', 'siding'],
            '6in',
            '3in',
            'left',
            'left',
          ],
          { to: 'start.a' },
        )
        .lay(['small right', 'two sockets', 'small right'], {
          from: 'in.diverge',
          to: 'out.diverge',
        })
        .lay(['3in', 'stone bridge', 'two sockets', '3in'], {
          from: 'south.diverge',
          to: 'north.diverge',
        })
        .lay(['left', '8in', '8in', 'two sockets', '6in', 'buffer'], {
          from: 'siding.diverge',
        }),
    tunnels: [['tunnel_straight', 566, 66, 90]],
    things: [
      ['crane', -260, -20],
      ['sawmill', 150, 66],
      ['grain_mill', 565, -110, 90],
      ['airfield', 280, -260],
      ['barn', 70, -296],
      ['station', 176, 261, 180],
      ['barrel_loader', -330, 309, 180],
      ['signal_house', -250, -330],
      ['water_tower', -44, 170],
      ['water_tower_yellow', -340, -322],
      ['water_tower_yellow', -190, 130],
      ['hill', 400, 110],
      ['tree', 460, -40],
      ['tree', 420, -150],
      ['tree', -420, -180],
      ['pine', -250, -180],
      ['pine', -330, -140],
      ['pine', -300, 110],
      ['pine', -380, 180],
      ['pine', 280, 120],
      ['pine', 20, 120],
      ['sign_crossing', -50, 30],
      ['sign_stop', 320, -50],
      ['sign_light', -180, -290],
      ['tree', 0, -140],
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
            '8in',
            '8in',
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
      ['signal_house', -330, -90],
      ['water_tower', 360, -70],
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
            '8in',
            'left',
            'left',
            '8in',
            'left',
            'left',
            '8in',
            '5.75in',
            '5.75in',
            '8in',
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
      ['water_tower', 130, 40],
      ['signal_house', -140, 40],
      ['barrel_loader', -230, 130],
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
      'The cargo crane loads stone on a quarry siding while trains pass on two tracks beside it, then run through the tunnel. Pieces to add: 1 switch with socket branches.',
    piecesToAdd: [{ typeId: 'switch_right_sockets', quantity: 1 }],
    track: (line) =>
      line
        .lay(
          [
            ['split left', 'in'],
            '8in',
            '5.75in',
            '5.75in',
            ['join from left', 'out'],
            'left',
            'left',
            '4in',
            'left',
            'left',
            '8in',
            '8in',
            '8in',
            '4in',
            '3in',
            'left',
            'left',
            '4in',
            'left',
            'left',
          ],
          { to: 'in.stem' },
        )
        .lay(['right', ['split left', 'quarry'], '3in', 'right'], {
          from: 'in.diverge',
          to: 'out.diverge',
        })
        .lay(['right', 'two sockets', '8in', 'buffer'], { from: 'quarry.diverge' }),
    tunnels: [['tunnel_straight', 0, 253]],
    things: [
      ['crane', 330, -17],
      ['hill', 90, 150],
      ['hill', -120, 150],
      ['hill', -290, 50],
      ['barrel_loader', 300, 155],
      ['signal_house', 0, -194],
      ['water_tower', -440, 60],
      ['sign_stop', 480, -90],
      ['sign_crossing', -470, -60],
      ['pine', -260, 170],
      ['pine', -400, 150],
      ['pine', 0, 60],
      ['tree', 400, 170],
      ['tree', -590, 370],
      ['pine', 590, 370],
    ],
    trains: [
      { name: 'Quarry train', cars: 2, routing: 'alternate' },
      { name: 'Stone train', cars: 1 },
    ],
  },
];

function build(plan: Plan): Layout {
  const line = plan.track(new TrackLine(plan.id));
  const { pieces, connections } = line.finish();
  const tunnels = (plan.tunnels ?? []).map(([typeId, x, y, degrees = 0], i) =>
    makePlacedPiece(typeId, {
      id: `${plan.id}_tunnel${i + 1}`,
      x,
      y,
      rotation: radians(degrees),
    }),
  );
  const all = [...pieces, ...tunnels];
  const layout: Layout = {
    ...emptyLayout(plan.name),
    table: { ...PLAY_TABLE },
    pieces: all,
    connections,
    trains: plan.trains.map((train, i) =>
      // A train starts on this piece. Send it the way the track was laid.
      trainDef(
        train,
        line.directionOf(Math.floor((all.length * i) / plan.trains.length)),
      ),
    ),
    safeRunning: plan.trains.length > 1,
  };
  const placed = addScenery(
    layout,
    plan.things.map(([preset, x, y]) => [preset, x, y]),
  );
  const turned = plan.things.reduce(
    (current, [, , , degrees], i) =>
      degrees
        ? setObjectRotation(current, current.objects[i]!.id, radians(degrees))
        : current,
    placed,
  );
  return { ...turned, revision: layout.revision };
}

function trainDef({ name, cars, routing }: TrainPlan, direction: 1 | -1): TrainDef {
  return {
    id: newId('train'),
    name,
    direction,
    cars: [
      { kind: 'engine', lengthMm: 78 },
      ...Array.from({ length: cars }, () => ({ kind: 'car' as const, lengthMm: 62 })),
    ],
    ...(routing ? { routing } : {}),
  };
}

function radians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Ready-made layouts built around classic wooden-railway destinations. */
export const DESTINATION_LAYOUTS: DestinationLayout[] = PLANS.map((plan) => ({
  id: plan.id,
  name: plan.name,
  description: plan.description,
  piecesToAdd: plan.piecesToAdd,
  build: () => build(plan),
}));
