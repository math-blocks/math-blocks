import { builders, types, util } from '@math-blocks/semantic';

import { applyStep } from '../apply';
import { getChildren } from '../node-utils';
import { simplifyKeepingRationalExpressions } from '../simplify/simplify';
import {
  containsIdentifier,
  isSolvedFor,
  solveLinear,
} from '../solve-linear/solve-linear';
import { StepKind, type DraftStep, type NodeLink } from '../types';

import { differentiate } from './differentiate';
import { applyProductRule, applyQuotientRule, type RuleContext } from './rules';

/**
 * The names of `node`'s variables, sorted. A function's name, such as the `f`
 * in `f(x)`, isn't a variable, and neither is a constant such as `e` when
 * it's an `E` node.
 */
export const getVariableNames = (node: types.Node): string[] => {
  const names = new Set<string>();
  const visit = (n: types.Node): void => {
    if (n.type === 'Identifier') {
      names.add(n.name);
    } else if (n.type === 'Function') {
      n.args.forEach(visit);
    } else {
      getChildren(n).forEach(visit);
    }
  };
  visit(node);
  return [...names].sort();
};

/**
 * Reads `node` as the definition of a function, such as `f(x) = x^2` or
 * `f(x, y) = xy`: a `Function` node whose arguments are variables, equal to
 * an expression that doesn't use the function. `Editor.parse` only makes a
 * `Function` node for the letters its `functions` option names, so whether
 * `f(x)` is a function is the caller's choice: `a(x) = 6` is a product unless
 * `a` is listed.
 */
export const getFunctionDefinition = (
  node: types.Node,
):
  | {
      readonly func: types.Function;
      readonly args: readonly types.Identifier[];
      readonly expression: types.Node;
    }
  | undefined => {
  if (node.type !== 'Equals' || node.args.length !== 2) {
    return undefined;
  }
  const [func, expression] = node.args;
  if (
    func.type !== 'Function' ||
    func.func.type !== 'Identifier' ||
    !func.args.every((arg) => arg.type === 'Identifier') ||
    containsIdentifier(expression, func.func.name)
  ) {
    return undefined;
  }
  return { func, args: func.args, expression };
};

/**
 * What differentiating `relation` with respect to `wrt` works on: the
 * quantity that depends on `wrt` (the `f(x)` in `f(x) = …` or the `y` in
 * `y = …`), the expression it equals, and whether its derivative is a
 * partial one, because it depends on more variables than `wrt`.
 *
 * - `f(x) = …` or `f(x, y) = …`: `wrt` has to be one of its arguments.
 * - An equation in two variables with one of them on its own on one side,
 *   such as `y = x^2` or `x = 2y + 3`: the dependent variable is the one
 *   that isn't `wrt`. When the equation isn't solved for it yet, `solve` is
 *   the step that solves it, if it's linear.
 * - An equation in three or more variables, such as `z = x^2 y`: the
 *   dependent variable is the one on the left, which the right side has to
 *   be in terms of.
 */
const getDependent = (
  relation: types.Eq,
  wrt: types.Identifier,
):
  | {
      readonly dependent: types.Node;
      readonly expression: types.Node;
      readonly partial: boolean;
      readonly solve?: DraftStep;
    }
  | undefined => {
  if (relation.args.length !== 2) {
    return undefined;
  }
  const definition = getFunctionDefinition(relation);
  if (definition) {
    const { func, args, expression } = definition;
    return args.some((arg) => arg.name === wrt.name)
      ? { dependent: func, expression, partial: args.length > 1 }
      : undefined;
  }

  const [left, right] = relation.args;
  const names = getVariableNames(relation);
  if (!names.includes(wrt.name)) {
    return undefined;
  }
  // An equation in two variables has to have one of them on its own on one
  // side, like the equation of a graph, `y = …` or `x = …`. Something like
  // `2x + 3y = 7` is an equation to solve rather than a graph to
  // differentiate.
  const isLone = (side: types.Node): boolean => side.type === 'Identifier';
  if (names.length === 2 && (isLone(left) || isLone(right))) {
    const other = builders.identifier(names.find((n) => n !== wrt.name)!);
    const solve: DraftStep | undefined = isSolvedFor(relation, other)
      ? undefined
      : (solveLinear(relation, other) ?? undefined);
    const solved = (solve?.after ?? relation) as types.Eq;
    if (!isSolvedFor(solved, other)) {
      return undefined;
    }
    // The variable can be on either side, e.g. `x/2 - 3/2 = y`. Its
    // derivative goes on the left.
    const [solvedLeft, solvedRight] = solved.args;
    const onLeft =
      solvedLeft.type === 'Identifier' && solvedLeft.name === other.name;
    return {
      dependent: onLeft ? solvedLeft : solvedRight,
      expression: onLeft ? solvedRight : solvedLeft,
      partial: false,
      solve,
    };
  }
  if (
    names.length > 2 &&
    left.type === 'Identifier' &&
    left.name !== wrt.name &&
    !containsIdentifier(right, left.name)
  ) {
    return { dependent: left, expression: right, partial: true };
  }
  return undefined;
};

/**
 * Differentiates `relation` with respect to `wrt`, e.g. `f(x) = x^2 + 3x`
 * gives `f'(x) = 2x + 3`, `y = x^2 + 3x` gives `dy/dx = 2x + 3`, and
 * `z = x^2 y` gives `∂z/∂x = 2xy`. See `getDependent` for the relations it
 * reads, and what it differentiates in each.
 *
 * Its substeps:
 * - `StepKind.SolveForVariable`, when the relation has to be solved for the
 *   dependent variable first, e.g. `x = 2y + 3` with respect to `x`.
 * - `StepKind.Differentiate`: differentiate both sides, e.g.
 *   `f'(x) = d/dx(x^2 + 3x)`.
 * - `StepKind.SumRule`: when the right side is a sum, differentiate each term,
 *   e.g. `d/dx(x^2) + d/dx(3x)`.
 * - A step for each term, named for the rule it uses, such as
 *   `StepKind.PowerRule`, or `StepKind.Differentiate` for a constant or the
 *   variable itself.
 * - `StepKind.SimplifyExpression`, when the terms' derivatives can be
 *   simplified.
 *
 * Returns nothing when `relation` isn't one of those relations, or when the
 * solver can't differentiate one of its terms.
 */
export const differentiateRelation = (
  relation: types.Node,
  wrt: types.Identifier,
): DraftStep | void => {
  if (relation.type !== 'Equals') {
    return;
  }
  const found = getDependent(relation, wrt);
  if (!found) {
    return;
  }
  const { dependent, expression, partial, solve } = found;

  const substeps: DraftStep[] = solve ? [solve] : [];
  const given = solve ? solve.after : relation;

  // Each derivative gets its own `dx`, since a node's id is only in a tree
  // once.
  const d = (node: types.Node): types.Node => {
    const bvar = builders.identifier(wrt.name);
    return partial
      ? builders.partialdiff(node, [bvar], [builders.number('1')])
      : builders.diff(node, bvar, builders.number('1'));
  };

  const lhs = d(dependent);
  const derivative = d(expression);
  substeps.push({
    kind: StepKind.Differentiate,
    before: given,
    after: builders.eq([lhs, derivative]),
    substeps: [],
    links: [
      [dependent.id, lhs.id],
      [expression.id, derivative.id],
    ],
  });

  // Each term's derivative, keeping a subtraction outside it, so that
  // `x^2 - 3x` gives `d/dx(x^2) - d/dx(3x)`. A single term is differentiated
  // as it is.
  const sumTerms = util.getTerms(expression);
  const terms =
    sumTerms.length === 1
      ? [{ inner: expression, diff: derivative, inSum: derivative }]
      : sumTerms.map((term) => {
          const subtracted = term.type === 'Neg' && term.subtraction;
          const inner = subtracted ? term.arg : term;
          const diff = d(inner);
          return {
            inner,
            diff,
            inSum: subtracted ? builders.neg(diff, true) : diff,
          };
        });

  // The right side as the steps go, so that each step's `before` is part of
  // it, as `applyStep` needs.
  let result: types.Node = derivative;
  if (terms.length > 1) {
    const sum = builders.add(terms.map(({ inSum }) => inSum));
    substeps.push({
      kind: StepKind.SumRule,
      before: derivative,
      after: sum,
      substeps: [],
      // Each term to its own derivative.
      links: terms.map(({ inner, diff }): NodeLink => [inner.id, diff.id]),
    });
    result = sum;
  }

  const ctx: RuleContext = {
    d,
    // A partial derivative's functions take all of the variables, e.g.
    // `f(x, y)`, so that the rules print as partial derivatives.
    args: partial ? getVariableNames(expression) : [wrt.name],
    names: ruleNames(relation),
    differentiate: (inner, diff) =>
      derivativeStep(inner, diff, wrt.name, ctx, false),
  };

  for (const { inner, diff } of terms) {
    const draft = derivativeStep(inner, diff, wrt.name, ctx, terms.length > 1);
    if (!draft) {
      return;
    }
    substeps.push(draft);
    result = applyStep(result, draft);
  }

  // Like `differentiate`, keep rational expressions whole.
  const simplified = simplifyKeepingRationalExpressions(result);
  if (simplified) {
    substeps.push(simplified);
    result = simplified.after;
  }

  return {
    kind: StepKind.Differentiate,
    before: relation,
    after: builders.eq([lhs, result]),
    substeps,
  };
};

// Names for the functions that the product and quotient rules are stated
// with, which `relation` doesn't use, so that they don't read as the
// function being differentiated.
const RULE_NAMES: readonly (readonly [string, string])[] = [
  ['f', 'g'],
  ['u', 'v'],
  ['p', 'q'],
];

const ruleNames = (relation: types.Node): readonly [string, string] => {
  const used = new Set(getVariableNames(relation));
  const visit = (node: types.Node): void => {
    if (node.type === 'Function' && node.func.type === 'Identifier') {
      used.add(node.func.name);
    }
    getChildren(node).forEach(visit);
  };
  visit(relation);
  return (
    RULE_NAMES.find((names) => names.every((name) => !used.has(name))) ??
    RULE_NAMES[0]
  );
};

// The step from `diff`, the derivative of `inner` such as `d/dx(xe^x)`, to
// `inner` differentiated. When the product or quotient rule is what
// differentiates `inner` itself, the step has substeps that state the rule,
// put `inner`'s parts into it and work out the result (see `applyRule`).
// Otherwise it's one step (see `termStep`). `inSum` says whether `diff` is
// a term of a sum.
const derivativeStep = (
  inner: types.Node,
  diff: types.Node,
  wrt: string,
  ctx: RuleContext,
  inSum: boolean,
): DraftStep | void => {
  const step = differentiate(inner, wrt);
  if (!step) {
    return;
  }
  const rule = findRule(step);
  if (rule.before === inner) {
    if (rule.kind === StepKind.ProductRule && inner.type === 'Mul') {
      const factors = util.getFactors(inner);
      if (factors.length === 2) {
        const [left, right] = factors;
        return applyProductRule(ctx, diff, [left, right], inSum);
      }
    }
    if (rule.kind === StepKind.QuotientRule && inner.type === 'Div') {
      return applyQuotientRule(ctx, diff, inner, inSum);
    }
  }
  return termStep(rule, diff, step.after);
};

// Looks past the steps that only differentiate part of a term, e.g. `x^3` in
// `4x^3`, for the rule that does the work.
const findRule = (step: DraftStep): DraftStep => {
  let rule = step;
  while (rule.kind === StepKind.Differentiate && rule.substeps.length > 0) {
    rule = rule.substeps[0];
  }
  return rule;
};

// The step from `before`, a term's derivative such as `d/dx(4x^3)`, to
// `after`, the term differentiated. It's named for `rule`, the first rule that
// differentiating the term uses (see `findRule`), e.g. the power rule for `4x^3`. A constant or
// the variable itself is just 'differentiate'.
const termStep = (
  rule: DraftStep,
  before: types.Node,
  after: types.Node,
): DraftStep => {
  // The whole term's derivative becomes `after`, rather than the parts that
  // match, e.g. the `x` in `d/dx(6x)` and in `dx`.
  const links: NodeLink[] = [[before.id, after.id]];
  switch (rule.kind) {
    case StepKind.PowerRule:
    case StepKind.ProductRule:
    case StepKind.QuotientRule:
    case StepKind.ChainRule:
      return { ...rule, before, after, substeps: [], links };
    default:
      return {
        kind: StepKind.Differentiate,
        before,
        after,
        substeps: [],
        links,
      };
  }
};
