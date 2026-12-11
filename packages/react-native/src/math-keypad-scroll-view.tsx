import * as React from 'react';
import { ScrollView } from 'react-native';
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
  ScrollViewProps,
} from 'react-native';

import { KeypadScrollerContext } from './math-keypad-context';
import type { KeypadScroller } from './math-keypad-context';

// The space kept between a focused editor and the top of the keypad, so that
// the box around a MathInput shows too.
const REVEAL_MARGIN = 16;

/**
 * A `ScrollView` that scrolls the focused `MathEditor` or `MathInput` inside it
 * above the keypad of `MathKeypadProvider`, as the system scrolls a text field
 * above the system keyboard. It takes the same props as `ScrollView`.
 *
 * ```tsx
 * <MathKeypadProvider>
 *   <MathKeypadScrollView>
 *     <MathInput />
 *   </MathKeypadScrollView>
 * </MathKeypadProvider>
 * ```
 */
export const MathKeypadScrollView = React.forwardRef<
  ScrollViewInstance,
  ScrollViewProps
>((props, ref) => {
  const scrollRef = React.useRef<ScrollViewInstance>(null);
  React.useImperativeHandle(ref, () => scrollRef.current!, []);
  // Where the ScrollView is scrolled to. It has no way to read it back.
  const offsetY = React.useRef(0);

  const scroller = React.useMemo(
    (): KeypadScroller => ({
      reveal: (view, limit) => {
        view.measureInWindow((_x, y, _width, height) => {
          const overlap = y + height + REVEAL_MARGIN - limit;
          if (overlap > 0) {
            offsetY.current += overlap;
            scrollRef.current?.scrollTo({
              y: offsetY.current,
              animated: true,
            });
          }
        });
      },
    }),
    [],
  );

  const { onScroll } = props;
  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>): void => {
    offsetY.current = e.nativeEvent.contentOffset.y;
    onScroll?.(e);
  };

  return (
    <KeypadScrollerContext.Provider value={scroller}>
      <ScrollView
        scrollEventThrottle={16}
        {...props}
        ref={scrollRef}
        onScroll={handleScroll}
      />
    </KeypadScrollerContext.Provider>
  );
});

MathKeypadScrollView.displayName = 'MathKeypadScrollView';
