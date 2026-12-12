// Stands in for Reanimated in Jest, for the little of it this package uses.
// Reanimated's own mock loads its web builds, which need a DOM that Skia's
// test environment doesn't have. Here an animated style is worked out again
// on each render, rather than on the UI thread, so the tests see the styles
// Reanimated would set on the screen; and an animated ref is a plain ref.
import * as React from 'react';
import { View } from 'react-native';

type Ref<T> = ((node: T | null) => void) & { current: T | null };

export const useAnimatedRef = <T,>(): Ref<T> =>
  React.useState(() => {
    const ref = ((node: T | null) => {
      ref.current = node;
    }) as Ref<T>;
    ref.current = null;
    return ref;
  })[0];

export const useAnimatedStyle = <T,>(style: () => T): T => style();

export const useSharedValue = <T,>(value: T): { value: T } =>
  React.useState(() => ({ value }))[0];

export const useFrameCallback = (): { setActive: () => void } => ({
  setActive: () => {},
});

export const measure = (): null => null;

// gesture-handler uses these when it finds Reanimated. With Reanimated off
// in the gestures, composing their event handlers is all it needs.
export const useComposedEventHandler =
  <T,>(handlers: (((event: T) => void) | null)[]): ((event: T) => void) =>
  (event) => {
    for (const handler of handlers) {
      handler?.(event);
    }
  };

export const isSharedValue = (): boolean => false;

// gesture-handler wraps its detectors with this when it finds Reanimated.
const createAnimatedComponent = <T,>(component: T): T => component;

export default { View, createAnimatedComponent };
