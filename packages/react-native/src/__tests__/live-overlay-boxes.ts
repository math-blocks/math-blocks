// Stands in for live-overlay-boxes.ts in Jest, which can't run Reanimated's
// UI thread or measure views there. It measures on the JavaScript thread, as
// useOverlayBoxes does, through the measureInWindow the tests mock, and
// returns the boxes in the shape of a shared value, which Reanimated's mock
// reads when it works out a style on each render.
import type { SharedValue } from 'react-native-reanimated';

import { MathProviderContext } from '../math-provider-context';
import type { ViewRef } from '../math-provider-context';
import { useOverlayBoxes } from '../overlay-boxes';
import type { OverlayBoxes } from '../overlay-boxes';
import * as React from 'react';

export type LiveViewRef = React.RefObject<ViewRef | null>;

export const useLiveOverlayBoxes = (
  shown: boolean,
  view: LiveViewRef,
  clip: LiveViewRef,
): SharedValue<OverlayBoxes | null> => {
  React.useContext(MathProviderContext);
  const boxes = useOverlayBoxes(shown, view, clip);
  return { value: boxes } as SharedValue<OverlayBoxes | null>;
};
