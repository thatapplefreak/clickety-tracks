export interface ShortcutRow {
  keys: string;
  action: string;
}

export const SHORTCUTS: ShortcutRow[] = [
  { keys: 'R', action: 'Rotate the selected piece 45°' },
  { keys: 'F', action: 'Flip the selected piece' },
  { keys: 'T', action: 'Toggle a selected switch' },
  { keys: 'Delete / Backspace', action: 'Remove the selected piece' },
  { keys: 'Esc', action: 'Cancel placement' },
  { keys: 'Space', action: 'Play or pause trains' },
  { keys: 'Ctrl/Cmd+Z', action: 'Undo' },
  { keys: 'Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y', action: 'Redo' },
  { keys: '?', action: 'Show this shortcut list' },
  { keys: '1 / 2', action: 'Switch 2D or 3D view' },
];

export function isRedoShortcut(event: KeyboardEvent): boolean {
  const key = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && event.shiftKey && key === 'z') return true;
  return (event.ctrlKey || event.metaKey) && key === 'y';
}

export function isUndoShortcut(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'z'
  );
}
