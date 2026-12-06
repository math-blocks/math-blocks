import * as Editor from '@math-blocks/editor';
import * as Typesetter from '@math-blocks/typesetter';
import { macros } from '@math-blocks/tex';
import type { FontData } from '@math-blocks/opentype';

// The same operators MathRenderer typesets with, so that the widths measured
// here match the SVGs it draws.
const operators = Object.keys(macros).filter((key) => key === macros[key]);

/**
 * How far a typeset row reaches to the left and to the right of its axis, in
 * pixels. The axis is the middle of the glyph with the given id, e.g. the
 * `=` of an equation.
 */
export type RowAxis = {
  readonly left: number;
  readonly right: number;
};

type SceneNode = Typesetter.SceneGraph.Node;

// The middle of the glyph drawn for the node with `id`, in the coordinates of
// the scene's content layer, or null if the scene doesn't draw it. A relation
// symbol's glyph is wrapped in a group, with the node's id, that adds the
// space around it, so inside a group with the id, any glyph is the one.
const findGlyphMiddle = (
  node: SceneNode,
  id: number,
  offset: number,
  inside = false,
): number | null => {
  const found = inside || node.id === id;
  switch (node.type) {
    case 'group': {
      for (const child of node.children) {
        const x = findGlyphMiddle(child, id, offset + node.x, found);
        if (x !== null) {
          return x;
        }
      }
      return null;
    }
    case 'char':
    case 'interpolated':
      return found ? offset + node.x + node.width / 2 : null;
    default:
      return null;
  }
};

const typeset = (
  row: Editor.types.CharRow,
  fontData: FontData,
  fontSize: number,
): Typesetter.SceneGraph.Scene => {
  const context: Typesetter.Context = {
    fontData,
    baseFontSize: fontSize,
    mathStyle: Typesetter.MathStyle.Display,
    renderMode: Typesetter.RenderMode.Static,
    cramped: false,
    emptyRowPlaceholders: false,
    operators,
  };
  return Typesetter.typeset(row, context, { showCursor: false });
};

/**
 * Typesets `row` as MathRenderer does at `fontSize`, and measures it on each
 * side of the middle of its child `anchor`.
 */
export const measureRowAxis = (
  row: Editor.types.CharRow,
  anchor: Editor.types.CharNode,
  fontData: FontData,
  fontSize: number,
): RowAxis => {
  const scene = typeset(row, fontData, fontSize);
  const middle = findGlyphMiddle(scene.content, anchor.id, 0);
  if (middle === null) {
    throw new Error(`The row doesn't draw node ${anchor.id}.`);
  }
  return { left: middle, right: scene.content.bounds.width - middle };
};

/** The width of `row` as MathRenderer typesets it at `fontSize`. */
export const measureRowWidth = (
  row: Editor.types.CharRow,
  fontData: FontData,
  fontSize: number,
): number => typeset(row, fontData, fontSize).content.bounds.width;
