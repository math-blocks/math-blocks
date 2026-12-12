import * as React from 'react';
import type { LayoutRectangle } from 'react-native';

import { MathProviderContext } from './math-provider-context';
import type { LayerSize, ViewRef } from './math-provider-context';

/** Where an editor's views are in the overlay, and the overlay's size. */
export type OverlayBoxes = {
  /** The view the math is drawn in. */
  readonly view: LayoutRectangle;
  /** The editor's own view, which the math scrolls inside. */
  readonly clip: LayoutRectangle;
  readonly layer: LayerSize;
};

const sameRect = (a: LayoutRectangle, b: LayoutRectangle): boolean =>
  a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * Where `view` and `clip` are in the overlay of the nearest `MathProvider`,
 * measured each frame while `shown`, since the editor can move without
 * telling anything: a scroll view around it, or the editor's own, can
 * scroll. It's null while hidden, until the first measurement, and without
 * a `MathProvider`. It re-renders only when something moved.
 */
export const useOverlayBoxes = (
  shown: boolean,
  view: React.RefObject<ViewRef | null>,
  clip: React.RefObject<ViewRef | null>,
): OverlayBoxes | null => {
  const overlay = React.useContext(MathProviderContext)?.overlay;
  const [boxes, setBoxes] = React.useState<OverlayBoxes | null>(null);
  React.useEffect(() => {
    if (!shown || !overlay) {
      setBoxes(null);
      return;
    }
    let stopped = false;
    let frame = 0;
    const tick = (): void => {
      const viewNode = view.current;
      const clipNode = clip.current;
      if (viewNode && clipNode) {
        overlay.measure(viewNode, (viewRect, layer) => {
          overlay.measure(clipNode, (clipRect) => {
            if (stopped) {
              return;
            }
            setBoxes((prev) => {
              if (
                prev &&
                sameRect(prev.view, viewRect) &&
                sameRect(prev.clip, clipRect) &&
                prev.layer.width === layer.width &&
                prev.layer.height === layer.height
              ) {
                return prev;
              }
              return { view: viewRect, clip: clipRect, layer };
            });
          });
        });
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
    };
  }, [shown, overlay, view, clip]);
  return boxes;
};
