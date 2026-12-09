/**
 * The horizontal part of a scroll container that's in view.
 */
export type ScrollView = {
  readonly scrollLeft: number;
  readonly clientWidth: number;
};

/**
 * Returns the `scrollLeft` that brings the span from `start` to `end` (in the
 * scroll container's content coordinates) into view, with `margin` pixels on
 * either side, scrolling as little as possible. Returns the current
 * `scrollLeft` when the span is already in view.
 *
 * The margin shrinks when the view is too narrow to fit it on both sides of
 * the span, so that scrolling one way to fit it can't push the other side
 * out of view.
 */
export const getScrollLeftToShow = (
  view: ScrollView,
  start: number,
  end: number,
  margin: number,
): number => {
  const { scrollLeft, clientWidth } = view;
  const fit = Math.max(0, Math.min(margin, (clientWidth - (end - start)) / 2));
  if (start - fit < scrollLeft) {
    return Math.max(0, start - fit);
  }
  if (end + fit > scrollLeft + clientWidth) {
    return end + fit - clientWidth;
  }
  return scrollLeft;
};

/**
 * The margin kept between the cursor and the edges of the editor when it
 * scrolls to the cursor: half an em, which is about the width of a digit, so
 * that the character beside the cursor shows too. It's at most a quarter of
 * the editor's width, so that a narrow editor still has room for the cursor.
 */
export const getCursorMargin = (
  fontSize: number,
  clientWidth: number,
): number => Math.min(fontSize / 2, clientWidth / 4);
