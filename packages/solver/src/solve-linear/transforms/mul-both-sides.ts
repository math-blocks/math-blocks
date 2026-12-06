import * as Semantic from '@math-blocks/semantic';

import { isTermOfIdent } from '../util';

import { cloneNode } from '../../node-utils';
import { StepKind, type DraftStep, type NodeLink } from '../../types';

const { NodeType } = Semantic;

export function mulBothSides(
  before: Semantic.types.NumericRelation,
  ident: Semantic.types.Identifier,
): DraftStep<Semantic.types.NumericRelation> | void {
  const [left, right] = before.args as readonly Semantic.types.Node[];

  if (left.source === 'divBothSides' || right.source === 'divBothSides') {
    return;
  }

  const leftTerms = Semantic.util.getTerms(left);

  if (leftTerms.length === 1 && leftTerms[0].type === NodeType.Div) {
    const [num, den] = leftTerms[0].args;
    if (isTermOfIdent(num, ident) && Semantic.util.isNumber(den)) {
      return mulByNumber(before, den);
    }
  }

  const rightTerms = Semantic.util.getTerms(right);

  if (rightTerms.length === 1 && rightTerms[0].type === NodeType.Div) {
    const [num, den] = rightTerms[0].args;
    if (isTermOfIdent(num, ident) && Semantic.util.isNumber(den)) {
      return mulByNumber(before, den);
    }
  }

  return;
}

/**
 * Multiplies both sides of `before` by `num`.  `placement` says whether `num`
 * goes after each side, e.g. `7y/3 * 3`, or before it, e.g. `3/7 * 7y/3`.
 */
export const mulByNumber = (
  before: Semantic.types.NumericRelation,
  num: Semantic.types.Node,
  placement: 'before' | 'after' = 'after',
): DraftStep<Semantic.types.NumericRelation> | void => {
  const [left, right] = before.args as readonly Semantic.types.Node[];

  // The note's value is a fresh copy of `num`, and each side gets its own
  // copy of that, so only the new factors are linked to the note, not a
  // number already in the equation.
  const links: NodeLink[] = [];
  const value = cloneNode(num, []);
  const copyNum = (): Semantic.types.Node => {
    const copy = cloneNode(value, []);
    links.push([value.id, copy.id]);
    return copy;
  };

  const multiply = (side: Semantic.types.Node): Semantic.types.Node => {
    const factors = Semantic.util.getFactors(side);
    return Semantic.builders.mul(
      placement === 'before'
        ? [copyNum(), ...factors]
        : [...factors, copyNum()],
      false,
    );
  };
  const newLeft = multiply(left);
  const newRight = multiply(right);

  newLeft.source = 'mulBothSides';
  newRight.source = 'mulBothSides';

  let opType = before.type;
  if (num.type === NodeType.Neg) {
    if (opType === NodeType.LessThan) {
      opType = NodeType.GreaterThan;
    } else if (opType === NodeType.LessThanOrEquals) {
      opType = NodeType.GreaterThanOrEquals;
    } else if (opType === NodeType.GreaterThan) {
      opType = NodeType.LessThan;
    } else if (opType === NodeType.GreaterThanOrEquals) {
      opType = NodeType.LessThanOrEquals;
    }
  }

  const after = Semantic.builders.numRel([newLeft, newRight], opType);

  return {
    kind: StepKind.DoSameOperationToBothSides,
    message: 'do the same operation to both sides',
    before,
    after,
    substeps: [],
    operation: 'mul',
    value,
    links,
  };
};
