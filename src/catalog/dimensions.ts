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
 *    centre-to-centre. Straights: mini 54, short 108, medium 144, long 216.
 *    Large curve inner radius ~182 mm (outer ~222 mm). Short curve inner
 *    radius ~90 mm. A common curved switch is a 144 mm straight plus a large
 *    curve. A Y switch is two short curves joined at one end. A typical
 *    crossing is 108 mm each way. Ascending track is 216 mm and rises 64 mm.
 *    Male peg ~11.5 mm on a ~7 mm neck; female hole ~15–17 mm. Pegs are
 *    intentionally smaller than holes so joints can stretch 2–3 mm.
 *
 * 2. Toy Track Engineer, track-dimension notes
 *    (trackengineer.com/guides/brio-track-geometry): centreline radii 202 mm
 *    (large) and 110 mm (short); a 45° curve advances by 101√2 mm, which is
 *    why loops often close only because of joint play.
 *
 * 3. Trackplanner 40 mm data sheet (trackplanner.io/en/track-systems/brio):
 *    curve radii listed as 110 mm and 202 mm; straights 54 / 108 / 144 / 216.
 *
 * 4. Some makers publish inch names (2", 4", 6", 8" straights; 3½" and 6½"
 *    curves). Those are marketing labels. Compatible 45° peg-and-hole track
 *    is treated as the same family. Inch figures are not used as exact
 *    millimetre lengths here.
 *
 * Assumptions for this prototype
 * - Connector mating faces sit on the wooden end of the piece. Peg length is
 *   ignored; two joined pieces meet end-to-end at those faces.
 * - Centreline radius = inner radius + half of the 40 mm width
 *   (182 + 20 = 202, 90 + 20 = 110).
 * - Straights use the metric 40 mm-system lengths above, not 25.4 mm × inches.
 * - Crossing arms are 108 mm (short-straight / H-cross length).
 * - Switch and Y-switch curves use the same centreline radii as plain curves.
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
export const SOCKET_DEPTH_MM = 8;

export const STRAIGHT_MINI_MM = 54;
export const STRAIGHT_SHORT_MM = 108;
export const STRAIGHT_MEDIUM_MM = 144;
export const STRAIGHT_LONG_MM = 216;

export const CURVE_ANGLE_RAD = Math.PI / 4;
export const CURVE_LARGE_CENTERLINE_RADIUS_MM = 202;
export const CURVE_SMALL_CENTERLINE_RADIUS_MM = 110;

export const SWITCH_STRAIGHT_MM = STRAIGHT_MEDIUM_MM;
export const CROSSING_ARM_MM = STRAIGHT_SHORT_MM;
export const RAMP_LENGTH_MM = STRAIGHT_LONG_MM;
export const RAMP_RISE_MM = 64;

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
/** Search radius used by Close loop when a chain almost meets. */
export const CLOSE_LOOP_SEARCH_MM = 28;

/** After a snap, connectors closer than this are treated as joined. */
export const JOIN_DISTANCE_MM = FLEX_DISTANCE_MM;
export const JOIN_HEADING_RAD = FLEX_HEADING_RAD;

export const DIMENSION_SOURCES = [
  {
    title: 'Independent 40 mm wooden-track guide',
    url: 'https://woodenrailway.info/track/brio-track-guide',
  },
  {
    title: '40 mm track dimensions and geometry',
    url: 'https://trackengineer.com/guides/brio-track-geometry/',
  },
  {
    title: 'Trackplanner 40 mm data sheet',
    url: 'https://trackplanner.io/en/track-systems/brio',
  },
] as const;
