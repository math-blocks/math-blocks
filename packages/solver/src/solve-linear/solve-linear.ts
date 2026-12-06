import Fraction from 'fraction.js';

import type { OneOrMore } from '@math-blocks/core';
import { builders, types, util } from '@math-blocks/semantic';

import { cloneNode } from '../links';
import { getNodes } from '../node-utils';
import { StepKind, DraftStep, NumberOfSolutions, NodeLink } from '../types';

import { divByCoeff } from './transforms/div-both-sides';
import { mulByNumber } from './transforms/mul-both-sides';
import { simplifyBothSides } from './transforms/simplify-both-sides';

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

  const substeps: DraftStep[] = [];

  // Simplify the each side of the relation before proceeding
  let step = simplifyBothSides(node);
  if (step) {
    substeps.push(step);
  }
  let rel = (step?.after as types.NumericRelation) ?? node;

  const leftHasIdent = util.getTerms(rel.args[0]).some((term) => {
    const variables = getVariables(term);
    return variables.some((variable) => variable.name === ident.name);
  });
  const rightHasIdent = util.getTerms(rel.args[1]).some((term) => {
    const variables = getVariables(term);
    return variables.some((variable) => variable.name === ident.name);
  });

  // If the variable we're solving for isn't on either side of the equation,
  // then we can't solve the equation for that variable.
  if (!leftHasIdent && !rightHasIdent) {
    // TODO: handle the case where the equation still contains other variables
    const numberOfSolutions = util.deepEquals(rel.args[0], rel.args[1])
      ? NumberOfSolutions.Infinite
      : NumberOfSolutions.None;

    return {
      kind: StepKind.SolveForVariable,
      message: 'solve for variable',
      before: node,
      after: rel,
      substeps: substeps,
      numberOfSolutions,
    };
  }

  // If the variable exists on the left side, then we want to move all terms
  // to the right.  Otherwise, we want to move all terms to the left.
  // TODO: handle the case where the variable exists on both sides.
  const dir = leftHasIdent ? 'right' : 'left';

  const termsToMove =
    dir === 'right'
      ? getTermsToMove(util.getTerms(rel.args[0]), ident)
      : getTermsToMove(util.getTerms(rel.args[1]), ident);

  termsToMove.reverse();

  // The concrete steps that move terms from one side to the other.  These are
  // wrapped in a 'move terms to one side' strategy step below.
  const moveSteps: DraftStep[] = [];

  for (const termToMove of termsToMove) {
    // Move each term that doesn't contain the variable we're solving
    // for from the left side to the right.
    step = moveTerm(rel, dir, termToMove);
    if (!step) {
      break;
    }
    moveSteps.push(step);

    // Simplify the relation after moving the term.  We do this as a
    // separate step so that it's easier to see what's happening.
    // TODO: make this return a Step<types.NumericRelation>
    step = simplifyBothSides(step.after as types.NumericRelation);
    if (!step) {
      return;
    }
    moveSteps.push(step);
    rel = step.after as types.NumericRelation;
  }

  if (leftHasIdent && rightHasIdent) {
    const [, right] = rel.args;
    const terms = util.getTerms(right).filter((term) => {
      const variables = getVariables(term);
      if (variables.length === 0) {
        return false;
      } else if (variables.length === 1) {
        return variables[0].name === ident.name;
      } else {
        throw new Error('unexpected non-linear term');
      }
    });

    if (terms.length !== 1) {
      return;
    }

    step = moveTerm(rel, 'left', terms[0]);
    if (!step) {
      return;
    }
    moveSteps.push(step);

    step = simplifyBothSides(step.after as types.NumericRelation);
    if (!step) {
      return;
    }
    moveSteps.push(step);
    rel = step.after as types.NumericRelation;
  }

  if (moveSteps.length > 0) {
    substeps.push({
      kind: StepKind.MoveTermsToOneSide,
      message: 'move terms to one side',
      before: moveSteps[0].before,
      after: rel,
      substeps: moveSteps,
    });
  }

  const [left, right] = rel.args;

  const coeff =
    dir === 'right'
      ? getCoeff(util.getTerms(left)[0])
      : getCoeff(util.getTerms(right)[0]);

  if (coeff.n === 0) {
    // TODO: handle the case where the equation still contains other variables
    const numberOfSolutions = util.deepEquals(left, right)
      ? NumberOfSolutions.Infinite
      : NumberOfSolutions.None;

    return {
      kind: StepKind.SolveForVariable,
      message: 'solve for variable',
      before: node,
      after: rel,
      substeps: substeps,
      numberOfSolutions,
    };
  }

  if (!coeff.equals(1)) {
    // The concrete steps that multiply and/or divide both sides to remove the
    // variable's coefficient.  These are wrapped in an 'isolate the variable'
    // strategy step below.
    const isolateSteps: DraftStep[] = [];
    const isolateBefore = rel;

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
      const step = mulByNumber(
        rel,
        coeff.s === -1 ? builders.neg(reciprocal) : reciprocal,
        'before',
      );
      if (!step) {
        return;
      }
      isolateSteps.push(step);
      rel = step.after;

      const simpStep = simplifyBothSides(rel);
      if (simpStep) {
        isolateSteps.push(simpStep);
        rel = simpStep.after as types.NumericRelation;
      }
    } else if (coeff.n !== 1 || coeff.s === -1) {
      // fraction.js keeps the sign in `s` and an unsigned numerator in `n`, so
      // a coefficient of -1 (e.g. `-x`) has `n === 1` and still needs
      // removing.  We multiply both sides by -1 rather than dividing by it,
      // since that's the more natural step.
      let step: DraftStep<types.NumericRelation> | void;
      if (coeff.n === 1) {
        // A coefficient of -1, e.g. `-x > 2` -> `-x*-1 < 2*-1`
        step = mulByNumber(rel, builders.number('-1'));
      } else if (coeff.s === -1) {
        // Any other negative coefficient, e.g.
        // `-2x > 5` -> `\frac{-2x}{-2} < \frac{5}{-2}`
        step = divByCoeff(rel, builders.number((-1 * coeff.n).toString()));
      } else {
        // A positive coefficient, e.g. `2x = 5` -> `\frac{2x}{2} = \frac{5}{2}`
        step = divByCoeff(rel, builders.number(coeff.n.toString()));
      }
      if (!step) {
        return;
      }
      isolateSteps.push(step);
      rel = step.after;

      const simpStep = simplifyBothSides(rel);
      if (simpStep) {
        isolateSteps.push(simpStep);
        rel = simpStep.after as types.NumericRelation;
      }
    }

    if (isolateSteps.length > 0) {
      substeps.push({
        kind: StepKind.IsolateVariable,
        message: 'isolate the variable',
        before: isolateBefore,
        after: rel,
        substeps: isolateSteps,
      });
    }
  }

  // Don't report a solution unless the variable ended up alone on one side.
  // Otherwise callers would get an answer such as `-x > 2` that looks solved.
  if (!isSolvedFor(rel, ident)) {
    return;
  }

  return {
    kind: StepKind.SolveForVariable,
    message: 'solve for variable',
    before: node,
    after: rel,
    substeps: substeps,
    numberOfSolutions: NumberOfSolutions.One,
  };
}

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

  const newTerm =
    leftTerm.type === 'Neg' ? leftTerm.arg : builders.neg(leftTerm, true);

  // Each side gets its own copy of the term, so that no two nodes in the
  // result share an id.
  const value = newTerm.type === 'Neg' ? newTerm.arg : newTerm;
  const links: NodeLink[] = [];
  const beforeIds = new Set(getNodes(node).map((n) => n.id));
  const copyTerm = (): types.Node => {
    const copy = cloneNode(newTerm, links, (original) =>
      beforeIds.has(original.id),
    );
    if (!beforeIds.has(newTerm.id)) {
      // The term is the value wrapped in a new negation.
      links.push([value.id, copy.id]);
    }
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
