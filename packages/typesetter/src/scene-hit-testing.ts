// Hit-testing a drawn scene, for renderers that place the cursor from a
// mouse or touch position, such as the SVG renderer in @math-blocks/react and
// the Skia renderer in @math-blocks/react-native. Positions are in pixels from
// the top-left corner of what the renderer draws for the scene, so each
// renderer only has to turn its own events into that.

import { findIntersections } from './scene-graph';

import type { Point, Scene } from './scene-graph';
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
