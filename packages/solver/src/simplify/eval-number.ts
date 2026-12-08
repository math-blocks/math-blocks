import { types, builders, util, NodeType } from '@math-blocks/semantic';

/** Whether `node` is a number written as a decimal, e.g. `2.5`. */
export const isDecimal = (node: types.Node): boolean =>
  node.type === NodeType.Number && node.value.includes('.');

const isInteger = (node: types.Node): boolean =>
  node.type === NodeType.Number && !isDecimal(node);

/**
 * Whether `node` has a fraction with a whole number for its denominator in
 * it, e.g. `\frac{1}{3}` or `\frac{5n}{2}` but not `1.5x` or
 * `\frac{2.2}{1.9}`.
 */
export const hasFraction = (node: types.Node): boolean => {
  let found = false;
  util.traverse(node, {
    enter: (child) => {
      if (child.type === NodeType.Div && isInteger(child.args[1])) {
        found = true;
      }
    },
  });
  return found;
};

/**
 * Whether `node` writes a number as a decimal and has no fraction with a
 * whole number for its denominator, e.g. `1.3 - 3.2` or `\frac{0.3}{0.4}`
 * but not `0.5 + \frac{1}{3}` or `2 + 3`.
 */
export const usesDecimals = (node: types.Node): boolean => {
  let decimal = false;
  util.traverse(node, {
    enter: (child) => {
      if (isDecimal(child)) {
        decimal = true;
      }
    },
  });
  return decimal && !hasFraction(node);
};

/**
 * Writes the positive fraction `n/d`, in lowest terms, as a decimal, or
 * returns `undefined` if the decimal would repeat, e.g. `19/10 -> "1.9"`
 * and `1/3 -> undefined`.
 */
export const toDecimal = (n: number, d: number): string | undefined => {
  // A fraction in lowest terms has a decimal that ends when its denominator
  // has no prime factors but 2 and 5.  It has as many places as the larger
  // of the powers of 2 and 5.
  let twos = 0;
  let fives = 0;
  let rest = d;
  while (rest % 2 === 0) {
    rest /= 2;
    twos++;
  }
  while (rest % 5 === 0) {
    rest /= 5;
    fives++;
  }
  if (rest !== 1) {
    return undefined;
  }
  const places = Math.max(twos, fives);
  // Scale the numerator so that it's over 10^places, using bigints so that
  // the digits stay exact.
  const scaled = (BigInt(n) * BigInt(10) ** BigInt(places)) / BigInt(d);
  if (places === 0) {
    return scaled.toString();
  }
  const digits = scaled.toString().padStart(places + 1, '0');
  return `${digits.slice(0, -places)}.${digits.slice(-places)}`;
};

/**
 * Evaluates an expression of numbers, such as `1.3 - 3.2` or `1/3 + 2`, as a
 * number, a fraction, or either one negated.
 *
 * The result is a decimal when the expression has decimals and no fractions
 * with whole-number denominators, and the decimal ends, e.g. `1.3 - 3.2 -> -1.9`.  Otherwise it's
 * a fraction in lowest terms, e.g. `1/3 + 0.5 -> 5/6`, or a whole number.
 *
 * @param node The expression.
 * @returns The value as a node.
 */
export const evalNumber = (node: types.Node): types.Node => {
  const value = util.evalNode(node);
  const n = Number(value.n);
  const d = Number(value.d);

  const decimal = d !== 1 && usesDecimals(node) ? toDecimal(n, d) : undefined;
  const abs =
    d === 1
      ? builders.number(String(n))
      : decimal !== undefined
        ? builders.number(decimal)
        : builders.div(builders.number(String(n)), builders.number(String(d)));

  return value.s < 0 && n !== 0 ? builders.neg(abs) : abs;
};
