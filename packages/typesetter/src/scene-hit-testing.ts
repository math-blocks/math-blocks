// Hit-testing a drawn scene, for renderers that place the cursor from a
// mouse or touch position, such as the SVG renderer in @math-blocks/react and
// the Skia renderer in @math-blocks/react-native. Positions are in pixels from
// the top-left corner of what the renderer draws for the scene, so each
// renderer only has to turn its own events into that.

import { findIntersections } from './scene-graph';

import type { Group, Point, Rect, Scene } from './scene-graph';
import type { Intersection } from './types';

/**
 * Returns the hitboxes in `scene` under `point`, a position in pixels from
 * the top-left corner of the drawing. Pass them to the editor's
 * `UpdateSelection` action to move the cursor there.
 */
export const hitTestScene = (scene: Scene, point: Point): Intersection[] =>
  findIntersections(point, scene.hitboxes);

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * Moves a position that's outside the math onto its nearest edge, so that
 * dragging past the math selects up to its start or end. The drawing is a
 * little wider than the math, to leave room for a cursor, so this clamps to
 * the scene's size rather than the drawing's. `point` is in pixels from the
 * top-left corner of the drawing, and so is the result.
 */
export const clampToScene = (scene: Scene, point: Point): Point => ({
  x: clamp(point.x, 1, scene.width - 1),
  y: clamp(point.y, 1, scene.height - 1),
});

/**
 * How much nearer, in pixels, a place for the cursor has to be to win
 * outright. Of the places no further from the point than the nearest one plus
 * this, the innermost one wins, so that a tap level with an exponent, just
 * off it, goes into the exponent rather than after its base.
 */
export const TOUCH_TIE_PX = 4;

type Bounds = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

// A place a touch can put the cursor: beside a node's hitbox, on one side,
// or anywhere in the padding at the start or end of a row.
type Candidate = {
  // The intersections from the outermost hitbox in to this one, which the
  // editor's UpdateSelection action takes.
  readonly intersections: readonly Intersection[];
  // The caret's line, or the padding's box: from `left` to `right`, and
  // from `top` to `bottom`.
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

const boundsOf = (child: Group | Rect, origin: Point): Bounds =>
  child.type === 'group'
    ? {
        x: child.x + origin.x,
        y: child.y + origin.y - child.bounds.height,
        width: child.bounds.width,
        height: child.bounds.height + child.bounds.depth,
      }
    : {
        x: child.x + origin.x,
        y: child.y + origin.y,
        width: child.width,
        height: child.height,
      };

const collectCandidates = (
  group: Group,
  origin: Point,
  outer: readonly Intersection[],
  result: Candidate[],
): void => {
  for (const child of group.children) {
    if (child.type !== 'group' && child.type !== 'rect') {
      continue;
    }
    const bounds = boundsOf(child, origin);
    const top = bounds.y;
    const bottom = bounds.y + bounds.height;
    let inner = outer;
    if (child.id !== undefined) {
      const { id } = child;
      const left = bounds.x;
      const right = bounds.x + bounds.width;
      result.push(
        {
          intersections: [...outer, { type: 'content', id, side: 'left' }],
          left,
          right: left,
          top,
          bottom,
        },
        {
          intersections: [...outer, { type: 'content', id, side: 'right' }],
          left: right,
          right,
          top,
          bottom,
        },
      );
      // Which side doesn't matter for the hitboxes around the one that's
      // hit: the editor looks at the innermost one, and at the one around
      // it for padding.
      inner = [...outer, { type: 'content', id, side: 'left' }];
    } else if (child.type === 'rect' && child.flag) {
      result.push({
        intersections: [...outer, { type: 'padding', flag: child.flag }],
        left: bounds.x,
        right: bounds.x + bounds.width,
        top,
        bottom,
      });
    }
    if (child.type === 'group') {
      collectCandidates(
        child,
        { x: child.x + origin.x, y: child.y + origin.y },
        inner,
        result,
      );
    }
  }
};

const distanceTo = (candidate: Candidate, point: Point): number =>
  Math.hypot(
    Math.max(candidate.left - point.x, 0, point.x - candidate.right),
    Math.max(candidate.top - point.y, 0, point.y - candidate.bottom),
  );

/**
 * Hit-tests a touch, for a finger that can't point as exactly as a mouse.
 * Rather than only what's under `point`, it puts the cursor at the nearest
 * place the cursor can go: beside a node, or in the padding at the start or
 * end of a row, so that a tap a few pixels off a small exponent, subscript,
 * numerator or denominator still lands in it. Of the places about as near as
 * the nearest (see `TOUCH_TIE_PX`), it picks the innermost, so a tap just
 * above a fraction bar goes to the numerator rather than beside the
 * fraction, and one level with an exponent goes into the exponent.
 *
 * `point` is in pixels from the top-left corner of the drawing, as for
 * `hitTestScene`. Pass the result to the editor's `UpdateSelection` action.
 */
export const hitTestSceneForTouch = (
  scene: Scene,
  point: Point,
): Intersection[] => {
  const { hitboxes } = scene;
  const candidates: Candidate[] = [];
  collectCandidates(hitboxes, { x: hitboxes.x, y: hitboxes.y }, [], candidates);
  if (candidates.length === 0) {
    return hitTestScene(scene, point);
  }
  const distances = candidates.map((candidate) => distanceTo(candidate, point));
  const nearest = Math.min(...distances);
  let best: Candidate | undefined;
  let bestDistance = Infinity;
  candidates.forEach((candidate, i) => {
    const distance = distances[i];
    if (distance > nearest + TOUCH_TIE_PX) {
      return;
    }
    // Of the places about as near as the nearest, the innermost wins: the
    // edges of a fraction or a superscript reach as far as its parts do, so
    // they're about as near as the parts to a tap that's off the parts.
    const depth = candidate.intersections.length;
    const bestDepth = best?.intersections.length ?? -1;
    if (depth > bestDepth || (depth === bestDepth && distance < bestDistance)) {
      best = candidate;
      bestDistance = distance;
    }
  });
  return best ? [...best.intersections] : hitTestScene(scene, point);
};
