import * as Semantic from '@math-blocks/semantic';

type Node = Semantic.types.Node;

const { NodeType, builders } = Semantic;

/**
 * Stable identifiers for the common algebra mistakes that the tutoring
 * services can recognize ("buggy rules" in the tutoring literature). Like
 * `StepKind`, the values are identifiers, not prose: callers own the wording
 * of the explanation they show a student.
 */
export enum MistakeKind {
  /** `x + 3 = 5 -> x = 5 + 3`: a term moved across `=` kept its sign. */
  MovedTermWithoutChangingSign = 'moved-term-without-changing-sign',
  /**
   * `\frac{2x + 4}{2} -> x + 4`, or `2x + 4 = 6 -> x + 4 = 3`: only one term
   * of a sum was divided.
   */
  DividedOnlyOneTerm = 'divided-only-one-term',
  /** `a(b + c) -> ab + c`: only the first term was multiplied. */
  DistributedToFirstTermOnly = 'distributed-to-first-term-only',
  /**
   * `-(x + 1) -> -x + 1`: the sign only went to the first term of the sum
   * it was distributed over.
   */
  DroppedSignWhenDistributingNegative = 'dropped-sign-when-distributing-negative',
  /** `(a + b)^2 -> a^2 + b^2`: each term was raised to the power. */
  RaisedEachTermToPower = 'raised-each-term-to-power',
}

/**
 * A step that makes a mistake. It isn't a `DraftStep`: it has no `kind`,
 * `substeps` or `links`, so it can't be part of a solution.
 */
export type MistakeStep = {
  readonly mistake: MistakeKind;
  /** The node the mistake was made at. */
  readonly before: Node;
  /** What the node became. */
  readonly after: Node;
};

/**
 * A rule that makes a common mistake. Mistake rules are only used to
 * explain a student's step that's wrong, never to solve anything.
 *
 * This is deliberately not a `Rule`: it has no `purpose` and yields
 * `MistakeStep`s, not `DraftStep`s, so `fromRule`, `rule()`'s callers and the
 * simplify phases don't accept it. That keeps mistake rules out of every
 * strategy by construction (`mistakes.typetest.ts` checks this).
 */
export type MistakeRule = {
  /** Stable identifier, e.g. 'raise-each-term-to-power'. */
  readonly id: string;
  /** The mistake the rule makes. */
  readonly mistake: MistakeKind;
  /**
   * Every way of making the mistake at `node`. Yields nothing if it can't be
   * made there.
   */
  readonly apply: (node: Node) => Iterable<MistakeStep>;
};

const termsOf = (node: Node): readonly Node[] => Semantic.util.getTerms(node);

// A term with a sign it doesn't have as a subtraction, so that it reads
// right wherever it goes in a sum.
const unsubtracted = (term: Node): Node =>
  term.type === NodeType.Neg && term.subtraction
    ? builders.neg(term.arg)
    : term;

// A sum of `terms`, with each negative term after the first written as a
// subtraction, the way a student would write it.
const sum = (terms: readonly Node[]): Node =>
  builders.add(
    terms.map((term, i) =>
      term.type === NodeType.Neg && i > 0 && !term.subtraction
        ? builders.neg(term.arg, true)
        : i === 0
          ? unsubtracted(term)
          : term,
    ),
  );

/**
 * `x + 3 = 5 -> x = 5 + 3`: moves one term of a side with two or more terms
 * to the end of the other side, keeping its sign.
 */
export const moveTermWithoutChangingSign: MistakeRule = {
  id: 'move-term-without-changing-sign',
  mistake: MistakeKind.MovedTermWithoutChangingSign,
  *apply(node) {
    if (!Semantic.util.isNumericRelation(node) || node.args.length !== 2) {
      return;
    }
    for (const from of [0, 1] as const) {
      const to = 1 - from;
      const terms = termsOf(node.args[from]);
      if (terms.length < 2) {
        continue;
      }
      for (let i = 0; i < terms.length; i++) {
        const sides: [Node, Node] = [node.args[0], node.args[1]];
        sides[from] = sum(terms.filter((_, j) => j !== i));
        sides[to] = sum([...termsOf(node.args[to]), unsubtracted(terms[i])]);
        yield {
          mistake: MistakeKind.MovedTermWithoutChangingSign,
          before: node,
          after: builders.numRel(sides, node.type),
        };
      }
    }
  },
};

// A term as a sign, a whole-number coefficient and its other factors, e.g.
// `-6xy` is `{ negative: true, coeff: 6, factors: [x, y] }`.
type SplitTerm = {
  readonly negative: boolean;
  readonly coeff: bigint;
  readonly factors: readonly Node[];
};

const ONE = BigInt(1);
const ZERO = BigInt(0);

const wholeNumber = (node: Node): bigint | undefined =>
  node.type === NodeType.Number && /^\d+$/.test(node.value)
    ? BigInt(node.value)
    : undefined;

const splitTerm = (term: Node): SplitTerm => {
  if (term.type === NodeType.Neg) {
    const inner = splitTerm(term.arg);
    return { ...inner, negative: !inner.negative };
  }
  const value = wholeNumber(term);
  if (value !== undefined) {
    return { negative: false, coeff: value, factors: [] };
  }
  if (term.type === NodeType.Mul) {
    const first = wholeNumber(term.args[0]);
    if (first !== undefined) {
      return { negative: false, coeff: first, factors: term.args.slice(1) };
    }
  }
  return { negative: false, coeff: ONE, factors: [term] };
};

const joinTerm = ({ negative, coeff, factors }: SplitTerm): Node => {
  const unsigned =
    factors.length === 0
      ? builders.number(coeff.toString())
      : coeff === ONE
        ? builders.mul(factors, true)
        : builders.mul([builders.number(coeff.toString()), ...factors], true);
  return negative ? builders.neg(unsigned) : unsigned;
};

// `term` divided by `divisor`, if its coefficient is a multiple of it.
const divideTerm = (term: Node, divisor: bigint): Node | undefined => {
  const split = splitTerm(term);
  return split.coeff % divisor === ZERO
    ? joinTerm({ ...split, coeff: split.coeff / divisor })
    : undefined;
};

/**
 * `\frac{2x + 4}{2} -> x + 4`: divides one term of a sum over a whole
 * number by it, and drops the fraction. On a relation, `2x + 4 = 6 ->
 * x + 4 = 3`: divides one term of a side by its coefficient, and the whole
 * other side.
 */
export const divideOnlyOneTerm: MistakeRule = {
  id: 'divide-only-one-term',
  mistake: MistakeKind.DividedOnlyOneTerm,
  *apply(node) {
    if (node.type === NodeType.Div) {
      const [num, den] = node.args;
      const divisor = wholeNumber(den);
      const terms = termsOf(num);
      if (divisor === undefined || divisor <= ONE || terms.length < 2) {
        return;
      }
      for (let i = 0; i < terms.length; i++) {
        const divided = divideTerm(unsubtracted(terms[i]), divisor);
        if (divided) {
          yield {
            mistake: MistakeKind.DividedOnlyOneTerm,
            before: node,
            after: sum(terms.map((t, j) => (j === i ? divided : t))),
          };
        }
      }
      return;
    }
    if (!Semantic.util.isNumericRelation(node) || node.args.length !== 2) {
      return;
    }
    for (const side of [0, 1] as const) {
      const terms = termsOf(node.args[side]);
      if (terms.length < 2) {
        continue;
      }
      for (let i = 0; i < terms.length; i++) {
        const { coeff, factors } = splitTerm(unsubtracted(terms[i]));
        if (coeff <= ONE || factors.length === 0) {
          continue;
        }
        const divided = divideTerm(unsubtracted(terms[i]), coeff);
        if (!divided) {
          continue;
        }
        const other = node.args[1 - side];
        const otherDivided =
          divideTerm(other, coeff) ??
          builders.div(other, builders.number(coeff.toString()));
        const sides: [Node, Node] = [otherDivided, otherDivided];
        sides[side] = sum(terms.map((t, j) => (j === i ? divided : t)));
        yield {
          mistake: MistakeKind.DividedOnlyOneTerm,
          before: node,
          after: builders.numRel(sides, node.type),
        };
      }
    }
  },
};

/** `a(b + c) -> ab + c`: multiplies only the first term of a sum. */
export const distributeToFirstTermOnly: MistakeRule = {
  id: 'distribute-to-first-term-only',
  mistake: MistakeKind.DistributedToFirstTermOnly,
  *apply(node) {
    if (node.type !== NodeType.Mul || node.args.length !== 2) {
      return;
    }
    const [a, b] = node.args;
    const inner = b.type === NodeType.Parens ? b.arg : b;
    if (inner.type !== NodeType.Add || a.type === NodeType.Add) {
      return;
    }
    const [first, ...others] = inner.args;
    yield {
      mistake: MistakeKind.DistributedToFirstTermOnly,
      before: node,
      after: sum([builders.mul([a, first], true), ...others]),
    };
  },
};

/** `-(x + 1) -> -x + 1`: negates only the first term of a sum. */
export const dropSignWhenDistributingNegative: MistakeRule = {
  id: 'drop-sign-when-distributing-negative',
  mistake: MistakeKind.DroppedSignWhenDistributingNegative,
  *apply(node) {
    if (node.type !== NodeType.Neg) {
      return;
    }
    const inner = node.arg.type === NodeType.Parens ? node.arg.arg : node.arg;
    if (inner.type !== NodeType.Add) {
      return;
    }
    const [first, ...others] = inner.args;
    const negated =
      first.type === NodeType.Neg && !first.subtraction
        ? first.arg
        : builders.neg(unsubtracted(first));
    yield {
      mistake: MistakeKind.DroppedSignWhenDistributingNegative,
      before: node,
      // In a sum, `a - (b + c)` becomes `a - b + c`.
      after: sum([
        negated.type === NodeType.Neg
          ? builders.neg(negated.arg, node.subtraction)
          : negated,
        ...others,
      ]),
    };
  },
};

/** `(a + b)^2 -> a^2 + b^2`: raises each term of a sum to the power. */
export const raiseEachTermToPower: MistakeRule = {
  id: 'raise-each-term-to-power',
  mistake: MistakeKind.RaisedEachTermToPower,
  *apply(node) {
    if (node.type !== NodeType.Power) {
      return;
    }
    const exp = wholeNumber(node.exp);
    const base = node.base.type === NodeType.Parens ? node.base.arg : node.base;
    if (exp === undefined || exp <= ONE || base.type !== NodeType.Add) {
      return;
    }
    yield {
      mistake: MistakeKind.RaisedEachTermToPower,
      before: node,
      // A negative term keeps its sign outside the power: `(x - 3)^2 ->
      // x^2 - 3^2`.
      after: sum(
        base.args.map((term) =>
          term.type === NodeType.Neg
            ? builders.neg(builders.pow(term.arg, node.exp), term.subtraction)
            : builders.pow(term, node.exp),
        ),
      ),
    };
  },
};

/** Every mistake rule, for diagnosing a student's step. */
export const mistakeRules: readonly MistakeRule[] = [
  moveTermWithoutChangingSign,
  divideOnlyOneTerm,
  distributeToFirstTermOnly,
  dropSignWhenDistributingNegative,
  raiseEachTermToPower,
];
