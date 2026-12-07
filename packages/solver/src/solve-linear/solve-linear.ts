import Fraction from 'fraction.js';

import type { OneOrMore } from '@math-blocks/core';
import { builders, types, util } from '@math-blocks/semantic';

import { cloneNode } from '../node-utils';
import { StepKind, DraftStep, NumberOfSolutions, NodeLink } from '../types';

import { hasActiveBudget, isGaveUp, withBudget } from '../rewrite/budget';
import { identity, named, seq, tryS } from '../rewrite/combinators';
import { fail as failTrace, fromRule, run } from '../rewrite/trace';
import type { Strategy } from '../rewrite/types';

import { divByCoeff } from './transforms/div-both-sides';
import { mulByNumber } from './transforms/mul-both-sides';
import { simplifyBothSides } from './transforms/simplify-both-sides';

// A strategy that always fails.
const fail: Strategy = () => failTrace();

/**
 * Solve a linear equation for a given variable.  The public `solveLinear` in
 * `public.ts` wraps this and fills in the steps' links.
 */
export function solveLinear(
  node: types.NumericRelation,
  ident: types.Identifier,
): Extract<DraftStep, { kind: StepKind.SolveForVariable }> | void {
  if (!isLinear(node)) {
    return;
  }

  // Checks if the equation is already solved for the variable.
  if (isSolvedFor(node, ident) && util.isNumber(node.args[1])) {
    return {
      kind: StepKind.SolveForVariable,
      message: 'solve for variable',
      before: node,
      after: node,
      substeps: [],
      numberOfSolutions: NumberOfSolutions.One,
    };
  }

  // Checks if the equation is already solved for the variable.
  if (isSolvedFor(node, ident) && util.isNumber(node.args[0])) {
    return {
      kind: StepKind.SolveForVariable,
      message: 'solve for variable',
      before: node,
      after: node,
      substeps: [],
      numberOfSolutions: NumberOfSolutions.One,
    };
  }

  const derivation = runWithinBudget(() =>
    run(solveLinearStrategy(ident), node),
  );
  if (!derivation) {
    return;
  }
  const { steps: substeps } = derivation;
  const rel = derivation.node as types.NumericRelation;

  if (isSolvedFor(rel, ident)) {
    return {
      kind: StepKind.SolveForVariable,
      message: 'solve for variable',
      before: node,
      after: rel,
      substeps,
      numberOfSolutions: NumberOfSolutions.One,
    };
  }

  // The variable dropped out, e.g. `2x + 1 = 2x + 3` became `1 = 3`, so
  // there's no solution or every number is one.
  // TODO: handle the case where the equation still contains other variables
  if (!sideHasIdent(rel.args[0], ident) && !sideHasIdent(rel.args[1], ident)) {
    return {
      kind: StepKind.SolveForVariable,
      message: 'solve for variable',
      before: node,
      after: rel,
      substeps,
      numberOfSolutions: util.deepEquals(rel.args[0], rel.args[1])
        ? NumberOfSolutions.Infinite
        : NumberOfSolutions.None,
    };
  }

  // Don't report a solution unless the variable ended up alone on one side.
  // Otherwise callers would get an answer such as `-x > 2` that looks solved.
  return;
}

/**
 * Runs `f` within the active budget, or within a budget of its own with the
 * default limits if there's none, as `simplify` does.
 *
 * @param f The work to do.
 * @returns What `f` returns.
 * @throws If there's no active budget and `f` runs out of the one it gets.
 */
const runWithinBudget = <T>(f: () => T): T => {
  if (hasActiveBudget()) {
    return f();
  }
  const result = withBudget(undefined, f);
  if (isGaveUp(result)) {
    throw new Error(`solveLinear gave up: it ran out of ${result.reason}`);
  }
  return result;
};

/**
 * Whether a term of `side` contains `ident`.
 */
const sideHasIdent = (side: types.Node, ident: types.Identifier): boolean =>
  util
    .getTerms(side)
    .some((term) =>
      getVariables(term).some((variable) => variable.name === ident.name),
    );

/**
 * A rule that takes the step `step` returns for the node, if any.
 *
 * @param id The rule's id.
 * @param step Works out the step for a relation.
 * @returns The rule.
 */
const stepRule = (
  id: string,
  step: (rel: types.NumericRelation) => DraftStep | void,
): Strategy =>
  fromRule({
    id,
    purpose: 'transform',
    *apply(node) {
      const result = step(node as types.NumericRelation);
      if (result) {
        yield result;
      }
    },
  });

/**
 * Builds a strategy from the node it's applied to, so that a step can depend
 * on what the steps before it did.
 */
const fromNode =
  (build: (node: types.Node) => Strategy): Strategy =>
  (node, context) =>
    build(node)(node, context);

/**
 * Moves each term in `terms` from one side to the other, simplifying both
 * sides after each move. Fails if a move leaves nothing to simplify.
 */
const moveEach = (
  terms: readonly types.Node[],
  dir: 'left' | 'right',
): Strategy =>
  seq(
    ...terms.map((term) =>
      seq(
        stepRule('move-term', (rel) => moveTerm(rel, dir, term)),
        simplifyBothSides,
      ),
    ),
  );

/**
 * Moves the term with `ident` on the right side to the left side, when both
 * sides have one, and simplifies both sides. Fails if the right side has
 * more than one such term.
 */
const moveVariableTermLeft = (ident: types.Identifier): Strategy =>
  fromNode((node) => {
    const rel = node as types.NumericRelation;
    if (
      !sideHasIdent(rel.args[0], ident) ||
      !sideHasIdent(rel.args[1], ident)
    ) {
      return identity;
    }
    const terms = util.getTerms(rel.args[1]).filter((term) => {
      const variables = getVariables(term);
      if (variables.length === 0) {
        return false;
      } else if (variables.length === 1) {
        return variables[0].name === ident.name;
      } else {
        throw new Error('unexpected non-linear term');
      }
    });
    return terms.length === 1 ? moveEach(terms, 'left') : fail;
  });

/**
 * Multiplies or divides both sides by what removes the coefficient of the
 * variable, e.g. `2x = 5 -> \frac{2x}{2} = \frac{5}{2}`, and simplifies
 * both sides. Leaves a coefficient of one or zero alone.
 *
 * @param dir The side the other terms were moved to, so the variable is on
 *   the other side.
 */
const isolateVariable = (dir: 'left' | 'right'): Strategy =>
  fromNode((node) => {
    const rel = node as types.NumericRelation;
    const [left, right] = rel.args;
    const coeff =
      dir === 'right'
        ? getCoeff(util.getTerms(left)[0])
        : getCoeff(util.getTerms(right)[0]);

    if (coeff.n === 0 || coeff.equals(1)) {
      return identity;
    }

    let removeCoeff: Strategy;
    if (coeff.d !== 1) {
      // A fractional coefficient, e.g. `7y/3 = -3`: multiply both sides by
      // its reciprocal, `3/7 * 7y/3 = 3/7 * -3`, in one step.  The reciprocal
      // goes in front, so it reads as "3/7 of each side".
      const reciprocal =
        coeff.n === 1
          ? builders.number(coeff.d.toString())
          : builders.div(
              builders.number(coeff.d.toString()),
              builders.number(coeff.n.toString()),
            );
      const value = coeff.s === -1 ? builders.neg(reciprocal) : reciprocal;
      removeCoeff = stepRule('mul-both-sides', (r) =>
        mulByNumber(r, value, 'before'),
      );
    } else if (coeff.n === 1) {
      // fraction.js keeps the sign in `s` and an unsigned numerator in `n`,
      // so a coefficient of -1 (e.g. `-x`) has `n === 1` and still needs
      // removing.  We multiply both sides by -1 rather than dividing by it,
      // since that's the more natural step, e.g. `-x > 2` -> `-x*-1 < 2*-1`.
      removeCoeff = stepRule('mul-both-sides', (r) =>
        mulByNumber(r, builders.number('-1')),
      );
    } else {
      // Any other coefficient, e.g. `2x = 5` -> `\frac{2x}{2} = \frac{5}{2}`
      // or `-2x > 5` -> `\frac{-2x}{-2} < \frac{5}{-2}`.
      const divisor = builders.number(
        (coeff.s === -1 ? -1 * coeff.n : coeff.n).toString(),
      );
      removeCoeff = stepRule('div-both-sides', (r) => divByCoeff(r, divisor));
    }

    return named(
      StepKind.IsolateVariable,
      'isolate the variable',
      seq(removeCoeff, tryS(simplifyBothSides)),
    );
  });

/**
 * Solves a linear relation for `ident` as a labelled sequence of phases,
 * each of which becomes a step with substeps:
 *
 * 1. simplify both sides
 * 2. move terms to one side: move each term without the variable to the
 *    other side, then the variable's term on the right to the left if both
 *    sides have one, simplifying both sides after each move
 * 3. isolate the variable: divide (or multiply) both sides to remove its
 *    coefficient
 *
 * If the variable drops out when the sides are simplified, it stops there.
 * Whether the relation ends up solved is for the caller to check.
 *
 * @param ident The variable to solve for.
 * @returns The strategy.
 */
export const solveLinearStrategy = (ident: types.Identifier): Strategy =>
  seq(
    tryS(simplifyBothSides),
    fromNode((node) => {
      const rel = node as types.NumericRelation;
      const leftHasIdent = sideHasIdent(rel.args[0], ident);
      if (!leftHasIdent && !sideHasIdent(rel.args[1], ident)) {
        // The variable isn't on either side, so there's nothing to solve.
        return identity;
      }

      // If the variable exists on the left side, then we want to move all
      // terms to the right.  Otherwise, we want to move all terms to the
      // left.
      const dir = leftHasIdent ? 'right' : 'left';
      const termsToMove = getTermsToMove(
        util.getTerms(dir === 'right' ? rel.args[0] : rel.args[1]),
        ident,
      ).reverse();

      return seq(
        named(
          StepKind.MoveTermsToOneSide,
          'move terms to one side',
          seq(moveEach(termsToMove, dir), moveVariableTermLeft(ident)),
        ),
        isolateVariable(dir),
      );
    }),
  );

/**
 * Whether `node` contains an identifier named `name`, or any identifier when
 * `name` is left out.
 */
export const containsIdentifier = (
  node: types.Node,
  name?: string,
): boolean => {
  let found = false;
  util.traverse(node, {
    enter: (n) => {
      if (isIdentifier(n) && (name === undefined || n.name === name)) {
        found = true;
      }
    },
  });
  return found;
};

/**
 * Whether `rel` has `ident` alone on one side and no `ident` on the other,
 * e.g. `x = 3` or `y + 1 < x`.
 */
export const isSolvedFor = (
  rel: types.NumericRelation,
  ident: types.Identifier,
): boolean => {
  const [left, right] = rel.args;
  const isIdent = (side: types.Node): boolean =>
    isIdentifier(side) && side.name === ident.name;
  const contains = (side: types.Node): boolean =>
    containsIdentifier(side, ident.name);
  return (
    (isIdent(left) && !contains(right)) || (isIdent(right) && !contains(left))
  );
};

const getTermsToMove = (
  terms: readonly types.Node[],
  ident: types.Identifier, // the variable we're solving for
) => {
  return terms.filter((term) => {
    const variables = getVariables(term);
    if (variables.length === 0) {
      return true;
    } else if (variables.length === 1) {
      return variables[0].name !== ident.name;
    } else {
      throw new Error('unexpected non-linear term');
    }
  });
};

const moveTerm = (
  node: types.NumericRelation,
  dir: 'left' | 'right',
  // This is the identifier we don't want to move
  // TODO: change this so that we pass the term we want to move
  termToMove: types.Node,
): DraftStep<types.NumericRelation> | undefined => {
  if (dir === 'left') {
    const reversedNode = builders.numRel(
      [node.args[1], node.args[0]],
      node.type,
    );
    const reversedStep = moveTerm(reversedNode, 'right', termToMove);
    if (!reversedStep) {
      return;
    }
    const rel = reversedStep.after;
    return {
      ...reversedStep,
      before: node,
      after: builders.numRel([rel.args[1], rel.args[0]], node.type),
      substeps: reversedStep.substeps,
    };
  }

  const [left, right] = node.args;

  const leftTerms = util.getTerms(left);
  const rightTerms = util.getTerms(right);

  const leftTerm = termToMove;
  const rightTerm = rightTerms.find((term) => {
    const lvars = getVariables(leftTerm);
    const rvars = getVariables(term);

    if (lvars.length === 0 && rvars.length === 0) {
      return true;
    } else if (lvars.length === 1 && rvars.length === 1) {
      return lvars[0].name === rvars[0].name;
    }
  });

  let leftIndex = leftTerms.findIndex((term) => term === leftTerm);
  if (leftIndex === -1) {
    leftIndex = leftTerms.length - 1;
  }
  let rightIndex = rightTerms.findIndex((term) => term === rightTerm);
  if (rightIndex === -1) {
    rightIndex = rightTerms.length - 1;
  }

  // The note's value is a fresh copy of the term being added or subtracted,
  // and each side gets its own copy of that, so only the new terms are
  // linked to the note, not the term already in the equation.
  const value = cloneNode(
    leftTerm.type === 'Neg' ? leftTerm.arg : leftTerm,
    [],
  );
  const newTerm = leftTerm.type === 'Neg' ? value : builders.neg(value, true);
  const links: NodeLink[] = [];
  const copyTerm = (): types.Node => {
    const copy = cloneNode(newTerm, []);
    links.push([value.id, copy.id]);
    return copy;
  };
  const newLeftTerms = insert(leftTerms, leftIndex + 1, copyTerm());
  const newRightTerms = insert(rightTerms, rightIndex + 1, copyTerm());

  const newLeft = builders.add(newLeftTerms);
  const newRight = builders.add(newRightTerms);

  const rel2 = builders.numRel([newLeft, newRight], node.type);

  return {
    kind: StepKind.DoSameOperationToBothSides,
    message: 'do the same operation to both sides',
    operation: leftTerm.type === 'Neg' ? 'add' : 'sub',
    value,
    before: node,
    after: rel2,
    substeps: [],
    links,
  };
};

const isIdentifier = (node: types.Node): node is types.Identifier => {
  return node.type === 'Identifier';
};

// Assumes that node is a constant or monomial
const getVariables = (node: types.Node): types.Identifier[] => {
  if (node.type === 'Neg') {
    return getVariables(node.arg);
  } else if (node.type === 'Div') {
    return getVariables(node.args[0]);
  } else {
    const factors = util.getFactors(node);
    return factors.filter(isIdentifier);
  }
};

// TODO: dedupe with quadratic.ts
const getFactors = (node: types.Node): OneOrMore<types.Node> => {
  if (node.type === 'Mul') {
    return node.args;
  } else if (node.type === 'Neg') {
    return [builders.number('-1'), ...getFactors(node.arg)];
  } else {
    return [node];
  }
};

// TODO: dedupe with quadratic.ts
function getCoeff(node: types.Node): Fraction {
  if (node.type === 'Div') {
    return getCoeff(node.args[0]).div(getCoeff(node.args[1]));
  }
  if (node.type === 'Neg') {
    return getCoeff(node.arg).neg();
  }
  const factors = getFactors(node);
  const constFactors = factors.filter((factor) => util.isNumber(factor));
  builders.mul(constFactors, true);
  return util.evalNode(builders.mul(constFactors, true));
}

// TODO: make a deep copy of the item being inserted so that we don't mutate it
const insert = <T>(arr: readonly T[], index: number, item: T): T[] => {
  return [...arr.slice(0, index), item, ...arr.slice(index)];
};

export const isLinear = (node: types.Node): boolean => {
  if (node.type === 'Sequence') {
    return node.args.every(isLinear);
  }
  if (util.isNumericRelation(node)) {
    return isLinear(node.args[0]) && isLinear(node.args[1]);
  }
  if (node.type === 'Add') {
    return node.args.every(isLinear);
  }
  if (node.type === 'Neg') {
    return isLinear(node.arg);
  }
  if (node.type === 'Mul') {
    let count = 0;

    util.traverse(node, {
      enter: (node) => {
        if (node.type === 'Identifier') {
          count += 1;
        }
      },
    });

    return count <= 1;
  }
  if (node.type === 'Div') {
    let denCount = 0;

    util.traverse(node.args[1], {
      enter: (node) => {
        if (node.type === 'Identifier') {
          denCount += 1;
        }
      },
    });

    if (denCount > 0) {
      return false;
    }

    return isLinear(node.args[0]);
  }
  if (node.type === 'Identifier') {
    return true;
  }
  if (node.type === 'Number') {
    return true;
  }
  return false;
};
