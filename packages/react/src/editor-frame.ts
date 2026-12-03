import * as React from 'react';

/**
 * Lets a component that frames a MathEditor, such as MathInput, start a drag
 * selection in it from a mouse down outside the math, e.g. on the frame's
 * padding. The frame puts the cursor where the drag starts, then calls
 * `startDrag`, and the editor extends the selection from there as the mouse
 * moves, as if the mouse down had been on the math.
 *
 * The editor fills in `startDrag` while it's mounted. It's internal to the
 * package: MathEditorHandle is the public way to drive an editor.
 */
export type EditorFrame = {
  startDrag: (() => void) | null;
};

export const EditorFrameContext = React.createContext<EditorFrame | null>(null);
