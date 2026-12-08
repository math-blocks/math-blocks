import * as Semantic from '@math-blocks/semantic';

const { NodeType } = Semantic;

// TODO: backport the change to @math-blocks/semantic
// We want three checks:
// - is it negative
// - is it subtraction
// - is it negative and not subtraction
export const isNegative = (node: Semantic.types.Node): boolean => {
  if (node.type === NodeType.Neg) {
    return !isNegative(node.arg);
  }
  if (node.type === NodeType.Mul) {
    let count = 0;
    for (const factor of node.args) {
      if (isNegative(factor)) {
        count++;
      }
    }
    return count % 2 === 1;
  }
  return false;
};

/**
 * The product of two monomials `a` and `b`, with the coefficients
 * multiplied and put first, and a coefficient of one dropped, e.g.
 * `(2x)(-3y) -> -6xy`.
 *
 * @param a The first monomial.
 * @param b The second monomial.
 * @returns The product.
 */
export const multiplyMonomials = (
  a: Semantic.types.Node,
  b: Semantic.types.Node,
): Semantic.types.Node => {
  const aFactors = Semantic.util.getFactors(
    a.type === NodeType.Neg ? a.arg : a,
  );
  const bFactors = Semantic.util.getFactors(
    b.type === NodeType.Neg ? b.arg : b,
  );

  const resultIsNeg = (a.type === NodeType.Neg) !== (b.type === NodeType.Neg);
  const withSign = (product: Semantic.types.Node): Semantic.types.Node =>
    resultIsNeg ? Semantic.builders.neg(product) : product;

  let after: Semantic.types.Node;
  if (
    Semantic.util.isRational(aFactors[0]) &&
    Semantic.util.isRational(bFactors[0])
  ) {
    // TODO: make the number builder handle fractions or evalNode to
    // everything for us.
    const coeff = Semantic.builders.number(
      Semantic.util
        .evalNode(Semantic.builders.mul([aFactors[0], bFactors[0]]))
        .toString(),
    );
    after = withSign(
      Semantic.builders.mul(
        [coeff, ...aFactors.slice(1), ...bFactors.slice(1)],
        true,
      ),
    );
  } else if (Semantic.util.isRational(aFactors[0])) {
    after = withSign(
      Semantic.builders.mul(
        [aFactors[0], ...aFactors.slice(1), ...bFactors],
        true,
      ),
    );
  } else if (Semantic.util.isRational(bFactors[0])) {
    after = withSign(
      Semantic.builders.mul(
        [bFactors[0], ...aFactors, ...bFactors.slice(1)],
        true,
      ),
    );
  } else {
    after = withSign(Semantic.builders.mul([...aFactors, ...bFactors], true));
  }

  const factors = Semantic.util.getFactors(
    after.type === NodeType.Neg ? after.arg : after,
  );
  if (
    Semantic.util.isRational(factors[0]) &&
    Semantic.util.deepEquals(factors[0], Semantic.builders.number('1'))
  ) {
    after = withSign(Semantic.builders.mul(factors.slice(1), true));
  }
  return after;
};

/**
 * @param node A node.
 * @returns Whether `node` is zero, written as `0` or as a negation of zero
 *   such as `-0` or `--0`.
 */
export const isZero = (node: Semantic.types.Node): boolean =>
  (node.type === Semantic.NodeType.Number && node.value === '0') ||
  (node.type === Semantic.NodeType.Neg && isZero(node.arg));

/**
 * Whether the first factor is the only negative one, and it's a plain
 * negation, e.g. `(-a)(b)`, but not `(-(-a))(b)` or `(-a)(-b)`.
 */
export const isNegativeLeadingFactor = (
  factors: readonly Semantic.types.Node[],
): factors is readonly [Semantic.types.Neg, ...Semantic.types.Node[]] => {
  const [first, ...others] = factors;
  return (
    first?.type === NodeType.Neg &&
    !first.subtraction &&
    first.arg.type !== NodeType.Neg &&
    others.every((f) => f.type !== NodeType.Neg)
  );
};
