import { replaceActiveLayout } from '../layout/document';
import { placeObject } from '../layout/objects';
import { setStatus } from '../ui/shell';
import type { EditorRuntime } from './runtime';

/**
 * Put the table object chosen in the palette at a layout point. Returns false when no
 * object is being placed. A refused spot is reported and leaves the undo history alone.
 */
export function placeObjectAt(app: EditorRuntime, x: number, y: number): boolean {
  if (!app.placingObjectId) return false;
  try {
    const next = placeObject(app.layout(), app.placingObjectId, x, y);
    app.pushUndo();
    void app.commit(replaceActiveLayout(app.workspace, next));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not place object';
    setStatus(app.ui.status, message, 'error');
    app.ui.toast.show(message, 'error');
  }
  return true;
}
