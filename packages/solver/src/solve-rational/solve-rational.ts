import type { TwoOrMore } from '@math-blocks/core';
import { builders, types, util } from '@math-blocks/semantic';

import { cloneNode } from '../node-utils';
import {
  containsIdentifier,
  isSolvedFor,
  solveLinear,
} from '../solve-linear/solve-linear';
import { solveQuadratic } from '../solve-quadratic/solve-quadratic';
import {
  NumberOfSolutions,
  SectionKind,
  StepKind,
  type DraftStep,
} from '../types';

type Node = types.Node;

/** A factor of a denominator, such as `x + 1` or `x^2`. */
type DenominatorFactor = {
  readonly base: Node;
  readonly exp: number;
};

/**
 * A denominator split into an integer coefficient and factors that contain
 * the variable, e.g. `2x(x + 1)` is `2` and `[x, x + 1]`.
 */
type Denominator = {
  readonly coeff: number;
  readonly factors: readonly DenominatorFactor[];
};

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number): number => (a / gcd(a, b)) * b;

const isPositiveInteger = (node: Node): node is types.Number =>
  node.type === 'Number' && /^[0-9]+$/.test(node.value) && node.value !== '0';

const hasFraction = (node: Node): boolean => {
  let found = false;
  util.traverse(node, {
    enter: (n) => {
      if (n.type === 'Div') {
        found = true;
      }
    },
  });
  return found;
};

/**
 * Splits `den` into its coefficient and its factors with the variable.
 * Returns nothing for a denominator it can't split, such as a negative one
 * or one with a decimal coefficient.
 */
const splitDenominator = (
  den: Node,
  ident: types.Identifier,
): Denominator | void => {
  let coeff = 1;
  const factors: DenominatorFactor[] = [];
  for (const f of util.getFactors(den)) {
    if (hasFraction(f)) {
      // A fraction in a denominator, as in `\frac{x}{\frac{x}{3}}`.
      return;
    }
    if (isPositiveInteger(f)) {
      coeff *= Number(f.value);
    } else if (!containsIdentifier(f, ident.name)) {
      return;
    } else if (
      f.type === 'Power' &&
      isPositiveInteger(f.exp) &&
      containsIdentifier(f.base, ident.name)
    ) {
      factors.push({ base: f.base, exp: Number(f.exp.value) });
    } else if (f.type === 'Power' || f.type === 'Neg') {
      return;
    } else {
      factors.push({ base: f, exp: 1 });
    }
  }
  // Merge repeated factors, e.g. `x \cdot x` is `x^2`.
  const merged: DenominatorFactor[] = [];
  for (const f of factors) {
    const index = merged.findIndex((m) => util.deepEquals(m.base, f.base));
    if (index === -1) {
      merged.push(f);
    } else {
      merged[index] = { base: f.base, exp: merged[index].exp + f.exp };
    }
  }
  return { coeff, factors: merged };
};

/** The least common multiple of `dens`. */
const getLcd = (dens: readonly Denominator[]): Denominator => {
  let coeff = 1;
  const factors: DenominatorFactor[] = [];
  for (const den of dens) {
    coeff = lcm(coeff, den.coeff);
    for (const f of den.factors) {
      const index = factors.findIndex((m) => util.deepEquals(m.base, f.base));
      if (index === -1) {
        factors.push(f);
      } else if (factors[index].exp < f.exp) {
        factors[index] = f;
      }
    }
  }
  return { coeff, factors };
};

/** `lcd` divided by `den`, which must divide it. */
const divideDenominator = (lcd: Denominator, den: Denominator): Denominator => {
  const factors: DenominatorFactor[] = [];
  for (const f of lcd.factors) {
    const match = den.factors.find((d) => util.deepEquals(d.base, f.base));
    const exp = f.exp - (match?.exp ?? 0);
    if (exp > 0) {
      factors.push({ base: f.base, exp });
    }
  }
  return { coeff: lcd.coeff / den.coeff, factors };
};

/**
 * Multiplies `factors` together, with numbers first. It's implicit, as in
 * `2x(x + 1)`, unless a number would follow another factor, as in
 * `x \cdot 2`.
 */
const product = (factors: readonly Node[]): Node => {
  if (factors.length === 0) {
    return builders.number('1');
  }
  if (factors.length === 1) {
    return factors[0];
  }
  const implicit = factors.slice(1).every((f) => !util.isNumber(f));
  return builders.mul(factors, implicit);
};

/** The factors of `den` as nodes, each a fresh copy. */
const denominatorFactors = (den: Denominator): Node[] => [
  ...(den.coeff !== 1 ? [builders.number(String(den.coeff))] : []),
  ...den.factors.map(({ base, exp }) =>
    exp === 1
      ? cloneNode(base, [])
      : builders.pow(cloneNode(base, []), builders.number(String(exp))),
  ),
];

/**
 * A term of one side of the equation: an optional sign, and its factors,
 * some of which may be fractions.
 */
type Term = {
  readonly neg?: types.Neg;
  readonly factors: readonly Node[];
};

const toTerm = (node: Node): Term =>
  node.type === 'Neg'
    ? { neg: node, factors: util.getFactors(node.arg) }
    : { factors: util.getFactors(node) };

const isFraction = (node: Node): node is types.Div => node.type === 'Div';

/**
 * Whether `node` has the variable in a denominator anywhere inside it.
 */
const hasVariableDenominator = (
  node: Node,
  ident: types.Identifier,
): boolean => {
  let found = false;
  util.traverse(node, {
    enter: (n) => {
      if (n.type === 'Div' && containsIdentifier(n.args[1], ident.name)) {
        found = true;
      }
    },
  });
  return found;
};

/**
 * The fractions of a term whose denominators we can clear: each one is a
 * factor of the term, and the other factors don't have the variable in a
 * denominator. Returns nothing if a denominator with the variable is
 * somewhere else, e.g. `2(1 + \frac{1}{x})` or `\frac{\frac{1}{x}}{2}`.
 */
const getFractions = (
  term: Term,
  ident: types.Identifier,
): Map<Node, Denominator> | void => {
  const fractions = new Map<Node, Denominator>();
  for (const f of term.factors) {
    const den = isFraction(f) ? splitDenominator(f.args[1], ident) : undefined;
    if (den && isFraction(f)) {
      if (hasVariableDenominator(f.args[0], ident)) {
        return;
      }
      fractions.set(f, den);
    } else if (hasVariableDenominator(f, ident)) {
      return;
    }
  }
  return fractions;
};

/**
 * The roots of a quadratic's answer, e.g. `x = -2, x = -3`, if each one is
 * solved for `ident`.
 */
const getSolvedRoots = (
  answer: Node,
  ident: types.Identifier,
): types.NumericRelation[] | void => {
  if (answer.type !== 'Sequence') {
    return;
  }
  const roots: types.NumericRelation[] = [];
  for (const root of answer.args) {
    if (
      !util.isNumericRelation(root) ||
      root.type !== 'Equals' ||
      !isSolvedFor(root, ident)
    ) {
      return;
    }
    roots.push(root);
  }
  return roots;
};

const termNode = (term: Term, factors: readonly Node[]): Node => {
  const body = product(factors);
  return term.neg ? builders.neg(body, term.neg.subtraction) : body;
};

/**
 * Returns the values that make `base` zero, e.g. `-1` for `x + 1`, or
 * nothing if the solver can't find them.
 */
const getZeros = (base: Node, ident: types.Identifier): Node[] | void => {
  if (base.type === 'Identifier' && base.name === ident.name) {
    return [builders.number('0')];
  }
  const equation = builders.eq([cloneNode(base, []), builders.number('0')]);
  const linear = solveLinear(equation, ident);
  if (linear && linear.numberOfSolutions === NumberOfSolutions.One) {
    const after = linear.after as types.NumericRelation;
    if (isSolvedFor(after, ident)) {
      return [valueOf(after, ident)];
    }
  }
  if (base.type === 'Add') {
    const quadratic = solveQuadratic(equation, ident);
    const roots = quadratic && getSolvedRoots(quadratic.after, ident);
    if (roots) {
      return roots.map((root) => valueOf(root, ident));
    }
  }
  return;
};

/** The side of `x = a` (or `a = x`) that isn't the variable. */
const valueOf = (rel: types.NumericRelation, ident: types.Identifier): Node => {
  const [left, right] = rel.args;
  return left.type === 'Identifier' && left.name === ident.name ? right : left;
};

const evaluate = (node: Node): ReturnType<typeof util.evalNode> | void => {
  try {
    return util.evalNode(node);
  } catch {
    // evalNode throws on anything that isn't a number.
    return;
  }
};

/**
 * Solves an equation with `ident` in a denominator, such as
 * `\frac{1}{x} + 1 = 2`:
 *
 * 1. Note the restrictions: the values of `ident` that make a denominator
 *    zero, e.g. `x ≠ 0`.
 * 2. Multiply both sides by the least common denominator, and cancel each
 *    denominator, e.g. to `1 + x = 2x`.
 * 3. Solve what's left with the linear or quadratic solver.
 * 4. Check for extraneous solutions: drop each solution that breaks a
 *    restriction.
 *
 * Returns nothing if `ident` isn't in a denominator, or if any of these
 * steps is beyond the solver, e.g. a denominator inside another fraction or
 * a cubic left after clearing the denominators.
 */
export function solveRational(
  before: types.Eq,
  ident: types.Identifier,
): (DraftStep & { readonly numberOfSolutions?: NumberOfSolutions }) | void {
  if (before.args.length !== 2 || !hasVariableDenominator(before, ident)) {
    return;
  }
  const sides = before.args as readonly Node[];

  // Every denominator, as terms of each side.
  const terms = sides.map((side) => util.getTerms(side).map(toTerm));
  const fractionsByTerm = new Map<Term, Map<Node, Denominator>>();
  for (const term of terms.flat()) {
    const fractions = getFractions(term, ident);
    if (!fractions) {
      return;
    }
    fractionsByTerm.set(term, fractions);
  }
  const lcd = getLcd(
    [...fractionsByTerm.values()].flatMap((fractions) => [
      ...fractions.values(),
    ]),
  );

  // 1. Restrictions.
  const restrictedValues: Node[] = [];
  for (const { base } of lcd.factors) {
    const zeros = getZeros(base, ident);
    if (!zeros) {
      return;
    }
    for (const zero of zeros) {
      const value = evaluate(zero);
      if (!value) {
        return;
      }
      if (!restrictedValues.some((r) => evaluate(r)?.equals(value))) {
        restrictedValues.push(zero);
      }
    }
  }
  const restrictions = restrictedValues.map((value) =>
    builders.neq([builders.identifier(ident.name), cloneNode(value, [])]),
  );
  const noteRestrictions: DraftStep = {
    kind: StepKind.NoteRestrictions,
    before,
    after: before,
    substeps: [],
    restrictions,
  };

  // 2. Multiply each term by the LCD, then cancel the denominators.
  const lcdNode = product(denominatorFactors(lcd));
  const multiplied = terms.map((sideTerms) =>
    sideTerms.map((term) =>
      termNode(term, [...term.factors, cloneNode(lcdNode, [])]),
    ),
  );
  const cancelled = terms.map((sideTerms) =>
    sideTerms.map((term) => {
      // Zero times the LCD is still zero.
      if (
        term.factors.some((f) => f.type === 'Number' && Number(f.value) === 0)
      ) {
        return builders.number('0');
      }
      const fractions = fractionsByTerm.get(term);
      let remaining = lcd;
      const factors: Node[] = [];
      for (const f of term.factors) {
        const den = fractions?.get(f);
        if (den && isFraction(f)) {
          remaining = divideDenominator(remaining, den);
          const num = f.args[0];
          if (!(num.type === 'Number' && num.value === '1')) {
            factors.push(num);
          }
        } else if (!(f.type === 'Number' && f.value === '1')) {
          factors.push(f);
        }
      }
      // Numbers go first, e.g. `2(x + 1)` rather than `(x + 1) \cdot 2`.
      const extra = denominatorFactors(remaining);
      const numbers = [...factors, ...extra].filter((f) => util.isNumber(f));
      const others = [...factors, ...extra].filter((f) => !util.isNumber(f));
      return termNode(term, [...numbers, ...others]);
    }),
  );
  const toSide = (sideTerms: readonly Node[]): Node =>
    sideTerms.length === 1 ? sideTerms[0] : builders.add(sideTerms);
  const multipliedEq = builders.eq([
    toSide(multiplied[0]),
    toSide(multiplied[1]),
  ]);
  const clearedEq = builders.eq([toSide(cancelled[0]), toSide(cancelled[1])]);
  const multiplyByLcd: DraftStep = {
    kind: StepKind.MultiplyBothSidesByLcd,
    before,
    after: clearedEq,
    value: lcdNode,
    substeps: [
      {
        kind: StepKind.MultiplyEachTerm,
        before,
        after: multipliedEq,
        substeps: [],
      },
      {
        kind: StepKind.CancelDenominators,
        before: multipliedEq,
        after: clearedEq,
        substeps: [],
      },
    ],
  };

  // 3. Solve what's left.
  if (hasVariableDenominator(clearedEq, ident)) {
    return;
  }
  const solveStep = solveCleared(clearedEq, ident);
  if (!solveStep) {
    return;
  }

  // 4. Check for extraneous solutions.
  const candidates = solveStep.after;
  let after: Node;
  let numberOfSolutions: NumberOfSolutions | undefined;
  if (solveStep.numberOfSolutions === NumberOfSolutions.None) {
    after = candidates;
    numberOfSolutions = NumberOfSolutions.None;
  } else if (solveStep.numberOfSolutions === NumberOfSolutions.Infinite) {
    // Every value works apart from the restricted ones.
    const neqs = restrictions.map((r) => cloneNode(r, []));
    after =
      neqs.length === 1
        ? neqs[0]
        : builders.sequence(neqs as unknown as TwoOrMore<Node>);
    numberOfSolutions = NumberOfSolutions.Infinite;
  } else {
    const roots =
      candidates.type === 'Sequence'
        ? (candidates.args as readonly Node[])
        : [candidates];
    const kept: Node[] = [];
    for (const root of roots) {
      const value = evaluate(valueOf(root as types.NumericRelation, ident));
      if (!value) {
        return;
      }
      const isRestricted = restrictedValues.some((r) =>
        evaluate(r)?.equals(value),
      );
      // Two of a quadratic's roots can be the same, e.g. for `(x - 1)^2`.
      const isRepeated = kept.some((k) =>
        evaluate(valueOf(k as types.NumericRelation, ident))?.equals(value),
      );
      if (!isRestricted && !isRepeated) {
        kept.push(root);
      }
    }
    after =
      kept.length === 0
        ? builders.emptyset()
        : kept.length === 1
          ? kept[0]
          : builders.sequence(kept as unknown as TwoOrMore<Node>);
    numberOfSolutions =
      kept.length === 0
        ? NumberOfSolutions.None
        : kept.length === 1
          ? NumberOfSolutions.One
          : undefined;
  }
  const checkStep: DraftStep = {
    kind: StepKind.CheckForExtraneousSolutions,
    before: candidates,
    after,
    substeps: [],
  };

  return {
    kind: StepKind.SolveRationalEquation,
    before,
    after,
    substeps: [
      noteRestrictions,
      multiplyByLcd,
      // Leave it out when clearing the denominators already solved it, e.g.
      // `x = 1`.
      ...(util.deepEquals(clearedEq, candidates)
        ? []
        : [
            {
              ...solveStep.step,
              section: { kind: SectionKind.SolveFor, variable: ident },
            },
          ]),
      checkStep,
    ],
    numberOfSolutions,
  };
}

/**
 * Solves the equation left after clearing the denominators with the linear
 * solver, or the quadratic one if that fails.
 */
const solveCleared = (
  cleared: types.Eq,
  ident: types.Identifier,
): {
  readonly step: DraftStep;
  readonly after: Node;
  readonly numberOfSolutions: NumberOfSolutions;
} | void => {
  const linear = solveLinear(cleared, ident);
  if (linear) {
    const after = linear.after as types.NumericRelation;
    const solved =
      linear.numberOfSolutions === NumberOfSolutions.One
        ? isSolvedFor(after, ident)
        : !containsIdentifier(after);
    if (solved) {
      return {
        step: linear,
        after,
        numberOfSolutions: linear.numberOfSolutions,
      };
    }
  }
  // TODO(#705): solve quadratics that aren't in `ax^2 + bx + c = 0` form,
  // such as `x^2 + 6 = 5x`.
  const quadratic = solveQuadratic(cleared, ident);
  if (quadratic && getSolvedRoots(quadratic.after, ident)) {
    return {
      step: quadratic,
      after: quadratic.after,
      // Only `None` and `Infinite` matter to the caller: any other value
      // means a finite list of solutions to check.
      numberOfSolutions: NumberOfSolutions.One,
    };
  }
  return;
};
