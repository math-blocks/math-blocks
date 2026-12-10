import * as Semantic from '@math-blocks/semantic';

const { NodeType } = Semantic;

/**
 * The coefficient of a term: the product of all of its numbers, wherever
 * they're written, e.g. `2` for `2x`, `6` for `x · 6`, `8 · 1/9` for
 * `8 · 1/9 · x`, `1/2` for `x/2` and `1` for `x`.
 *
 * @param node The term.
 * @param isNumber Which factors count as numbers in the coefficient.
 *   Defaults to `util.isRational`.
 */
export const getCoeff = (
  node: Semantic.types.Node,
  isNumber: (node: Semantic.types.Node) => boolean = Semantic.util.isRational,
): Semantic.types.Node => {
  if (node.type === NodeType.Neg) {
    return Semantic.builders.neg(getCoeff(node.arg, isNumber));
  }
  if (node.type === NodeType.Div) {
    return Semantic.builders.div(
      getCoeff(node.args[0], isNumber),
      node.args[1],
    );
  }
  // `mul` gives `1` when there are no numbers, and the number itself when
  // there's one.
  return Semantic.builders.mul(
    Semantic.util.getFactors(node).filter((factor) => isNumber(factor)),
    false,
  );
};

// TODO: handle non-canonicalized terms
export const isTermOfIdent = (
  term: Semantic.types.Node,
  ident: Semantic.types.Identifier,
): boolean => {
  if (Semantic.util.deepEquals(ident, term)) {
    return true;
  } else if (term.type === NodeType.Mul && term.args.length === 2) {
    const [coeff, varFact] = term.args;
    if (
      Semantic.util.isRational(coeff) &&
      Semantic.util.deepEquals(ident, varFact)
    ) {
      return true;
    }
  } else if (term.type === NodeType.Neg) {
    return isTermOfIdent(term.arg, ident);
  } else if (term.type === NodeType.Div) {
    const [num, den] = term.args;
    if (Semantic.util.isRational(den)) {
      return isTermOfIdent(num, ident);
    }
  }
  return false;
};

export const convertSubTermToNeg = (
  node: Semantic.types.Node,
): Semantic.types.Node => {
  if (node.type === NodeType.Neg && node.subtraction) {
    const factors = Semantic.util.getFactors(node.arg);
    const numericFactors = factors.filter(Semantic.util.isRational);
    const nonNumericFactors = factors.filter(
      (f) => !Semantic.util.isRational(f),
    );
    const orderedFactors = [...numericFactors, ...nonNumericFactors];
    orderedFactors[0] = Semantic.builders.neg(orderedFactors[0]);
    return Semantic.builders.mul(orderedFactors, true);
  }
  return node;
};
