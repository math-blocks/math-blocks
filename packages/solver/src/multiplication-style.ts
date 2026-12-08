import * as Semantic from '@math-blocks/semantic';

const { NodeType } = Semantic;

/**
 * How the solver writes the products it makes, which `SolveOptions` sets:
 *
 * - `'parens'`: side by side, with parentheses where the factors would
 *   otherwise run together, e.g. `(3)(4)`, `(2)(3x)` and `3(x/3)`.
 * - `'cdot'`: with a centred dot wherever writing them side by side would
 *   need parentheses, e.g. `3 · 4`, `2 · 3x` and `3 · x/3`.
 *
 * Products that read the same either way keep being written side by side,
 * e.g. `2x`, `xy` and `3(x + 1)`: the parentheses around a sum group it, so
 * they're there whatever the style.
 */
export type MultiplicationStyle = 'parens' | 'cdot';

type Mul = Semantic.types.Mul;

const isNode = (value: object): value is Semantic.types.Node =>
  typeof (value as { type?: unknown }).type === 'string' &&
  typeof (value as { id?: unknown }).id === 'number';

/**
 * Whether a product written side by side needs parentheses around its
 * factors to keep them apart. This matches when `Editor.print` adds them:
 * a number, a negative or a fraction after the first factor, or a product
 * inside the product, e.g. `(2)(3)`, `x(-2)`, `5(1/5)` and `(2)(3x)`.
 */
const needsParens = (node: Mul): boolean =>
  node.args.some(
    (arg, index) =>
      arg.type === NodeType.Mul ||
      (index > 0 &&
        (arg.type === NodeType.Number ||
          arg.type === NodeType.Neg ||
          arg.type === NodeType.Div)),
  );

/**
 * Whether a product can't be written side by side because a factor after the
 * first would read as part of the one before it. `Editor.print` doesn't put
 * parentheses around a power, so `2 · 3^2` would read as `23^2`.
 */
const cantBeImplicit = (node: Mul): boolean =>
  node.args.some(
    (arg, index) =>
      index > 0 &&
      arg.type === NodeType.Power &&
      arg.base.type === NodeType.Number,
  );

const restyleMul = (node: Mul, style: MultiplicationStyle): Mul => {
  const implicit =
    !cantBeImplicit(node) && (style === 'parens' || !needsParens(node));
  return implicit === node.implicit ? node : { ...node, implicit };
};

/**
 * The ids of every semantic node in `value`, however deep.
 */
const collectIds = (value: unknown, ids = new Set<number>()): Set<number> => {
  if (Array.isArray(value)) {
    for (const item of value) {
      collectIds(item, ids);
    }
  } else if (value !== null && typeof value === 'object') {
    if (isNode(value)) {
      ids.add(value.id);
    }
    for (const item of Object.values(value)) {
      collectIds(item, ids);
    }
  }
  return ids;
};

/**
 * Rewrites the products in a solve's result, such as a `Step` or a
 * `Solution`, so they're written in `style`.
 *
 * Products in `input`, the problem as it was given, are left as they were
 * written, so the steps start from what was typed. Every node keeps its id,
 * so the steps' links still hold.
 */
export const restyleMultiplication = <T>(
  result: T,
  input: unknown,
  style: MultiplicationStyle | undefined,
): T => {
  if (!style) {
    return result;
  }
  const inputIds = collectIds(input);
  // A node can be in many places, e.g. one step's `after` is the next step's
  // `before`, so each one is rewritten once.
  const seen = new Map<object, unknown>();

  const visit = (value: unknown): unknown => {
    if (value === null || typeof value !== 'object') {
      return value;
    }
    if (seen.has(value)) {
      return seen.get(value);
    }
    let changed = false;
    let result: unknown;
    if (Array.isArray(value)) {
      const items = value.map((item) => {
        const newItem = visit(item);
        changed ||= newItem !== item;
        return newItem;
      });
      result = changed ? items : value;
    } else {
      const entries = Object.entries(value).map(([key, item]) => {
        const newItem = visit(item);
        changed ||= newItem !== item;
        return [key, newItem] as const;
      });
      let obj: object = changed ? Object.fromEntries(entries) : value;
      if (isNode(obj) && obj.type === NodeType.Mul && !inputIds.has(obj.id)) {
        obj = restyleMul(obj, style);
      }
      result = obj;
    }
    seen.set(value, result);
    return result;
  };

  return visit(result) as T;
};
