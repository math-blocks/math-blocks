import * as Semantic from '@math-blocks/semantic';

import * as builders from '../../char/builders';
import * as types from '../../char/types';
import * as Util from '../../char/util';
import { toEqualEditorNode } from '../../test-util';

import { parse } from '../../parser/parser';
import { print } from '../printer';

const { NodeType } = Semantic;

expect.extend({ toEqualEditorNode });

declare module 'vitest' {
  /* oxlint-disable */
  interface Matchers<T = any> {
    toEqualEditorNode(actual: types.CharNode): void;
  }
  /* oxlint-enable */
}

describe('print', () => {
  test('123', () => {
    const ast = Semantic.builders.number('123');

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('123'));
  });

  test('2πr', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.number('2'),
        Semantic.builders.pi(),
        Semantic.builders.identifier('r'),
      ],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('2πr'));
  });

  test('-π and a - π have no parens around π', () => {
    const { add, neg, pi, identifier } = Semantic.builders;

    expect(print(neg(pi()))).toEqualEditorNode(Util.row('\u2212π'));
    expect(print(add([identifier('a'), neg(pi(), true)]))).toEqualEditorNode(
      Util.row('a\u2212π'),
    );
  });

  describe('degrees', () => {
    const { quantity, number, identifier, add, neg, div } = Semantic.builders;

    test('30°', () => {
      const node = print(quantity(number('30'), 'degree'));
      expect(node).toEqualEditorNode(Util.row('30\u00B0'));
    });

    test('-30°', () => {
      const node = print(neg(quantity(number('30'), 'degree')));
      expect(node).toEqualEditorNode(Util.row('\u221230\u00B0'));
    });

    test('a fraction of a degree', () => {
      const node = print(quantity(div(number('1'), number('2')), 'degree'));
      expect(node).toEqualEditorNode(
        builders.row([
          builders.frac([builders.char('1')], [builders.char('2')]),
          builders.char('\u00B0'),
        ]),
      );
    });

    test('(x+30)°', () => {
      const node = print(
        quantity(add([identifier('x'), number('30')]), 'degree'),
      );
      expect(node).toEqualEditorNode(
        builders.row([
          builders.delimited(
            [
              builders.char('x'),
              builders.char('+'),
              ...Util.row('30').children,
            ],
            builders.char('('),
            builders.char(')'),
          ),
          builders.char('\u00B0'),
        ]),
      );
    });

    test('2(3°) keeps the number apart from the degrees', () => {
      const ast = Semantic.builders.mul(
        [number('2'), quantity(number('3'), 'degree')],
        true,
      );
      const node = print(ast);
      expect(node).toEqualEditorNode(
        builders.row([
          builders.delimited(
            [builders.char('2')],
            builders.char('('),
            builders.char(')'),
          ),
          builders.delimited(
            [builders.char('3'), builders.char('\u00B0')],
            builders.char('('),
            builders.char(')'),
          ),
        ]),
      );
      expect(Semantic.util.deepEquals(parse(node), ast)).toBe(true);
    });

    test('2x° needs no parens', () => {
      const ast = Semantic.builders.mul(
        [number('2'), quantity(identifier('x'), 'degree')],
        true,
      );
      expect(print(ast)).toEqualEditorNode(Util.row('2x\u00B0'));
    });

    test('round trips through the parser', () => {
      const ast = quantity(number('45'), 'degree');
      expect(Semantic.util.deepEquals(parse(print(ast)), ast)).toBe(true);
    });
  });

  test('√x', () => {
    const ast = Semantic.builders.sqrt(Semantic.builders.identifier('x'));

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([builders.root(null, [builders.char('x')])]),
    );
  });

  test('cube root of x', () => {
    const ast = Semantic.builders.root(
      Semantic.builders.identifier('x'),
      Semantic.builders.number('3'),
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([builders.root([builders.char('3')], [builders.char('x')])]),
    );
  });

  test('|x - 1|', () => {
    const ast = Semantic.builders.abs(
      Semantic.builders.add([
        Semantic.builders.identifier('x'),
        Semantic.builders.neg(Semantic.builders.number('1'), true),
      ]),
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.delimited(
          Util.row('x-1').children,
          builders.char('|'),
          builders.char('|'),
        ),
      ]),
    );
  });

  test('x ≠ 5', () => {
    const ast = Semantic.builders.neq([
      Semantic.builders.identifier('x'),
      Semantic.builders.number('5'),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('x≠5'));
  });

  test('1', () => {
    const ast = Semantic.builders.number('1');

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('1'));
  });

  test('1+2+3', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.number('1'),
      Semantic.builders.number('2'),
      Semantic.builders.number('3'),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('1+2+3'));
  });

  test('12+34', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.number('12'),
      Semantic.builders.number('34'),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('12+34'));
  });

  test('a*b*c', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.identifier('a'),
        Semantic.builders.identifier('b'),
        Semantic.builders.identifier('c'),
      ],
      false,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('a\u00B7b\u00B7c'));
  });

  test('abc', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.identifier('a'),
        Semantic.builders.identifier('b'),
        Semantic.builders.identifier('c'),
      ],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('abc'));
  });

  test('5y', () => {
    const ast = Semantic.builders.mul(
      [Semantic.builders.number('5'), Semantic.builders.identifier('y')],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('5y'));
  });

  test('abc+123', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.mul(
        [
          Semantic.builders.identifier('a'),
          Semantic.builders.identifier('b'),
          Semantic.builders.identifier('c'),
        ],
        true,
      ),
      Semantic.builders.number('123'),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('abc+123'));
  });

  test('a(x+y)', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.identifier('a'),
        Semantic.builders.add([
          Semantic.builders.identifier('x'),
          Semantic.builders.identifier('y'),
        ]),
      ],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.char('a'),
        builders.delimited(
          [builders.char('x'), builders.char('+'), builders.char('y')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  test('-1(2x)', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.neg(Semantic.builders.number('1')),
        Semantic.builders.mul(
          [Semantic.builders.number('2'), Semantic.builders.identifier('x')],
          true,
        ),
      ],
      true,
    );

    const node = print(ast);

    expect(
      Semantic.util.deepEquals(
        node,
        builders.row([
          builders.delimited(
            [builders.char('\u2212'), builders.char('1')],
            builders.char('('),
            builders.char(')'),
          ),
          builders.delimited(
            [builders.char('2'), builders.char('x')],
            builders.char('('),
            builders.char(')'),
          ),
        ]),
      ),
    ).toBeTruthy();
  });

  test('(1)(2)(3)', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.number('1'),
        Semantic.builders.number('2'),
        Semantic.builders.number('3'),
      ],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.delimited(
          [builders.char('1')],
          builders.char('('),
          builders.char(')'),
        ),
        builders.delimited(
          [builders.char('2')],
          builders.char('('),
          builders.char(')'),
        ),
        builders.delimited(
          [builders.char('3')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  test('(-a)(-b)', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.neg(Semantic.builders.identifier('a')),
        Semantic.builders.neg(Semantic.builders.identifier('b')),
      ],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.delimited(
          [builders.char('\u2212'), builders.char('a')],
          builders.char('('),
          builders.char(')'),
        ),
        builders.delimited(
          [builders.char('\u2212'), builders.char('b')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  test('(a/b)(c/d)', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.div(
          Semantic.builders.identifier('a'),
          Semantic.builders.identifier('b'),
        ),
        Semantic.builders.div(
          Semantic.builders.identifier('c'),
          Semantic.builders.identifier('d'),
        ),
      ],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.delimited(
          [Util.frac('a', 'b')],
          builders.char('('),
          builders.char(')'),
        ),
        builders.delimited(
          [Util.frac('c', 'd')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  test('a/b * c/d', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.div(
          Semantic.builders.identifier('a'),
          Semantic.builders.identifier('b'),
        ),
        Semantic.builders.div(
          Semantic.builders.identifier('c'),
          Semantic.builders.identifier('d'),
        ),
      ],
      false,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        Util.frac('a', 'b'),
        builders.char('\u00B7'),
        Util.frac('c', 'd'),
      ]),
    );
  });

  test('-1.2', () => {
    const ast = Semantic.builders.number('-1.2');

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('-1.2'));
  });

  test('x-y', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.identifier('x'),
      Semantic.builders.neg(
        Semantic.builders.identifier('y'),
        true, // subtraction
      ),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('x-y'));
  });

  test('a+(b+c)', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.identifier('a'),
      Semantic.builders.add([
        Semantic.builders.identifier('b'),
        Semantic.builders.identifier('c'),
      ]),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.char('a'),
        builders.char('+'),
        builders.delimited(
          [builders.char('b'), builders.char('+'), builders.char('c')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  test('a-(b+c)', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.identifier('a'),
      Semantic.builders.neg(
        Semantic.builders.add([
          Semantic.builders.identifier('b'),
          Semantic.builders.identifier('c'),
        ]),
        true, // subtraction
      ),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.char('a'),
        builders.char('\u2212'),
        builders.delimited(
          [builders.char('b'), builders.char('+'), builders.char('c')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  test('a/b', () => {
    const ast = Semantic.builders.div(
      Semantic.builders.identifier('a'),
      Semantic.builders.identifier('b'),
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(builders.row([Util.frac('a', 'b')]));
  });

  test('(a+b)/(x+y)', () => {
    const ast = Semantic.builders.div(
      Semantic.builders.add([
        Semantic.builders.identifier('a'),
        Semantic.builders.identifier('b'),
      ]),
      Semantic.builders.add([
        Semantic.builders.identifier('x'),
        Semantic.builders.identifier('y'),
      ]),
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(builders.row([Util.frac('a+b', 'x+y')]));
  });

  test('a + -a', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.identifier('a'),
      Semantic.builders.neg(Semantic.builders.identifier('a'), false),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('a+-a'));
  });

  test('a + --b', () => {
    const ast = Semantic.builders.add([
      Semantic.builders.identifier('a'),
      Semantic.builders.neg(
        Semantic.builders.neg(Semantic.builders.identifier('b'), false),
        false,
      ),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('a+--b'));
  });

  test('-1(a + b)', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.neg(Semantic.builders.number('1')),
        Semantic.builders.add([
          Semantic.builders.identifier('a'),
          Semantic.builders.identifier('b'),
        ]),
      ],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.char('\u2212'),
        builders.char('1'),
        builders.delimited(
          [builders.char('a'), builders.char('+'), builders.char('b')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  test('leading subtraction', () => {
    const ast: Semantic.types.Node = {
      type: NodeType.Add,
      id: 0,
      args: [
        {
          type: NodeType.Neg,
          id: 1,
          subtraction: true,
          arg: { type: NodeType.Identifier, name: 'a', id: 2 },
        },
        { type: NodeType.Identifier, name: 'b', id: 3 },
      ],
    } as const;

    expect(print(ast)).toEqualEditorNode(Util.row('-a+b'));
  });

  test('(a)(b)(1)', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.identifier('a'),
        Semantic.builders.identifier('b'),
        Semantic.builders.number('1'),
      ],
      true,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.delimited(
          [builders.char('a')],
          builders.char('('),
          builders.char(')'),
        ),
        builders.delimited(
          [builders.char('b')],
          builders.char('('),
          builders.char(')'),
        ),
        builders.delimited(
          [builders.char('1')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  test('a*b*1', () => {
    const ast = Semantic.builders.mul(
      [
        Semantic.builders.identifier('a'),
        Semantic.builders.identifier('b'),
        Semantic.builders.number('1'),
      ],
      false,
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('a\u00B7b\u00B71'));
  });

  test('y = x + 1', () => {
    const ast = Semantic.builders.eq([
      Semantic.builders.identifier('y'),
      Semantic.builders.add([
        Semantic.builders.identifier('x'),
        Semantic.builders.number('1'),
      ]),
    ]);

    const node = print(ast);

    expect(node).toEqualEditorNode(Util.row('y=x+1'));
  });

  test('x^2', () => {
    const ast = Semantic.builders.pow(
      Semantic.builders.identifier('x'),
      Semantic.builders.number('2'),
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([builders.char('x'), Util.sup('2')]),
    );
  });

  test('1^n', () => {
    const ast = Semantic.builders.pow(
      Semantic.builders.number('1'),
      Semantic.builders.identifier('n'),
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([builders.char('1'), Util.sup('n')]),
    );
  });

  test('e^(x+y)', () => {
    const ast = Semantic.builders.pow(
      Semantic.builders.identifier('e'),
      Semantic.builders.add([
        Semantic.builders.identifier('x'),
        Semantic.builders.identifier('y'),
      ]),
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([builders.char('e'), Util.sup('x+y')]),
    );
  });

  test('(x+1)^2', () => {
    const ast = Semantic.builders.pow(
      Semantic.builders.add([
        Semantic.builders.identifier('x'),
        Semantic.builders.number('1'),
      ]),
      Semantic.builders.number('2'),
    );

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.delimited(
          [builders.char('x'), builders.char('+'), builders.char('1')],
          builders.char('('),
          builders.char(')'),
        ),
        Util.sup('2'),
      ]),
    );
  });

  test('(x)', () => {
    const ast = Semantic.builders.parens(Semantic.builders.identifier('x'));

    const node = print(ast);

    expect(node).toEqualEditorNode(
      builders.row([
        builders.delimited(
          [builders.char('x')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );
  });

  describe('style', () => {
    test("a plus doesn't take the colour of the term after it", () => {
      const two = Semantic.builders.number('2');
      two.style = { color: 'orange' };
      const node = print(
        Semantic.builders.add([Semantic.builders.number('1'), two]),
      );

      expect(node.children[1]).toMatchObject({ value: '+', style: {} });
      expect(node.children[2].style).toEqual({ color: 'orange' });
    });

    test('a plus takes the colour of the negative term after it', () => {
      const six = Semantic.builders.neg(Semantic.builders.number('6'));
      six.style = { color: 'orange' };
      const node = print(
        Semantic.builders.add([Semantic.builders.number('10'), six]),
      );

      // 10 + −6: the plus and the −6 are both coloured.
      expect(node.children[2]).toMatchObject({
        value: '+',
        style: { color: 'orange' },
      });
      expect(node.children[3]).toMatchObject({
        value: '\u2212',
        style: { color: 'orange' },
      });
    });

    test('a minus takes the colour of the term it subtracts', () => {
      const two = Semantic.builders.neg(Semantic.builders.number('2'), true);
      two.style = { color: 'orange' };
      const node = print(
        Semantic.builders.add([Semantic.builders.number('1'), two]),
      );

      expect(node.children[1]).toMatchObject({
        value: '\u2212',
        style: { color: 'orange' },
      });
    });

    test('1+2+3', () => {
      const two = Semantic.builders.number('2');
      two.style = {
        color: 'orange',
      };
      const ast = Semantic.builders.add([
        Semantic.builders.number('1'),
        two,
        Semantic.builders.number('3'),
      ]);

      const node = print(ast);

      expect(node.children[2].style).toMatchInlineSnapshot(`
        {
          "color": "orange",
        }
      `);
    });

    test('123', () => {
      const num = Semantic.builders.number('123');
      num.style = { color: 'orange' };
      const ast = Semantic.builders.add([num]);

      const node = print(ast);

      expect(node.children[0].style).toMatchInlineSnapshot(`
        {
          "color": "orange",
        }
      `);
      expect(node.children[1].style).toMatchInlineSnapshot(`
        {
          "color": "orange",
        }
      `);
      expect(node.children[2].style).toMatchInlineSnapshot(`
        {
          "color": "orange",
        }
      `);
    });

    test('a / b', () => {
      const frac = Semantic.builders.div(
        Semantic.builders.identifier('a'),
        Semantic.builders.identifier('b'),
      );
      frac.style = { color: 'orange' };
      const ast = Semantic.builders.add([frac]);

      const node = print(ast);

      expect(node.children[0].style).toMatchInlineSnapshot(`
        {
          "color": "orange",
        }
      `);
    });
  });
});

describe('print an ellipsis', () => {
  const b = Semantic.builders;
  const values = (row: types.CharRow): string[] =>
    row.children.map((node) => (node.type === 'char' ? node.value : node.type));

  test('in a product, as centred dots', () => {
    const product = b.mul(
      [b.identifier('a'), b.ellipsis(), b.identifier('z')],
      true,
    );
    expect(values(print(product))).toEqual(['a', '⋯', 'z']);
  });

  test('in a sum, as centred dots', () => {
    expect(values(print(b.add([b.number('1'), b.ellipsis()])))).toEqual([
      '1',
      '+',
      '⋯',
    ]);
  });

  test('after a minus sign in a sum, as centred dots', () => {
    const sum = b.add([b.number('1'), b.neg(b.ellipsis(), true)]);
    expect(values(print(sum))).toEqual(['1', '\u2212', '⋯']);
  });

  test('negated in a list, as low dots', () => {
    const list = b.sequence([b.number('1'), b.neg(b.ellipsis())]);
    expect(values(print(list))).toContain('…');
  });

  test('in a list, as low dots', () => {
    const list = b.sequence([b.number('1'), b.ellipsis(), b.identifier('n')]);
    expect(values(print(list))).toContain('…');
  });

  test('on its own, as low dots', () => {
    expect(values(print(b.ellipsis()))).toEqual(['…']);
  });
});

describe('print signs', () => {
  const b = Semantic.builders;
  const values = (row: types.CharRow): string[] =>
    row.children.map((node) => (node.type === 'char' ? node.value : node.type));

  test('±2', () => {
    expect(values(print(b.unaryplusminus(b.number('2'))))).toEqual([
      '\u00B1',
      '2',
    ]);
  });

  test('∓2', () => {
    expect(values(print(b.unaryminusplus(b.number('2'))))).toEqual([
      '\u2213',
      '2',
    ]);
  });

  test('±(x + 1), with parentheses', () => {
    const sum = b.add([b.identifier('x'), b.number('1')]);
    expect(values(print(b.unaryplusminus(sum)))).toEqual([
      '\u00B1',
      'delimited',
    ]);
  });

  test.each([
    ['±', b.unaryplusminus(b.sqrt(b.number('7')))],
    ['\u2212', b.neg(b.sqrt(b.number('7')))],
  ])('%s√7, without parentheses', (sign, node) => {
    expect(values(print(node))).toEqual([sign, 'root']);
  });

  test('x = ±2 parses back to the same tree', () => {
    const ast = b.eq([b.identifier('x'), b.unaryplusminus(b.number('2'))]);
    const reparsed = parse(print(ast));
    expect(reparsed.type).toEqual('Equals');
    expect((reparsed as Semantic.types.Eq).args[1].type).toEqual(
      'UnaryPlusMinus',
    );
  });
});

describe('print derivatives', () => {
  const b = Semantic.builders;
  const x = b.identifier('x');
  const one = b.number('1');
  // The chars as text, with a fraction, delimiters or a superscript as its
  // type and its rows.
  const text = (node: types.CharNode | null): string => {
    if (!node) {
      return '';
    }
    switch (node.type) {
      case 'char':
        return node.value;
      case 'row':
        return node.children.map(text).join('');
      case 'frac':
      case 'delimited':
      case 'subsup':
        return `${node.type}[${node.children.map(text).join('][')}]`;
      default:
        return node.type;
    }
  };
  const f = (...args: Semantic.types.Node[]): Semantic.types.Function =>
    b.function(b.identifier('f'), args);

  test("a function's derivative, with primes", () => {
    expect(text(print(b.diff(f(x), x, one)))).toBe('f′delimited[x]');
    expect(text(print(b.diff(f(x), x, b.number('2'))))).toBe('f′′delimited[x]');
  });

  test("a function's derivative with respect to another variable, as a fraction", () => {
    const y = b.identifier('y');
    expect(text(print(b.diff(f(x), y, one)))).toBe('frac[df][dy]');
    expect(text(print(b.diff(f(x, y), x, one)))).toBe('frac[df][dx]');
  });

  test("a variable's derivative, as a fraction", () => {
    expect(text(print(b.diff(b.identifier('y'), x, one)))).toBe('frac[dy][dx]');
    expect(text(print(b.diff(b.identifier('y'), x, b.number('2'))))).toBe(
      'frac[dsubsup[][2]y][dxsubsup[][2]]',
    );
  });

  test("an expression's derivative, with the expression in parentheses", () => {
    const sum = b.add([x, one]);
    expect(text(print(b.diff(sum, x, one)))).toBe('frac[d][dx]delimited[x+1]');
  });

  test('a partial derivative, as a fraction', () => {
    const z = b.identifier('z');
    expect(text(print(b.partialdiff(z, [x], [one])))).toBe('frac[∂z][∂x]');
    expect(
      text(print(b.partialdiff(f(x, b.identifier('y')), [x], [one]))),
    ).toBe('frac[∂f][∂x]');
    expect(text(print(b.partialdiff(b.add([x, z]), [x], [one])))).toBe(
      'frac[∂][∂x]delimited[x+z]',
    );
  });

  // A node without its ids and locations, which differ between a node and
  // its parsed copy.
  const withoutIds = (node: Semantic.types.Node): unknown =>
    JSON.parse(
      JSON.stringify(node, (key, value: unknown) =>
        key === 'id' || key === 'loc' ? undefined : value,
      ),
    );

  test('Leibniz forms parse back with derivatives on', () => {
    const y = b.identifier('y');
    const z = b.identifier('z');
    const two = b.number('2');
    const nodes = [
      b.diff(y, x, one),
      b.diff(y, x, two),
      b.diff(b.add([b.pow(x, two), one]), x, one),
      b.partialdiff(z, [x], [one]),
      b.partialdiff(z, [x, y], [one, one]),
      b.partialdiff(b.mul([b.pow(x, two), y], true), [x], [one]),
    ];
    for (const node of nodes) {
      const row = print(node);
      if (row.type !== 'row') {
        throw new Error('expected a row');
      }
      expect(withoutIds(parse(row, { derivatives: true }))).toEqual(
        withoutIds(node),
      );
    }
  });

  test('a subtracted derivative, without more parentheses', () => {
    const square = b.pow(x, b.number('2'));
    const sum = b.add([
      b.diff(square, x, one),
      b.neg(b.diff(one, x, one), true),
    ]);
    expect(text(print(sum))).toBe(
      'frac[d][dx]delimited[xsubsup[][2]]−frac[d][dx]delimited[1]',
    );
  });
});

describe('print functions and constants', () => {
  const b = Semantic.builders;
  const x = b.identifier('x');
  const values = (row: types.CharRow): string[] =>
    row.children.map((node) =>
      node.type === 'char'
        ? node.value
        : node.type === 'delimited'
          ? `(${node.children[0].children
              .map((child) =>
                child.type === 'char' ? child.value : child.type,
              )
              .join('')})`
          : node.type,
    );

  test('a function application', () => {
    expect(values(print(b.function(b.identifier('f'), [x])))).toEqual([
      'f',
      '(x)',
    ]);
    expect(
      values(print(b.function(b.identifier('f'), [x, b.identifier('y')]))),
    ).toEqual(['f', '(x,y)']);
  });

  test("Euler's number", () => {
    expect(values(print(b.pow(b.e(), x)))).toEqual(['e', 'subsup']);
  });

  test('a negated function, without more parentheses', () => {
    expect(values(print(b.neg(b.function(b.identifier('f'), [x]))))).toEqual([
      '−',
      'f',
      '(x)',
    ]);
  });

  describe('named functions', () => {
    const y = b.identifier('y');
    const two = b.number('2');
    const twoX = b.mul([two, x], true);
    // The printed row as text, with an operator's name after a backslash.
    const text = (node: types.CharNode): string => {
      switch (node.type) {
        case 'char':
          return node.value;
        case 'operatorName':
          return `\\${node.value} `;
        case 'row':
          return node.children.map(text).join('');
        case 'delimited':
          return `(${node.children[0].children.map(text).join('')})`;
        case 'subsup':
          return `^{${node.children[1]?.children.map(text).join('')}}`;
        default:
          return node.type;
      }
    };
    const withoutIds = (node: Semantic.types.Node): unknown =>
      JSON.parse(
        JSON.stringify(node, (key, value: unknown) =>
          key === 'id' || key === 'loc' ? undefined : value,
        ),
      );

    test.each([
      [b.sin(x), '\\sin x'],
      [b.arcsec(x), '\\arcsec x'],
      [b.sech(x), '\\sech x'],
      [b.ln(x), '\\ln x'],
      [b.cos(b.pi()), '\\cos π'],
      [b.sin(twoX), '\\sin (2x)'],
      [b.sin(b.pow(x, two)), '\\sin (x^{2})'],
      [b.sin(b.cos(x)), '\\sin (\\cos x)'],
      [b.pow(b.sin(x), two), '\\sin ^{2}x'],
      [b.pow(b.tan(twoX), b.number('3')), '\\tan ^{3}(2x)'],
      [b.pow(b.sin(x), b.neg(b.number('1'))), '(\\sin x)^{−1}'],
      [b.mul([b.sin(x), b.cos(x)], true), '\\sin x\\cos x'],
      [b.mul([b.sin(x), y], true), '(\\sin x)y'],
      [b.mul([b.pow(b.sin(x), two), y], true), '(\\sin ^{2}x)y'],
      [b.mul([b.pow(x, two), b.sin(x)], true), 'x^{2}\\sin x'],
      [b.neg(b.sin(x)), '−\\sin x'],
      [b.neg(b.pow(b.csc(x), two)), '−\\csc ^{2}x'],
      [b.add([b.sin(x), b.number('1')]), '\\sin x+1'],
      [b.div(b.sin(x), x), 'frac'],
    ])('%#: prints %s as %s and parses back', (node, expected) => {
      const row = print(node);
      expect(text(row)).toBe(expected);
      expect(withoutIds(parse(row))).toEqual(withoutIds(node));
    });
  });
});
