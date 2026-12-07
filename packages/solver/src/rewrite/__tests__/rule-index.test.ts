import * as Semantic from '@math-blocks/semantic';

import { parse } from '../../test-util';
import { phasedRules } from '../../simplify/phases';
import type { SimplifyPhase } from '../../simplify/phases';
import type { SimplifyRule } from '../../simplify/rules';
import { rootContext } from '../trace';
import { indexByNodeType } from '../rule-index';

const { NodeType } = Semantic;

describe('indexByNodeType', () => {
  type Item = { readonly name: string; readonly types?: readonly string[] };
  const items: readonly Item[] = [
    { name: 'pow', types: [NodeType.Power] },
    { name: 'any' },
    { name: 'add-or-mul', types: [NodeType.Add, NodeType.Mul] },
    { name: 'add', types: [NodeType.Add] },
  ];
  const lookup = indexByNodeType(items, (item) => item.types);
  const names = (type: string): readonly string[] =>
    lookup(type).map((item) => item.name);

  test('gives the items for a type, in order, with items for any type', () => {
    expect(names(NodeType.Add)).toEqual(['any', 'add-or-mul', 'add']);
    expect(names(NodeType.Power)).toEqual(['pow', 'any']);
    expect(names(NodeType.Mul)).toEqual(['any', 'add-or-mul']);
  });

  test('gives only the items for any type for a type no item names', () => {
    expect(names(NodeType.Div)).toEqual(['any']);
  });
});

describe('phasedRules', () => {
  test('never tries a rule for powers on a sum', () => {
    const tried: string[] = [];
    const spy = (
      id: string,
      matches: readonly Semantic.types.Node['type'][],
    ): SimplifyRule =>
      ({
        id,
        purpose: 'simplify',
        group: 'evaluate',
        matches,
        apply(node: Semantic.types.Node) {
          tried.push(`${id} at ${node.type}`);
          return [];
        },
      }) as unknown as SimplifyRule;
    const phase: SimplifyPhase = {
      name: 'test',
      group: 'evaluate',
      deferred: false,
      rules: [
        spy('power-rule', [NodeType.Power]),
        spy('add-rule', [NodeType.Add]),
      ],
    };
    const strategy = phasedRules([phase]);
    [...strategy(parse('x + 1'), rootContext())];
    [...strategy(parse('x^2'), rootContext())];
    expect(tried).toEqual(['add-rule at Add', 'power-rule at Power']);
  });
});
