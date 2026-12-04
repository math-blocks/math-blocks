import * as React from 'react';

// Elements that handle their own mouse down, e.g. a button in MathInput's
// `suffix`.
const CONTROLS =
  'a[href], button, input, select, textarea, label, [tabindex], [contenteditable]';

/**
 * Calls `onMouseDown` for a main-button mouse down on the editor's frame (its
 * `frameRef` prop, such as MathInput's box) outside the editor itself, e.g. on
 * the frame's padding. A mouse down on something interactive in the frame,
 * such as a button, is left to it. Does nothing when the editor has no frame.
 *
 * The listener is added to the element in `frameRef` when the editor mounts,
 * or when it's given a different ref. `onMouseDown` is read when the event
 * happens, so it can change on every render.
 */
export const useFrameMouseDown = (
  frameRef: React.RefObject<HTMLElement | null> | undefined,
  editorRef: React.RefObject<HTMLElement | null>,
  onMouseDown: (e: MouseEvent) => void,
): void => {
  const latest = React.useRef(onMouseDown);
  latest.current = onMouseDown;

  React.useEffect(() => {
    const frame = frameRef?.current;
    if (!frame) {
      return;
    }
    const listener = (e: MouseEvent): void => {
      const target = e.target as Element;
      const control = target.closest(CONTROLS);
      if (
        e.button !== 0 ||
        editorRef.current?.contains(target) ||
        (control !== null && frame.contains(control))
      ) {
        return;
      }
      latest.current(e);
    };
    frame.addEventListener('mousedown', listener);
    return () => frame.removeEventListener('mousedown', listener);
  }, [frameRef, editorRef]);
};
