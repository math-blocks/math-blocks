import { clone } from '@math-blocks/core';
import * as Semantic from '@math-blocks/semantic';

import { StepKind, type DraftStep } from '../../types';

export function mulToPow(node: Semantic.types.Node): DraftStep | void {
  if (!Semantic.util.isNumeric(node)) {
    return;
  }
  const factors = Semantic.util.getFactors(node);

  if (factors.length < 2) {
    return undefined;
  }

  // map from factor to factor count
  const map = new Map<Semantic.types.Node, number>();

  for (const factor of factors) {
    let key: Semantic.types.Node | undefined;
    for (const k of map.keys()) {
      // TODO: add an option to ignore mul.implicit
      if (Semantic.util.deepEquals(k, factor)) {
        key = k;
      }
    }
    if (!key) {
      map.set(factor, 1);
    } else {
      const val = map.get(key) as number;
      map.set(key, val + 1);
    }
  }

  if ([...map.values()].every((exp) => exp === 1)) {
    return undefined;
  }

  const newFactors: Semantic.types.Node[] = [];
  for (const [key, val] of map.entries()) {
    if (val === 1) {
      newFactors.push(key);
    } else {
      // Clone the key to prevent issues when modifying the AST
      const base = clone(key);
      newFactors.push(
        Semantic.builders.pow(base, Semantic.builders.number(String(val))),
      );
    }
  }

  // TODO: mimic the implicitness of the incoming node.
  return {
    kind: StepKind.RepeatedMultiplicationIsPower,
    message: 'repeated multiplication can be written as a power',
    before: node,
    after: Semantic.builders.mul(newFactors, true),
    substeps: [],
  };
}
