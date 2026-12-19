// How fast the math scrolls while a drag, such as a selection handle's, holds
// near the left or right edge of the part of it in view: plain arithmetic
// that MathEditor in @math-blocks/react and in @math-blocks/react-native
// share. Distances are in CSS pixels on the web and points in React Native.

/**
 * How near to the left or right edge of the part of the math in view a drag
 * has to be to scroll the math.
 */
export const EDGE_ZONE = 32;

/**
 * How fast, a second, the math scrolls with the drag right at the edge. It's
 * slower further in.
 */
export const MAX_EDGE_SPEED = 600;

/**
 * How fast to scroll, a second, negative to the left, for a drag at `seenX`
 * in the part of the math in view, which is `width` wide. The edge zone is a
 * quarter of the width in a view too narrow for `EDGE_ZONE`.
 */
export const getEdgeSpeed = (seenX: number, width: number): number => {
  const zone = Math.min(EDGE_ZONE, width / 4);
  if (seenX < zone) {
    return -MAX_EDGE_SPEED * Math.min(1, (zone - seenX) / zone);
  }
  if (seenX > width - zone) {
    return MAX_EDGE_SPEED * Math.min(1, (seenX - (width - zone)) / zone);
  }
  return 0;
};
