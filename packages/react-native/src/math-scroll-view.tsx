import * as React from 'react';
import { ScrollView } from 'react-native';
import type {
  NativeScrollEvent,
  NativeSyntheticEvent,
  ScrollViewInstance,
  ScrollViewProps,
} from 'react-native';

import { ScrollerContext } from './math-provider-context';
import type { EditorScroller } from './math-provider-context';

// The space kept between a focused editor and the top of the keypad, so that
// the box around a MathInput shows too.
const REVEAL_MARGIN = 16;

/**
 * A `ScrollView` that scrolls the focused `MathEditor` or `MathInput` inside it
 * above the keypad of `MathProvider`, as the system scrolls a text field
 * above the system keyboard. It takes the same props as `ScrollView`.
 *
 * ```tsx
 * <MathProvider>
 *   <MathScrollView>
 *     <MathInput />
 *   </MathScrollView>
 * </MathProvider>
 * ```
 */
export const MathScrollView = React.forwardRef<
  ScrollViewInstance,
  ScrollViewProps
>((props, ref) => {
  const scrollRef = React.useRef<ScrollViewInstance>(null);
  React.useImperativeHandle(ref, () => scrollRef.current!, []);
  // Where the ScrollView is scrolled to. It has no way to read it back.
  const offsetY = React.useRef(0);

  const scroller = React.useMemo(
    (): EditorScroller => ({
      // Works out where to scroll to from where the editor is in the
      // content and where the ScrollView is in the window, neither of which
      // depends on how far it's scrolled. Adding to the scroll offset
      // instead would overshoot when a second reveal comes before the first
      // one's scroll has reported where it got to.
      reveal: (view, limit) => {
        const scroll = scrollRef.current;
        const content = scroll?.getInnerViewRef();
        if (!scroll || !content) {
          return;
        }
        scroll.measureInWindow((_x, top) => {
          view.measureLayout(content, (_left, y, _width, height) => {
            // The offset that puts the editor's bottom, and a margin, just
            // above `limit`.
            const target = y + height + REVEAL_MARGIN - (limit - top);
            if (target > offsetY.current) {
              offsetY.current = target;
              scroll.scrollTo({ y: target, animated: true });
            }
          });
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
    <ScrollerContext.Provider value={scroller}>
      <ScrollView
        scrollEventThrottle={16}
        {...props}
        ref={scrollRef}
        onScroll={handleScroll}
      />
    </ScrollerContext.Provider>
  );
});

MathScrollView.displayName = 'MathScrollView';
