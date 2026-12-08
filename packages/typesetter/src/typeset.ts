import { UnreachableCaseError } from '@math-blocks/core';
import * as Editor from '@math-blocks/editor';
import type { Mutable } from 'utility-types';

import * as Layout from './layout';
import { processBox } from './scene-graph';
import { MathStyle, RenderMode } from './enums';

import { typesetDelimited } from './typesetters/delimited';
import { typesetMacro } from './typesetters/macro';
import { typesetFrac } from './typesetters/frac';
import { typesetLimits } from './typesetters/limits';
import { typesetRoot } from './typesetters/root';
import { typesetSubsup } from './typesetters/subsup';
import { typesetTable } from './typesetters/table';
import {
  typesetAtom,
  typesetOperatorName,
  typesetSpace,
} from './typesetters/atom';

import type { Path } from '@math-blocks/editor';
import type { Context, HBox, Dim, Node } from './types';
import type { PlaceholderCursor, Scene } from './scene-graph';
import { typesetAccent } from './typesetters/accent';

const { NodeType, SelectionUtils, PathUtils } = Editor;

// Typesets a row. `placeholder` says whether the row may get a placeholder
// when it's empty, if the context asks for them.
const typesetRow = (
  row: Editor.types.CharRow,
  path: Path,
  context: Context,
  padFirstOperator?: boolean,
  placeholder = true,
): HBox => {
  const output = typesetNodes(
    row.children,
    path,
    context,
    undefined,
    undefined,
    padFirstOperator,
  ) as Node[];

  // If there are no children, then we need to add a box with dimensions so that
  // the parent node can be typeset correctly. With placeholders, it's the
  // placeholder's box, which sets the row's width.
  if (output.length === 0 && placeholder && context.emptyRowPlaceholders) {
    output.push(Layout.makeEmptyRowPlaceholder(context));
  } else if (output.length === 0) {
    const box: Mutable<HBox> = Layout.makeStaticHBox([], context);
    ensureMinDepthAndHeight(box, context);
    const fontSize = Layout.fontSizeForContext(context);
    box.width = fontSize / 2; // hack
    output.push(box);
  }

  const { selection } = context;

  if (selection) {
    const {
      path: selectionPath,
      start,
      end,
    } = SelectionUtils.getPathAndRange(selection);

    if (PathUtils.equals(path, selectionPath)) {
      const left = output.slice(0, start);
      const middle = output.slice(start, end);
      const right = output.slice(end);

      const box = (
        SelectionUtils.isCollapsed(selection)
          ? Layout.makeCursorHBox(left, right, context)
          : Layout.makeSelectionHBox(left, middle, right, context)
      ) as Mutable<HBox>;

      box.id = row.id;
      box.style = {
        ...box.style,
        color: row.style.color,
      };

      if (context.renderMode === RenderMode.Dynamic) {
        ensureMinDepthAndHeight(box, context);
      }

      return box;
    }
  }

  const box = Layout.makeStaticHBox(output, context) as Mutable<HBox>;
  box.id = row.id;
  box.style = {
    ...box.style,
    color: row.style.color,
  };

  if (context.renderMode === RenderMode.Dynamic) {
    ensureMinDepthAndHeight(box, context);
  }

  return box;
};

/**
 * This function is used to guarantee a certain depth/height for a box that is
 * equal to the depth/height of the cursor or selection rectangle.  This is
 * useful for typesetting while editing since it minimize changes to vertical
 * size of the rendered math.
 *
 * WARNING: This function mutates `box`.
 *
 * TODO: add originalDepth and originalHeight so that getDelimiter can make its
 * decisions based on the original dimensions of the box.
 *
 * @param {Mutable<Dim>} dim
 * @param {Context} context
 * @return {void}
 */
const ensureMinDepthAndHeight = (dim: Mutable<Dim>, context: Context): void => {
  const {
    fontData: { font },
  } = context;
  const fontSize = Layout.fontSizeForContext(context);
  const parenMetrics = font.getGlyphMetrics(font.getGlyphID(')'));

  // This assumes that parenMetrics.height < font.head.unitsPerEm
  const overshoot = (font.head.unitsPerEm - parenMetrics.height) / 2;
  // The cursor grows by half the glyph stroke at the top and at the bottom;
  // see processHBox.
  const stroke = Layout.glyphStrokeForContext(context);

  const depth =
    ((parenMetrics.height - parenMetrics.bearingY + overshoot) * fontSize) /
      font.head.unitsPerEm +
    stroke / 2;
  dim.depth = Math.max(dim.depth, depth);

  const height =
    ((parenMetrics.bearingY + overshoot) * fontSize) / font.head.unitsPerEm +
    stroke / 2;
  dim.height = Math.max(dim.height, height);
};

// `placeholder` says whether the rows may get placeholders when they're empty;
// see typesetRow.
const getTypesetChildFromNodes = <
  T extends readonly (Editor.types.CharRow | null)[],
>(
  children: T,
  path: Path,
  placeholder = true,
): ((index: number, context: Context) => HBox | null) => {
  return (
    index: number,
    context: Context,
    padFirstOperator?: boolean,
  ): HBox | null => {
    const child = children[index];
    return (
      child &&
      typesetRow(
        child,
        [...path, index],
        context,
        padFirstOperator,
        placeholder,
      )
    );
  };
};

const typesetNode = (
  node: Editor.types.CharNode,
  path: Path,
  context: Context,
  prevEditNode?: Editor.types.CharNode,
  prevLayoutNode?: Node,
  padFirstOperator?: boolean,
): Node => {
  switch (node.type) {
    case NodeType.Row: {
      // This is the top-level row, or limits.inner when it's a row, such as
      // the "lim" of a limit. Neither gets a placeholder: MathInput shows its
      // own placeholder text when the whole editor is empty.
      return typesetRow(node, path, context, undefined, false);
    }
    case NodeType.Frac: {
      const typesetChild = getTypesetChildFromNodes(node.children, path);
      return typesetFrac(typesetChild, node, context);
    }
    case NodeType.SubSup: {
      return typesetSubsup(
        getTypesetChildFromNodes(node.children, path),
        node,
        context,
        prevLayoutNode,
      );
    }
    case NodeType.Root: {
      const typesetChild = getTypesetChildFromNodes(node.children, path);
      return typesetRoot(typesetChild, node, context);
    }
    case NodeType.Limits: {
      const typesetChild = getTypesetChildFromNodes(node.children, path);
      return typesetLimits(typesetChild, node, path, context, typesetNode);
    }
    case NodeType.Delimited: {
      const typesetChild = getTypesetChildFromNodes(node.children, path);
      return typesetDelimited(typesetChild, node, context);
    }
    case NodeType.Accent: {
      const typesetChild = getTypesetChildFromNodes(node.children, path);
      return typesetAccent(typesetChild, node, context);
    }
    case NodeType.Macro: {
      // The name of a command being typed, after a '\'. It's empty right
      // after the '\' is typed, and a box there would look like a slot to
      // fill in, so it doesn't get a placeholder.
      const typesetChild = getTypesetChildFromNodes(node.children, path, false);
      return typesetMacro(typesetChild, node, context);
    }
    case NodeType.Table: {
      const typesetChild = getTypesetChildFromNodes(node.children, path);
      return typesetTable(typesetChild, node, context);
    }
    case 'operatorName': {
      return typesetOperatorName(node, context);
    }
    case 'char': {
      // Trees made before operator names existed store a function name, such
      // as "sin", as one char.
      if ([...node.value].length > 1) {
        return typesetOperatorName(node, context);
      }
      return Editor.spacing.isSpace(node.value)
        ? typesetSpace(node, context)
        : typesetAtom(node, context);
    }
    default:
      throw new UnreachableCaseError(node);
  }
};

// Whether the node is an operator name, such as sin. Trees made before
// operator names existed store one as a char with several letters.
const isOperatorName = (node: Editor.types.CharNode | undefined): boolean =>
  node?.type === 'operatorName' ||
  (node?.type === 'char' && [...node.value].length > 1);

const OPENING_CHARS = ['(', '[', '{', '⟨', '|'];
const CLOSING_CHARS = [')', ']', '}', '⟩', '|'];

// Whether there's a thin space between `prev` and an operator name after it.
// As in TeX, there is one after punctuation and after a closing delimiter,
// as in `a, \sin x` and `(a+b)\sin x`, but not after a binary operator, a
// relation or an opening delimiter.
const spacedBeforeOperatorName = (prev: Editor.types.CharNode): boolean =>
  prev.type !== 'char' ||
  !(Editor.util.isOperator(prev) || OPENING_CHARS.includes(prev.value));

// Whether there's a thin space between an operator name, with its scripts if
// it has any, and `next`: only when `next` is an ordinary char, such as the x
// in `\sin x`. A fraction or a delimited group is spaced as it would be after
// any other char.
const spacedAfterOperatorName = (
  next: Editor.types.CharNode | undefined,
): boolean =>
  next?.type === 'char' &&
  !isOperatorName(next) &&
  !Editor.util.isOperator(next) &&
  !OPENING_CHARS.includes(next.value) &&
  !CLOSING_CHARS.includes(next.value) &&
  ![',', ';'].includes(next.value);

const findSequencePositions = (
  operators: readonly string[],
  arr: readonly string[],
): { start: number; end: number }[] => {
  // Initialize the result array with empty arrays for each sequence
  const positions: { start: number; end: number }[] = [];

  // Loop over the array once
  for (let i = 0; i <= arr.length - 1; i++) {
    // For each sequence, check if it matches at this position
    for (let j = 0; j < operators.length; j++) {
      const sequence = operators[j];

      // Check if there are enough elements left in the array for this sequence
      if (i + sequence.length <= arr.length) {
        // Check if the sequence matches starting at index i
        if (
          arr
            .slice(i, i + sequence.length)
            .every((val, idx) => val === sequence.charAt(idx))
        ) {
          // Store both start and end positions for the found sequence
          positions.push({ start: i, end: i + sequence.length - 1 });
          i += sequence.length - 1; // account for i++ in the outer loop
        }
      }
    }
  }

  return positions;
};

const typesetNodes = (
  nodes: readonly Editor.types.CharNode[],
  path: Path,
  context: Context,
  prevChild?: Editor.types.CharNode,
  prevLayoutNode?: Node,
  padFirstOperator?: boolean,
): readonly Node[] => {
  const chars = nodes.map((node) => {
    return node.type === 'char' ? node.value : '';
  });
  const positions = findSequencePositions(context.operators, chars);

  return nodes.map((child, index) => {
    const isOperator = positions.some((pos) => {
      return pos.start <= index && pos.end >= index;
    });
    const isOperatorStart = positions.some((pos) => {
      return pos.start === index;
    });
    const isOperatorEnd = positions.some((pos) => {
      return pos.end === index;
    });

    const result = typesetNode(
      child,
      [...path, index],
      isOperator ? { ...context, operator: true } : context,
      prevChild,
      prevLayoutNode,
      index === 0 ? padFirstOperator : undefined,
    ) as Mutable<Node>;

    const glyph = result;
    const padOperator = index === 0 ? padFirstOperator : undefined;
    const nextChild = nodes[index + 1];

    if (child.type === 'char' && glyph.type === 'Glyph') {
      const fontSize = Layout.fontSizeForContext(context);
      const hbox: Node[] = [glyph];

      // TODO(kevinb): Base padding off of page 170 in the TeXbook.
      // thin space = 3/18 em
      // medium space = 4/18 em
      // thick space = 5/18 em
      if (isOperatorStart) {
        hbox.unshift(Layout.makeKern(fontSize / 6));
      }
      if (isOperatorEnd && nextChild?.type === 'char') {
        hbox.push(Layout.makeKern(fontSize / 6));
      }
      if (
        (padOperator && Editor.util.isOperator(child)) ||
        shouldHavePadding(prevChild, child, context)
      ) {
        hbox.unshift(Layout.makeKern(fontSize / 4));
        hbox.push(Layout.makeKern(fontSize / 4));
      }

      const padded =
        hbox.length > 1 ? wrapWithKerns(glyph, hbox, context) : glyph;

      const spaced = addSpaceAfterLargeOperator(
        padded,
        nodes,
        index,
        positions,
        context,
      );
      prevLayoutNode = spaced;
      prevChild = child;
      return spaced;
    }

    // An operator name, such as sin, is an Op atom, so it gets a thin space
    // on each side, as in the table on page 170 of the TeXbook, except next
    // to a binary operator, a relation, a delimiter or punctuation, or at the
    // start of the row. When it has scripts, such as `\\sin^2 x`, the space
    // after it goes after them.
    const thinSpace = (): Node =>
      Layout.makeKern(Layout.fontSizeForContext(context) / 6);
    const endsOperatorName =
      isOperatorName(child) ||
      (child.type === NodeType.SubSup && isOperatorName(nodes[index - 1]));
    const before =
      isOperatorName(child) && prevChild !== undefined
        ? spacedBeforeOperatorName(prevChild)
        : false;
    const after =
      endsOperatorName && nextChild?.type !== NodeType.SubSup
        ? spacedAfterOperatorName(nextChild)
        : false;
    const padded =
      before || after
        ? wrapWithKerns(
            result,
            [
              ...(before ? [thinSpace()] : []),
              result,
              ...(after ? [thinSpace()] : []),
            ],
            context,
          )
        : result;

    const spaced = addSpaceAfterLargeOperator(
      padded,
      nodes,
      index,
      positions,
      context,
    );
    prevLayoutNode = spaced;
    // As in TeX, explicit space doesn't change how the atoms on either side
    // of it are spaced, e.g. the - in `=\,-1` is still unary.
    if (!isSpaceChar(child)) {
      prevChild = child;
    }
    return spaced;
  });
};

const isSpaceChar = (node: Editor.types.CharNode): boolean =>
  node.type === 'char' && Editor.spacing.isSpace(node.value);

// An HBox of `nodes`, which are `node` and the kerns around it. The box takes
// over `node`'s id and style, so that cancel overlays are continuous even when
// they include the kerns.
const wrapWithKerns = (
  node: Mutable<Node>,
  nodes: readonly Node[],
  context: Context,
): Mutable<HBox> => {
  const box = Layout.makeStaticHBox(nodes, context) as Mutable<HBox>;
  box.id = node.id;
  delete node.id;
  box.style = node.style;
  node.style = {};
  return box;
};

// Large operators, which TeX typesets as Op atoms, whether or not they have
// limits.
const LARGE_OPERATORS = [
  '∑', // \sum
  '∏', // \prod
  '∐', // \coprod
  '∫', // \int
  '∬', // \iint
  '∭', // \iiint
  '∮', // \oint
  '⋀', // \bigwedge
  '⋁', // \bigvee
  '⋂', // \bigcap
  '⋃', // \bigcup
  '⨀', // \bigodot
  '⨁', // \bigoplus
  '⨂', // \bigotimes
];

const isLargeOperator = (node: Editor.types.CharNode): boolean =>
  node.type === 'limits' ||
  (node.type === 'char' && LARGE_OPERATORS.includes(node.value));

// Whether nodes[index] ends an Op atom: a large operator, or the scripts on a
// large operator that doesn't have limits.
const endsLargeOperator = (
  nodes: readonly Editor.types.CharNode[],
  index: number,
): boolean => {
  const node = nodes[index];
  if (nodes[index + 1]?.type === 'subsup') {
    // The space goes after the operator's scripts.
    return false;
  }
  if (node.type === 'subsup') {
    const prev = nodes[index - 1];
    return prev !== undefined && isLargeOperator(prev);
  }
  return isLargeOperator(node);
};

const OPENING_DELIMITERS = ['(', '[', '{', '⟨'];
const CLOSING_DELIMITERS = [')', ']', '}', '⟩'];
const PUNCTUATION = [',', ';'];

/**
 * The space TeX puts between an Op atom, such as ∑ with or without limits,
 * and `next`, in mu, as in the table on page 170 of the TeXbook:
 * - 3mu, a thin space, before an Ord or an Op, in every style. A binary
 *   operator right after an Op is unary, so it's an Ord.
 * - 3mu before an Inner, such as a fraction or a delimited group, except in
 *   script and scriptscript style.
 * - Nothing before an Open, a Close or a Punct.
 *
 * A relation already has space around it, and so does a binary operator
 * that can't be unary and a named operator, such as sin, so they get nothing
 * more here.
 */
const spaceAfterLargeOperator = (
  next: Editor.types.CharNode | undefined,
  nextIsNamedOperator: boolean,
  context: Context,
): number => {
  if (!next || nextIsNamedOperator) {
    return 0;
  }
  const isScriptStyle =
    context.mathStyle === MathStyle.Script ||
    context.mathStyle === MathStyle.ScriptScript;
  switch (next.type) {
    case NodeType.Frac:
    case NodeType.Delimited:
      return isScriptStyle ? 0 : 3;
    case NodeType.Table:
      // A table with delimiters is like \left( … \right), an Inner.
      return next.delimiters && isScriptStyle ? 0 : 3;
    case NodeType.SubSup:
      return 0;
    case 'char': {
      const char = next.value;
      if (
        OPENING_DELIMITERS.includes(char) ||
        CLOSING_DELIMITERS.includes(char) ||
        PUNCTUATION.includes(char)
      ) {
        return 0;
      }
      if (Editor.util.isOperator(next) && !canBeUnary(char)) {
        return 0;
      }
      return 3;
    }
    default:
      return 3;
  }
};

// `result`, followed by the space TeX puts after an Op atom if nodes[index]
// ends one.
const addSpaceAfterLargeOperator = (
  result: Mutable<Node>,
  nodes: readonly Editor.types.CharNode[],
  index: number,
  namedOperators: readonly { start: number; end: number }[],
  context: Context,
): Mutable<Node> => {
  if (!endsLargeOperator(nodes, index)) {
    return result;
  }
  const mu = spaceAfterLargeOperator(
    nodes[index + 1],
    namedOperators.some((pos) => pos.start === index + 1) ||
      isOperatorName(nodes[index + 1]),
    context,
  );
  if (mu === 0) {
    return result;
  }
  // A mu is 1/18 of an em in the current style. The OpenType MATH table has
  // no constants for the space between atoms, and the spec leaves it to the
  // layout engine, so this uses TeX's spacing, in ems as TeX gives it. See
  // https://learn.microsoft.com/en-us/typography/opentype/spec/math.
  const fontSize = Layout.fontSizeForContext(context);
  const kern = Layout.makeKern((mu * fontSize) / 18);
  return wrapWithKerns(result, [result, kern], context);
};

const shouldHavePadding = (
  prevNode: Editor.types.CharNode | undefined,
  currentNode: Editor.types.CharAtom,
  context: Context,
): boolean => {
  const currentChar = currentNode.value;

  // We only add padding around operators, so if we get a non-operator char
  // we can return early.
  if (!Editor.util.isOperator(currentNode)) {
    return false;
  }

  // No operators get padding when `cramped` is true
  if (context.cramped) {
    return false;
  }

  // If the currentChar can be unary we check a number of situations where it
  // should be unary and don't give it any padding in those situations.
  if (canBeUnary(currentChar)) {
    if (
      !prevNode ||
      (prevNode.type === 'char' && Editor.util.isOperator(prevNode)) ||
      isLargeOperator(prevNode) ||
      isOperatorName(prevNode)
    ) {
      return false;
    }
  }

  // All other operators should have padding around them.
  return true;
};

const canBeUnary = (char: string): boolean => {
  const unaryOperators = [
    '+',
    '\u2212', // \minus
    '\u00B1', // \pm
    '\u2213', // \mp
  ];

  return unaryOperators.includes(char);
};

export type Options = {
  readonly showCursor?: boolean;
  // Whether to draw the placeholder in the empty row the cursor is in as
  // active, e.g. in a different color, when the context's
  // emptyRowPlaceholders is on. Defaults to showCursor. Turn it off for a
  // read-only editor, whose rows can't be filled in.
  readonly showActivePlaceholder?: boolean;
  // How tall the cursor is in an empty row with a placeholder, when the
  // context's emptyRowPlaceholders is on. Defaults to 'full'. See
  // PlaceholderCursor.
  readonly placeholderCursor?: PlaceholderCursor;
  // The color a selection is highlighted with. Defaults to the system's
  // Highlight color.
  readonly selectionColor?: string;
};

// Whether a selection's focus comes before its anchor, i.e. whether the user
// is selecting backwards.
const isFocusBeforeAnchor = (selection: Editor.Selection): boolean => {
  const { anchor, focus } = selection;
  const prefix = PathUtils.getCommonPrefix(anchor.path, focus.path);
  const depth = prefix.length;
  // Where each one leaves the common prefix: the index of the node (or of the
  // row, within a node) it's in, or its offset if it's in that row itself.
  const anchorIndex =
    depth < anchor.path.length ? anchor.path[depth] : anchor.offset;
  const focusIndex =
    depth < focus.path.length ? focus.path[depth] : focus.offset;
  if (focusIndex !== anchorIndex) {
    return focusIndex < anchorIndex;
  }
  // One of them is at offset n of the row and the other is inside node n,
  // which comes after offset n.
  return anchor.path.length > focus.path.length;
};

// The context with its font at `fontVariations`' location. The font caches
// its recent locations, so typesetting at the same location again reuses the
// same font, and its glyphs keep the same definitions.
const locateFont = (context: Context): Context => {
  const { fontData, fontVariations } = context;
  if (!fontVariations || fontData.font.variationAxes.length === 0) {
    return context;
  }
  const font = fontData.font.atLocation({
    ...fontData.font.location,
    ...fontVariations,
  });
  return font === fontData.font
    ? context
    : { ...context, fontData: { ...fontData, font } };
};

export const typeset = (
  node: Editor.types.CharNode,
  originalContext: Context,
  options: Options = {},
): Scene => {
  const context = locateFont(originalContext);
  const path: Path = [];
  const box = typesetNode(node, path, context) as HBox;
  const { selection } = context;
  return processBox(box, context.fontData, {
    ...options,
    glyphStrokeWidth: context.glyphStrokeWidth,
    selectionFocus:
      selection && isFocusBeforeAnchor(selection) ? 'start' : 'end',
  });
};
