import type { types } from '@math-blocks/semantic';
import { builders, util } from '@math-blocks/semantic';

import { cloneNode } from '../node-utils';
import { StepKind } from '../types';
import type { DraftStep, NodeLink, Values } from '../types';

/**
 * Puts `value` in place of each `name` without a subscript, with new ids for
 * every copy after the first, and links each variable to its copy.
 */
const substitute = (
  node: types.Node,
  name: string,
  value: types.Node,
): [types.Node, NodeLink[]] => {
  const links: NodeLink[] = [];
  let used = false;
  const result = util.traverse(node, {
    exit: (current) => {
      if (
        current.type === 'Identifier' &&
        current.name === name &&
        !current.subscript
      ) {
        const replacement = used ? cloneNode(value, []) : value;
        used = true;
        links.push([current.id, replacement.id]);
        return replacement;
      }
    },
  });
  return [result, links];
};

const variableNames = (node: types.Node): Set<string> => {
  const names = new Set<string>();
  util.traverse(node, {
    enter: (n) => {
      if (n.type === 'Identifier' && !n.subscript) {
        names.add(n.name);
      }
    },
  });
  return names;
};

/**
 * Puts the `values` of `node`'s variables in place of them, e.g.
 * `8a - 1 + 0.5b` to `8(1/4) - 1 + 0.5(10)` for `a = 1/4` and `b = 10`.
 *
 * Only the values of the variables that are in `node` are put in, and a
 * variable with a subscript, such as `c_1`, doesn't get the value of `c`. With more
 * than one of them, the step has a 'substitute' substep for each, in the
 * order of `values`. Returns nothing if `node` has none of the variables.
 */
export const substituteValues = (
  node: types.Node,
  values: Values,
): DraftStep | void => {
  const names = variableNames(node);
  const used = Object.entries(values).filter(([name]) => names.has(name));
  if (used.length === 0) {
    return;
  }

  const substeps: DraftStep[] = [];
  const links: NodeLink[] = [];
  let current = node;
  for (const [name, value] of used) {
    const ident = builders.identifier(name);
    const [after, valueLinks] = substitute(current, name, value);
    substeps.push({
      kind: StepKind.Substitute,
      before: current,
      after,
      substeps: [],
      links: valueLinks,
      original: ident,
      substitution: value,
    });
    links.push(...valueLinks);
    current = after;
  }

  return {
    kind: StepKind.SubstituteValues,
    before: node,
    after: current,
    // With one value, the 'substitute' step would only repeat this one.
    substeps: substeps.length > 1 ? substeps : [],
    links,
    values: Object.fromEntries(used),
  };
};
