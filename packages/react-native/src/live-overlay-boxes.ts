import * as React from 'react';
import {
  measure,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import type {
  AnimatedRef,
  MeasuredDimensions,
  SharedValue,
} from 'react-native-reanimated';
import type { View } from 'react-native';

import { MathProviderContext } from './math-provider-context';
import type { OverlayBoxes } from './overlay-boxes';

/** An animated ref on a `View`, which the UI thread can measure. */
export type LiveViewRef = AnimatedRef<View>;

/**
 * Where `view` and `clip` are in the overlay of the nearest `MathProvider`,
 * and the overlay's size, as a shared value that's measured on the UI thread
 * every frame while `shown`. Styles that read it move with a scroll view
 * around the editor, or the editor's own, in the same frame, which measuring
 * on the JavaScript thread, as `useOverlayBoxes` does, can't: that takes a
 * few frames to reach the screen, and lags behind a scroll. It's null while
 * hidden, until the first measurement, and without a `MathProvider`.
 */
export const useLiveOverlayBoxes = (
  shown: boolean,
  view: LiveViewRef,
  clip: LiveViewRef,
): SharedValue<OverlayBoxes | null> => {
  const layer = React.useContext(MathProviderContext)?.overlay.layer ?? null;
  const boxes = useSharedValue<OverlayBoxes | null>(null);
  const update = React.useCallback((): void => {
    'worklet';
    if (!layer) {
      return;
    }
    const layerBox = measure(layer);
    const viewBox = measure(view);
    const clipBox = measure(clip);
    if (!layerBox || !viewBox || !clipBox) {
      return;
    }
    const inLayer = (box: MeasuredDimensions): OverlayBoxes['view'] => ({
      x: box.pageX - layerBox.pageX,
      y: box.pageY - layerBox.pageY,
      width: box.width,
      height: box.height,
    });
    const next: OverlayBoxes = {
      view: inLayer(viewBox),
      clip: inLayer(clipBox),
      layer: { width: layerBox.width, height: layerBox.height },
    };
    const prev = boxes.value;
    if (
      prev &&
      prev.view.x === next.view.x &&
      prev.view.y === next.view.y &&
      prev.view.width === next.view.width &&
      prev.view.height === next.view.height &&
      prev.clip.x === next.clip.x &&
      prev.clip.y === next.clip.y &&
      prev.clip.width === next.clip.width &&
      prev.clip.height === next.clip.height &&
      prev.layer.width === next.layer.width &&
      prev.layer.height === next.layer.height
    ) {
      return;
    }
    boxes.value = next;
  }, [layer, view, clip, boxes]);
  const frames = useFrameCallback(update, false);
  React.useEffect(() => {
    frames.setActive(shown && layer !== null);
    if (!shown) {
      boxes.value = null;
    }
  }, [shown, layer, frames, boxes]);
  return boxes;
};
