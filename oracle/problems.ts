/**
 * Random problems, and random student steps on them, for oracle.test.ts.
 */
import * as Semantic from '@math-blocks/semantic';
import type {
  AnswerForm,
  Precision,
  Problem as SolverProblem,
} from '@math-blocks/solver';

// The packages don't export their test helpers, so import them by path.
// oxlint-disable-next-line no-restricted-imports
import { mulberry32, type Rng } from '../packages/solver/src/oracle/prng';

const { builders } = Semantic;
type Node = Semantic.types.Node;

export type ProblemType =
  | 'linear equation'
  | 'linear inequality'
  | 'quadratic equation'
  | 'two-variable linear equation';

export type Problem = {
  /** How to re-create it, e.g. `problem(12)`. */
  readonly label: string;
  readonly type: ProblemType;
  readonly node: Node;
  readonly variable: string;
};

const int = (rng: Rng, min: number, max: number): number =>
  min + Math.floor(rng() * (max - min + 1));

const nonZero = (rng: Rng, min: number, max: number): number => {
  for (;;) {
    const n = int(rng, min, max);
    if (n !== 0) {
      return n;
    }
  }
};

const pick = <T>(rng: Rng, items: readonly T[]): T =>
  items[Math.floor(rng() * items.length)];

/** A number, written with a minus sign if it's negative. */
const num = (n: number): Node =>
  n < 0
    ? builders.neg(builders.number(String(-n)))
    : builders.number(String(n));

/** `a` times `x`, written the way a student would: `x`, `-x` or `3x`. */
const times = (a: number, x: Node): Node => {
  if (a === 1) {
    return x;
  }
  if (a === -1) {
    return builders.neg(x);
  }
  return builders.mul([num(a), x], true);
};

/**
 * A sum of terms, written with subtraction where a later term is negative,
 * e.g. `[2x, -3]` is `2x - 3`.  Zero terms are left out.
 */
const sum = (terms: readonly Node[]): Node => {
  const kept = terms.filter((t) => !(t.type === 'Number' && t.value === '0'));
  if (kept.length === 0) {
    return builders.number('0');
  }
  if (kept.length === 1) {
    return kept[0];
  }
  return builders.add(
    kept.map((term, i) => {
      if (i === 0) {
        return term;
      }
      if (Semantic.util.isNegative(term)) {
        return builders.neg(term.arg, true);
      }
      // `-7x` after the first term is written `- 7x`.
      if (term.type === 'Mul' && Semantic.util.isNegative(term.args[0])) {
        const [first, ...rest] = term.args;
        return builders.neg(builders.mul([first.arg, ...rest], true), true);
      }
      return term;
    }),
  );
};

const RELATION_TYPES = ['eq', 'lt', 'lte', 'gt', 'gte'] as const;
type RelationType = (typeof RELATION_TYPES)[number];

const relation = (type: RelationType, left: Node, right: Node): Node =>
  builders[type]([left, right]);

const linearSide = (rng: Rng, x: Node): Node => {
  switch (int(rng, 0, 4)) {
    case 0:
      // ax + b
      return sum([times(nonZero(rng, -9, 9), x), num(int(rng, -12, 12))]);
    case 1:
      // a(x + b)
      return builders.mul(
        [num(nonZero(rng, -6, 6)), sum([x, num(nonZero(rng, -9, 9))])],
        true,
      );
    case 2:
      // x/a + b
      return sum([
        builders.div(x, builders.number(String(int(rng, 2, 6)))),
        num(int(rng, -9, 9)),
      ]);
    case 3:
      // b - ax
      return sum([num(int(rng, -12, 12)), times(-nonZero(rng, 1, 9), x)]);
    default:
      // a constant
      return num(int(rng, -12, 12));
  }
};

/**
 * The random problem for `seed`.
 *
 * @param seed Seeds the random number generator, so the same seed always
 *   gives the same problem.
 * @returns The problem, with a label that names the seed, its type, the
 *   relation to solve and the variable to solve for.
 */
export const problem = (seed: number): Problem => {
  const rng = mulberry32(seed);
  const x = builders.identifier('x');
  const label = `problem(${seed})`;
  const type = pick<ProblemType>(rng, [
    'linear equation',
    'linear equation',
    'linear inequality',
    'quadratic equation',
    'two-variable linear equation',
  ]);
  switch (type) {
    case 'linear equation':
    case 'linear inequality': {
      const left = linearSide(rng, x);
      // A constant on the right, unless the left is a constant too: the
      // variable has to be somewhere.
      const isConstant =
        left.type === 'Number' || Semantic.util.isNegative(left);
      const right =
        !isConstant && rng() < 0.5
          ? num(int(rng, -12, 12))
          : sum([times(nonZero(rng, -5, 5), x), num(int(rng, -9, 9))]);
      const rel: RelationType =
        type === 'linear equation' ? 'eq' : pick(rng, RELATION_TYPES.slice(1));
      const node = isConstant
        ? relation(rel, right, left)
        : relation(rel, left, right);
      return { label, type, node, variable: 'x' };
    }
    case 'quadratic equation': {
      // (px - q)(x - s), expanded, = 0, or with the constant moved over.
      // Most have whole-number roots; some have a root q/p.
      const p = rng() < 0.7 ? 1 : nonZero(rng, -3, 3);
      const q = rng() < 0.2 ? int(rng, -6, 6) : p * int(rng, -6, 6);
      const s = int(rng, -6, 6);
      const a = p;
      const b = -(p * s + q);
      const c = q * s;
      const x2 = builders.pow(x, builders.number('2'));
      const node =
        rng() < 0.5
          ? builders.eq([sum([times(a, x2), times(b, x), num(c)]), num(0)])
          : builders.eq([sum([times(a, x2), times(b, x)]), num(-c)]);
      return { label, type, node, variable: 'x' };
    }
    case 'two-variable linear equation': {
      const y = builders.identifier('y');
      const node = builders.eq([
        sum([times(nonZero(rng, -6, 6), x), times(nonZero(rng, -6, 6), y)]),
        num(int(rng, -12, 12)),
      ]);
      return { label, type, node, variable: rng() < 0.5 ? 'x' : 'y' };
    }
  }
};

export type Mutation =
  // Valid steps.
  | 'add to both sides'
  | 'multiply both sides'
  | 'swap sides'
  // Invalid steps: common mistakes.
  | 'add to one side only'
  | 'multiply one side only'
  | 'multiply by a negative without flipping'
  | 'drop a term'
  | 'flip the sign of a term'
  | 'distribute to the first term only'
  | 'divide both sides by the variable';

export const VALID_MUTATIONS: readonly Mutation[] = [
  'add to both sides',
  'multiply both sides',
  'swap sides',
];

const FLIPPED: Readonly<Record<string, RelationType>> = {
  Equals: 'eq',
  LessThan: 'gt',
  LessThanOrEquals: 'gte',
  GreaterThan: 'lt',
  GreaterThanOrEquals: 'lte',
};

const SAME: Readonly<Record<string, RelationType>> = {
  Equals: 'eq',
  LessThan: 'lt',
  LessThanOrEquals: 'lte',
  GreaterThan: 'gt',
  GreaterThanOrEquals: 'gte',
};

const terms = (node: Node): readonly Node[] =>
  node.type === 'Add' ? node.args : [node];

/**
 * Applies `mutation` to `rel`, or returns `undefined` if it doesn't apply
 * (e.g. there's no term to drop).  A step on a two-sided relation only:
 * anything else gives `undefined`.
 *
 * @param seed Seeds the random choices, such as the term to add or the
 *   factor to multiply by.
 * @param rel The relation to change, such as `2x + 1 = 5`.
 * @param variable The variable that a new term or a division uses.
 * @param mutation The change to make.
 * @returns The changed relation, or `undefined` if `mutation` doesn't apply
 *   to `rel`.
 */
export const mutate = (
  seed: number,
  rel: Node,
  variable: string,
  mutation: Mutation,
): Node | undefined => {
  if (!(rel.type in SAME) || !('args' in rel) || rel.args.length !== 2) {
    return undefined;
  }
  const [left, right] = rel.args as readonly [Node, Node];
  const rng = mulberry32(seed);
  const same = SAME[rel.type];
  const flipped = FLIPPED[rel.type];
  const x = builders.identifier(variable);
  const term = (): Node =>
    rng() < 0.5 ? num(nonZero(rng, -9, 9)) : times(nonZero(rng, -5, 5), x);
  const times2 = (c: number, side: Node): Node =>
    builders.mul([num(c), side], false);
  switch (mutation) {
    case 'add to both sides': {
      const t = term();
      return relation(same, sum([left, t]), sum([right, t]));
    }
    case 'multiply both sides': {
      const c = pick(rng, [2, 3, -1, -2, 5]);
      return relation(
        c < 0 ? flipped : same,
        times2(c, left),
        times2(c, right),
      );
    }
    case 'swap sides':
      return relation(flipped, right, left);
    case 'add to one side only':
      return relation(same, sum([left, term()]), right);
    case 'multiply one side only':
      return relation(same, times2(pick(rng, [2, 3, -2]), left), right);
    case 'multiply by a negative without flipping': {
      if (same === 'eq') {
        return undefined;
      }
      const c = pick(rng, [-1, -2, -3]);
      return relation(same, times2(c, left), times2(c, right));
    }
    case 'drop a term': {
      const ts = terms(left);
      if (ts.length < 2) {
        return undefined;
      }
      const i = int(rng, 0, ts.length - 1);
      return relation(same, sum(ts.filter((_, j) => j !== i)), right);
    }
    case 'flip the sign of a term': {
      const ts = terms(left);
      const i = int(rng, 0, ts.length - 1);
      return relation(
        same,
        sum(
          ts.map((t, j) =>
            j !== i
              ? t
              : Semantic.util.isNegative(t) || Semantic.util.isSubtraction(t)
                ? t.arg
                : builders.neg(t),
          ),
        ),
        right,
      );
    }
    case 'distribute to the first term only': {
      if (
        left.type !== 'Mul' ||
        left.args.length !== 2 ||
        left.args[1].type !== 'Add'
      ) {
        return undefined;
      }
      const [k, inner] = left.args;
      const [first, ...rest] = inner.args;
      return relation(
        same,
        sum([builders.mul([k, first], true), ...rest]),
        right,
      );
    }
    case 'divide both sides by the variable':
      if (same !== 'eq') {
        return undefined;
      }
      return relation(same, builders.div(left, x), builders.div(right, x));
  }
};

export const ALL_MUTATIONS: readonly Mutation[] = [
  ...VALID_MUTATIONS,
  'add to one side only',
  'multiply one side only',
  'multiply by a negative without flipping',
  'drop a term',
  'flip the sign of a term',
  'distribute to the first term only',
  'divide both sides by the variable',
];

export type ApproximateProblem = {
  /** How to re-create it, e.g. `approximateProblem(12)`. */
  readonly label: string;
  /** What kind of answer it has, for the report. */
  readonly kind: string;
  /** The problem, with its `answerForm`. */
  readonly problem: Extract<
    SolverProblem,
    {
      readonly type:
        | 'SolveLinearRelation'
        | 'SolveQuadraticEquation'
        | 'SimplifyExpression';
    }
  >;
  /** The variable to solve for, for an equation. */
  readonly variable?: string;
};

const ANSWER_FORMS: readonly (AnswerForm | undefined)[] = [
  undefined,
  { form: 'exact' },
  { form: 'approximate' },
  { form: 'both' },
];

/** A random answer form, mostly approximate or both, at a random precision. */
const answerForm = (rng: Rng): AnswerForm | undefined => {
  const form = pick(rng, ANSWER_FORMS);
  if (form?.form !== 'approximate' && form?.form !== 'both') {
    return form;
  }
  if (rng() < 0.2) {
    return form;
  }
  const precision: Precision =
    rng() < 0.6
      ? { decimalPlaces: int(rng, 0, 5) }
      : { significantFigures: int(rng, 1, 6) };
  return { ...form, precision };
};

/**
 * A random problem whose exact answer may need rounding: a linear or
 * quadratic equation from `problem`, `ax^2 = b`, or a number with a root, `\pi`
 * or a trig function in it to simplify.  It asks for a random answer form.
 *
 * @param seed Seeds the random number generator.
 */
export const approximateProblem = (seed: number): ApproximateProblem => {
  const rng = mulberry32(seed);
  const label = `approximateProblem(${seed})`;
  const form = answerForm(rng);
  const x = builders.identifier('x');
  const kind = pick(rng, [
    'linear equation',
    'quadratic equation',
    'square root',
    'radical',
    'pi',
    'trig',
  ] as const);
  switch (kind) {
    case 'linear equation':
    case 'quadratic equation': {
      // Reuse `problem`'s equations, which have rational roots.
      let p = problem(seed);
      for (let i = 1; p.type !== kind; i++) {
        p = problem(seed * 7919 + i);
      }
      return {
        label,
        kind: `${kind}, ${form?.form ?? 'default'}`,
        problem: {
          type:
            kind === 'linear equation'
              ? 'SolveLinearRelation'
              : 'SolveQuadraticEquation',
          relation: p.node as Semantic.types.NumericRelation,
          variable: builders.identifier(p.variable),
          answerForm: form,
        },
        variable: p.variable,
      };
    }
    case 'square root': {
      // ax^2 = b, whose roots are usually irrational.
      const a = int(rng, 1, 4);
      const node = builders.eq([
        times(a, builders.pow(x, builders.number('2'))),
        num(a * int(rng, 1, 60) + int(rng, 0, a - 1)),
      ]);
      return {
        label,
        kind: `${kind}, ${form?.form ?? 'default'}`,
        problem: {
          type: 'SolveQuadraticEquation',
          relation: node,
          variable: x,
          answerForm: form,
        },
        variable: 'x',
      };
    }
    case 'radical': {
      // a\sqrt{n}, or \frac{a}{\sqrt{n}}.
      const root = builders.sqrt(num(int(rng, 2, 80)));
      const a = num(nonZero(rng, -9, 9));
      const expression =
        rng() < 0.5 ? builders.mul([a, root], true) : builders.div(a, root);
      return {
        label,
        kind: `${kind}, ${form?.form ?? 'default'}`,
        problem: { type: 'SimplifyExpression', expression, answerForm: form },
      };
    }
    case 'pi': {
      // \frac{a\pi}{b}, an angle in radians.
      const expression = builders.div(
        builders.mul([num(int(rng, 1, 11)), builders.pi()], true),
        num(int(rng, 2, 12)),
      );
      return {
        label,
        kind: `${kind}, ${form?.form ?? 'default'}`,
        problem: { type: 'SimplifyExpression', expression, answerForm: form },
      };
    }
    case 'trig': {
      // a\sin b, \frac{a}{\cos b} or \arctan b, with b in radians.
      const fn = pick(rng, ['sin', 'cos', 'tan', 'arctan'] as const);
      const b = num(int(rng, 1, 9));
      const value =
        fn === 'sin'
          ? builders.sin(b)
          : fn === 'cos'
            ? builders.cos(b)
            : fn === 'tan'
              ? builders.tan(b)
              : builders.arctan(b);
      const a = num(nonZero(rng, -9, 9));
      const expression =
        rng() < 0.5 ? builders.mul([a, value], true) : builders.div(a, value);
      return {
        label,
        kind: `${kind}, ${form?.form ?? 'default'}`,
        problem: { type: 'SimplifyExpression', expression, answerForm: form },
      };
    }
  }
};
