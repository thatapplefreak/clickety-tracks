// Copyright (c) 2026-2027 Byron Zaharako
// SPDX-License-Identifier: LGPL-3.0-only
export type ShortcutId =
  | 'rotate'
  | 'flip'
  | 'switch'
  | 'delete'
  | 'duplicate'
  | 'cancel'
  | 'play'
  | 'view2d'
  | 'view3d'
  | 'undo'
  | 'redo'
  | 'help';

export type KeyPress = Pick<
  KeyboardEvent,
  'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'
>;

export interface ShortcutRow {
  id: ShortcutId;
  group: 'Build' | 'Run and view' | 'Edit';
  /** Each entry is one way to press it, as the keys held together. */
  keys: string[][];
  action: string;
  matches: (event: KeyPress) => boolean;
}

const MOD = 'Ctrl/Cmd';

/** A key held with Ctrl or Cmd alone. */
const withMod =
  (key: string) =>
  (event: KeyPress): boolean =>
    (event.ctrlKey || event.metaKey) &&
    !event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === key;

/** A key on its own. Shift is allowed, so Caps Lock and `?` still work. */
const plain =
  (...keys: string[]) =>
  (event: KeyPress): boolean =>
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    keys.includes(event.key.toLowerCase());

export function isRedoShortcut(event: KeyPress): boolean {
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && key === 'z') return true;
  return (event.ctrlKey || event.metaKey) && key === 'y';
}

export function isUndoShortcut(event: KeyPress): boolean {
  return (
    (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z'
  );
}

/** Every keyboard shortcut. The key handler and the help panel both read this list. */
export const SHORTCUTS: ShortcutRow[] = [
  {
    id: 'rotate',
    group: 'Build',
    keys: [['R']],
    action: 'Rotate the piece or object 45°',
    matches: plain('r'),
  },
  {
    id: 'flip',
    group: 'Build',
    keys: [['F']],
    action: 'Flip the piece over',
    matches: plain('f'),
  },
  {
    id: 'switch',
    group: 'Build',
    keys: [['T']],
    action: 'Work the selected switch, lifting bridge, or sawmill',
    matches: plain('t'),
  },
  {
    id: 'delete',
    group: 'Build',
    keys: [['Delete'], ['Backspace']],
    action: 'Remove the selected pieces or object',
    matches: plain('delete', 'backspace'),
  },
  {
    id: 'duplicate',
    group: 'Build',
    keys: [['D'], [MOD, 'D']],
    action: 'Duplicate the selected pieces or object',
    matches: (event) => plain('d')(event) || withMod('d')(event),
  },
  {
    id: 'cancel',
    group: 'Build',
    keys: [['Esc']],
    action: 'Stop placing a piece or object',
    matches: plain('escape'),
  },
  {
    id: 'play',
    group: 'Run and view',
    keys: [['Space']],
    action: 'Play or pause the trains',
    matches: plain(' '),
  },
  {
    id: 'view2d',
    group: 'Run and view',
    keys: [['1']],
    action: 'Show the 2D view',
    matches: plain('1'),
  },
  {
    id: 'view3d',
    group: 'Run and view',
    keys: [['2']],
    action: 'Show the 3D view',
    matches: plain('2'),
  },
  {
    id: 'undo',
    group: 'Edit',
    keys: [[MOD, 'Z']],
    action: 'Undo',
    matches: isUndoShortcut,
  },
  {
    id: 'redo',
    group: 'Edit',
    keys: [
      [MOD, 'Shift', 'Z'],
      [MOD, 'Y'],
    ],
    action: 'Redo',
    matches: isRedoShortcut,
  },
  {
    id: 'help',
    group: 'Edit',
    keys: [['?']],
    action: 'Open or close this panel',
    matches: (event) => plain('?')(event) || (event.shiftKey && plain('/')(event)),
  },
];

/** Pointer controls on the 2D table, listed under the keys in the help panel. */
export const POINTER_HELP: { input: string; action: string }[] = [
  { input: 'Drag a piece', action: 'Move it and snap it to a neighbour' },
  { input: 'Ctrl/Cmd+click a piece', action: 'Add it to the selection or take it out' },
  { input: 'Drag a table object', action: 'Move it' },
  { input: 'Double-click a switch', action: 'Toggle it' },
  {
    input: 'Double-click a lifting bridge',
    action: 'Raise or lower it (one click in 3D)',
  },
  {
    input: 'Double-click the sawmill',
    action: 'Tip a log for the saw to cut (one click in 3D)',
  },
  { input: 'Drag empty table', action: 'Pan (or Shift+drag anywhere)' },
  { input: 'Right-click while placing', action: 'Stop placing a piece or object' },
  { input: 'Wheel or pinch', action: 'Zoom' },
  { input: 'Two-finger twist', action: 'Rotate the selected piece or object' },
  { input: 'Click a toppled train', action: 'Put it back on the track' },
];

export function shortcutFor(event: KeyPress): ShortcutId | null {
  return SHORTCUTS.find((row) => row.matches(event))?.id ?? null;
}
