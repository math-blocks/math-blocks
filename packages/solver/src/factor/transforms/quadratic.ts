import type { OneOrMore } from '@math-blocks/core';
import { types, builders, util } from '@math-blocks/semantic';

import type { Step } from '../../types';

function getBaseAndExp(node: types.Node): [types.Node, types.Node] {
  if (node.type === 'Power') {
    return [node.base, node.exp];
  }

  return [node, builders.number('1')];
}

function isSquareOf(node: types.Node, other: types.Node): boolean {
  const square = builders.mul(
    getFactors(other).map((factor) => {
      const [base, exp] = getBaseAndExp(factor);
      const newExp = util.evalNode(builders.mul([exp, builders.number('2')]));
      const evalExp =
        newExp.d !== 1
          ? builders.div(
              builders.number(newExp.n.toString()),
              builders.number(newExp.d.toString()),
            )
          : builders.number(newExp.n.toString());
      return builders.pow(base, evalExp);
    }),
    true,
  );

  return util.normalize(node) === util.normalize(square);
}

function gcd(a: number, b: number): number {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b !== 0) {
    [a, b] = [b, a % b];
  }
  return a;
}

// Returns the integer square root of `n`, or null if `n` isn't a perfect
// square.
function intSqrt(n: number): number | null {
  if (n < 0) {
    return null;
  }
  const root = Math.round(Math.sqrt(n));
  return root * root === n ? root : null;
}

function add(nodes: readonly types.Node[]): types.Node {
  return builders.add(
    nodes.map((node, index) => {
      if (node.type === 'Neg') {
        return builders.neg(node.arg, index !== 0);
      } else {
        return node;
      }
    }),
  );
}

// Builds `coeff` times `factors` with implicit multiplication.  A coefficient
// of 1 or -1 is left out unless there are no other factors or `keepOne` is
// set, and a negative coefficient becomes a negation of the whole product.
function monomial(
  coeff: number,
  factors: readonly types.Node[],
  keepOne = false,
): types.Node {
  const abs = Math.abs(coeff);
  const args =
    abs === 1 && factors.length > 0 && !keepOne
      ? factors
      : [builders.number(abs.toString()), ...factors];
  const product = builders.mul(args, true);
  return coeff < 0 ? builders.neg(product) : product;
}

export const getFactors = (node: types.Node): OneOrMore<types.Node> => {
  if (node.type === 'Mul') {
    return node.args;
  } else if (node.type === 'Neg') {
    return [builders.number('-1'), ...getFactors(node.arg)];
  } else {
    return [node];
  }
};

type Term = {
  readonly node: types.Node;
  readonly coeff: number;
  readonly vars: readonly types.Node[];
};

// Splits a term into its integer coefficient and its other factors.  Returns
// null if the coefficient isn't an integer.
function parseTerm(node: types.Node): Term | null {
  const factors = getFactors(node);
  const constFactors = factors.filter((factor) => util.isNumber(factor));
  const vars = factors.filter((factor) => !util.isNumber(factor));
  const coeff = util.evalNode(builders.mul(constFactors, true));
  if (coeff.d !== 1) {
    return null;
  }
  return { node, coeff: coeff.s * coeff.n, vars };
}

// If the coefficients of `terms` have a common factor greater than 1, returns
// it along with a step that takes it out, e.g. 2x^2+10x+12 -> 2(x^2+5x+6), and
// the terms of the expression left in the parentheses.
function factorOutGCF(
  node: types.Add,
  terms: readonly Term[],
): { gcf: number; step: Step | null; terms: readonly Term[] } {
  const gcf = terms.reduce((acc, term) => gcd(acc, term.coeff), 0);
  if (gcf <= 1) {
    return { gcf: 1, step: null, terms };
  }

  const innerTerms = terms.map((term) => {
    const coeff = term.coeff / gcf;
    return { node: monomial(coeff, term.vars), coeff, vars: term.vars };
  });
  const after = builders.mul(
    [builders.number(gcf.toString()), add(innerTerms.map((term) => term.node))],
    true,
  );

  return {
    gcf,
    step: {
      message: 'factor out greatest common factor',
      before: node,
      after,
      substeps: [],
    },
    terms: innerTerms,
  };
}

// Factors a trinomial ax^2 + bx + c, where x can be any monomial, with the ac
// method: split bx into mx + nx with m + n = b and mn = ac, take the greatest
// common factor out of each pair of terms, and then take out the binomial the
// two groups have in common.
function factorTrinomial(node: types.Add, terms: readonly Term[]): Step | void {
  const constTerms = terms.filter((term) => term.vars.length === 0);
  if (constTerms.length !== 1) {
    return;
  }
  const varTerms = terms.filter((term) => term.vars.length > 0);

  const [first, second] = varTerms.map((term) => builders.mul(term.vars, true));

  // TODO: check that all exponents are numbers

  let quadraticIndex: number;
  let linearIndex: number;
  if (isSquareOf(first, second)) {
    [quadraticIndex, linearIndex] = [0, 1];
  } else if (isSquareOf(second, first)) {
    [quadraticIndex, linearIndex] = [1, 0];
  } else {
    return;
  }

  const a = varTerms[quadraticIndex].coeff;
  const b = varTerms[linearIndex].coeff;
  const c = constTerms[0].coeff;

  // The trinomial factors over the integers only if its discriminant is a
  // perfect square.
  const sqrtDisc = intSqrt(b * b - 4 * a * c);
  if (sqrtDisc === null) {
    return;
  }

  const substeps: Step[] = [];

  const gcfResult = factorOutGCF(node, terms);
  const { gcf } = gcfResult;
  if (gcfResult.step) {
    substeps.push(gcfResult.step);
  }
  const wrap = (inner: types.Node): types.Node =>
    gcf === 1
      ? inner
      : builders.mul([builders.number(gcf.toString()), inner], true);

  const innerTerms = gcfResult.terms;
  const innerVarTerms = innerTerms.filter((term) => term.vars.length > 0);
  const quadraticTerm = innerVarTerms[quadraticIndex];
  const constTerm = innerTerms.find((term) => term.vars.length === 0)!;
  // The coefficients of the trinomial left after taking out the GCF.  Its
  // constant term, c / gcf, is called qc below.
  const [qa, qb] = [a / gcf, b / gcf];
  const variable = varTerms[linearIndex].vars;

  // m + n = qb and mn = qa * qc.  b and the square root of the discriminant
  // have the same parity, so m and n are integers, and neither is zero
  // because qa and qc aren't.
  let m = (qb + sqrtDisc / gcf) / 2;
  let n = (qb - sqrtDisc / gcf) / 2;
  // Put the term that shares the smaller factor with qa*x^2 first.  That
  // factor ends up as the leading coefficient of the first factor of the
  // answer, so the factor with the smaller leading coefficient comes first,
  // e.g. (2x+1)(3x+1).  On a tie, such as in a monic trinomial, the larger
  // of m and n comes first.
  if (gcd(qa, n) < gcd(qa, m)) {
    [m, n] = [n, m];
  }

  // qa*x^2 + m*x = g1*x(p*x + q)
  const g1 = gcd(qa, m) * Math.sign(qa);
  const [p, q] = [qa / g1, m / g1];
  // n*x + qc = g2(p*x + q).  mn = qa*qc gives g1*q*n = g1*p*qc, so
  // q*n = p*qc.  p and q have no common factor, so p divides n, and with
  // g2 = n/p, qc = g2*q.
  const g2 = n / p;

  const binomial = (): types.Node =>
    add([monomial(p, variable), monomial(q, [])]);

  const step1 = add([
    quadraticTerm.node,
    monomial(m, variable),
    monomial(n, variable),
    constTerm.node,
  ]);
  // The steps of the ac method.
  const acSteps: Step[] = [];
  acSteps.push({
    message: 'split linear term',
    before: gcfResult.step?.after ?? node,
    after: wrap(step1),
    substeps: [],
  });

  const firstGroup = (): types.Node => monomial(g1, [...variable, binomial()]);

  const step2 = add([firstGroup(), monomial(n, variable), constTerm.node]);
  acSteps.push({
    message: 'factor', // factor 2x out of 2x^2 + 6x
    before: wrap(step1),
    after: wrap(step2),
    substeps: [],
  });

  const step3 = add([firstGroup(), monomial(g2, [binomial()], g2 === 1)]);
  acSteps.push({
    message: 'factor', // factor 3 out of 3x + 9
    before: wrap(step2),
    after: wrap(step3),
    substeps: [],
  });

  const outerFactor = add([monomial(g1, variable), monomial(g2, [])]);
  const after = builders.mul(
    gcf === 1
      ? [outerFactor, binomial()]
      : [builders.number(gcf.toString()), outerFactor, binomial()],
    true,
  );
  acSteps.push({
    message: 'factor', // factor (x + 3) out of 2x(x + 3) + 3(x + 3)
    before: wrap(step3),
    after,
    substeps: [],
  });

  const furtherSteps: Step[] = [];
  const factored = factorEachFactor(after as types.Mul, furtherSteps);

  // Group the steps of the ac method when there are other steps beside them,
  // so each part of the factoring is a step of its own.  Otherwise the group
  // would be the same as the step we return, so leave the steps ungrouped.
  if (substeps.length > 0 || furtherSteps.length > 0) {
    substeps.push({
      message: 'factor trinomial',
      before: acSteps[0].before,
      after,
      substeps: acSteps,
    });
  } else {
    substeps.push(...acSteps);
  }
  substeps.push(...furtherSteps);

  return {
    message: 'factor quadratic', // TODO: include variable in message
    before: node,
    after: factored,
    substeps,
  };
}

// Factors each factor of `product` that factors further, such as x^2 - 1 in
// (x^2 - 1)(x^2 - 4).  Each one gets its own step in `substeps`, with its own
// substeps nested in it.  All of these steps have the whole product as their
// `before` and `after`.  Returns the fully factored product.
function factorEachFactor(product: types.Mul, substeps: Step[]): types.Node {
  let factors: readonly types.Node[] = product.args;
  let current: types.Node = product;

  // Copy the factors since the loop replaces them as it goes.
  for (const factor of [...product.args]) {
    if (factor.type !== 'Add') {
      continue;
    }
    const step = factorQuadratic(factor);
    if (!step) {
      continue;
    }

    // `factor` occupies factors[start, start + count).  Each substep replaces
    // them with the factors of its own `after`.
    const start = factors.indexOf(factor);
    let count = 1;
    const before = current;
    const nested: Step[] = [];
    for (const substep of step.substeps) {
      const replacement =
        substep.after.type === 'Mul' ? substep.after.args : [substep.after];
      factors = [
        ...factors.slice(0, start),
        ...replacement,
        ...factors.slice(start + count),
      ];
      count = replacement.length;

      const after = builders.mul(factors, true);
      nested.push({ ...substep, before: current, after });
      current = after;
    }

    substeps.push({ ...step, before, after: current, substeps: nested });
  }

  return current;
}

// Returns the square root of a term with a positive coefficient, e.g. 2x for
// 4x^2, or null if it isn't a perfect square.
function sqrtTerm(term: Term): Term | null {
  const coeff = intSqrt(term.coeff);
  if (coeff === null || coeff === 0) {
    return null;
  }

  const vars: types.Node[] = [];
  for (const factor of term.vars) {
    const [base, exp] = getBaseAndExp(factor);
    if (exp.type !== 'Number') {
      return null;
    }
    const value = Number(exp.value);
    if (!Number.isInteger(value) || value % 2 !== 0) {
      return null;
    }
    vars.push(
      value === 2 ? base : builders.pow(base, builders.number(`${value / 2}`)),
    );
  }

  return { node: monomial(coeff, vars), coeff, vars };
}

// Factors a difference of squares P^2 - Q^2 into (P + Q)(P - Q).  If P and Q
// are perfect squares too, P - Q is another difference of squares, so it's
// factored again, e.g. x^4 - 16 -> (x^2 + 4)(x^2 - 4) -> (x^2 + 4)(x + 2)(x - 2).
// P + Q is a sum of squares, which doesn't factor over the integers.
function factorDifferenceOfSquares(
  node: types.Add,
  terms: readonly Term[],
): Step | void {
  if (terms.every((term) => term.vars.length === 0)) {
    return;
  }
  const positive = terms.find((term) => term.coeff > 0);
  const negative = terms.find((term) => term.coeff < 0);
  if (!positive || !negative) {
    return;
  }

  const substeps: Step[] = [];

  const gcfResult = factorOutGCF(node, terms);
  const { gcf } = gcfResult;
  if (gcfResult.step) {
    substeps.push(gcfResult.step);
  }

  const roots = gcfResult.terms.map((term) =>
    sqrtTerm({ ...term, coeff: Math.abs(term.coeff) }),
  );
  if (roots[0] === null || roots[1] === null) {
    return;
  }

  // The factors found so far, starting with the GCF, which come before the
  // difference that's being factored.
  const done: types.Node[] = gcf === 1 ? [] : [builders.number(`${gcf}`)];
  const withDone = (inner: types.Node): types.Node =>
    done.length === 0 ? inner : builders.mul([...done, inner], true);

  const square = (root: Term): types.Node =>
    builders.pow(monomial(root.coeff, root.vars), builders.number('2'));
  // The first difference keeps the order of the terms it was given in.
  let squares = add(
    gcfResult.terms.map((term, index) =>
      term.coeff < 0
        ? builders.neg(square(roots[index]!))
        : square(roots[index]!),
    ),
  );
  let before = gcfResult.step?.after ?? node;

  const positiveIndex = terms.indexOf(positive);
  let P = roots[positiveIndex]!;
  let Q = roots[1 - positiveIndex]!;

  for (;;) {
    substeps.push({
      message: 'write as a difference of squares',
      before,
      after: withDone(squares),
      substeps: [],
    });

    const sum = add([monomial(P.coeff, P.vars), monomial(Q.coeff, Q.vars)]);
    const difference = add([
      monomial(P.coeff, P.vars),
      monomial(-Q.coeff, Q.vars),
    ]);
    const factoredBefore = withDone(squares);
    done.push(sum);
    const after = builders.mul([...done, difference], true);
    substeps.push({
      message: 'factor', // a^2 - b^2 = (a + b)(a - b)
      before: factoredBefore,
      after,
      substeps: [],
    });

    const sqrtP = sqrtTerm(P);
    const sqrtQ = sqrtTerm(Q);
    if (!sqrtP || !sqrtQ) {
      return {
        message: 'factor difference of squares',
        before: node,
        after,
        substeps,
      };
    }

    // Each pass halves the exponents of the variables, which must stay even
    // integers to continue, so this loop ends.
    [P, Q] = [sqrtP, sqrtQ];
    squares = add([square(P), builders.neg(square(Q))]);
    before = after;
  }
}

export function factorQuadratic(node: types.Add): Step | void {
  if (node.args.length !== 2 && node.args.length !== 3) {
    return;
  }

  // TODO: simplify all terms before proceeding

  const terms: Term[] = [];
  for (const arg of node.args) {
    const term = parseTerm(arg);
    if (!term) {
      return;
    }
    terms.push(term);
  }

  return terms.length === 2
    ? factorDifferenceOfSquares(node, terms)
    : factorTrinomial(node, terms);
}
