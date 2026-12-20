/**
 * Random problems, and random student steps on them, for oracle.test.ts.
 */
import * as Semantic from '@math-blocks/semantic';

// The packages don't export their test helpers, so import them by path.
// oxlint-disable-next-line no-restricted-imports
import { mulberry32, type Rng } from '../packages/solver/src/oracle/prng';
// oxlint-disable-next-line no-restricted-imports
import { parse } from '../packages/solver/src/test-util';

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

/** The trig functions, by name, for `trigDerivative`. */
const TRIG = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc'] as const;
const INVERSE_TRIG = [
  'arcsin',
  'arccos',
  'arctan',
  'arccot',
  'arcsec',
  'arccsc',
] as const;

/**
 * A random trig or inverse trig function to differentiate, of one of the
 * kinds the trig plan lists as D1 to D12: a trig function of x, a sum of
 * two, a product with a power of x, a quotient, a function of a linear
 * expression or of another function, a power of a function, or an inverse
 * trig function.
 *
 * @param seed The random seed.  The same seed always gives the same
 *   expression.
 * @returns The expression, with a label that names the seed.  It's always in
 *   `x`.
 */
export const trigDerivative = (
  seed: number,
): { readonly label: string; readonly node: Node } => {
  const rng = mulberry32(seed);
  const x = builders.identifier('x');
  const label = `trigDerivative(${seed})`;
  const f = (arg: Node): Node => builders[pick(rng, TRIG)](arg);
  // `ax`, `ax + b` or `x^2`.
  const inner = (): Node => {
    switch (int(rng, 0, 2)) {
      case 0:
        return times(nonZero(rng, 2, 5), x);
      case 1:
        return sum([times(nonZero(rng, -4, 4), x), num(nonZero(rng, -5, 5))]);
      default:
        return builders.pow(x, builders.number('2'));
    }
  };
  const power = (base: Node, n: number): Node =>
    builders.pow(base, builders.number(String(n)));

  let node: Node;
  switch (int(rng, 0, 8)) {
    case 0:
      // D1, D2: \sin x
      node = f(x);
      break;
    case 1:
      // D3: 3\sin x - 2\cos x
      node = sum([
        times(nonZero(rng, -5, 5), f(x)),
        times(nonZero(rng, -5, 5), f(x)),
      ]);
      break;
    case 2:
      // D4: x^2 \sin x
      {
        const n = int(rng, 1, 3);
        node = builders.mul([n === 1 ? x : power(x, n), f(x)], true);
      }
      break;
    case 3: {
      // D5, D6: \frac{\sin x}{x} or \frac{\sin x}{\cos x}, with two
      // different functions.
      const [top, bottom] = [pick(rng, TRIG), pick(rng, TRIG)];
      node = builders.div(
        builders[top](x),
        rng() < 0.5 || top === bottom ? x : builders[bottom](x),
      );
      break;
    }
    case 4:
      // D7: \sin(3x)
      node = f(inner());
      break;
    case 5:
      // D8: \sin^2 x or \tan^3(2x)
      node = power(
        f(rng() < 0.5 ? x : times(nonZero(rng, 2, 4), x)),
        int(rng, 2, 4),
      );
      break;
    case 6:
      // D9: \sin(\cos x)
      node = f(f(x));
      break;
    default:
      // D10 to D12: \arcsin x or \arctan(2x)
      node = builders[pick(rng, INVERSE_TRIG)](
        rng() < 0.5 ? x : times(nonZero(rng, 2, 5), x),
      );
  }
  return { label, node };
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

/** Which fundamental identity a trig problem from `trigProblem` is about. */
export type TrigIdentity =
  | 'pythagorean'
  | 'quotient and reciprocal'
  | 'several'
  | 'even-odd'
  | 'cofunction';

export type TrigProblem = {
  /** How to re-create it, e.g. `trigProblem(12)`. */
  readonly label: string;
  readonly identity: TrigIdentity;
  /** The expression to simplify. */
  readonly node: Node;
};

const TRIG_FUNCTIONS = ['sin', 'cos', 'tan', 'cot', 'sec', 'csc'] as const;

/** `\sin u`, or `\sin^2 u` with `power`, written so that `u` parses alone. */
const fn = (name: string, u: string, power?: string): string =>
  `\\${name}${power ? `^${power}` : ''}(${u})`;

/** `k` and `text` multiplied, written the way a student would: `2\sin x`. */
const coeff = (k: number, text: string): string =>
  k === 1 ? text : `${k}${text}`;

/**
 * The random problem for `seed` that simplifies with the fundamental trig
 * identities, such as `1 - \cos^2 x` or `\tan x \cos x`.
 *
 * @param seed Seeds the random number generator, so the same seed always
 *   gives the same problem.
 * @returns The problem, with a label that names the seed and which identity
 *   it's about.
 */
export const trigProblem = (seed: number): TrigProblem => {
  const rng = mulberry32(seed);
  const label = `trigProblem(${seed})`;
  const u = pick(rng, ['x', '2x', '3x', '\\theta']);
  const k = pick(rng, [1, 1, 2, 3, 5]);
  const identity = pick<TrigIdentity>(rng, [
    'pythagorean',
    'quotient and reciprocal',
    'several',
    'even-odd',
    'cofunction',
  ]);
  /** Shuffles two terms or factors, so both orders come up. */
  const either = (a: string, b: string): [string, string] =>
    rng() < 0.5 ? [a, b] : [b, a];
  let text: string;
  switch (identity) {
    case 'pythagorean': {
      const [first, second] = pick(rng, [
        // a^2 + b^2 = c^2, in either order
        either(coeff(k, fn('sin', u, '2')), coeff(k, fn('cos', u, '2'))),
        either(String(k), coeff(k, fn('tan', u, '2'))),
        either(String(k), coeff(k, fn('cot', u, '2'))),
      ]);
      const sums: string[] = [
        `${first} + ${second}`,
        // c^2 - a^2 = b^2
        `${k} - ${coeff(k, fn(pick(rng, ['sin', 'cos']), u, '2'))}`,
        `${coeff(k, fn('sec', u, '2'))} - ${pick(rng, [String(k), coeff(k, fn('tan', u, '2'))])}`,
        `${coeff(k, fn('csc', u, '2'))} - ${pick(rng, [String(k), coeff(k, fn('cot', u, '2'))])}`,
        // a^2 - c^2 = -b^2
        `${coeff(k, fn(pick(rng, ['sin', 'cos']), u, '2'))} - ${k}`,
      ];
      text = pick(rng, sums);
      // Sometimes with another term, which must be left alone.
      if (rng() < 0.3) {
        text = `${text} + ${pick(rng, ['y', '4', fn('sin', u)])}`;
      }
      break;
    }
    case 'quotient and reciprocal': {
      const [f, g] = pick(rng, [
        ['tan', 'cos'],
        ['cot', 'sin'],
        ['sec', 'cos'],
        ['csc', 'sin'],
        ['cot', 'tan'],
      ]);
      const [a, b] = either(fn(f, u), fn(g, u, rng() < 0.3 ? '2' : undefined));
      text = coeff(k, `${a} ${b}`);
      break;
    }
    case 'several':
      text = pick(rng, [
        `\\frac{${k} - ${coeff(k, fn('sin', u, '2'))}}{${fn('cos', u)}}`,
        `\\frac{1 - ${fn('cos', u, '2')}}{${fn('sin', u)}}`,
        `${fn('sin', u)} ${fn('csc', u)} - ${fn('cos', u, '2')}`,
        `${fn('sec', u)} ${fn('cos', u)} - ${fn('sin', u, '2')}`,
        `${fn('tan', u)} ${fn('cos', u)} + ${fn('sin', u)}`,
        `\\frac{${fn('sec', u, '2')} - 1}{${fn('tan', u)}}`,
      ]);
      break;
    case 'even-odd': {
      const f = pick(rng, TRIG_FUNCTIONS);
      text = pick(rng, [
        coeff(k, fn(f, `-${u}`)),
        `${fn(f, `-${u}`)} + ${fn(f, u)}`,
        `${fn(f, `-${u}`)} - ${fn(f, u)}`,
      ]);
      break;
    }
    case 'cofunction': {
      const f = pick(rng, TRIG_FUNCTIONS);
      text = coeff(k, fn(f, `\\frac{\\pi}{2} - ${u}`));
      break;
    }
  }
  return { label, identity, node: parse(text) };
};

/** What an angle problem from `angleProblem` asks for. */
export type AngleProblemType =
  | 'degrees to radians'
  | 'radians to degrees'
  | 'coterminal angle'
  | 'reference angle'
  | 'arc length'
  | 'sum of multiples of pi';

export type AngleProblem = {
  /** How to re-create it, e.g. `angleProblem(12)`. */
  readonly label: string;
  readonly type: AngleProblemType;
  /** The angle, or for a sum of multiples of π, the sum to simplify. */
  readonly node: Node;
  /** For an arc length, the circle's radius. */
  readonly radius?: Node;
};

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/** `\frac{n\pi}{d}` in lowest terms, written the way a student would. */
const piText = (n: number, d: number): string => {
  const g = gcd(Math.abs(n), d);
  const [num, den] = [n / g, d / g];
  const sign = num < 0 ? '-' : '';
  const k = Math.abs(num);
  const top = k === 1 ? '\\pi' : `${k}\\pi`;
  return den === 1 ? `${sign}${top}` : `${sign}\\frac{${top}}{${den}}`;
};

/** `n°`, e.g. `-60^\circ`. */
const degreeText = (n: number): string =>
  n < 0 ? `-${-n}^\\circ` : `${n}^\\circ`;

const DENOMINATORS = [1, 2, 3, 4, 6, 12] as const;

/** A random angle: degrees from -1080 to 1080, or a multiple of π. */
const randomAngle = (rng: Rng, unit: 'degree' | 'radian'): string => {
  if (unit === 'degree') {
    return degreeText(nonZero(rng, -72, 72) * pick(rng, [5, 15, 15, 30]));
  }
  const d = pick(rng, DENOMINATORS);
  return piText(nonZero(rng, -6 * d, 6 * d), d);
};

/**
 * The random problem for `seed` about angles in degrees and radians, such as
 * converting `150°` to radians or finding the reference angle of
 * `\frac{7\pi}{6}`.
 *
 * @param seed Seeds the random number generator, so the same seed always
 *   gives the same problem.
 * @returns The problem, with a label that names the seed.
 */
export const angleProblem = (seed: number): AngleProblem => {
  const rng = mulberry32(seed);
  const label = `angleProblem(${seed})`;
  const type = pick<AngleProblemType>(rng, [
    'degrees to radians',
    'radians to degrees',
    'coterminal angle',
    'reference angle',
    'arc length',
    'sum of multiples of pi',
  ]);
  const unit = pick(rng, ['degree', 'radian'] as const);
  switch (type) {
    case 'degrees to radians':
      return { label, type, node: parse(randomAngle(rng, 'degree')) };
    case 'radians to degrees':
      return { label, type, node: parse(randomAngle(rng, 'radian')) };
    case 'coterminal angle':
    case 'reference angle':
      return { label, type, node: parse(randomAngle(rng, unit)) };
    case 'arc length': {
      // A central angle from more than 0 up to a full turn.
      const d = pick(rng, DENOMINATORS);
      const angle =
        unit === 'degree'
          ? degreeText(int(rng, 1, 24) * 15)
          : piText(int(rng, 1, 2 * d), d);
      return {
        label,
        type,
        node: parse(angle),
        radius: num(int(rng, 1, 12)),
      };
    }
    case 'sum of multiples of pi': {
      const [d1, d2] = [pick(rng, DENOMINATORS), pick(rng, DENOMINATORS)];
      const a = piText(nonZero(rng, -3 * d1, 3 * d1), d1);
      const n = nonZero(rng, -3 * d2, 3 * d2);
      const b = piText(Math.abs(n), d2);
      return { label, type, node: parse(`${a} ${n < 0 ? '-' : '+'} ${b}`) };
    }
  }
};
