import { builders, types, util } from '@math-blocks/semantic';

import { applyStep } from '../apply';
import { simplify } from '../simplify/simplify';
import { containsIdentifier } from '../solve-linear/solve-linear';
import { StepKind, type DraftStep, type NodeLink } from '../types';

import { differentiate } from './differentiate';

/**
 * What an equation such as `f(x) = x^2` or `y = x^2` defines: a function,
 * whose derivative is written `f'(x)`, or a curve, whose derivative is
 * written `dy/dx`.
 */
export type Definition = {
  // The left side as the solver writes it: `f(x)` as a `Function` node, or
  // the identifier `y`.
  readonly name: types.Function | types.Identifier;
  readonly expression: types.Node;
  readonly variable: types.Identifier;
};

const isSingleLetter = (node: types.Node): node is types.Identifier =>
  node.type === 'Identifier' && node.name.length === 1 && !node.subscript;

// Whether `inner` was written inside delimiters that `outer` isn't inside, by
// the paths in their locations: the editor drops the parentheses in `f(x)`
// when it parses it, but `x`'s location still points inside them.
const isInsideDelimiters = (inner: types.Node, outer: types.Node): boolean =>
  inner.loc != null &&
  outer.loc != null &&
  inner.loc.path.length > outer.loc.path.length;

// `f(x)` as a `Function` node, or as the editor parses it: `f` times `x`, with
// `x` written in parentheses. Without them, `ax` is a product, not `a(x)`.
const getFunctionParts = (
  node: types.Node,
): [func: types.Identifier, arg: types.Identifier] | undefined => {
  if (node.type === 'Function') {
    const [arg] = node.args;
    if (isSingleLetter(node.func) && node.args.length === 1 && arg) {
      return isSingleLetter(arg) ? [node.func, arg] : undefined;
    }
    return undefined;
  }
  if (node.type !== 'Mul' || !node.implicit || node.args.length !== 2) {
    return undefined;
  }
  const [func, arg] = node.args;
  if (arg.type === 'Parens') {
    return isSingleLetter(func) && isSingleLetter(arg.arg)
      ? [func, arg.arg]
      : undefined;
  }
  return isSingleLetter(func) &&
    isSingleLetter(arg) &&
    isInsideDelimiters(arg, func)
    ? [func, arg]
    : undefined;
};

const getVariableNames = (node: types.Node): Set<string> => {
  const names = new Set<string>();
  util.traverse(node, {
    enter: (n) => {
      if (n.type === 'Identifier') {
        names.add(n.name);
      }
    },
  });
  return names;
};

/**
 * Reads `node` as the definition of a function, `f(x) = …`, whose right side
 * doesn't use `f`; or of a curve, `y = …`, whose right side uses one variable
 * other than `y`. Returns undefined for any other node.
 *
 * Only the whole equation says what `f(x)` means. The editor parses `f(x)`
 * as `f` times `x`, and that's right in some problems. Here `f(x)` is the
 * left side of a function definition, so it's read as one: a single letter
 * written right before a single-letter variable in parentheses, with no `f`
 * on the right side. `ax = 6` has no parentheses, so it stays a product. Elsewhere, `f(x)` could
 * be a function application, such as `f(3)` once `x` has a value, or a
 * product. Semantic's `Function` node stands for both a definition and an
 * application for now.
 */
export const getDefinition = (node: types.Node): Definition | undefined => {
  if (node.type !== 'Equals' || node.args.length !== 2) {
    return undefined;
  }
  const [left, right] = node.args;

  const parts = getFunctionParts(left);
  if (parts) {
    const [func, arg] = parts;
    if (containsIdentifier(right, func.name)) {
      return undefined;
    }
    return {
      name:
        left.type === 'Function'
          ? left
          : builders.function(func, [builders.identifier(arg.name)]),
      expression: right,
      variable: builders.identifier(arg.name),
    };
  }

  // `x = 2y + 3` is more likely an equation to solve than a curve, and `e` is
  // Euler's number when differentiating, as it is on the right side.
  if (isSingleLetter(left) && left.name !== 'x' && left.name !== 'e') {
    const names = getVariableNames(right);
    names.delete('e');
    if (names.size !== 1 || names.has(left.name)) {
      return undefined;
    }
    const [name] = names;
    return {
      name: left,
      expression: right,
      variable: builders.identifier(name),
    };
  }

  return undefined;
};

/**
 * The relation that `definition` was read from, with `f(x)` as a `Function`
 * node.
 */
export const definitionRelation = (definition: Definition): types.Eq =>
  builders.eq([definition.name, definition.expression]);

/**
 * Differentiates the function or curve that `relation` defines, e.g.
 * `f(x) = x^2 + 3x` gives `f'(x) = 2x + 3` and `y = x^2 + 3x` gives
 * `dy/dx = 2x + 3`.
 *
 * Its substeps:
 * - `StepKind.Differentiate`: differentiate both sides, e.g.
 *   `f'(x) = d/dx(x^2 + 3x)`.
 * - `StepKind.SumRule`: when the right side is a sum, differentiate each term,
 *   e.g. `d/dx(x^2) + d/dx(3x)`.
 * - A step for each term, named for the rule it uses, such as
 *   `StepKind.PowerRule`, or `StepKind.Differentiate` for a constant or a
 *   constant multiple of the variable.
 * - `StepKind.SimplifyExpression`, when the terms' derivatives can be
 *   simplified.
 *
 * Returns nothing when `relation` doesn't define a function or a curve in
 * `variable`, or when the solver can't differentiate one of its terms.
 */
export const differentiateRelation = (
  relation: types.Node,
  variable: types.Identifier,
): DraftStep | void => {
  const definition = getDefinition(relation);
  if (
    relation.type !== 'Equals' ||
    !definition ||
    definition.variable.name !== variable.name
  ) {
    return;
  }
  const { name, expression } = definition;
  // Each derivative gets its own `dx`, since a node's id is only in a tree
  // once.
  const d = (node: types.Node): types.Diff =>
    builders.diff(
      node,
      builders.identifier(variable.name),
      builders.number('1'),
    );

  const substeps: DraftStep[] = [];

  const lhs = d(name);
  const derivative = d(expression);
  substeps.push({
    kind: StepKind.Differentiate,
    before: relation,
    after: builders.eq([lhs, derivative]),
    substeps: [],
    links: [
      [name.id, lhs.id],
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

  for (const { inner, diff } of terms) {
    const step = differentiate(inner, variable.name);
    if (!step) {
      return;
    }
    const draft = termStep(step, diff, step.after);
    substeps.push(draft);
    result = applyStep(result, draft);
  }

  const simplified = simplify(result);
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

// The step from `before`, a term's derivative such as `d/dx(4x^3)`, to
// `after`, the term differentiated. It's named for the first rule that
// differentiating the term uses, e.g. the power rule for `4x^3`. A constant or
// the variable itself is just 'differentiate'.
const termStep = (
  step: DraftStep,
  before: types.Node,
  after: types.Node,
): DraftStep => {
  // The whole term's derivative becomes `after`, rather than the parts that
  // match, e.g. the `x` in `d/dx(6x)` and in `dx`.
  const links: NodeLink[] = [[before.id, after.id]];
  // Look past the steps that only differentiate part of the term, e.g. `x^3`
  // in `4x^3`, for the rule that does the work.
  let rule = step;
  while (rule.kind === StepKind.Differentiate && rule.substeps.length > 0) {
    rule = rule.substeps[0];
  }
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
