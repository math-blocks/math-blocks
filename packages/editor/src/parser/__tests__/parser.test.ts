import * as Semantic from '@math-blocks/semantic';
import { NodeType, serializer } from '@math-blocks/semantic';

import * as builders from '../../char/builders';
import * as util from '../../char/util';
import type * as types from '../../char/types';
import { AccentType } from '../../shared-types';

import * as parser from '../parser';

const { row, char, subsup, limits } = builders;

expect.addSnapshotSerializer(serializer);

describe('EditorParser', () => {
  it('should handle equations', () => {
    const input = util.row('2x=10');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (Equals
              (mul.imp 2 x)
              10)
        `);

    expect(ast.loc).toEqual({
      start: 0,
      end: 5,
      path: [],
    });
    if (ast.type === NodeType.Equals) {
      expect(ast.args[0].loc).toEqual({
        start: 0,
        end: 2,
        path: [],
      });
      expect(ast.args[1].loc).toEqual({
        start: 3,
        end: 5,
        path: [],
      });
    }
  });

  it('should handle deep nesting in expressions', () => {
    const input = builders.row([
      char('1'),
      char('+'),
      builders.delimited(
        [
          char('2'),
          char('+'),
          builders.delimited(
            [
              char('3'),
              char('+'),
              builders.delimited(
                [char('4'), char('+'), char('5')],
                char('('),
                char(')'),
              ),
            ],
            char('('),
            char(')'),
          ),
        ],
        char('('),
        char(')'),
      ),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
      (Add
        1
        (Add
          2
          (Add
            3
            (Add 4 5))))
    `);
  });

  it('should handle less than', () => {
    const input = util.row('2x<10');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
      (LessThan
        (mul.imp 2 x)
        10)
    `);
  });

  it('should handle greater than', () => {
    const input = util.row('2x>10');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
      (GreaterThan
        (mul.imp 2 x)
        10)
    `);
  });

  it('should handle n-ary equality', () => {
    const input = util.row('x=y=z');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(Equals x y z)`);
  });

  it('should handle n-ary less than', () => {
    const input = util.row('x<y<z');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(LessThan x y z)`);
  });

  it('should handle n-ary greater than', () => {
    const input = util.row('2x>10');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
      (GreaterThan
        (mul.imp 2 x)
        10)
    `);
  });

  it('should parse binary expressions containing subtraction', () => {
    const input = util.row('1-2');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (Add
              1
              (neg.sub 2))
        `);
  });

  it('should parse n-ary expressions containing subtraction', () => {
    const input = util.row('1-2-3');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (Add
              1
              (neg.sub 2)
              (neg.sub 3))
        `);
  });

  it('should handle subtracting negative numbers', () => {
    const input = util.row('1--2');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (Add
              1
              (neg.sub (neg 2)))
        `);
  });

  it('should parse an ASCII hyphen-minus as subtraction', () => {
    // util.row() converts '-' to '\u2212' so we build the row by hand.
    const input = row([char('a'), char('-'), char('b')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
      (Add
        a
        (neg.sub b))
    `);
  });

  it('should parse an ASCII hyphen-minus as negation', () => {
    const input = row([char('-'), char('3'), char('x')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(neg (mul.imp 3 x))`);
  });

  it('should throw on a char it does not recognize', () => {
    expect(() =>
      parser.parse(util.row('a?b')),
    ).toThrowErrorMatchingInlineSnapshot(
      `[Error: Unexpected character '?' (U+003F)]`,
    );
  });

  it('should throw on an unrecognized char at the end of a row', () => {
    expect(() =>
      parser.parse(util.row('ab$')),
    ).toThrowErrorMatchingInlineSnapshot(
      `[Error: Unexpected character '$' (U+0024)]`,
    );
  });

  it('should throw on an unrecognized char inside a fraction', () => {
    const input = row([builders.frac([char('1')], [char('#')])]);
    expect(() => parser.parse(input)).toThrowErrorMatchingInlineSnapshot(
      `[Error: Unexpected character '#' (U+0023)]`,
    );
  });

  it('should ignore whitespace between tokens', () => {
    const ast = parser.parse(util.row('2 x = 10'));

    expect(ast).toMatchInlineSnapshot(`
      (Equals
        (mul.imp 2 x)
        10)
    `);
  });

  it('should parse expressions containing unary minus', () => {
    const input = util.row('1+-2+3');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (Add
              1
              (neg 2)
              3)
        `);
  });

  it('should parse explicit multiplication', () => {
    const input = util.row('1*2');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(mul.exp 1 2)`);
  });

  it('should parse n-ary explicit multiplication', () => {
    const input = util.row('1*2*3');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(mul.exp 1 2 3)`);
  });

  it('should parse implicit multiplication', () => {
    const input = util.row('abc');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(mul.imp a b c)`);
  });

  it('should handle fractions', () => {
    const input = row([char('1'), char('+'), util.frac('1', 'x')]);

    const parseTree = parser.parse(input);

    expect(parseTree).toMatchInlineSnapshot(`
            (Add
              1
              (Div 1 x))
        `);
    expect(parseTree.loc).toEqual({
      start: 0,
      end: 3,
      path: [],
    });
    if (parseTree.type === NodeType.Add) {
      expect(parseTree.args[1].loc).toEqual({
        start: 2,
        end: 3,
        path: [],
      });
      if (parseTree.args[1].type === NodeType.Div) {
        // numerator
        expect(parseTree.args[1].args[0].loc).toEqual({
          start: 0,
          end: 1,
          path: [2, 0],
        });
        // denominator
        expect(parseTree.args[1].args[1].loc).toEqual({
          start: 0,
          end: 1,
          path: [2, 1],
        });
      }
    }
  });

  it('should handle exponents', () => {
    const input = row([char('x'), util.sup('2')]);

    const parseTree = parser.parse(input);

    expect(parseTree).toMatchInlineSnapshot(`(Power :base x :exp 2)`);
    expect(parseTree.loc).toEqual({
      start: 0,
      end: 2,
      path: [],
    });
    if (parseTree.type === NodeType.Power) {
      expect(parseTree.exp.loc).toEqual({
        start: 0,
        end: 1,
        path: [1, 1],
      });
    }
  });

  it('should handle nested exponents', () => {
    const input = row([
      char('x'),
      subsup(undefined, [char('y'), util.sup('2')]),
    ]);

    const parseTree = parser.parse(input);

    expect(parseTree).toMatchInlineSnapshot(`
            (Power
              :base x
              :exp (Power :base y :exp 2))
        `);
  });

  it('should handle subscripts on identifiers', () => {
    const input = row([char('a'), util.sub('n+1')]);

    const parseTree = parser.parse(input);

    expect(parseTree).toMatchInlineSnapshot(`(ident a (Add n 1))`);

    expect(parseTree.loc).toEqual({
      start: 0,
      end: 1,
      path: [],
    });
    if (parseTree.type === NodeType.Identifier) {
      if (parseTree.subscript) {
        expect(parseTree.subscript.loc).toEqual({
          start: 0,
          end: 3, // n + 1
          path: [1, 0],
        });
      }
    }
  });

  it('should handle subscripts and superscripts identifiers', () => {
    const input = row([char('a'), util.subsup('n+1', '2')]);

    const parseTree = parser.parse(input);

    expect(parseTree).toMatchInlineSnapshot(
      `(Power :base (ident a (Add n 1)) :exp 2)`,
    );
  });

  it('should throw when a subscript is being used on a number', () => {
    const input = row([char('2'), util.sub('0')]);

    expect(() => parser.parse(input)).toThrowErrorMatchingInlineSnapshot(
      `[Error: subscripts are only allowed on identifiers]`,
    );
  });

  it('should throw when an atom is expected', () => {
    const input = util.row('2-');

    expect(() => parser.parse(input)).toThrowErrorMatchingInlineSnapshot(
      `[Error: Unexpected 'EOL' atom]`,
    );
  });

  it("should throw on a trailing '+'", () => {
    const input = util.row('2+2+');

    expect(() => parser.parse(input)).toThrowErrorMatchingInlineSnapshot(
      `[Error: Unexpected 'EOL' atom]`,
    );
  });

  it('should handle an ellispis', () => {
    const input = util.row('1+...+n');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (Add
              1
              ...
              n)
        `);

    expect(ast.loc).toEqual({
      path: [],
      start: 0,
      end: 7,
    });
  });

  it('should handle adding with parens', () => {
    const input = builders.row([
      char('a'),
      char('+'),
      builders.delimited(
        [char('b'), char('+'), char('c')],
        char('('),
        char(')'),
      ),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (Add
              a
              (Add b c))
        `);
  });

  it('negation is lower precedence than implicit multiplication', () => {
    const input = util.row('-ab');

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(neg (mul.imp a b))`);
  });

  it('single paren expression', () => {
    // (a+b)
    const input = builders.row([
      builders.delimited(
        [char('a'), char('+'), char('b')],
        char('('),
        char(')'),
      ),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(Parens (Add a b))`);
  });

  it('negation can be on individual factors when wrapped in parens', () => {
    // (-a)(b)
    const input = builders.row([
      builders.delimited([char('\u2212'), char('a')], char('('), char(')')),
      builders.delimited([char('b')], char('('), char(')')),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (neg a)
              b)
        `);
  });

  it('muliplication with more than two parens', () => {
    // (-a)(b)
    const input = builders.row([
      builders.delimited([char('a')], char('('), char(')')),
      builders.delimited([char('b')], char('('), char(')')),
      builders.delimited([char('c')], char('('), char(')')),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(mul.imp a b c)`);
  });

  it('should handle implicit multiplication with parens', () => {
    const input = builders.row([
      char('a'),
      builders.delimited(
        [char('b'), char('+'), char('c')],
        char('('),
        char(')'),
      ),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              a
              (Add b c))
        `);
  });

  it('should handle implicit multiplication with multiple parens', () => {
    const input = builders.row([
      char('a'),
      builders.delimited(
        [char('b'), char('+'), char('c')],
        char('('),
        char(')'),
      ),
      builders.delimited(
        [char('d'), char('+'), char('e')],
        char('('),
        char(')'),
      ),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              a
              (Add b c)
              (Add d e))
        `);
  });

  it('should handle implicit multiplication with parens at the start', () => {
    const input = builders.row([
      builders.delimited(
        [char('b'), char('+'), char('c')],
        char('('),
        char(')'),
      ),
      builders.delimited(
        [char('d'), char('+'), char('e')],
        char('('),
        char(')'),
      ),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (Add b c)
              (Add d e))
        `);
  });

  it('should handle implicit multiplication by a number at the end', () => {
    const input = builders.row([
      builders.delimited([char('b')], char('('), char(')')),
      char('2'),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`(mul.imp b 2)`);
  });

  it('should handle implicit multiplication by a frac at the end', () => {
    const input = builders.row([
      builders.delimited(
        [char('a'), char('+'), char('b')],
        char('('),
        char(')'),
      ),
      util.frac('1', '2'),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (Add a b)
              (Div 1 2))
        `);
  });

  it('should handle implicit multiplication by a frac at the start', () => {
    const input = row([util.frac('1', '2'), char('b')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (Div 1 2)
              b)
        `);
  });

  it('should error on two fractions in a row without an operator', () => {
    const input = row([util.frac('1', '2'), util.frac('1', '2')]);

    expect(() => parser.parse(input)).toThrowError(
      'An operator is required between fractions',
    );
  });

  it('should handle implicit multiplication with roots', () => {
    const input = row([char('a'), util.root('b', '2')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              a
              (Root :radicand 2 :index b))
        `);

    expect(ast.loc).toEqual({
      start: 0,
      end: 2,
      path: [],
    });
    if (ast.type === NodeType.Mul) {
      expect(ast.args[0].loc).toEqual({
        start: 0,
        end: 1,
        path: [],
      });
      expect(ast.args[1].loc).toEqual({
        start: 1,
        end: 2,
        path: [],
      });
      if (ast.args[1].type === NodeType.Root) {
        expect(ast.args[1].radicand.loc).toEqual({
          start: 0,
          end: 1,
          path: [1, 0],
        });
        expect(ast.args[1].index.loc).toEqual({
          start: 0,
          end: 1,
          path: [1, 1],
        });
      }
    }
  });

  it('should handle implicit multiplication with multiple roots', () => {
    const input = row([char('a'), util.root('b', '2'), util.root('c', '3')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              a
              (Root :radicand 2 :index b)
              (Root :radicand 3 :index c))
        `);
  });

  it('should handle implicit multiplication starting with a root', () => {
    const input = row([util.root('b', '2'), util.root('c', '3')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (Root :radicand 2 :index b)
              (Root :radicand 3 :index c))
        `);
  });

  it('should handle (√2)a', () => {
    const input = row([util.root('2', '2'), char('a')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (Root :radicand 2 :index 2)
              a)
        `);
  });

  it('should handle 5√2', () => {
    const input = row([char('5'), util.root('2', '2')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              5
              (Root :radicand 2 :index 2))
        `);
  });

  it('should handle √2 5', () => {
    const input = row([util.root('2', '2'), char('5')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (Root :radicand 2 :index 2)
              5)
        `);
  });

  it('should handle √2√3', () => {
    const input = row([util.root('2', '2'), util.root('3', '2')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (Root :radicand 2 :index 2)
              (Root :radicand 2 :index 3))
        `);
  });

  it('should handle √2 a', () => {
    const input = row([util.root('2', '2'), char('a')]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (Root :radicand 2 :index 2)
              a)
        `);
  });

  it('-1(a + b)', () => {
    const input = builders.row([
      char('\u2212'),
      char('1'),
      builders.delimited(
        [char('a'), char('+'), char('b')],
        char('('),
        char(')'),
      ),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (neg (mul.imp
              1
              (Add a b)))
        `);
  });

  it('(-1)(a + b)', () => {
    const input = builders.row([
      builders.delimited([char('\u2212'), char('1')], char('('), char(')')),
      builders.delimited(
        [char('a'), char('+'), char('b')],
        char('('),
        char(')'),
      ),
    ]);

    const ast = parser.parse(input);

    expect(ast).toMatchInlineSnapshot(`
            (mul.imp
              (neg 1)
              (Add a b))
        `);
  });

  describe('implicit products ending in a non-token node', () => {
    // Two or more atoms followed by a fraction, root or delimited group used
    // to throw 'atom expected', see #893.
    const paren = (text: string) =>
      builders.delimited(util.row(text).children, char('('), char(')'));

    it('ab\\frac{1}{2}', () => {
      const input = row([char('a'), char('b'), util.frac('1', '2')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`
        (mul.imp
          a
          b
          (Div 1 2))
      `);
    });

    it('2x\\sqrt{2}', () => {
      const input = row([char('2'), char('x'), util.sqrt('2')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`
        (mul.imp
          2
          x
          (Root :radicand 2 :index 2))
      `);
    });

    it('2a(x+1)', () => {
      const input = row([char('2'), char('a'), paren('x+1')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`
        (mul.imp
          2
          a
          (Add x 1))
      `);
    });

    it('ab(x)c', () => {
      const input = row([char('a'), char('b'), paren('x'), char('c')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`(mul.imp a b x c)`);
    });

    it('ab\\frac{1}{2}c', () => {
      const input = row([char('a'), char('b'), util.frac('1', '2'), char('c')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`
        (mul.imp
          a
          b
          (Div 1 2)
          c)
      `);
    });

    it('ab\\sqrt{2}\\sqrt{3}', () => {
      const input = row([char('a'), char('b'), util.sqrt('2'), util.sqrt('3')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`
        (mul.imp
          a
          b
          (Root :radicand 2 :index 2)
          (Root :radicand 3 :index 2))
      `);
    });

    it('a+bc\\frac{1}{2}', () => {
      const input = row([
        char('a'),
        char('+'),
        char('b'),
        char('c'),
        util.frac('1', '2'),
      ]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`
        (Add
          a
          (mul.imp
            b
            c
            (Div 1 2)))
      `);
    });

    it('a function after a parenthesized group ends the product', () => {
      // \sin 2(x) \cos x is sin(2·x)·cos(x), not sin(2·x·cos(x)).
      const input = row([
        char('sin'),
        char('2'),
        paren('x'),
        char('cos'),
        char('x'),
      ]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`
        (mul.imp
          (Sin (mul.imp 2 x))
          (Cos x))
      `);
    });
  });

  describe('excess parens', () => {
    it('(x)', () => {
      const input = builders.row([
        builders.delimited([char('x')], char('('), char(')')),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`(Parens x)`);
    });

    it('((x))', () => {
      const input = builders.row([
        builders.delimited(
          [builders.delimited([char('x')], char('('), char(')'))],
          char('('),
          char(')'),
        ),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`(Parens (Parens x))`);
    });

    it('1 + (x)', () => {
      const input = builders.row([
        char('1'),
        char('+'),
        builders.delimited([char('x')], char('('), char(')')),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`
                (Add
                  1
                  (Parens x))
            `);
    });

    it('2((x + y))', () => {
      const input = builders.row([
        char('2'),
        builders.delimited(
          [
            builders.delimited(
              [char('x'), char('+'), char('y')],
              char('('),
              char(')'),
            ),
          ],
          char('('),
          char(')'),
        ),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`
                (mul.imp
                  2
                  (Parens (Add x y)))
            `);
    });

    it('1 + (xy)', () => {
      const input = builders.row([
        char('1'),
        char('+'),
        builders.delimited([char('x'), char('y')], char('('), char(')')),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`
                (Add
                  1
                  (Parens (mul.imp x y)))
            `);
    });

    it('a + (-b)', () => {
      const input = builders.row([
        char('a'),
        char('+'),
        builders.delimited([char('\u2212'), char('b')], char('('), char(')')),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`
                (Add
                  a
                  (Parens (neg b)))
            `);
    });

    it('(-1)(a) + (-1)(b)', () => {
      const input = builders.row([
        builders.delimited([char('\u2212'), char('a')], char('('), char(')')),
        char('+'),
        builders.delimited([char('\u2212'), char('b')], char('('), char(')')),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`
                (Add
                  (Parens (neg a))
                  (Parens (neg b)))
            `);
    });
  });

  describe('numeric relations', () => {
    it('should parse equals', () => {
      const input = builders.row([char('x'), char('='), char('y')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`(Equals x y)`);
    });

    it('should parse less than', () => {
      const input = builders.row([char('x'), char('<'), char('y')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`(LessThan x y)`);
    });

    it('should parse less than or equals', () => {
      const input = builders.row([char('x'), char('≤'), char('y')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(
        `(LessThanOrEquals x y)`,
      );
    });

    it('should parse greater than', () => {
      const input = builders.row([char('x'), char('>'), char('y')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`(GreaterThan x y)`);
    });

    it('should parse greater than or equals', () => {
      const input = builders.row([char('x'), char('≥'), char('y')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(
        `(GreaterThanOrEquals x y)`,
      );
    });
  });

  describe('sequences', () => {
    test('1, 2, 3', () => {
      const input = builders.row([
        char('1'),
        char(','),
        char('2'),
        char(','),
        char('3'),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`(Sequence 1 2 3)`);
    });

    test('x = 1, y = 2', () => {
      const input = builders.row([
        char('x'),
        char('='),
        char('1'),
        char(','),
        char('y'),
        char('='),
        char('2'),
      ]);

      const ast = parser.parse(input);

      expect(ast).toMatchInlineSnapshot(`
        (Sequence
          (Equals x 1)
          (Equals y 2))
      `);
    });
  });

  describe('linear algebra', () => {
    test('matrix', () => {
      const row = builders.row([
        builders.matrix(
          [
            builders.row([builders.char('1')]),
            builders.row([builders.char('2')]),
            builders.row([builders.char('3')]),
            builders.row([builders.char('4')]),
          ],
          2,
          2,
        ),
      ]);

      const ast = parser.parse(row);

      expect(ast).toMatchInlineSnapshot(`(Matrix 1 2 3 4)`);
    });

    test('matrix with empty cells', () => {
      const row = builders.row([
        builders.matrix(
          [
            builders.row([builders.char('1')]),
            builders.row([builders.char('2')]),
            builders.row([builders.char('3')]),
            builders.row([]),
          ],
          2,
          2,
        ),
      ]);

      expect(() => parser.parse(row)).toThrowErrorMatchingInlineSnapshot(
        `[Error: Unexpected 'EOL' atom]`,
      );
    });

    test('matrix with null cels', () => {
      const row = builders.row([
        builders.matrix(
          [
            builders.row([builders.char('1')]),
            builders.row([builders.char('2')]),
            builders.row([builders.char('3')]),
            null,
          ],
          2,
          2,
        ),
      ]);

      expect(() => parser.parse(row)).toThrowErrorMatchingInlineSnapshot(
        `[Error: Matrix cells must be non-null]`,
      );
    });
  });

  describe('division with ÷', () => {
    test('a÷b÷c is left associative', () => {
      expect(parser.parse(util.row('a÷b÷c'))).toMatchInlineSnapshot(`
        (Div
          (Div a b)
          c)
      `);
    });
  });

  describe('not equals', () => {
    test('x≠5', () => {
      expect(parser.parse(util.row('x≠5'))).toMatchInlineSnapshot(
        `(NotEquals x 5)`,
      );
    });
  });

  describe('pi and greek letters', () => {
    test('2πr', () => {
      expect(parser.parse(util.row('2πr'))).toMatchInlineSnapshot(`
        (mul.imp
          2
          π
          r)
      `);
    });

    test('θ is an identifier', () => {
      expect(parser.parse(util.row('θ'))).toMatchInlineSnapshot(`θ`);
    });
  });

  describe('degrees', () => {
    const degree = '\u00B0';

    test('30°', () => {
      const ast = parser.parse(util.row(`30${degree}`));
      expect(ast).toMatchInlineSnapshot(`(Quantity 30 :unit degree)`);
      expect(ast.loc).toEqual({ path: [], start: 0, end: 3 });
    });

    test('a superscript ∘', () => {
      const ast = parser.parse(
        row([char('3'), char('0'), subsup(undefined, [char('\u2218')])]),
      );
      expect(ast).toMatchInlineSnapshot(`(Quantity 30 :unit degree)`);
    });

    test('sin30°', () => {
      expect(parser.parse(util.row(`sin30${degree}`))).toMatchInlineSnapshot(`
        (Sin (Quantity 30 :unit degree))
      `);
    });

    test('° binds more tightly than implicit multiplication', () => {
      expect(parser.parse(util.row(`2x${degree}`))).toMatchInlineSnapshot(`
        (mul.imp
          2
          (Quantity x :unit degree))
      `);
    });

    test('−30° negates 30°', () => {
      expect(parser.parse(util.row(`\u221230${degree}`))).toMatchInlineSnapshot(
        `(neg (Quantity 30 :unit degree))`,
      );
    });

    test('a value with two units throws', () => {
      expect(() => parser.parse(util.row(`30${degree}${degree}`))).toThrow(
        'A value can only have one unit',
      );
    });

    test('° on its own throws', () => {
      expect(() => parser.parse(util.row(degree))).toThrow(
        "Unexpected 'Degree' atom",
      );
    });
  });

  describe('functions', () => {
    test('a function typed one letter at a time', () => {
      expect(parser.parse(util.row('sinx'))).toMatchInlineSnapshot(`(Sin x)`);
    });

    test('a trig function typed one letter at a time', () => {
      expect(parser.parse(util.row('cotx'))).toMatchInlineSnapshot(`(Cot x)`);
    });

    test('ln typed one letter at a time', () => {
      expect(parser.parse(util.row('lnx'))).toMatchInlineSnapshot(`(Ln x)`);
    });

    test('log typed one letter at a time', () => {
      expect(parser.parse(util.row('logx'))).toMatchInlineSnapshot(`(Log x)`);
    });

    test('the longest name wins', () => {
      // Not a·r·c·sin(x).
      expect(parser.parse(util.row('arcsinx'))).toMatchInlineSnapshot(
        `(ArcSin x)`,
      );
    });

    test('mod typed one letter at a time', () => {
      expect(parser.parse(util.row('amodn'))).toMatchInlineSnapshot(
        `(Modulo a n)`,
      );
    });

    test('names are case-sensitive', () => {
      expect(parser.parse(util.row('SINx'))).toMatchInlineSnapshot(
        `(mul.imp S I N x)`,
      );
    });

    test('an unsupported name typed one letter at a time throws', () => {
      expect(() => parser.parse(util.row('gcdx'))).toThrow(
        "'gcd' isn't supported yet",
      );
    });

    test('requireBackslash makes typed letters single identifiers', () => {
      const options = { requireBackslash: true };
      expect(parser.parse(util.row('sinx'), options)).toMatchInlineSnapshot(
        `(mul.imp s i n x)`,
      );
      expect(parser.parse(util.row('maxx'), options)).toMatchInlineSnapshot(
        `(mul.imp m a x x)`,
      );
      expect(
        parser.parse(row([builders.operatorName('sin'), char('x')]), options),
      ).toMatchInlineSnapshot(`(Sin x)`);
      // Trees made before operator names existed store a name as one char.
      expect(
        parser.parse(row([char('sin'), char('x')]), options),
      ).toMatchInlineSnapshot(`(Sin x)`);
    });

    test('an operator name is a function', () => {
      expect(
        parser.parse(row([builders.operatorName('ln'), char('x')])),
      ).toMatchInlineSnapshot(`(Ln x)`);
      expect(
        parser.parse(row([char('2'), builders.operatorName('cos'), char('y')])),
      ).toMatchInlineSnapshot(`
        (mul.imp
          2
          (Cos y))
      `);
    });

    test("an operator name the parser doesn't know isn't supported yet", () => {
      expect(() =>
        parser.parse(row([builders.operatorName('rank'), char('A')])),
      ).toThrow("'rank' isn't supported yet");
      expect(() =>
        parser.parse(row([builders.operatorName('log2'), char('x')])),
      ).toThrow("'log2' isn't supported yet");
    });

    test('a hyperbolic function stored in a single char', () => {
      const input = row([char('sinh'), char('x')]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`(Sinh x)`);
    });

    test('a hyperbolic function typed one letter at a time', () => {
      // The longest name wins, so this isn't sin(h·x).
      expect(parser.parse(util.row('sinhx'))).toMatchInlineSnapshot(`(Sinh x)`);
      expect(parser.parse(util.row('coshx'))).toMatchInlineSnapshot(`(Cosh x)`);
      expect(parser.parse(util.row('tanhx'))).toMatchInlineSnapshot(`(Tanh x)`);
      expect(parser.parse(util.row('sechx'))).toMatchInlineSnapshot(`(Sech x)`);
      expect(parser.parse(util.row('arcsinhx'))).toMatchInlineSnapshot(
        `(ArcSinh x)`,
      );
    });

    test('a space ends a function name', () => {
      expect(parser.parse(util.row('sin hx'))).toMatchInlineSnapshot(
        `(Sin (mul.imp h x))`,
      );
    });

    test('the inverse of a hyperbolic function', () => {
      const input = row([
        char('sinh'),
        subsup(undefined, [char('\u2212'), char('1')]),
        char('x'),
      ]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`(ArcSinh x)`);
    });

    test('requireBackslash keeps typed hyperbolic names as letters', () => {
      expect(
        parser.parse(util.row('sinhx'), { requireBackslash: true }),
      ).toMatchInlineSnapshot(`(mul.imp s i n h x)`);
    });

    test('a function stored in a single char', () => {
      const input = row([char('ln'), char('x')]);
      const ast = parser.parse(input);
      expect(ast).toMatchInlineSnapshot(`(Ln x)`);
      expect(ast.loc).toEqual({ path: [], start: 0, end: 2 });
    });

    test('an unknown multi-letter char throws', () => {
      const input = row([char('gcd'), char('x')]);
      expect(() => parser.parse(input)).toThrowErrorMatchingInlineSnapshot(
        `[Error: 'gcd' isn't supported yet]`,
      );
    });
  });

  describe('absolute value', () => {
    test('|x|', () => {
      const input = row([
        builders.delimited([char('x')], char('|'), char('|')),
      ]);
      expect(parser.parse(input)).toMatchInlineSnapshot(`(AbsoluteValue x)`);
    });
  });

  describe('exponents', () => {
    test('consecutive superscripts are right associative', () => {
      const input = row([
        char('x'),
        subsup(undefined, [char('y')]),
        subsup(undefined, [char('z')]),
      ]);
      const ast = parser.parse(input);
      expect(ast).toMatchInlineSnapshot(`
        (Power
          :base x
          :exp (Power :base y :exp z))
      `);
      expect(ast.loc).toEqual({ path: [], start: 0, end: 3 });
    });
  });

  describe('empty input', () => {
    test('throws "Empty input"', () => {
      expect(() => parser.parse(row([]))).toThrowErrorMatchingInlineSnapshot(
        `[Error: Empty input]`,
      );
      expect(() =>
        parser.parse(util.row('  ')),
      ).toThrowErrorMatchingInlineSnapshot(`[Error: Empty input]`);
    });
  });

  describe('symbols', () => {
    const b = Semantic.builders;
    const x = b.identifier('x');
    const y = b.identifier('y');
    const i = b.identifier('i');
    const n = b.identifier('n');
    const A = b.identifier('A');
    const B = b.identifier('B');
    const C = b.identifier('C');
    const num = (value: string): Semantic.types.Node => b.number(value);

    // Removes `id` and `loc` so that trees can be compared with `toEqual`.
    const strip = (node: Semantic.types.Node): unknown =>
      JSON.parse(
        JSON.stringify(node, (key, value) =>
          key === 'id' || key === 'loc' ? undefined : value,
        ),
      );

    describe('constants', () => {
      test.each([
        ['∞', b.infinity()],
        ['∅', b.emptyset()],
        ['ℕ', b.naturals()],
        ['ℤ', b.integers()],
        ['ℚ', b.rationals()],
        ['ℝ', b.reals()],
        ['ℂ', b.complexes()],
        ['2∞', b.mul([num('2'), b.infinity()], true)],
        ['-∞', b.neg(b.infinity())],
        ['x<∞', b.lt([x, b.infinity()])],
      ])('%s', (input, expected) => {
        expect(strip(parser.parse(util.row(input)))).toEqual(strip(expected));
      });
    });

    describe('± and ∓', () => {
      test.each([
        ['x±y', b.plusminus([x, y])],
        ['x∓y', b.minusplus([x, y])],
        ['x±y±n', b.plusminus([x, y, n])],
        ['±x', b.unaryplusminus(x)],
        ['∓x', b.unaryminusplus(x)],
        // In a chain with other operators, each operand after a `±` or
        // `∓` is wrapped, like each subtracted operand is wrapped in Neg.
        ['x+y±n', b.add([x, y, b.unaryplusminus(n)])],
        ['x∓y-n', b.add([x, b.unaryminusplus(y), b.neg(n, true)])],
      ])('%s', (input, expected) => {
        expect(strip(parser.parse(util.row(input)))).toEqual(strip(expected));
      });
    });

    describe('sets', () => {
      test.each([
        ['x∈A', b.in(x, A)],
        ['x∉A', b.notin(x, A)],
        // `∋` and `∌` are `∈` and `∉` with the arguments swapped.
        ['A∋x', b.in(x, A)],
        ['A∌x', b.notin(x, A)],
        ['x∈ℝ', b.in(x, b.reals())],
        // `⊆` allows equal sets and `⊂` doesn't, as in OpenMath's set1
        // content dictionary: `subset` and `prsubset`.
        ['A⊆B', b.subset([A, B])],
        ['A⊂B', b.propersubset([A, B])],
        ['A⊇B', b.superset([A, B])],
        ['A⊃B', b.propersuperset([A, B])],
        ['A⊆B⊆C', b.subset([A, B, C])],
        ['A∪B', b.union([A, B])],
        ['A∩B', b.intersection([A, B])],
        ['A∪B∪C', b.union([A, B, C])],
        // Intersection binds more tightly than union.
        ['A∪B∩C', b.union([A, b.intersection([B, C])])],
        ['A∩B∪C', b.union([b.intersection([A, B]), C])],
        ['x∈A∪B', b.in(x, b.union([A, B]))],
        ['A∩B=∅', b.eq([b.intersection([A, B]), b.emptyset()])],
        ['x∈A,y∈B', b.sequence([b.in(x, A), b.in(y, B)])],
      ])('%s', (input, expected) => {
        expect(strip(parser.parse(util.row(input)))).toEqual(strip(expected));
      });
    });

    describe('ellipses', () => {
      test.each([
        ['1+…+n', b.add([num('1'), b.ellipsis(), n])],
        ['1+⋯+n', b.add([num('1'), b.ellipsis(), n])],
        ['1,2,…,n', b.sequence([num('1'), num('2'), b.ellipsis(), n])],
      ])('%s', (input, expected) => {
        expect(strip(parser.parse(util.row(input)))).toEqual(strip(expected));
      });
    });

    describe('sums and products', () => {
      const lower = [char('i'), char('='), char('1')];
      const upper = [char('n')];
      // A sum or product over the values that satisfy a condition, which has
      // no bound variable, lower limit or upper limit.
      const sumWhere = (
        arg: Semantic.types.Node,
        condition: Semantic.types.Node,
      ): Semantic.types.Node =>
        b.sum(arg, undefined, undefined, undefined, condition);
      const productWhere = (
        arg: Semantic.types.Node,
        condition: Semantic.types.Node,
      ): Semantic.types.Node =>
        b.product(arg, undefined, undefined, undefined, condition);
      test.each([
        [
          'a limits node around ∑',
          [limits(char('∑'), lower, upper), char('i')],
          b.sum(i, i, num('1'), n),
        ],
        [
          'a limits node around Σ',
          [limits(char('Σ'), lower, upper), char('i')],
          b.sum(i, i, num('1'), n),
        ],
        [
          'a limits node around ∏',
          [limits(char('∏'), lower, upper), char('i')],
          b.product(i, i, num('1'), n),
        ],
        [
          'a limits node around Π',
          [limits(char('Π'), lower, upper), char('i')],
          b.product(i, i, num('1'), n),
        ],
        [
          '∑ followed by a subsup',
          [char('∑'), subsup(lower, [char('∞')]), char('i')],
          b.sum(i, i, num('1'), b.infinity()),
        ],
        [
          '∏ followed by a subsup',
          [char('∏'), subsup(lower, upper), char('i')],
          b.product(i, i, num('1'), n),
        ],
        [
          'the argument ends at the next +',
          [limits(char('∑'), lower, upper), ...util.row('2i+1').children],
          b.add([b.sum(b.mul([num('2'), i], true), i, num('1'), n), num('1')]),
        ],
        [
          'a sum after an operand is implicitly multiplied',
          [char('2'), limits(char('∑'), lower, upper), char('i')],
          b.mul([num('2'), b.sum(i, i, num('1'), n)], true),
        ],
        [
          'a sum after a ∑ char and an operand is implicitly multiplied',
          [char('2'), char('∑'), subsup(lower, upper), char('i')],
          b.mul([num('2'), b.sum(i, i, num('1'), n)], true),
        ],
        ['no limits', [char('∑'), char('i')], b.sum(i)],
        [
          'empty limits, as the editor creates them',
          [limits(char('∑'), [], []), char('i')],
          b.sum(i),
        ],
        [
          'a lone variable as the lower limit is the bound variable',
          [limits(char('∑'), [char('i')], []), char('a'), subsup([char('i')])],
          b.sum(b.identifier('a', i), i),
        ],
        [
          'a lone variable in a subsup after the ∏ char',
          [char('∏'), subsup([char('i')]), char('i')],
          b.product(i, i),
        ],
        [
          'any other lower limit is a condition',
          [limits(char('∑'), util.row('i<j').children, []), char('i')],
          sumWhere(i, b.lt([i, b.identifier('j')])),
        ],
        [
          'a lower bound without an upper one is a condition',
          [char('∏'), subsup(lower), char('i')],
          productWhere(i, b.eq([i, num('1')])),
        ],
      ])('%s', (_, children, expected) => {
        expect(strip(parser.parse(row(children)))).toEqual(strip(expected));
      });

      test.each([
        [
          'an upper limit without a lower one',
          [limits(char('∑'), [], upper), char('i')],
          "The lower limit of '∑' must be of the form 'i=…', where 'i' is a variable",
        ],
        [
          'a lower limit without a variable',
          [limits(char('∑'), [char('1')], upper), char('i')],
          "The lower limit of '∑' must be of the form 'i=…', where 'i' is a variable",
        ],
        [
          'no argument',
          [limits(char('∑'), lower, upper)],
          'Missing argument for ∑',
        ],
      ])('%s throws', (_, children, message) => {
        expect(() => parser.parse(row(children))).toThrow(message);
      });
    });

    describe('limits', () => {
      const lim = (...sub: string[]): types.CharNode[] => [
        char('lim'),
        subsup(sub.map((c) => char(c))),
      ];
      test.each([
        [
          'lim_{x→0} x',
          [...lim('x', '→', '0'), char('x')],
          b.limit(x, x, b.number('0'), 'both'),
        ],
        [
          'lim_{x→-1} x',
          [...lim('x', '→', '−', '1'), char('x')],
          b.limit(x, x, b.neg(b.number('1')), 'both'),
        ],
        [
          'lim_{x→0^+} x',
          [
            char('lim'),
            subsup([
              char('x'),
              char('→'),
              char('0'),
              subsup(undefined, [char('+')]),
            ]),
            char('x'),
          ],
          b.limit(x, x, b.number('0'), 'right'),
        ],
        [
          'lim_{x→0^-} x',
          [
            char('lim'),
            subsup([
              char('x'),
              char('→'),
              char('0'),
              subsup(undefined, [char('−')]),
            ]),
            char('x'),
          ],
          b.limit(x, x, b.number('0'), 'left'),
        ],
        [
          'a limits node around lim',
          [
            limits(util.row('lim'), [char('x'), char('→'), char('0')]),
            char('x'),
          ],
          b.limit(x, x, b.number('0'), 'both'),
        ],
        [
          'the argument ends at the next +',
          [...lim('x', '→', '0'), ...util.row('2x+1').children],
          b.add([
            b.limit(b.mul([num('2'), x], true), x, b.number('0'), 'both'),
            num('1'),
          ]),
        ],
      ])('%s', (_, children, expected) => {
        expect(strip(parser.parse(row(children)))).toEqual(strip(expected));
      });

      test.each([
        [
          'no subscript',
          [char('lim'), char('x')],
          "'lim' needs a subscript of the form 'x→a'",
        ],
        [
          'no arrow',
          [...lim('x', '=', '0'), char('x')],
          "The subscript of 'lim' must be of the form 'x→a'",
        ],
        [
          'no target',
          [...lim('x', '→'), char('x')],
          "The subscript of 'lim' must be of the form 'x→a'",
        ],
        [
          "a target that isn't a number",
          [...lim('x', '→', '∞'), char('x')],
          "A limit to something other than a number isn't supported yet",
        ],
        ['no argument', lim('x', '→', '0'), 'Missing argument for lim'],
      ])('%s throws', (_, children, message) => {
        expect(() => parser.parse(row(children))).toThrow(message);
      });
    });

    describe('max and min', () => {
      const a = b.identifier('a');
      const S = b.identifier('S');
      // `(…)` holding the given chars.
      const parens = (...chars: string[]): types.CharNode =>
        builders.delimited(
          chars.map((c) => char(c)),
          char('('),
          char(')'),
        );
      const sub = (...chars: string[]): types.CharNode =>
        subsup(chars.map((c) => char(c)));
      // the limits node for `max`, with the given chars in its lower limit
      const maxLimits = (...chars: string[]): types.CharNode =>
        limits(
          util.row('max'),
          chars.map((c) => char(c)),
        );

      test.each([
        // a list of arguments
        [
          'max(a, y, x)',
          [char('max'), parens('a', ',', 'y', ',', 'x')],
          b.max([a, y, x]),
        ],
        [
          'min(1, x)',
          [char('min'), parens('1', ',', 'x')],
          b.min([num('1'), x]),
        ],
        [
          'an arg that is an expression',
          [char('max'), parens('2', 'x', ',', 'x', '+', '1')],
          b.max([b.mul([num('2'), x], true), b.add([x, num('1')])]),
        ],
        [
          'a list in a list',
          [
            char('max'),
            builders.delimited(
              [char('max'), parens('a', ',', 'x'), char(','), char('y')],
              char('('),
              char(')'),
            ),
          ],
          b.max([b.max([a, x]), y]),
        ],
        // a single argument, e.g. a set
        ['max(S)', [char('max'), parens('S')], b.max([S])],
        ['max S', [char('max'), char('S')], b.max([S])],
        [
          'min 2x',
          [char('min'), char('2'), char('x')],
          b.min([b.mul([num('2'), x], true)]),
        ],
        [
          'a single arg ends at the next +',
          [char('max'), char('S'), char('+'), char('1')],
          b.add([b.max([S]), num('1')]),
        ],
        // the parens bind tightly
        [
          'max(a, x)^2',
          [char('max'), parens('a', ',', 'x'), subsup(undefined, [char('2')])],
          b.pow(b.max([a, x]), num('2')),
        ],
        [
          'max(a, x) + 1',
          [char('max'), parens('a', ',', 'x'), char('+'), char('1')],
          b.add([b.max([a, x]), num('1')]),
        ],
        [
          'max(a, x) - min(a, x)',
          [
            char('max'),
            parens('a', ',', 'x'),
            char('\u2212'),
            char('min'),
            parens('a', ',', 'x'),
          ],
          b.add([b.max([a, x]), b.neg(b.min([a, x]), true)]),
        ],
        [
          'implicit multiplication',
          [char('2'), char('max'), parens('a', ',', 'x')],
          b.mul([num('2'), b.max([a, x])], true),
        ],
        [
          'max ends the argument of a function',
          [char('sin'), char('x'), char('max'), parens('a', ',', 'x')],
          b.mul([b.sin(x), b.max([a, x])], true),
        ],
        // a subscript holding a condition
        [
          'max_{x ∈ S} x^2',
          [
            char('max'),
            sub('x', '\u2208', 'S'),
            char('x'),
            subsup(undefined, [char('2')]),
          ],
          b.max([b.pow(x, num('2'))], b.in(x, S)),
        ],
        [
          'min_{x<1} x',
          [char('min'), sub('x', '<', '1'), char('x')],
          b.min([x], b.lt([x, num('1')])),
        ],
        [
          'max_{n} a_n',
          [char('max'), sub('n'), char('a'), sub('n')],
          b.max([b.identifier('a', n)], n),
        ],
        [
          'the expression ends at the next +',
          [char('max'), sub('n'), ...util.row('2n+1').children],
          b.add([b.max([b.mul([num('2'), n], true)], n), num('1')]),
        ],
        // a limits node, which is what the editor inserts for \max and
        // \min and what Tex.parse makes for them
        [
          'a limits node with a condition',
          [
            maxLimits('x', '\u2208', 'S'),
            char('x'),
            subsup(undefined, [char('2')]),
          ],
          b.max([b.pow(x, num('2'))], b.in(x, S)),
        ],
        [
          'a limits node around min',
          [limits(util.row('min'), [char('n')]), char('n')],
          b.min([n], n),
        ],
        [
          'a limits node with an empty lower limit, as the editor creates it',
          [maxLimits(), parens('a', ',', 'x')],
          b.max([a, x]),
        ],
        [
          'a limits node with an empty lower limit and one argument',
          [maxLimits(), char('S')],
          b.max([S]),
        ],
        // typed one letter at a time
        ['typed maxx', util.row('maxx').children, b.max([x])],
        ['typed minx', util.row('minx').children, b.min([x])],
        [
          'typed max(a, x)',
          [...util.row('max').children, parens('a', ',', 'x')],
          b.max([a, x]),
        ],
        [
          'typed max with a subscript',
          [...util.row('max').children, sub('n'), char('n')],
          b.max([n], n),
        ],
        [
          'typed ymaxx',
          util.row('ymaxx').children,
          b.mul([y, b.max([x])], true),
        ],
      ])('%s', (_, children, expected) => {
        expect(strip(parser.parse(row(children)))).toEqual(strip(expected));
      });

      test('the location covers the name and the parens', () => {
        const ast = parser.parse(row([char('max'), parens('a', ',', 'x')]));
        expect(ast.loc).toEqual({ path: [], start: 0, end: 2 });
      });

      test('requireBackslash keeps typed max as letters', () => {
        expect(
          strip(parser.parse(util.row('maxx'), { requireBackslash: true })),
        ).toEqual(strip(b.mul([b.identifier('m'), a, x, x], true)));
      });

      test.each([
        ['no argument', [char('max')], 'Missing argument for max'],
        ['empty parens', [char('max'), parens()], 'Missing argument for max'],
        [
          'an operator instead of an argument',
          [char('min'), char('+'), char('1')],
          'Missing argument for min',
        ],
        [
          'a subscript with no expression',
          [char('max'), sub('x')],
          'Missing argument for max',
        ],
        [
          'an empty subscript',
          [char('max'), sub(), char('x')],
          "The subscript of 'max' can't be empty",
        ],
        [
          'a superscript',
          [char('max'), subsup(undefined, [char('2')]), char('x')],
          "'max' can't have a superscript",
        ],
        [
          'a limits node with an upper limit',
          [limits(util.row('max'), [char('n')], [char('2')]), char('x')],
          "'max' can't have a superscript",
        ],
        [
          'a limits node with a condition and no expression',
          [maxLimits('x')],
          'Missing argument for max',
        ],
      ])('%s throws', (_, children, message) => {
        expect(() => parser.parse(row(children))).toThrow(message);
      });
    });

    describe('mod and det', () => {
      test.each([
        ['x mod n', [char('x'), char('mod'), char('n')], b.mod(x, n)],
        [
          'mod binds like ÷',
          [
            ...util.row('2x').children,
            char('mod'),
            ...util.row('n+1').children,
          ],
          b.add([b.mod(b.mul([num('2'), x], true), n), num('1')]),
        ],
        [
          'mod is left associative',
          [char('x'), char('mod'), char('y'), char('mod'), char('n')],
          b.mod(b.mod(x, y), n),
        ],
        ['det A', [char('det'), char('A')], b.determinant(A)],
      ])('%s', (_, children, expected) => {
        expect(strip(parser.parse(row(children)))).toEqual(strip(expected));
      });

      test('mod without a left operand throws', () => {
        expect(() => parser.parse(row([char('mod'), char('n')]))).toThrow(
          'Missing left operand for mod',
        );
      });
    });

    describe('unsupported symbols', () => {
      test.each([
        ['an arrow', util.row('x→y').children, "'→' isn't supported yet"],
        [
          'an arrow at the start',
          util.row('→y').children,
          "'→' isn't supported yet",
        ],
        [
          'a named function',
          [char('gcd'), char('x')],
          "'gcd' isn't supported yet",
        ],
        [
          'an accent',
          [builders.accent([char('v')], AccentType.Vec)],
          "'\\vec' isn't supported yet",
        ],
        [
          'an accent after an operand',
          [char('a'), builders.accent([char('v')], AccentType.Vec)],
          "'\\vec' isn't supported yet",
        ],
        ['an integral', util.row('∫x').children, "'∫' isn't supported yet"],
        [
          '/',
          util.row('x/y').children,
          "'/' isn't supported yet, use a fraction (\\frac in TeX) instead",
        ],
      ])('%s throws', (_, children, message) => {
        expect(() => parser.parse(row(children))).toThrow(message);
      });
    });
  });
});

describe('functions and constants', () => {
  // A row from text, where `(…)` is a pair of delimiters, `[a|b]` is the
  // fraction a/b, and `^c` and `_c` are a superscript and a subscript of one
  // char.
  const toRow = (text: string): types.CharRow => {
    const children: types.CharNode[] = [];
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (c === '[') {
        let end = i;
        let bar = -1;
        for (let depth = 0; end < text.length; end++) {
          depth += text[end] === '[' ? 1 : text[end] === ']' ? -1 : 0;
          if (depth === 1 && text[end] === '|') {
            bar = end;
          }
          if (depth === 0) {
            break;
          }
        }
        children.push(
          builders.frac(
            toRow(text.slice(i + 1, bar)).children,
            toRow(text.slice(bar + 1, end)).children,
          ),
        );
        i = end;
      } else if (c === '(') {
        let end = i;
        for (let depth = 0; end < text.length; end++) {
          depth += text[end] === '(' ? 1 : text[end] === ')' ? -1 : 0;
          if (depth === 0) {
            break;
          }
        }
        children.push(
          builders.delimited(
            toRow(text.slice(i + 1, end)).children,
            char('('),
            char(')'),
          ),
        );
        i = end;
      } else if (c === '^' || c === '_') {
        const script = [char(text[i + 1])];
        children.push(
          c === '^' ? subsup(undefined, script) : subsup(script, undefined),
        );
        i++;
      } else {
        children.push(char(c));
      }
    }
    return row(children);
  };
  const parse = (
    input: string,
    options: parser.ParseOptions = {},
  ): Semantic.types.Node => parser.parse(toRow(input), options);

  test('a listed letter followed by parentheses is a function', () => {
    expect(parse('f(x)=x^2', { functions: ['f'] })).toMatchInlineSnapshot(`
      (Equals
        (func f x)
        (Power :base x :exp 2))
    `);
  });

  test('a function can take several arguments', () => {
    expect(parse('f(x,y)', { functions: ['f'] })).toMatchInlineSnapshot(
      `(func f x y)`,
    );
  });

  test('a function in a sum or a power', () => {
    expect(parse('g(t)+g(2t)', { functions: ['g'] })).toMatchInlineSnapshot(`
      (Add
        (func g t)
        (func g (mul.imp 2 t)))
    `);
    expect(parse('f(x)^2', { functions: ['f'] })).toMatchInlineSnapshot(`
      (Power
        :base (func f x)
        :exp 2)
    `);
  });

  test('a letter that is not listed is a product', () => {
    expect(parse('a(x)=6', { functions: ['f'] })).toMatchInlineSnapshot(`
      (Equals
        (mul.imp a x)
        6)
    `);
    expect(parse('f(x)')).toMatchInlineSnapshot(`(mul.imp f x)`);
  });

  test('a function of a function', () => {
    expect(parse('f(g(x))', { functions: ['f', 'g'] })).toMatchInlineSnapshot(
      `(func f (func g x))`,
    );
  });

  test('a listed letter without parentheses is a variable', () => {
    expect(parse('fx', { functions: ['f'] })).toMatchInlineSnapshot(
      `(mul.imp f x)`,
    );
  });

  test('a listed constant is a constant', () => {
    const base = (node: Semantic.types.Node): string =>
      node.type === NodeType.Power ? node.base.type : node.type;
    expect(base(parse('e^x', { constants: ['e'] }))).toBe('E');
    expect(base(parse('e^x'))).toBe(NodeType.Identifier);
    expect(base(parse('e_1', { constants: ['e'] }))).toBe(NodeType.Identifier);
  });

  test('a letter in both lists is a function before parentheses', () => {
    const options = { functions: ['e'], constants: ['e'] } as const;
    expect(parse('e(x)', options)).toMatchInlineSnapshot(`(func e x)`);
    const power = parse('e^x', options);
    expect(power.type === NodeType.Power && power.base.type).toBe('E');
  });

  describe('derivatives', () => {
    const on = { derivatives: true, functions: ['f'] } as const;

    test('dy/dx and d²y/dx²', () => {
      expect(parse('[dy|dx]', on)).toMatchInlineSnapshot(
        `(Derivative :arg y :bvar x :degree 1)`,
      );
      expect(parse('[d^2y|dx^2]', on)).toMatchInlineSnapshot(
        `(Derivative :arg y :bvar x :degree 2)`,
      );
      expect(parse('[df|dx]=2x', on)).toMatchInlineSnapshot(`
        (Equals
          (Derivative :arg f :bvar x :degree 1)
          (mul.imp 2 x))
      `);
    });

    test('d/dx applies to the parentheses after it', () => {
      expect(parse('[d|dx](x^2+1)', on)).toMatchInlineSnapshot(`
        (Derivative
          :arg (Add
            (Power :base x :exp 2)
            1)
          :bvar x
          :degree 1)
      `);
      expect(parse('y=3[d|dt](t^2)+1', on)).toMatchInlineSnapshot(`
        (Equals
          y
          (Add
            (mul.imp
              3
              (Derivative
                :arg (Power :base t :exp 2)
                :bvar t
                :degree 1))
            1))
      `);
      expect(parse('[d|dx](f(x))', on)).toMatchInlineSnapshot(`
        (Derivative
          :arg (func f x)
          :bvar x
          :degree 1)
      `);
      expect(parse('[d^2|dx^2](x^3)', on)).toMatchInlineSnapshot(`
        (Derivative
          :arg (Power :base x :exp 3)
          :bvar x
          :degree 2)
      `);
    });

    test('d/dx applies to the rest of the product without parentheses', () => {
      expect(parse('[d|dx]x^2y', on)).toMatchInlineSnapshot(`
        (Derivative
          :arg (mul.imp
            (Power :base x :exp 2)
            y)
          :bvar x
          :degree 1)
      `);
      expect(parse('[d|dx]x^2', on)).toMatchInlineSnapshot(`
        (Derivative
          :arg (Power :base x :exp 2)
          :bvar x
          :degree 1)
      `);
    });

    test('an expression after the d in the numerator', () => {
      expect(parse('[d(x^2)|dx]', on)).toMatchInlineSnapshot(`
        (Derivative
          :arg (Power :base x :exp 2)
          :bvar x
          :degree 1)
      `);
    });

    test('partial derivatives', () => {
      expect(parse('[\u2202z|\u2202x]', on)).toMatchInlineSnapshot(
        `(PartialDerivative :arg z :bvars (x) :degrees (1))`,
      );
      expect(parse('[\u2202|\u2202x](x^2y)', on)).toMatchInlineSnapshot(`
        (PartialDerivative
          :arg (mul.imp
            (Power :base x :exp 2)
            y)
          :bvars (x)
          :degrees (1))
      `);
      expect(parse('[\u2202^2z|\u2202x\u2202y]', on)).toMatchInlineSnapshot(
        `(PartialDerivative :arg z :bvars (x y) :degrees (1 1))`,
      );
    });

    test('other fractions stay fractions', () => {
      for (const input of [
        '[1|x]',
        '[x|dx]',
        '[dy|x]',
        '[dy|xd]',
        '[dy|d2]',
        '[d^ny|dx^n]',
        '[d^2y|dxdt]',
      ]) {
        expect(parse(input, on).type).toBe(NodeType.Div);
      }
    });

    test('orders that do not match are a fraction', () => {
      expect(parse('[d^2y|dx]', on)).toMatchInlineSnapshot(`
        (Div
          (mul.imp
            (Power :base d :exp 2)
            y)
          (mul.imp d x))
      `);
      expect(parse('[dy|dxdt]', on)).toMatchInlineSnapshot(`
        (Div
          (mul.imp d y)
          (mul.imp d x d t))
      `);
    });

    test('without the option, d is a variable and \u2202 throws', () => {
      expect(parse('[dy|dx]')).toMatchInlineSnapshot(`
        (Div
          (mul.imp d y)
          (mul.imp d x))
      `);
      expect(() => parse('[\u2202z|\u2202x]')).toThrow(
        "'\u2202' isn't supported yet",
      );
    });

    test('d/dx with nothing after it throws', () => {
      expect(() => parse('[d|dx]', on)).toThrow(
        'A derivative operator such as d/dx needs something after it',
      );
      expect(() => parse('\u2202x', on)).toThrow(
        "'\u2202' isn't supported yet",
      );
    });
  });
});
