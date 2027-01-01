// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
/**
 * Canonical 40 mm wooden railway geometry used by the catalog.
 *
 * Units are millimetres and radians. The editor stores layout poses in this
 * millimetre space so a future Three.js 3D view can share the same numbers.
 *
 * Sources and assumptions
 * -----------------------
 * 1. Independent 40 mm wooden-track guide
 *    (woodenrailway.info/track/brio-track-guide):
 *    track is 40 mm wide and 12 mm high; grooves 6 mm wide, 3 mm deep, 26 mm
 *    centre-to-centre. Straights: mini 54, short 108, medium 144, long 216,
 *    plus a retired 72 mm middle straight. Large curve inner radius ~182 mm
 *    (outer ~222 mm). Short curve inner radius ~90 mm. Curved switch L/M is a
 *    144 mm straight plus a large curve. Short curved switch O1/P1 is a 108 mm
 *    straight plus a short curve. Y switch O/P is two short curves. Crossing H
 *    is 108 mm; H1 is 116 mm; H2 criss-cross is 144 mm at 45°. Ascending track
 *    is 216 mm and rises 64 mm. Buffer stops R/S are 40 mm. End ramps U/V are
 *    54 mm. T-switch T is a 216 mm straight with ~88 mm inner-radius 90°
 *    curves. Curved crossing H3 is two large curves joined in the middle.
 *    Male peg ~11.5 mm on a ~7 mm neck; female hole ~15–17 mm.
 *
 * 2. Track math, bridge spans (woodenrailway.info/track/track-math):
 *    tied-arch / draw 144 mm, arch / girder 216 mm, double suspension 324 mm,
 *    viaduct suspension 360 mm. Spans exclude ascending track.
 *
 * 3. Toy Track Engineer, track-dimension notes
 *    (trackengineer.com/guides/brio-track-geometry): centreline radii 202 mm
 *    (large) and 110 mm (short); a 45° curve advances by 101√2 mm.
 *
 * 4. Trackplanner 40 mm data sheet (trackplanner.io/en/track-systems/brio):
 *    curve radii 110 mm and 202 mm; straights 54 / 72 / 108 / 144 / 216.
 *
 * 5. IKEA LILLABO measurements collected by Toy Track Engineer
 *    (trackengineer.com/guides/is-ikea-lillabo-compatible-with-brio):
 *    straights 50 / 100 / 146 / 205 / 240 mm; large curve inner radius 185 mm;
 *    half-curve 22.5° on a 180 mm inner radius. IKEA publishes no piece sizes.
 *
 * 6. Inch-named pieces: Mattel measures Thomas Wooden Railway straights
 *    between the flat ends, pegs excluded. Maple Landmark lists overall
 *    lengths that include connectors (4" straight 4.73 in). Bigjigs / Trainz
 *    list a 5 3/4" straight. Lionel / Learning Curve 2" adapters join Great
 *    Railway track to 40 mm wooden track. Inch figures are converted at
 *    25.4 mm per inch and kept as distinct generic types when they differ
 *    from the metric family by more than joint play.
 *
 * 7. Turntables: mechanical 162 × 162 mm (article 33361) and a larger
 *    234 × 234 mm seven-way table (article 33476), from published product
 *    dimensions. This catalog models a 4-way 162 mm table.
 *
 * Assumptions for this prototype
 * - Connector mating faces sit on the wooden end of the piece. Peg length is
 *   ignored; two joined pieces meet end-to-end at those faces.
 * - Centreline radius = inner radius + half of the 40 mm width
 *   (182 + 20 = 202, 90 + 20 = 110, 180 + 20 = 200, 185 + 20 = 205).
 * - End-ramp rise is not published; 12 mm (one track height) is assumed.
 * - Ascending track is level at both ends with a smooth S-curve between them. The
 *   stone bridge is a smooth bump. A hill is an arch between two short end ramps, all
 *   as steep as each other where they meet. No published sizes were found for the hill
 *   and its ramps (searched January 2027; the maker is unknown), so they are estimated
 *   from photos. See the notes at HILL_LENGTH_MM.
 * - Real joints flex; snapping therefore allows a few millimetres of slop,
 *   then writes an exact mate so the graph stays consistent.
 */

export const TRACK_WIDTH_MM = 40;
export const TRACK_HEIGHT_MM = 12;
export const GROOVE_SPACING_MM = 26;
export const GROOVE_WIDTH_MM = 6;

/**
 * Peg-and-socket sizes used for drawing and for refusing like-gender joints.
 *
 * Sources:
 * - woodenrailway.info track guide: male peg about 11.5 mm on a 7 mm neck;
 *   female hole about 15–17 mm with a 5 mm throat. Pegs are smaller than
 *   holes so a joint can stretch 2–3 mm.
 * - 3d-printing-generator wooden-track notes: peg head 11.5 mm, neck 6.5 mm,
 *   peg stick-out about 17.5 mm; hole 12.5 mm with a 7.5 mm neck.
 *
 * This prototype draws the widely cited 11.5 mm peg and a 16 mm socket, and
 * treats a 7 mm neck as the visible stem between the wooden end and the peg.
 */
export const PEG_DIAMETER_MM = 11.5;
export const PEG_NECK_MM = 7;
export const PEG_LENGTH_MM = 12;
export const SOCKET_DIAMETER_MM = 16;
export const SOCKET_NECK_MM = 7.5;

export const INCH_MM = 25.4;

export const STRAIGHT_MINI_MM = 54;
export const STRAIGHT_HALF_MM = 72;
export const STRAIGHT_SHORT_MM = 108;
export const STRAIGHT_MEDIUM_MM = 144;
export const STRAIGHT_LONG_MM = 216;

export const STRAIGHT_2IN_MM = 2 * INCH_MM;
export const STRAIGHT_4IN_MM = 4 * INCH_MM;
export const STRAIGHT_5_75IN_MM = 5.75 * INCH_MM;
export const STRAIGHT_6IN_MM = 6 * INCH_MM;
export const STRAIGHT_8IN_MM = 8 * INCH_MM;
export const STRAIGHT_8_5IN_MM = 8.5 * INCH_MM;

export const STRAIGHT_IKEA_50_MM = 50;
export const STRAIGHT_IKEA_100_MM = 100;
export const STRAIGHT_IKEA_146_MM = 146;
export const STRAIGHT_IKEA_205_MM = 205;
export const STRAIGHT_IKEA_240_MM = 240;

export const CURVE_ANGLE_RAD = Math.PI / 4;
export const CURVE_HALF_ANGLE_RAD = Math.PI / 8;
export const CURVE_LARGE_CENTERLINE_RADIUS_MM = 202;
export const CURVE_SMALL_CENTERLINE_RADIUS_MM = 110;
export const CURVE_IKEA_LARGE_CENTERLINE_RADIUS_MM = 205;
export const CURVE_IKEA_HALF_CENTERLINE_RADIUS_MM = 200;

export const SWITCH_STRAIGHT_MM = STRAIGHT_MEDIUM_MM;
export const SWITCH_SHORT_STRAIGHT_MM = STRAIGHT_SHORT_MM;
/** T-switch straight is a long D piece; curves are within 2 mm of E1. */
export const T_SWITCH_LENGTH_MM = STRAIGHT_LONG_MM;
export const T_SWITCH_INNER_RADIUS_MM = 88;
export const T_SWITCH_CENTERLINE_RADIUS_MM =
  T_SWITCH_INNER_RADIUS_MM + TRACK_WIDTH_MM / 2;
export const CURVED_CROSSING_RADIUS_MM = CURVE_LARGE_CENTERLINE_RADIUS_MM;
export const CROSSING_ARM_MM = STRAIGHT_SHORT_MM;
export const CROSSING_H1_ARM_MM = 116;
export const CROSSING_45_ARM_MM = STRAIGHT_MEDIUM_MM;
export const RAMP_LENGTH_MM = STRAIGHT_LONG_MM;
export const RAMP_RISE_MM = 64;
export const RAMP_END_LENGTH_MM = STRAIGHT_MINI_MM;
/** Unpublished; one track height is the working assumption. */
export const RAMP_END_RISE_MM = TRACK_HEIGHT_MM;
export const BUFFER_LENGTH_MM = 40;
export const BUFFER_LEGACY_LENGTH_MM = STRAIGHT_MINI_MM;
export const RISER_LENGTH_MM = STRAIGHT_SHORT_MM;
export const RISER_HEIGHT_MM = RAMP_RISE_MM;
export const TURNTABLE_SIZE_MM = 162;
export const BRIDGE_SHORT_MM = 144;
export const BRIDGE_MEDIUM_MM = 216;
export const BRIDGE_LONG_MM = 324;
export const BRIDGE_EXTRA_LONG_MM = 360;
/** Estimated from photos of the real pieces. The top is at the two-level height. */
export const STONE_BRIDGE_LENGTH_MM = 360;
export const STONE_BRIDGE_RISE_MM = RAMP_RISE_MM;
/** Half width of the opening under the stone bridge, which clears track and a train. */
export const STONE_BRIDGE_OPENING_MM = 37;
/** The lifting bridge's opening along the piece. It is a little off the middle. */
export const LIFTING_BRIDGE_OPENING_MM = { fromMm: -20, toMm: 62 };
/*
 * Lifting bridge sizes are estimates from photos, not measurements. In a side photo from the
 * crank's side, scaled by the 216 mm length, the lower track crosses 28 mm past the middle,
 * nearer the small pier. In one from the end the base is about 58 mm wide, scaled by its
 * 76 mm height to the top of the deck. They are rounded to 27 and 54 mm, which keep
 * the piece on the grid of standard straights.
 */
/** Where the lower track crosses, along the piece. */
export const LIFTING_BRIDGE_LOWER_X_MM = STRAIGHT_MINI_MM / 2;
/** Width of the one-piece base, and so the length of the lower track through it. */
export const LIFTING_BRIDGE_WIDTH_MM = STRAIGHT_MINI_MM;
/** The hut with the green roof, beside the main pier on the side away from the crank. */
export const LIFTING_BRIDGE_HUT_MM = { fromX: -104, toX: -70, fromY: 27, toY: 57 };
/**
 * The two stop signs, by their posts. Each stands on the deck, on the right of a train that
 * is coming onto the bridge, so one is on the crank's side and the other on the hut's side.
 * The arm points along +X when the bridge is down, and makes `turnRad` to close the track.
 */
export const LIFTING_BRIDGE_SIGNS = [
  { x: -92, y: -22.5, turnRad: Math.PI / 2 },
  { x: 82, y: 22.5, turnRad: -Math.PI / 2 },
] as const;
/** Reach of a stop sign's arm, most of the way across the track. */
export const SIGN_ARM_MM = 38;
/** Gap between the two blocks of a riser. Track and an engine fit through it. */
export const RISER_OPENING_MM = 48;
/*
 * Hill sizes are estimates, not measurements. In a photo from above, scaled by the 40 mm
 * track width, the hill is about 214 mm long and a ramp about 73 mm, pegs excluded. They
 * are rounded to the nearest standard straights, 216 and 72 mm. Perspective makes this
 * good to several millimetres at best. Measure real pieces before changing the values.
 */
/** Estimated from a photo: about 214 mm, taken as a long straight. */
export const HILL_LENGTH_MM = STRAIGHT_LONG_MM;
/**
 * Height of the first hill piece, which stood on the table without end ramps. An estimate,
 * kept only for the retired `ramp_hill` type.
 */
export const HILL_RISE_MM = 36;
/** A hill's short end ramp. Estimated from a photo: about 73 mm, taken as 72 mm. */
export const HILL_RAMP_LENGTH_MM = STRAIGHT_HALF_MM;
/**
 * Height where a ramp meets the hill. A rough estimate: in a side photo the ramp's high end
 * is about 2.5 times as tall as its low end, which is assumed to be one track height (12 mm).
 */
export const HILL_RAMP_RISE_MM = 18;
/**
 * Height of the hill's middle above its ends. Calculated so that the hill starts as steep as
 * its ramp; it is not measured from a photo.
 */
export const HILL_ARCH_RISE_MM =
  (HILL_RAMP_RISE_MM * HILL_LENGTH_MM) / (2 * HILL_RAMP_LENGTH_MM);
export const ADAPTER_2IN_MM = STRAIGHT_2IN_MM;
export const STATION_TRACK_MM = STRAIGHT_MEDIUM_MM;
export const ENGINE_SHED_TRACK_MM = STRAIGHT_MEDIUM_MM;

// Buildings with several tracks of their own. Sizes are estimated from photos, next to
// vehicles of a known length.
/** Middle of each lane under the cargo crane, from the middle of the piece. */
export const CRANE_LANE_OFFSET_MM = 22;
export const CRANE_WIDTH_MM = STRAIGHT_SHORT_MM;
export const CRANE_DEPTH_MM = 116;
export const SAWMILL_WIDTH_MM = 288;
export const SAWMILL_DEPTH_MM = 210;
/** The peg at the front of the left end, and the one beside it, on the table. */
export const SAWMILL_LOWER_Y_MM = -85;
export const SAWMILL_LOWER_INNER_Y_MM = -41;
/** Wood behind each of those pegs, up to the foot of the saw, where trains stop. */
export const SAWMILL_STUB_MM = 10;
/** Dumping track at the back, as high as the top of an ascending ramp. */
export const SAWMILL_UPPER_Y_MM = 55;
export const SAWMILL_UPPER_LENGTH_MM = 180;

/** How close a dragged connector must be before a snap is offered. */
export const SNAP_DISTANCE_MM = 22;
/** Heading error allowed while searching for a snap, in radians (~14°). */
export const SNAP_HEADING_RAD = (14 * Math.PI) / 180;
/**
 * Stored joints may keep this much play. Real 40 mm joints stretch about
 * 2–3 mm and a few degrees; 3 mm / 5° is the top of that published range.
 */
export const FLEX_DISTANCE_MM = 3;
export const FLEX_HEADING_RAD = (5 * Math.PI) / 180;
export const FLEX_HEIGHT_MM = 2;

/** After a snap, connectors closer than this are treated as joined. */
export const JOIN_DISTANCE_MM = FLEX_DISTANCE_MM;
export const JOIN_HEADING_RAD = FLEX_HEADING_RAD;

export const DIMENSION_SOURCES = [
  {
    title: 'Independent 40 mm wooden-track guide',
    url: 'https://woodenrailway.info/track/brio-track-guide',
  },
  {
    title: '40 mm track math and bridge spans',
    url: 'https://woodenrailway.info/track/track-math',
  },
  {
    title: '40 mm track dimensions and geometry',
    url: 'https://trackengineer.com/guides/brio-track-geometry/',
  },
  {
    title: 'Trackplanner 40 mm data sheet',
    url: 'https://trackplanner.io/en/track-systems/brio',
  },
  {
    title: 'IKEA LILLABO compatibility measurements',
    url: 'https://trackengineer.com/guides/is-ikea-lillabo-compatible-with-brio/',
  },
  {
    title: 'Thomas Wooden Railway track list',
    url: 'https://thomaswoodenrailway.fandom.com/wiki/Track',
  },
  {
    title: 'Mattel straight-track measuring note',
    url: 'https://service.mattel.com/us/FAQ_Results.aspx?contentidlist=67133&faqID=67133',
  },
  {
    title: 'Maple Landmark 4 inch straight overall size',
    url: 'https://www.maplelandmark.com/products/track-4-straight',
  },
  {
    title: 'Maple Landmark 2 inch straight overall size',
    url: 'https://nametrains.maplelandmark.com/products/track-2-straight',
  },
  {
    title: 'Maple Landmark 8 inch straight overall size',
    url: 'https://www.maplelandmark.com/products/track-8-straight',
  },
] as const;
