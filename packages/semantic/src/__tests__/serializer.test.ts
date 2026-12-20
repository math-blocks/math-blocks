import { getId } from '@math-blocks/core';
import * as Semantic from '../index';

import { serializer } from '../serializer';

const { NodeType } = Semantic;

expect.addSnapshotSerializer(serializer);

describe('serializer', () => {
  test('number', () => {
    const ast = Semantic.builders.number('12');
    expect(ast).toMatchInlineSnapshot(`12`);
  });

  test('identifier', () => {
    const ast = Semantic.builders.identifier('a');
    expect(ast).toMatchInlineSnapshot(`a`);
  });

  test('identifier with subscript', () => {
    const ast: Semantic.types.Node = {
      id: getId(),
      type: NodeType.Identifier,
      name: 'a',
      subscript: {
        id: getId(),
        type: NodeType.Identifier,
        name: 'n',
      },
    };
    expect(ast).toMatchInlineSnapshot(`(ident a n)`);
  });

  test('quantity', () => {
    const ast = Semantic.builders.quantity(
      Semantic.builders.number('30'),
      'degree',
    );
    expect(ast).toMatchInlineSnapshot(`(Quantity 30 :unit degree)`);
  });

  test('quantity with a compound arg', () => {
    const ast = Semantic.builders.quantity(
      Semantic.builders.add([
        Semantic.builders.identifier('x'),
        Semantic.builders.number('30'),
      ]),
      'degree',
    );
    expect(ast).toMatchInlineSnapshot(`
      (Quantity
        (Add x 30)
        :unit degree)
    `);
  });

  test('neg', () => {
    const ast = Semantic.builders.number('-12');
    expect(ast).toMatchInlineSnapshot(`(neg 12)`);
  });

  test('neg (subtraction)', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.identifier('x'),
      Semantic.builders.neg(Semantic.builders.number('5'), true),
    ]);
    expect(ast).toMatchInlineSnapshot(`
            (Add
              x
              (neg.sub 5))
        `);
  });

  test('not', () => {
    const ast: Semantic.types.Node = {
      id: getId(),
      type: NodeType.LogicalNot,
      arg: Semantic.builders.identifier('A'),
    };
    expect(ast).toMatchInlineSnapshot(`(LogicalNot A)`);
  });

  test('mul (explicit)', () => {
    const ast = Semantic.builders.mul([
      Semantic.builders.number('2'),
      Semantic.builders.identifier('x'),
    ]);
    expect(ast).toMatchInlineSnapshot(`(mul.exp 2 x)`);
  });

  test('mul (implicit)', () => {
    const ast = Semantic.builders.mul(
      [Semantic.builders.number('2'), Semantic.builders.identifier('x')],
      true,
    );
    expect(ast).toMatchInlineSnapshot(`(mul.imp 2 x)`);
  });

  test('add', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.identifier('x'),
      Semantic.builders.number('5'),
    ]);
    expect(ast).toMatchInlineSnapshot(`(Add x 5)`);
  });

  test('root', () => {
    const ast = Semantic.builders.sqrt(Semantic.builders.identifier('x'));
    expect(ast).toMatchInlineSnapshot(`(Root :radicand x :index 2)`);
  });

  test('pow', () => {
    const ast = Semantic.builders.pow(
      Semantic.builders.identifier('x'),
      Semantic.builders.number('2'),
    );
    expect(ast).toMatchInlineSnapshot(`(Power :base x :exp 2)`);
  });

  test('pow (with grandchildren)', () => {
    const ast = Semantic.builders.pow(
      Semantic.builders.add([
        Semantic.builders.identifier('x'),
        Semantic.builders.number('1'),
      ]),
      Semantic.builders.number('2'),
    );
    expect(ast).toMatchInlineSnapshot(`
            (Power
              :base (Add x 1)
              :exp 2)
        `);
  });

  describe('max and min', () => {
    const { builders: b } = Semantic;
    const x = b.identifier('x');
    const S = b.identifier('S');

    test.each([
      ['a list', b.max([x, b.identifier('y'), b.number('1')]), '(Max x y 1)'],
      ['a single arg', b.min([S]), '(Min S)'],
      [
        'an arg and a variable',
        b.max([x], b.identifier('n')),
        '(Max x :condition n)',
      ],
      [
        'a list with grandchildren',
        b.min([b.add([x, b.number('1')]), x]),
        '(Min\n  (Add x 1)\n  x)',
      ],
      [
        'an arg and a condition',
        // max_{0 ≤ x ≤ 1} x^2
        b.max(
          [b.pow(x, b.number('2'))],
          b.lte([b.number('0'), x, b.number('1')]),
        ),
        '(Max\n  (Power :base x :exp 2)\n  :condition (LessThanOrEquals 0 x 1))',
      ],
    ])('%s', (_, ast, expected) => {
      expect(
        serializer.print(
          ast,
          () => '',
          (str) => `  ${str}`,
        ),
      ).toEqual(expected);
    });
  });

  test('infinity', () => {
    const ast: Semantic.types.Node = {
      type: NodeType.Infinity,
      id: getId(),
    };
    expect(ast).toMatchInlineSnapshot(`\u221e`);
  });

  test('func', () => {
    const ast: Semantic.types.Node = {
      type: NodeType.Function,
      id: getId(),
      func: Semantic.builders.identifier('f'),
      args: [Semantic.builders.identifier('x')],
    };
    expect(ast).toMatchInlineSnapshot(`(func f x)`);
  });

  const printNode = (val: unknown): string =>
    serializer.print(
      val,
      () => '',
      (str) => str,
    );

  test.each([
    'UnaryPlusMinus',
    'UnaryMinusPlus',
    'Exp',
    'Ln',
    'Log',
    'Sin',
    'Cos',
    'Tan',
    'Cot',
    'Sec',
    'Csc',
    'ArcSin',
    'ArcCos',
    'ArcTan',
    'ArcCot',
    'ArcSec',
    'ArcCsc',
    'Sinh',
    'Cosh',
    'Tanh',
    'Coth',
    'Sech',
    'Csch',
    'ArcSinh',
    'ArcCosh',
    'ArcTanh',
    'ArcCoth',
    'ArcSech',
    'ArcCsch',
  ])('%s', (type) => {
    const ast = { id: getId(), type, arg: Semantic.builders.identifier('x') };
    expect(printNode(ast)).toEqual(`(${type} x)`);
  });

  test('derivative', () => {
    const b = Semantic.builders;
    const x = b.identifier('x');
    expect(b.diff(b.identifier('y'), x, b.number('1'))).toMatchInlineSnapshot(
      `(Derivative :arg y :bvar x :degree 1)`,
    );
    expect(b.diff(b.pow(x, b.number('2')), x, b.number('1')))
      .toMatchInlineSnapshot(`
      (Derivative
        :arg (Power :base x :exp 2)
        :bvar x
        :degree 1)
    `);
  });

  test('partial derivative', () => {
    const b = Semantic.builders;
    const one = b.number('1');
    expect(
      b.partialdiff(
        b.identifier('z'),
        [b.identifier('x'), b.identifier('y')],
        [one, one],
      ),
    ).toMatchInlineSnapshot(
      `(PartialDerivative :arg z :bvars (x y) :degrees (1 1))`,
    );
  });

  test('null', () => {
    expect(printNode(null)).toEqual('null');
  });

  test.each([
    'PlusMinus',
    'MinusPlus',
    'Product',
    'Sum',
    'Limit',
    'Integral',
    'DefiniteIntegral',
    'NotElementOf',
    'EmptySet',
    'Vector',
  ])('unhandled node: %s', (type) => {
    expect(() => printNode({ id: getId(), type })).toThrow(
      `we don't handle serializing '${type}' nodes yet`,
    );
  });

  test('unknown node type', () => {
    expect(() => printNode({ id: getId(), type: 'Bogus' })).toThrow();
  });

  test('unhandled node', () => {
    expect(() => {
      const ast: Semantic.types.Node = {
        id: 0,
        type: NodeType.ElementOf,
        element: Semantic.builders.number('x'),
        set: Semantic.builders.identifier('S'),
      };
      serializer.print(
        ast,
        () => '',
        () => '',
      );
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: we don't handle serializing 'ElementOf' nodes yet]`,
    );
  });

  it.each([
    { name: 'naturals', node: Semantic.builders.naturals(), symbol: 'ℕ' },
    { name: 'integers', node: Semantic.builders.integers(), symbol: 'ℤ' },
    { name: 'rationals', node: Semantic.builders.rationals(), symbol: 'ℚ' },
    { name: 'reals', node: Semantic.builders.reals(), symbol: 'ℝ' },
    { name: 'complexes', node: Semantic.builders.complexes(), symbol: 'ℂ' },
  ])('$name serializes to $symbol', ({ node, symbol }) => {
    expect(printNode(node)).toBe(symbol);
  });

  describe('test', () => {
    test('matches semantic nodes', () => {
      expect(serializer.test(Semantic.builders.number('1'))).toBe(true);
      expect(
        serializer.test(
          Semantic.builders.add([
            Semantic.builders.identifier('x'),
            Semantic.builders.number('1'),
          ]),
        ),
      ).toBe(true);
      // `test` checks a node's `type` against the node definitions in
      // node-defs.ts rather than the `NodeType` enum, because the enum is
      // missing some node types. 'Sequence' (e.g. a quadratic's solutions
      // `x = 2, x = 3`) is one of them, so a check based on `NodeType` would
      // wrongly reject it.
      expect(
        serializer.test(
          Semantic.builders.sequence([
            Semantic.builders.number('1'),
            Semantic.builders.number('2'),
          ]),
        ),
      ).toBe(true);
    });

    test('ignores values that are not semantic nodes', () => {
      expect(serializer.test(null)).toBe(false);
      expect(serializer.test(undefined)).toBe(false);
      expect(serializer.test('Add')).toBe(false);
      expect(serializer.test(5)).toBe(false);
      expect(serializer.test({})).toBe(false);
      expect(serializer.test({ type: 5 })).toBe(false);
      // e.g. an editor node
      expect(serializer.test({ type: 'row', children: [] })).toBe(false);
    });
  });
});
