import { util, types, builders, NodeType } from '@math-blocks/semantic';

import { mul, rest } from '../../rewrite/pattern';
import { rule } from '../../rewrite/rule';
import { StepKind } from '../../types';

const isPower = (node: types.Node): node is types.Pow =>
  node.type === NodeType.Power;

const getBase = (node: types.Node): types.Node =>
  isPower(node) ? node.base : node;

const baseKey = (node: types.Node): string => util.normalize(getBase(node));

/**
 * `x^2 \cdot y \cdot x^3 -> x^{2+3} \cdot y`, and `x \cdot x^2 -> x^{1+2}`
 *
 * When two factors have the same base, it combines every group of factors
 * with the same base in one step, keeping the position of each
 * group's first factor.
 */
export const multiplyPowers = rule({
  id: 'multiply-powers',
  purpose: 'simplify',
  kind: StepKind.MultiplyPowers,
  message: 'multiply powers',
  match: mul(rest('factors')),
  condition: ({ factors }) =>
    new Set(factors.map(baseKey)).size < factors.length,
  replace: (_bindings, { node }) => {
    // A mapping from base to array of factors with that base
    const map: Map<string, types.Node[]> = new Map();
    for (const factor of util.getFactors(node)) {
      const key = baseKey(factor);
      const arr = map.get(key) ?? [];
      arr.push(factor);
      map.set(key, arr);
    }

    // TODO: add substeps to simplify addition of exponents
    const newFactors: types.Node[] = [];
    for (const factors of map.values()) {
      if (factors.length === 1) {
        newFactors.push(factors[0]);
      } else {
        const exps = factors.map((factor) =>
          isPower(factor) ? factor.exp : builders.number('1'),
        );
        newFactors.push(builders.pow(getBase(factors[0]), builders.add(exps)));
      }
    }

    const implicit = node.type === NodeType.Mul ? node.implicit : false;
    return builders.mul(newFactors, implicit);
  },
});
