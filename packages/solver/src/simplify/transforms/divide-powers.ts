import { util, types, builders, NodeType } from '@math-blocks/semantic';

import { div, bind } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { dedupe, defined, nonZero } from '../../restrictions';
import { StepKind } from '../../types';

const isPower = (node: types.Node): node is types.Pow =>
  node.type === NodeType.Power;

const getBase = (node: types.Node): types.Node =>
  isPower(node) ? node.base : node;

const getExp = (node: types.Node): types.Node =>
  isPower(node) ? node.exp : builders.number('1');

// Whether `node` is a number less than zero, such as `2 - 5`.
const isNegativeNumber = (node: types.Node): boolean => {
  if (!util.isNumber(node)) {
    return false;
  }
  try {
    return util.evalNode(node).compare(0) < 0;
  } catch {
    return false;
  }
};

// The factors of `node`, grouped by base.
const byBase = (node: types.Node): Map<string, types.Node[]> => {
  const map: Map<string, types.Node[]> = new Map();
  for (const factor of util.getFactors(node)) {
    const key = util.normalize(getBase(factor));
    const arr = map.get(key) ?? [];
    arr.push(factor);
    map.set(key, arr);
  }
  return map;
};

/**
 * `\frac{x^5 y}{x^3} -> x^{5-3} y`
 *
 * For each base in both the numerator and the denominator, it subtracts the
 * denominator's exponents from the numerator's. Factors of the denominator
 * with no matching base in the numerator are dropped, so it only applies
 * when `reduce-fraction` doesn't (see `phases.ts`).
 *
 * The step assumes that each power it divides by isn't zero, and that each
 * power it divides is defined, e.g. `x \neq 0` for `\frac{x^5}{x^3}`.  That's
 * left out when the new exponent is a negative number, since the new power
 * is undefined where the base is zero too.
 */
// TODO: combine this with multiplyPowers
// OR... we could just always run multiplePowers first when simplifying
export const dividePowers = rule({
  id: 'divide-powers',
  purpose: 'simplify',
  kind: StepKind.DividePowers,
  match: div(bind('numerator'), bind('denominator')),
  replace: ({ numerator, denominator }) => {
    const numMap = byBase(numerator);
    const denMap = byBase(denominator);

    let modified = false;
    const newFactors: types.Node[] = [];
    const restrictions: types.Neq[] = [];
    for (const [key, numFactors] of numMap) {
      const denFactors = denMap.get(key);
      if (denFactors) {
        const exp = builders.add([
          ...numFactors.map(getExp),
          ...denFactors.map((factor) => builders.neg(getExp(factor), true)),
        ]);
        newFactors.push(builders.pow(getBase(numFactors[0]), exp));
        if (!isNegativeNumber(exp)) {
          restrictions.push(...nonZero(denFactors), ...defined(numFactors));
        }
        modified = true;
      } else {
        newFactors.push(...numFactors);
      }
    }

    // TODO: have an option to says whether we want to get rid of all
    // denominators or not

    if (!modified) {
      return undefined;
    }

    const implicit =
      numerator.type === NodeType.Mul ? numerator.implicit : true;
    return {
      after: builders.mul(newFactors, implicit),
      substeps: [],
      restrictions: dedupe(restrictions),
    };
  },
});
