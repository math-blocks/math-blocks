/**
 * Checks that every rule tagged 'simplify' never makes an expression bigger
 * by `weight`.  Each rule is applied on its own, at every numeric node of
 * random expressions and of the inputs from the solver's tests, so the check
 * doesn't depend on the order `simplify` tries the rules in.
 *
 * Run more random cases with e.g.
 * `FUZZ_RUNS=5000 pnpm vitest run packages/solver/src/simplify/__tests__/shrink.test.ts`.
 */
import * as Semantic from '@math-blocks/semantic';

import type { Rule } from '../../rewrite/types';
import { compareWeights, weight } from '../../rewrite/weight';
import { inputsFromTests } from '../../testing/corpus';
import { printForFailure, randomExpression, seeds } from '../../testing/random';
import { shrinkExpression } from '../../testing/shrink-expression';
import { parse } from '../../test-util';
import { simplifyRules } from '../rules';

type Node = Semantic.types.Node;

/**
 * Rules tagged 'simplify' that are known to make some expressions bigger.
 * Remove a rule once it's fixed: the test fails if a listed rule never grows
 * an expression.
 */
const KNOWN_GROWTH: ReadonlySet<string> = new Set([
  // TODO(#641): these rules also apply to powers of numbers, where they make
  // the expression bigger: `(3)(3) -> 3^{1+1}`, `(3)(3)(x) -> 3^2 x` and
  // `\frac{1}{1} -> 1^{1-1}`.  `simplify` only avoids this because it tries
  // `evalMul` and `evalDiv` first (see the comments in `rules.ts`).  They
  // need guards that skip numeric bases.
  'multiply-powers',
  'mul-to-pow',
  'divide-powers',
]);

/**
 * Errors the rules are known to throw.  A node that makes a rule throw one
 * of these is skipped; any other error fails the test.
 */
const KNOWN_ERRORS: readonly RegExp[] = [
  // TODO(#1249): `evalNode` can't evaluate powers.
  /cannot parse a number from Power node/,
  // TODO(#1250): dividing by zero throws.
  /Division by Zero/,
];

/** Calls `visit` on each numeric node with its ancestors, root first. */
const forEachNumericNode = (
  root: Node,
  visit: (node: Node, path: readonly Node[]) => void,
): void => {
  const path: Node[] = [];
  Semantic.util.traverse(root, {
    enter: (node) => {
      if (Semantic.util.isNumeric(node)) {
        visit(node, [...path]);
      }
      path.push(node);
    },
    exit: () => {
      path.pop();
    },
  });
};

const cases = (): { label: string; node: Node }[] => {
  const result: { label: string; node: Node }[] = [];
  for (const input of inputsFromTests()) {
    try {
      result.push({ label: input, node: parse(input) });
    } catch {
      // Some test inputs are deliberately invalid.
    }
  }
  for (const seed of seeds({ runs: 2000 })) {
    result.push({
      label: `randomExpression(${seed})`,
      node: randomExpression(seed),
    });
  }
  return result;
};

test('every rule has a purpose', () => {
  expect(
    Object.fromEntries(simplifyRules.map((rule) => [rule.id, rule.purpose])),
  ).toMatchInlineSnapshot(`
    {
      "add-degrees": "simplify",
      "add-neg-to-sub": "simplify",
      "cancel-double-neg": "simplify",
      "cofunction-identity": "simplify",
      "collect-like-terms": "simplify",
      "distribute": "expand",
      "distribute-div": "expand",
      "divide-powers": "simplify",
      "drop-add-identity": "simplify",
      "drop-parens": "simplify",
      "eval-add": "simplify",
      "eval-div": "simplify",
      "eval-mul": "simplify",
      "eval-root": "simplify",
      "even-odd-identity": "simplify",
      "expand-pow": "expand",
      "mul-by-zero-is-zero": "simplify",
      "mul-fraction": "simplify",
      "mul-to-pow": "simplify",
      "multiply-powers": "simplify",
      "multiply-roots": "simplify",
      "power-of-power": "simplify",
      "pythagorean-identity": "simplify",
      "quotient-to-trig": "simplify",
      "reciprocal-to-trig": "simplify",
      "reduce-fraction": "simplify",
      "regroup-factors": "simplify",
      "remove-pow-one": "simplify",
      "rewrite-trig-to-cancel": "expand",
      "simplify-div-by-frac": "simplify",
      "simplify-mul": "simplify",
      "simplify-radical": "transform",
      "sub-neg-to-add": "simplify",
    }
  `);
});

/**
 * Describes the first step that `rule` takes at a numeric node of `root`
 * that makes it bigger, or returns `undefined` if there's none.
 *
 * @param rule The rule to apply.
 * @param root The expression to apply it at every numeric node of.
 * @param onError Gets each error the rule throws.  The rule is still
 *   applied at the other nodes, so that every error is reported.
 * @returns A description of the step, with the weights before and after.
 */
const growthIn = (
  rule: Rule,
  root: Node,
  onError: (e: unknown) => void = () => {},
): string | undefined => {
  let example: string | undefined;
  forEachNumericNode(root, (node, path) => {
    try {
      for (const step of rule.apply(node, { path })) {
        if (
          !example &&
          compareWeights(weight(step.after), weight(step.before)) > 0
        ) {
          example = `${printForFailure(step.before)} (${weight(step.before).join(', ')}) -> ${printForFailure(step.after)} (${weight(step.after).join(', ')})`;
          break;
        }
      }
    } catch (e) {
      onError(e);
    }
  });
  return example;
};

test("rules tagged 'simplify' never make an expression bigger", () => {
  const rules: readonly Rule[] = simplifyRules.filter(
    (rule) => rule.purpose === 'simplify',
  );
  // The first example of each rule growing an expression.
  const growth = new Map<
    string,
    { label: string; root: Node; example: string }
  >();
  const unexpectedErrors: string[] = [];

  for (const { label, node: root } of cases()) {
    for (const rule of rules) {
      const example = growthIn(rule, root, (e) => {
        if (!KNOWN_ERRORS.some((re) => re.test(String(e)))) {
          unexpectedErrors.push(`${rule.id} on ${label}: ${String(e)}`);
        }
      });
      if (example && !growth.has(rule.id)) {
        growth.set(rule.id, { label, root, example });
      }
    }
  }

  // Only new growth is shrunk, since shrinking applies the rule many times.
  const describeSmallest = (id: string, root: Node): string => {
    const rule = rules.find((r) => r.id === id);
    if (!rule) {
      return '';
    }
    const shrunk = shrinkExpression(
      root,
      (candidate) => growthIn(rule, candidate) !== undefined,
    );
    return shrunk === root
      ? ''
      : `\n  Smallest input found: ${printForFailure(shrunk)}: ${growthIn(rule, shrunk)}`;
  };

  expect(
    [...growth.entries()]
      .filter(([id]) => !KNOWN_GROWTH.has(id))
      .map(
        ([id, { label, root, example }]) =>
          `${id}: ${label}: ${example}${describeSmallest(id, root)}`,
      ),
  ).toEqual([]);
  expect(unexpectedErrors).toEqual([]);
  expect([...KNOWN_GROWTH].filter((id) => !growth.has(id))).toEqual([]);
});
