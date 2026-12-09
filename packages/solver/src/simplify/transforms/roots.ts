import Fraction from 'fraction.js';
import { types, builders, util, NodeType } from '@math-blocks/semantic';

import { bind, mul, node, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind, type DraftStep } from '../../types';
import { toNumberNode, usesDecimals } from '../eval-number';

// Radicands above this are left alone: searching them for perfect powers
// would be slow, and no school exercise needs them.
const MAX_RADICAND = 1e12;

const rootPattern = node(NodeType.Root, {
  radicand: bind('radicand'),
  index: bind('index'),
});

/**
 * @param node A root's index.
 * @returns The index as a number, if it's an integer of at least 2.
 */
const getIndex = (node: types.Node): number | undefined => {
  if (node.type !== NodeType.Number || !/^[0-9]+$/.test(node.value)) {
    return undefined;
  }
  const index = Number(node.value);
  return index >= 2 ? index : undefined;
};

/**
 * @param value A non-negative integer.
 * @param index The root to take.
 * @returns The `index`th root of `value`, if it's an integer.
 */
const exactRoot = (value: number, index: number): number | undefined => {
  if (!Number.isSafeInteger(value) || value < 0 || value > MAX_RADICAND) {
    return undefined;
  }
  const guess = Math.round(value ** (1 / index));
  // `**` can be off by one for large values, so check the neighbours too.
  for (const root of [guess - 1, guess, guess + 1]) {
    if (root >= 0 && root ** index === value) {
      return root;
    }
  }
  return undefined;
};

/**
 * @param value An integer greater than 1.
 * @param index The root to take.
 * @returns The largest `k` such that `k^index` divides `value`, and what's
 *   left once it's divided out, e.g. `[5, 3]` for `75` and `2`.
 */
const largestPerfectPowerFactor = (
  value: number,
  index: number,
): readonly [number, number] => {
  let outside = 1;
  let inside = value;
  for (let k = 2; k ** index <= inside; k++) {
    while (inside % k ** index === 0) {
      outside *= k;
      inside /= k ** index;
    }
  }
  return [outside, inside];
};

/**
 * The value of a root of a number, if it's rational, e.g. `2` for
 * `\sqrt{4}`, `\frac{3}{4}` for `\sqrt{\frac{9}{16}}`, `0.5` for
 * `\sqrt{0.25}` and `-2` for `\sqrt[3]{-8}`.
 */
const evalRootOfNumber = (
  radicand: types.Node,
  index: types.Node,
): types.Node | undefined => {
  const n = getIndex(index);
  if (n === undefined || !util.isSimplifiedNumber(radicand)) {
    return undefined;
  }
  const value = util.evalNode(radicand);
  if (value.s < 0 && n % 2 === 0) {
    return undefined;
  }
  const num = exactRoot(Number(value.n), n);
  const den = exactRoot(Number(value.d), n);
  if (num === undefined || den === undefined) {
    return undefined;
  }
  return toNumberNode(
    new Fraction(num, den).mul(value.s),
    usesDecimals(radicand),
  );
};

/**
 * The root of a power whose exponent is a multiple of the index, e.g. `|x|`
 * for `\sqrt{x^2}`, `x^2` for `\sqrt{x^4}` and `x` for `\sqrt[3]{x^3}`. An
 * even root is never negative, so it keeps an absolute value unless the
 * result can't be negative.
 */
const evalRootOfPower = (
  radicand: types.Node,
  index: types.Node,
): types.Node | undefined => {
  const n = getIndex(index);
  if (n === undefined || radicand.type !== NodeType.Power) {
    return undefined;
  }
  const { base, exp } = radicand;
  if (exp.type !== NodeType.Number || !/^[0-9]+$/.test(exp.value)) {
    return undefined;
  }
  const m = Number(exp.value);
  if (m === 0 || m % n !== 0) {
    return undefined;
  }
  const k = m / n;
  const result = k === 1 ? base : builders.pow(base, builders.number(`${k}`));
  const canBeNegative =
    k % 2 === 1 &&
    !(base.type === NodeType.Number && util.isSimplifiedNumber(base));
  return n % 2 === 0 && canBeNegative ? builders.abs(result) : result;
};

/**
 * Takes a root that comes out exactly: `\sqrt{4} -> 2`,
 * `\sqrt[3]{-8} -> -2`, `\sqrt{\frac{9}{16}} -> \frac{3}{4}`,
 * `\sqrt{0.25} -> 0.5`, `\sqrt{x^2} -> |x|` and `\sqrt{x^4} -> x^2`.
 *
 * A decimal's root is written as a decimal, and a fraction's as a fraction.
 */
export const evalRoot = rule({
  id: 'eval-root',
  purpose: 'simplify',
  kind: StepKind.EvaluateRoot,
  match: rootPattern,
  condition: ({ radicand, index }) =>
    evalRootOfNumber(radicand, index) !== undefined ||
    evalRootOfPower(radicand, index) !== undefined,
  replace: ({ radicand, index }) =>
    (evalRootOfNumber(radicand, index) ?? evalRootOfPower(radicand, index))!,
});

/**
 * How to write the root of a whole number in simplest radical form, e.g.
 * `[5, 3]` for `\sqrt{75} = 5\sqrt{3}`, or `undefined` if it already is.
 */
const radicalForm = (
  radicand: types.Node,
  index: types.Node,
): readonly [number, number] | undefined => {
  const n = getIndex(index);
  if (
    n === undefined ||
    radicand.type !== NodeType.Number ||
    !/^[1-9][0-9]*$/.test(radicand.value)
  ) {
    return undefined;
  }
  const value = Number(radicand.value);
  if (value > MAX_RADICAND) {
    return undefined;
  }
  const [outside, inside] = largestPerfectPowerFactor(value, n);
  // A perfect power is left to `eval-root`.
  return outside > 1 && inside > 1 ? [outside, inside] : undefined;
};

/**
 * Writes the root of a whole number in simplest radical form, e.g.
 * `\sqrt{75} -> 5\sqrt{3}` or `\sqrt[3]{16} -> 2\sqrt[3]{2}`, with the
 * substeps a student would write:
 *
 *   \sqrt{75} -> \sqrt{25 \cdot 3} -> \sqrt{25}\sqrt{3} -> 5\sqrt{3}
 *
 * The factor taken out is the largest perfect power that divides the
 * radicand.
 */
export const simplifyRadical = rule({
  id: 'simplify-radical',
  // Simplest radical form has more numbers in it, e.g. `5\sqrt{3}` for
  // `\sqrt{75}`, so it isn't smaller by `weight`.
  purpose: 'transform',
  kind: StepKind.SimplifyRadical,
  match: rootPattern,
  condition: ({ radicand, index }) =>
    radicalForm(radicand, index) !== undefined,
  replace: ({ radicand, index }, { node: root }) => {
    const [outside, inside] = radicalForm(radicand, index)!;
    const n = getIndex(index)!;
    const sqrt = root.type === NodeType.Root && root.sqrt;
    const makeRoot = (arg: types.Node): types.Node =>
      builders.root(arg, builders.number(`${n}`), sqrt);

    const perfect = builders.number(`${outside ** n}`);
    const remaining = builders.number(`${inside}`);
    const factored = makeRoot(builders.mul([perfect, remaining], false));
    const split = builders.mul(
      [
        makeRoot(builders.number(`${outside ** n}`)),
        makeRoot(builders.number(`${inside}`)),
      ],
      true,
    );
    const after = builders.mul(
      [builders.number(`${outside}`), makeRoot(builders.number(`${inside}`))],
      true,
    );

    const substeps: DraftStep[] = [
      {
        kind: StepKind.FactorRadicand,
        before: root,
        after: factored,
        substeps: [],
      },
      {
        kind: StepKind.SplitRoot,
        before: factored,
        after: split,
        substeps: [],
      },
      {
        kind: StepKind.EvaluateRoot,
        before: split,
        after,
        substeps: [],
      },
    ];
    return { after, substeps };
  },
});

/**
 * Whether `node` is a root that `multiply-roots` can multiply with others.
 * `\sqrt{a}\sqrt{b} = \sqrt{ab}` doesn't hold for an even root of a
 * negative number: `\sqrt{-2}\sqrt{-8}` isn't `\sqrt{16}`.
 */
const isMultipliableRoot = (node: types.Node): node is types.Root => {
  if (node.type !== NodeType.Root) {
    return false;
  }
  const index = getIndex(node.index);
  const even = index !== undefined && index % 2 === 0;
  return !(even && node.radicand.type === NodeType.Neg);
};

const indexKey = (root: types.Root): string => util.normalize(root.index);

/**
 * Whether two of `factors` are roots with the same index, which
 * `multiply-roots` can multiply.
 */
export const hasRootsToMultiply = (factors: readonly types.Node[]): boolean => {
  const keys = factors.filter(isMultipliableRoot).map(indexKey);
  return new Set(keys).size < keys.length;
};

/**
 * Multiplies roots with the same index, using `\sqrt{a}\sqrt{b} = \sqrt{ab}`,
 * e.g. `\sqrt{2} \cdot \sqrt{8} -> \sqrt{2 \cdot 8}`, so that the product
 * under the root can then be evaluated and the root simplified.
 *
 * It multiplies every group of roots with the same index in one step,
 * keeping the position of each group's first root.
 */
export const multiplyRoots = rule({
  id: 'multiply-roots',
  purpose: 'simplify',
  kind: StepKind.MultiplyRadicals,
  match: mul(rest('factors')),
  condition: ({ factors }) => hasRootsToMultiply(factors),
  replace: (_bindings, { node }) => {
    const groups = new Map<string, types.Root[]>();
    for (const factor of util.getFactors(node)) {
      if (isMultipliableRoot(factor)) {
        const group = groups.get(indexKey(factor)) ?? [];
        group.push(factor);
        groups.set(indexKey(factor), group);
      }
    }
    const newFactors: types.Node[] = [];
    for (const factor of util.getFactors(node)) {
      if (!isMultipliableRoot(factor)) {
        newFactors.push(factor);
        continue;
      }
      const group = groups.get(indexKey(factor))!;
      if (group[0] !== factor) {
        continue;
      }
      newFactors.push(
        group.length === 1
          ? factor
          : builders.root(
              builders.mul(
                group.map((root) => root.radicand),
                // `2 \cdot 8`, but `xy`.
                !group.every((root) => util.isRational(root.radicand)),
              ),
              factor.index,
              factor.sqrt,
            ),
      );
    }
    const implicit = node.type === NodeType.Mul ? node.implicit : false;
    return builders.mul(newFactors, implicit);
  },
});
