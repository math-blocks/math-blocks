import * as Semantic from '@math-blocks/semantic';

import { parse, print } from '../../test-util';
import { StepKind, type DraftStep } from '../../types';

import { choice, guard, tryS } from '../combinators';
import { fromRule, rootContext, run, toRule } from '../trace';
import {
  atArg,
  atTerm,
  bottomup,
  innermost,
  oncebu,
  oncetd,
} from '../traversals';
import type { Branch, Context, Rule, Strategy } from '../types';

type Node = Semantic.types.Node;

const num = (n: number): Node => Semantic.builders.number(String(n));

const step = (before: Node, after: Node): DraftStep => ({
  // The kind is arbitrary; these tests don't look at it.
  kind: StepKind.SimplifyExpression,
  message: 'simplify expression',
  before,
  after,
  substeps: [],
});

// A strategy from a rule that rewrites `node` to each of the nodes `rewrite`
// returns, in order. Returning [] means the rule doesn't apply.
const ruleStrategy = (
  id: string,
  rewrite: (node: Node, context: Context) => readonly Node[],
): Strategy => {
  const rule: Rule = {
    id,
    purpose: 'transform',
    *apply(node, context) {
      for (const after of rewrite(node, context)) {
        yield step(node, after);
      }
    },
  };
  return fromRule(rule);
};

const numberValue = (node: Node): number | undefined =>
  node.type === Semantic.NodeType.Number ? Number(node.value) : undefined;

// The total of a sum whose terms are all numbers, or undefined for any other
// node.
const sumOf = (node: Node): number | undefined => {
  if (node.type !== Semantic.NodeType.Add) {
    return undefined;
  }
  let total = 0;
  for (const arg of node.args) {
    const value = numberValue(arg);
    if (value === undefined) {
      return undefined;
    }
    total += value;
  }
  return total;
};

// Adds up a sum whose terms are all numbers.
const evalAdd = ruleStrategy('eval-add', (node) => {
  const total = sumOf(node);
  return total === undefined ? [] : [num(total)];
});

// Replaces any sum with the total of all the numbers inside it.
const collapse = ruleStrategy('collapse', (node) => {
  if (node.type !== Semantic.NodeType.Add) {
    return [];
  }
  let total = 0;
  Semantic.util.traverse(node, {
    exit: (n) => {
      total += numberValue(n) ?? 0;
    },
  });
  return [num(total)];
});

// Splits 10 into 5 + 5.
const split = ruleStrategy('split', (node) =>
  numberValue(node) === 10 ? [Semantic.builders.add([num(5), num(5)])] : [],
);

// Two alternatives for a sum of numbers, so tests can tell them apart: its
// total (preferred), or its total plus 100.
const fork = ruleStrategy('fork', (node) => {
  const total = sumOf(node);
  return total === undefined ? [] : [num(total), num(total + 100)];
});

const never = ruleStrategy('never', () => []);

// Records each node a strategy is applied to, with its path, then delegates.
type Visit = { readonly node: string; readonly path: readonly string[] };
const spy =
  (visits: Visit[], strategy: Strategy): Strategy =>
  (node, context) => {
    visits.push({ node: print(node), path: context.path.map(print) });
    return strategy(node, context);
  };

const resultOf = (strategy: Strategy, input: string): string | undefined => {
  const derivation = run(strategy, parse(input));
  return derivation && print(derivation.node);
};

// The whole expression after each step of the preferred derivation.
const stepsOf = (strategy: Strategy, input: string): string[] | undefined => {
  const nodes: string[] = [];
  const trace = (t: Iterable<Branch>): boolean => {
    for (const branch of t) {
      if (branch.type === 'done') {
        return true;
      }
      nodes.push(print(branch.node));
      if (trace(branch.next())) {
        return true;
      }
      nodes.pop();
    }
    return false;
  };
  return trace(strategy(parse(input), rootContext())) ? nodes : undefined;
};

describe('bottomup', () => {
  test('applies the strategy at every node, children first', () => {
    const visits: Visit[] = [];
    run(bottomup(spy(visits, tryS(never))), parse('(1+2)+3'));

    expect(visits.map((v) => v.node)).toEqual([
      '1',
      '2',
      '1+2',
      '3',
      '(1+2)+3',
    ]);
  });

  test("gives the strategy each node's ancestors as its path", () => {
    const visits: Visit[] = [];
    run(bottomup(spy(visits, tryS(never))), parse('(1+2)+3'));

    expect(visits).toEqual([
      { node: '1', path: ['(1+2)+3', '1+2'] },
      { node: '2', path: ['(1+2)+3', '1+2'] },
      { node: '1+2', path: ['(1+2)+3'] },
      { node: '3', path: ['(1+2)+3'] },
      { node: '(1+2)+3', path: [] },
    ]);
  });

  test('the path holds the ancestors as they were before the traversal', () => {
    const visits: Visit[] = [];
    run(bottomup(spy(visits, tryS(evalAdd))), parse('((1+2)+3)+4'));

    // By the time 3 is visited, 1+2 has become 3, but the path still shows
    // its parent as it was. This matches what `simplify()` passes to
    // transforms.
    expect(visits.find((v) => v.node === '3')).toEqual({
      node: '3',
      path: ['((1+2)+3)+4', '(1+2)+3'],
    });
  });

  test("applies the strategy to each node with its children's results", () => {
    expect(stepsOf(bottomup(tryS(evalAdd)), '(1+2)+(3+4)')).toEqual([
      '3+(3+4)',
      '3+7',
      '10',
    ]);
  });

  test('records the path to each rewritten subterm', () => {
    const [first] = [
      ...bottomup(tryS(evalAdd))(parse('(1+2)+(3+4)'), rootContext()),
    ];
    expect(first.type).toEqual('step');
    if (first.type === 'step') {
      expect(print(first.step.before)).toEqual('1+2');
      expect(first.path.map(print)).toEqual(['(1+2)+(3+4)']);
    }
  });

  test("doesn't visit new children that the strategy creates", () => {
    // 10 becomes 5+5, which isn't added back up during the same traversal.
    expect(resultOf(bottomup(tryS(choice(split, evalAdd))), '10+1')).toEqual(
      '(5+5)+1',
    );
  });

  test('visits a child held in a single property', () => {
    // The sum is the negation's `arg`, not one of an array of `args`.
    const visits: Visit[] = [];
    const strategy = bottomup(spy(visits, tryS(evalAdd)));

    expect(resultOf(strategy, '-(1+2)')).toEqual('-3');
    expect(visits.find((v) => v.node === '1+2')?.path).toEqual(['-(1+2)']);
  });

  test('fails if the strategy fails at any node', () => {
    // evalAdd would add up 1+2, but it fails at the leaves 1 and 2, which
    // aren't sums. bottomup visits them first, so it fails before reaching
    // the sum.
    const visits: Visit[] = [];
    const strategy = bottomup(spy(visits, evalAdd));

    expect(run(strategy, parse('1+2'))).toBeUndefined();
    expect(visits.map((v) => v.node)).toEqual(['1']);
    // With tryS, the leaves are left alone and the sum is added up.
    expect(resultOf(bottomup(tryS(evalAdd)), '1+2')).toEqual('3');
  });

  test('with guard(isNumeric), skips non-numeric nodes but visits inside them', () => {
    const visits: Visit[] = [];
    const strategy = bottomup(
      tryS(guard(Semantic.util.isNumeric, spy(visits, evalAdd))),
    );

    expect(resultOf(strategy, '1+2=3+4')).toEqual('3=7');
    // The rule is never tried at the equation itself.
    expect(visits.map((v) => v.node)).not.toContain('1+2=3+4');
    expect(visits.find((v) => v.node === '1+2')?.path).toEqual(['1+2=3+4']);
  });
});

describe('oncebu', () => {
  test('applies the strategy once, at the first node bottom-up', () => {
    // collapse applies to the root too, but 1+2 is found first.
    expect(stepsOf(oncebu(collapse), '(1+2)+3')).toEqual(['3+3']);
  });

  test("searches a node's children before the node, left to right", () => {
    const visits: Visit[] = [];
    run(oncebu(spy(visits, evalAdd)), parse('(1+2)+(3+4)'));

    // It stops at 1+2 and never looks at 3+4.
    expect(visits).toEqual([
      { node: '1', path: ['(1+2)+(3+4)', '1+2'] },
      { node: '2', path: ['(1+2)+(3+4)', '1+2'] },
      { node: '1+2', path: ['(1+2)+(3+4)'] },
    ]);
  });

  test('records the path to the rewritten subterm', () => {
    const [branch] = [...oncebu(evalAdd)(parse('5+(1+2)'), rootContext())];

    expect(branch.type).toEqual('step');
    if (branch.type === 'step') {
      expect(print(branch.step.before)).toEqual('1+2');
      expect(branch.path.map(print)).toEqual(['5+(1+2)']);
      expect(print(branch.node)).toEqual('5+3');
    }
  });

  test('offers each alternative at the position it applies', () => {
    // fork applies first at 1+2, where it offers 3 or 3 + 100 = 103. Both
    // alternatives are at that position; 3+4 isn't rewritten.
    const branches = [...oncebu(fork)(parse('(1+2)+(3+4)'), rootContext())];

    expect(branches.map((b) => print(b.node))).toEqual([
      '3+(3+4)',
      '103+(3+4)',
    ]);
  });

  test('fails if the strategy applies nowhere', () => {
    expect(run(oncebu(never), parse('(1+2)+3'))).toBeUndefined();
  });
});

describe('oncetd', () => {
  test('applies the strategy once, at the first node top-down', () => {
    expect(stepsOf(oncetd(collapse), '(1+2)+3')).toEqual(['6']);
  });

  test('searches a node before its children, left to right', () => {
    const visits: Visit[] = [];
    run(oncetd(spy(visits, evalAdd)), parse('(1+2)+(3+4)'));

    expect(visits).toEqual([
      { node: '(1+2)+(3+4)', path: [] },
      { node: '1+2', path: ['(1+2)+(3+4)'] },
    ]);
  });

  test('records the path to the rewritten subterm', () => {
    const [branch] = [...oncetd(evalAdd)(parse('5+(1+2)'), rootContext())];

    expect(branch.type).toEqual('step');
    if (branch.type === 'step') {
      expect(branch.path.map(print)).toEqual(['5+(1+2)']);
      expect(print(branch.node)).toEqual('5+3');
    }
  });

  test('searches inside a child held in a single property', () => {
    expect(stepsOf(oncetd(evalAdd), '-(1+2)')).toEqual(['-3']);
  });

  test('fails if the strategy applies nowhere', () => {
    expect(run(oncetd(never), parse('(1+2)+3'))).toBeUndefined();
  });
});

describe('innermost', () => {
  test('rewrites one leftmost-innermost node at a time until done', () => {
    expect(stepsOf(innermost(evalAdd, { max: 10 }), '(1+2)+(3+4)')).toEqual([
      '3+(3+4)',
      '3+7',
      '10',
    ]);
  });

  test('takes the steps in a different order from oncetd', () => {
    expect(stepsOf(innermost(collapse, { max: 10 }), '(1+2)+3')).toEqual([
      '3+3',
      '6',
    ]);
  });

  test('stops after max steps', () => {
    expect(stepsOf(innermost(evalAdd, { max: 1 }), '(1+2)+(3+4)')).toEqual([
      '3+(3+4)',
    ]);
  });

  test("finishes unchanged if the strategy doesn't apply", () => {
    expect(stepsOf(innermost(never, { max: 10 }), '1+2')).toEqual([]);
  });

  test('passes the path at each node to the strategy', () => {
    const visits: Visit[] = [];
    run(innermost(spy(visits, evalAdd), { max: 10 }), parse('(1+2)+3'));

    expect(visits.filter((v) => v.node === '1+2')).toEqual([
      { node: '1+2', path: ['(1+2)+3'] },
    ]);
    expect(visits.filter((v) => v.node === '3+3')).toEqual([
      { node: '3+3', path: [] },
    ]);
  });
});

describe('atArg and atTerm', () => {
  // Rewrites `x` to `a + b`, and nothing else.
  const xToSum: Strategy = (node) =>
    node.type === Semantic.NodeType.Identifier && node.name === 'x'
      ? [
          {
            type: 'step',
            step: {
              kind: StepKind.SimplifyExpression,
              message: 'simplify expression',
              before: node,
              after: parse('a + b'),
              substeps: [],
            },
            path: [],
            node: parse('a + b'),
            next: () => [{ type: 'done', node: parse('a + b') }],
          },
        ]
      : [];

  const result = (strategy: Strategy, input: string): string | undefined => {
    const derivation = run(strategy, parse(input));
    return derivation && print(derivation.node);
  };

  test('atArg rewrites one argument and keeps the node around it', () => {
    expect(result(atArg(1, xToSum), '(y)(x)')).toEqual('y(a+b)');
    expect(result(atArg(0, xToSum), '(y)(x)')).toBeUndefined();
    expect(result(atArg(2, xToSum), '(y)(x)')).toBeUndefined();
  });

  test('atTerm splices a sum into the sum it rewrites a term of', () => {
    expect(result(atTerm(1, xToSum), '1 + x + 2')).toEqual('1+a+b+2');
  });

  test('atTerm keeps the sum as one term when asked to', () => {
    expect(result(atTerm(1, xToSum, { splice: false }), '1 + x + 2')).toEqual(
      '1+(a+b)+2',
    );
  });

  test('atTerm treats a node that is not a sum as its only term', () => {
    expect(result(atTerm(0, xToSum), 'x')).toEqual('a+b');
    expect(result(atTerm(1, xToSum), 'x')).toBeUndefined();
  });

  test('atTerm leaves an unchanged sum term where it is', () => {
    const sum = Semantic.builders.add([
      parse('1'),
      parse('y + z'),
    ]) as Semantic.types.Add;
    const derivation = run(atTerm(1, tryS(xToSum)), sum);
    expect(derivation?.node).toBe(sum);
  });
});

describe('toRule', () => {
  test('yields the step of each alternative of a strategy', () => {
    const rule = toRule('x-to-sum', 'transform', (node) =>
      node.type === Semantic.NodeType.Identifier
        ? fromRule({
            id: 'inner',
            purpose: 'transform',
            *apply(n) {
              yield {
                kind: StepKind.SimplifyExpression,
                message: 'simplify expression',
                before: n,
                after: parse('1'),
                substeps: [],
              };
            },
          })(node, rootContext())
        : [],
    );
    expect([...rule.apply(parse('x'), rootContext())]).toHaveLength(1);
    expect([...rule.apply(parse('2'), rootContext())]).toHaveLength(0);
  });
});
