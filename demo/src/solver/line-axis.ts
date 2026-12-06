import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { macros } from '@math-blocks/tex';
import type { FontData } from '@math-blocks/opentype';

// The operators MathRenderer typesets with.
const operators = Object.keys(macros).filter((key) => key === macros[key]);

/**
 * How far a typeset row reaches to the left and to the right of its axis, in
 * pixels. The axis is the middle of the glyph drawn for a node of the row,
 * e.g. the `=` of an equation.
 */
export type RowAxis = {
  readonly left: number;
  readonly right: number;
  // How far the row reaches to the right of the end of that node, including
  // the space the typesetter puts after it. For `= x + 1`, it's the width of
  // `x + 1` as it would be typeset on its own.
  readonly after: number;
};

type SceneNode = Typesetter.SceneGraph.Node;

type Found = {
  // The middle of the node's glyph.
  readonly middle: number;
  // The end of the node, including the space around it.
  readonly end: number;
};

// Where the node with `id` is drawn, in the coordinates of the scene's
// content layer, or null if the scene doesn't draw it. A relation symbol's
// glyph is wrapped in a group, with the node's id, that adds the space around
// it, so inside a group with the id, any glyph is the one.
const findNode = (
  node: SceneNode,
  id: number,
  offset: number,
  inside = false,
): Found | null => {
  const found = !inside && node.id === id;
  switch (node.type) {
    case 'group': {
      for (const child of node.children) {
        const result = findNode(child, id, offset + node.x, inside || found);
        if (result !== null) {
          return found
            ? { ...result, end: offset + node.x + node.bounds.width }
            : result;
        }
      }
      return null;
    }
    case 'char':
    case 'interpolated': {
      if (!inside && !found) {
        return null;
      }
      const start = offset + node.x;
      return { middle: start + node.width / 2, end: start + node.width };
    }
    default:
      return null;
  }
};

/**
 * Typesets `row` as MathRenderer does at `fontSize`, and measures it on each
 * side of the middle of its child `anchor`.
 *
 * It matches a MathRenderer that's given no `fontVariations` and reads no
 * font settings from CSS, as in the All steps view. Variations could change
 * the glyphs' advances.
 */
export const measureRowAxis = (
  row: Editor.types.CharRow,
  anchor: Editor.types.CharNode,
  fontData: FontData,
  fontSize: number,
): RowAxis => {
  const context: Typesetter.Context = {
    fontData,
    baseFontSize: fontSize,
    mathStyle: Typesetter.MathStyle.Display,
    renderMode: Typesetter.RenderMode.Static,
    cramped: false,
    emptyRowPlaceholders: false,
    operators,
  };
  const scene = Typesetter.typeset(row, context, { showCursor: false });
  const found = findNode(scene.content, anchor.id, 0);
  if (found === null) {
    throw new Error(`The row doesn't draw node ${anchor.id}.`);
  }
  const { width } = scene.content.bounds;
  return {
    left: found.middle,
    right: width - found.middle,
    after: width - found.end,
  };
};
