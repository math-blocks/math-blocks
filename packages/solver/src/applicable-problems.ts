import { builders, types, util } from '@math-blocks/semantic';

import {
  getFunctionDefinition,
  getVariableNames,
} from './differentiate/differentiate-relation';
import { isGaveUp } from './rewrite/budget';
import { isLinear } from './solve-linear/solve-linear';
import { solveProblem } from './solve-problem';

import type { Problem } from './types';

/**
 * What kind of thing a node is, as far as the solver is concerned, e.g. a
 * linear equation or a system of linear equations. A relation that the solver
 * can't classify more closely is an `equation` or an `inequality`. A
 * `function` is the definition of one, such as `f(x) = x^2`. An `angle` is
 * one in degrees, such as `150°`, or in radians, such as `\frac{7\pi}{4}`
 * (see `ApplicableProblemsOptions`).
 */
export type NodeKind =
  | 'angle'
  | 'expression'
  | 'function'
  | 'linear equation'
  | 'linear inequality'
  | 'quadratic equation'
  | 'equation'
  | 'inequality'
  | 'system of linear equations'
  | 'system of equations'
  | 'other';

export type ApplicableProblems = {
  /** What kind of thing the node is, for a label such as "A linear equation". */
  readonly kind: NodeKind;
  /** The names of the node's variables, sorted, e.g. `['x', 'y']`. */
  readonly variables: readonly string[];
  /**
   * Each problem that `solveProblem` can solve for the node. Linear and
   * quadratic problems come once for each variable, in the order of
   * `variables`.
   */
  readonly problems: readonly Problem[];
};

/**
 * Options for `getApplicableProblems`.
 */
export type ApplicableProblemsOptions = {
  /**
   * What a multiple of π, such as `\frac{7\pi}{4}` or `2\pi r`, is:
   *
   * - `'radian'` (the default): an angle in radians, which can be converted
   *   to degrees, as well as simplified.
   * - `'number'`: a plain number, such as the area `9\pi` of a circle, which
   *   is only simplified.
   *
   * See `getAngleUnit` in `@math-blocks/semantic`.
   */
  readonly multiplesOfPi?: 'radian' | 'number';
};

/**
 * The problems about an angle in `unit`: converting it to the other unit,
 * and finding its coterminal and reference angles.
 */
const angleProblems = (angle: types.Node, unit: util.AngleUnit): Problem[] => [
  {
    type: 'ConvertAngle',
    angle,
    to: unit === 'degree' ? 'radian' : 'degree',
  },
  { type: 'FindCoterminalAngle', angle },
  { type: 'FindReferenceAngle', angle },
];

/**
 * Every problem that could fit `node`, before checking that `solveProblem`
 * can solve it.
 */
const getCandidates = (
  node: types.Node,
  variables: readonly string[],
  options: ApplicableProblemsOptions,
): Problem[] => {
  const unit = util.getAngleUnit(node, options);
  const angle = unit ? angleProblems(node, unit) : [];

  if (node.type === 'Sequence') {
    return [{ type: 'SolveSystemOfEquations', equations: node }];
  }

  // Differentiate with respect to each variable. `solveProblem` works out
  // whether that makes sense, e.g. not for `x^2 = 4` or for `f` in
  // `f(x) = x^2`.
  const differentiate: Problem[] =
    node.type === 'Equals'
      ? variables.map((name) => ({
          type: 'Differentiate',
          relation: node,
          variable: builders.identifier(name),
        }))
      : [];

  // `f(x) = …` defines `f`, so there's nothing to solve for: `f` isn't a
  // variable and `x` is whatever we choose.
  if (getFunctionDefinition(node)) {
    return differentiate;
  }

  if (util.isNumericRelation(node)) {
    const candidates: Problem[] = [];
    for (const name of variables) {
      const variable = builders.identifier(name);
      candidates.push({
        type: 'SolveLinearRelation',
        relation: node,
        variable,
      });
      if (node.type === 'Equals') {
        candidates.push({
          type: 'SolveQuadraticEquation',
          relation: node,
          variable,
        });
      }
    }
    return [...candidates, ...differentiate];
  }

  if (util.isNumeric(node)) {
    const candidates: Problem[] = [];
    if (node.type === 'Add') {
      candidates.push({ type: 'FactorPolynomial', expression: node });
    }
    candidates.push({ type: 'SimplifyExpression', expression: node });
    return [...candidates, ...angle];
  }

  return angle;
};

const getKind = (
  node: types.Node,
  variables: readonly string[],
  problems: readonly Problem[],
  options: ApplicableProblemsOptions,
): NodeKind => {
  if (util.getAngleUnit(node, options)) {
    return 'angle';
  }

  if (getFunctionDefinition(node)) {
    return 'function';
  }

  if (node.type === 'Sequence') {
    if (!node.args.every((arg) => arg.type === 'Equals')) {
      return 'other';
    }
    return isLinear(node) && variables.length > 0
      ? 'system of linear equations'
      : 'system of equations';
  }

  if (util.isNumericRelation(node)) {
    const isEquation = node.type === 'Equals';
    if (isLinear(node) && variables.length > 0) {
      return isEquation ? 'linear equation' : 'linear inequality';
    }
    if (problems.some((p) => p.type === 'SolveQuadraticEquation')) {
      return 'quadratic equation';
    }
    return isEquation ? 'equation' : 'inequality';
  }

  if (util.isNumeric(node)) {
    return 'expression';
  }

  return 'other';
};

// The time each candidate problem may take to solve here. Editors may call
// `getApplicableProblems` whenever the selection changes, so a problem the
// solver would give up on shouldn't hold it up for the whole default time
// limit. A problem that runs out of time is still offered (see below), so a
// lower limit only skips the check that its answer differs from the input.
const PROBE_TIME_LIMIT = 200;

/**
 * Returns each problem that `solveProblem` can solve for `node`, and what kind
 * of thing `node` is.
 *
 * For example, `x^2 + 5x + 6` is an expression that can be factored, but not
 * simplified, and `2x + 3y - 7 = x - y + 1` is a linear equation that can be
 * solved for x or for y. A problem is only offered when its answer differs from
 * `node`, so `x + 1` can't be simplified and `x = 3` can't be solved for x.
 * An angle such as `480°` can be converted, and has coterminal and reference
 * angles.
 *
 * @param node The expression, relation or system.
 * @param options How to read a multiple of π. See
 *   `ApplicableProblemsOptions`.
 */
export function getApplicableProblems(
  node: types.Node,
  options: ApplicableProblemsOptions = {},
): ApplicableProblems {
  const variables = getVariableNames(node);

  const problems = getCandidates(node, variables, options).filter((problem) => {
    const solution = solveProblem(problem, {
      limits: { time: PROBE_TIME_LIMIT },
    });
    if (!solution) {
      return false;
    }
    // Offer a problem the solver gave up on, so that solving it can say it's
    // too complex instead of the problem silently not being there.
    if (isGaveUp(solution)) {
      return true;
    }
    // Don't offer a problem whose answer is what we started with, such as
    // simplifying `x + 1` or solving `x = 3` for x.
    return !util.deepEquals(solution.answer, node);
  });

  return {
    kind: getKind(node, variables, problems, options),
    variables,
    problems,
  };
}
