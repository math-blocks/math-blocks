import * as Editor from '@math-blocks/editor';
import * as Semantic from '@math-blocks/semantic';

import { parse as texParse } from '../parser';
import { print as texPrint } from '../printer';

const { builders: b } = Semantic;

// Parses TeX all the way to a semantic tree: TeX -> editor tree -> semantic tree.
const parse = (tex: string): Semantic.types.Node => Editor.parse(texParse(tex));

// Removes `id` and `loc` so that trees built by the parser and by builders
// can be compared with `toEqual`, which gives a readable diff on failure.
const strip = (node: Semantic.types.Node): unknown =>
  JSON.parse(
    JSON.stringify(node, (key, value) =>
      key === 'id' || key === 'loc' ? undefined : value,
    ),
  );

// Prints a semantic tree as TeX: semantic tree -> editor tree -> TeX.
const print = (node: Semantic.types.Node): string =>
  texPrint(Editor.print(node));

const expectParse = (tex: string, expected: Semantic.types.Node): void => {
  expect(strip(parse(tex))).toEqual(strip(expected));
};

const a = b.identifier('a');
const x = b.identifier('x');
const y = b.identifier('y');
const z = b.identifier('z');
const num = (value: string): Semantic.types.Node => b.number(value);

describe('Editor.parse(Tex.parse(...))', () => {
  describe('subtraction and negation', () => {
    test('a-b', () => {
      expectParse('a-b', b.add([a, b.neg(b.identifier('b'), true)]));
    });

    test('a−b (minus sign)', () => {
      expectParse('a−b', b.add([a, b.neg(b.identifier('b'), true)]));
    });

    test('2x+5-5=10-5', () => {
      expectParse(
        '2x+5-5=10-5',
        b.eq([
          b.add([
            b.mul([b.number('2'), x], true),
            b.number('5'),
            b.neg(b.number('5'), true),
          ]),
          b.add([b.number('10'), b.neg(b.number('5'), true)]),
        ]),
      );
    });

    test('-3x+4=-2', () => {
      expectParse(
        '-3x+4=-2',
        b.eq([
          b.add([b.neg(b.mul([b.number('3'), x], true)), b.number('4')]),
          b.neg(b.number('2')),
        ]),
      );
    });

    test('a--b', () => {
      expectParse('a--b', b.add([a, b.neg(b.neg(b.identifier('b')), true)]));
    });

    test('\\frac{x-1}{2}', () => {
      expectParse(
        '\\frac{x-1}{2}',
        b.div(b.add([x, b.neg(b.number('1'), true)]), b.number('2')),
      );
    });
  });

  describe('spacing', () => {
    test("spaces don't change the math", () => {
      expectParse(
        '2x\\,+\\;y\\quad=\\qquad z~\\hspace{0.0417em}',
        b.eq([b.add([b.mul([num('2'), x], true), y]), z]),
      );
    });
  });

  describe('unrecognized chars', () => {
    test('throws instead of dropping them', () => {
      expect(() => parse('a?b')).toThrow("Unexpected character '?'");
    });
  });

  describe('TeX from math input fields', () => {
    describe('\\div', () => {
      test('x\\div2=3', () => {
        expectParse('x\\div2=3', b.eq([b.div(x, num('2')), num('3')]));
      });

      test('is left associative', () => {
        expectParse('a\\div x\\div y', b.div(b.div(a, x), y));
      });

      test('has the same precedence as \\times', () => {
        expectParse('a\\times x\\div y', b.div(b.mul([a, x], false), y));
        expectParse('a\\div x\\times y', b.mul([b.div(a, x), y], false));
      });

      test('binds less tightly than implicit multiplication', () => {
        expectParse('6\\div 2x', b.div(num('6'), b.mul([num('2'), x], true)));
      });

      test('binds more tightly than addition', () => {
        expectParse('1+x\\div2', b.add([num('1'), b.div(x, num('2'))]));
      });
    });

    describe('\\ne', () => {
      test('x\\ne 5', () => {
        expectParse('x\\ne 5', b.neq([x, num('5')]));
      });

      test('x\\neq 5', () => {
        expectParse('x\\neq 5', b.neq([x, num('5')]));
      });
    });

    describe('\\approx', () => {
      test('x\\approx 9.14', () => {
        expectParse('x\\approx 9.14', b.approx([x, num('9.14')]));
      });
    });

    describe('\\pi', () => {
      test('2\\pi r', () => {
        expectParse(
          '2\\pi r',
          b.mul([num('2'), b.pi(), b.identifier('r')], true),
        );
      });

      test('\\pi alone', () => {
        expectParse('\\pi', b.pi());
      });
    });

    describe('degrees', () => {
      const deg = (value: string): Semantic.types.Node =>
        b.quantity(num(value), 'degree');

      test.each(['30°', '30^\\circ', '30^{\\circ}', '30\\degree'])(
        '%s is 30 degrees',
        (tex) => {
          expectParse(tex, deg('30'));
        },
      );

      test('\\sin 30^\\circ', () => {
        expectParse('\\sin 30^\\circ', b.sin(deg('30')));
      });

      test('\\sin 30^\\circ\\cos 60^\\circ', () => {
        expectParse(
          '\\sin 30^\\circ\\cos 60^\\circ',
          b.mul([b.sin(deg('30')), b.cos(deg('60'))], true),
        );
      });

      test('-30^\\circ is the negation of 30°', () => {
        expectParse('-30^\\circ', b.neg(deg('30')));
      });

      test('2x^\\circ applies the unit to x', () => {
        expectParse(
          '2x^\\circ',
          b.mul([num('2'), b.quantity(x, 'degree')], true),
        );
      });

      test('x+30^\\circ', () => {
        expectParse('x+30^\\circ', b.add([x, deg('30')]));
      });

      test('(x+30)^\\circ applies the unit to the sum', () => {
        expectParse(
          '(x+30)^\\circ',
          b.quantity(b.add([x, num('30')]), 'degree'),
        );
      });

      test('a value with two units throws', () => {
        expect(() => parse('30^\\circ^\\circ')).toThrow(
          'A value can only have one unit',
        );
      });

      // The solver can tell degrees from radians from the tree alone.
      test.each([
        ['\\sin 30^\\circ', 'degree'],
        ['\\sin(-45^\\circ)', 'degree'],
        ['\\sin\\left(\\frac{3\\pi}{2}\\right)', 'radian'],
        ['\\sin\\left(\\frac{3}{2}\\pi\\right)', 'radian'],
        ['\\cos\\frac{\\pi}{6}', 'radian'],
        ['\\tan 2\\pi', 'radian'],
        ['\\sin\\left(\\frac{\\pi}{6}+2k\\pi\\right)', 'radian'],
        ['\\sin x', undefined],
      ])('the angle in %s is in %s', (tex, unit) => {
        const node = parse(tex);
        if (!('arg' in node)) {
          throw new Error(`${tex} has no arg`);
        }
        expect(Semantic.util.getAngleUnit(node.arg)).toEqual(unit);
      });

      test('a multiple of π is a plain number with multiplesOfPi: number', () => {
        const node = parse('\\sin\\left(\\frac{3\\pi}{2}\\right)');
        if (!('arg' in node)) {
          throw new Error('\\sin(3π/2) has no arg');
        }
        expect(Semantic.util.getAngleUnit(node.arg)).toEqual('radian');
        expect(
          Semantic.util.getAngleUnit(node.arg, { multiplesOfPi: 'number' }),
        ).toBeUndefined();
      });
    });

    describe('other greek letters are identifiers', () => {
      test('2\\theta', () => {
        expectParse('2\\theta', b.mul([num('2'), b.identifier('θ')], true));
      });
    });

    describe('named functions', () => {
      test('\\log x', () => {
        expectParse('\\log x', b.log(num('10'), x));
      });

      test('\\log_2 x', () => {
        expectParse('\\log_2 x', b.log(num('2'), x));
      });

      test('\\ln x', () => {
        expectParse('\\ln x', b.ln(x));
      });

      test('\\sin x', () => {
        expectParse('\\sin x', b.sin(x));
      });

      test('\\cos x, \\tan x, \\cot x, \\sec x, \\csc x', () => {
        expectParse('\\cos x', b.cos(x));
        expectParse('\\tan x', b.tan(x));
        expectParse('\\cot x', b.cot(x));
        expectParse('\\sec x', b.sec(x));
        expectParse('\\csc x', b.csc(x));
      });

      test('\\arcsin x', () => {
        expectParse('\\arcsin x', b.arcsin(x));
      });

      test.each([
        ['\\sinh x', b.sinh(x)],
        ['\\cosh x', b.cosh(x)],
        ['\\tanh x', b.tanh(x)],
        ['\\coth x', b.coth(x)],
        ['\\sech x', b.sech(x)],
        ['\\csch x', b.csch(x)],
        ['\\arcsinh x', b.arcsinh(x)],
        ['\\arccosh x', b.arccosh(x)],
        ['\\arctanh x', b.arctanh(x)],
        ['\\arccoth x', b.arccoth(x)],
        ['\\arcsech x', b.arcsech(x)],
        ['\\arccsch x', b.arccsch(x)],
        ['\\sinh^{-1} x', b.arcsinh(x)],
        ['\\tanh^{-1} x', b.arctanh(x)],
        ['\\cosh^2 x', b.pow(b.cosh(x), num('2'))],
        ['\\sinh 2x', b.sinh(b.mul([num('2'), x], true))],
      ])('%s', (tex, expected) => {
        expectParse(tex, expected);
      });

      test('\\sin hx is still sin of h times x', () => {
        expectParse('\\sin hx', b.sin(b.mul([b.identifier('h'), x], true)));
      });

      test('\\sin(x)', () => {
        expectParse('\\sin(x)', b.sin(x));
        expectParse('\\sin\\left(x\\right)', b.sin(x));
      });

      test('\\sin 2x applies sin to 2x', () => {
        expectParse('\\sin 2x', b.sin(b.mul([num('2'), x], true)));
      });

      test('\\sin x^2 applies sin to x^2', () => {
        expectParse('\\sin x^2', b.sin(b.pow(x, num('2'))));
      });

      test('\\sin x + 1', () => {
        expectParse('\\sin x + 1', b.add([b.sin(x), num('1')]));
      });

      test('\\sin x \\cos x', () => {
        expectParse('\\sin x \\cos x', b.mul([b.sin(x), b.cos(x)], true));
      });

      test('2x\\sin x', () => {
        expectParse('2x\\sin x', b.mul([num('2'), x, b.sin(x)], true));
      });

      // A leading minus negates the whole implicit product, like `-xy` is
      // `-(xy)`, rather than splitting it before the function.
      test('-x\\sin x negates x sin(x)', () => {
        expectParse('-xy', b.neg(b.mul([x, y], true)));
        expectParse('-x\\sin x', b.neg(b.mul([x, b.sin(x)], true)));
      });

      test('-2x\\sin x negates 2x sin(x)', () => {
        expectParse('-2x\\sin x', b.neg(b.mul([num('2'), x, b.sin(x)], true)));
      });

      test('-\\sin x \\cos x negates sin(x) cos(x)', () => {
        expectParse('-\\sin x', b.neg(b.sin(x)));
        expectParse(
          '-\\sin x \\cos x',
          b.neg(b.mul([b.sin(x), b.cos(x)], true)),
        );
      });

      test('2-x\\sin x', () => {
        expectParse(
          '2-x\\sin x',
          b.add([num('2'), b.neg(b.mul([x, b.sin(x)], true), true)]),
        );
      });

      test('\\sin^2 x', () => {
        expectParse('\\sin^2 x', b.pow(b.sin(x), num('2')));
      });

      test('2\\sin x=1', () => {
        expectParse(
          '2\\sin x=1',
          b.eq([b.mul([num('2'), b.sin(x)], true), num('1')]),
        );
      });

      test('a function with no argument throws', () => {
        expect(() => parse('\\sin')).toThrow('Missing argument for sin');
        expect(() => parse('\\sin+1')).toThrow('Missing argument for sin');
      });

      test('an unsupported function throws', () => {
        expect(() => parse('\\gcd x')).toThrow("'gcd' isn't supported yet");
      });

      test('a subscript on a function other than log throws', () => {
        expect(() => parse('\\sin_2 x')).toThrow(
          'Only log can have a subscript, not sin',
        );
      });
    });

    describe('inverse trig functions', () => {
      test('\\sin^{-1} x', () => {
        expectParse('\\sin^{-1} x', b.arcsin(x));
      });

      test('\\cos^{-1}x and \\tan^-1 x', () => {
        expectParse('\\cos^{-1}x', b.arccos(x));
        expectParse('\\tan^-1 x', b.arctan(x));
      });

      test('\\ln^{-1} x is a power, since ln has no inverse here', () => {
        expectParse('\\ln^{-1} x', b.pow(b.ln(x), b.neg(num('1'))));
      });
    });

    describe('bare parentheses', () => {
      test('(a)', () => {
        expectParse('(a)', b.parens(a));
      });

      test('2*(x-1)', () => {
        expectParse(
          '2*(x-1)',
          b.mul([num('2'), b.add([x, b.neg(num('1'), true)])], false),
        );
      });

      test('2(x+1)', () => {
        expectParse('2(x+1)', b.mul([num('2'), b.add([x, num('1')])], true));
      });

      test('nested parens', () => {
        expectParse(
          '((x+1)(x-1))',
          b.parens(
            b.mul(
              [b.add([x, num('1')]), b.add([x, b.neg(num('1'), true)])],
              true,
            ),
          ),
        );
      });

      test('an unmatched paren throws', () => {
        expect(() => parse('(x+1')).toThrow();
        expect(() => parse('x+1)')).toThrow();
      });
    });

    describe('empty input', () => {
      test('throws a clear error', () => {
        expect(() => parse('')).toThrow('Empty input');
        expect(() => parse('   ')).toThrow('Empty input');
      });
    });

    describe('negative exponents without braces', () => {
      test('x^-2', () => {
        expectParse('x^-2', b.pow(x, b.neg(num('2'))));
      });

      test('x^{-2}', () => {
        expectParse('x^{-2}', b.pow(x, b.neg(num('2'))));
      });
    });

    describe('exponents are right associative', () => {
      test('x^y^z', () => {
        expectParse('x^y^z', b.pow(x, b.pow(y, z)));
      });

      test('2^3^4^5', () => {
        expectParse(
          '2^3^4^5',
          b.pow(num('2'), b.pow(num('3'), b.pow(num('4'), num('5')))),
        );
      });

      test('x^{y^z}', () => {
        expectParse('x^{y^z}', b.pow(x, b.pow(y, z)));
      });
    });

    describe('chained equations', () => {
      test('2x=5=100 is a single Equals node with three args', () => {
        expectParse(
          '2x=5=100',
          b.eq([b.mul([num('2'), x], true), num('5'), num('100')]),
        );
      });
    });

    describe('absolute value', () => {
      test('|x|', () => {
        expectParse('|x|', b.abs(x));
      });

      test('\\left|x\\right|', () => {
        expectParse('\\left|x\\right|', b.abs(x));
      });

      test('|x-1|+2', () => {
        expectParse(
          '|x-1|+2',
          b.add([b.abs(b.add([x, b.neg(num('1'), true)])), num('2')]),
        );
      });

      test('2|x|', () => {
        expectParse('2|x|', b.mul([num('2'), b.abs(x)], true));
      });

      test('|a|-|x|', () => {
        expectParse('|a|-|x|', b.add([b.abs(a), b.neg(b.abs(x), true)]));
      });

      test('||x|-1|', () => {
        expectParse('||x|-1|', b.abs(b.add([b.abs(x), b.neg(num('1'), true)])));
      });

      test('an unmatched bar throws', () => {
        expect(() => parse('|x')).toThrow("Unexpected character '|'");
      });

      test('mismatched delimiters throw', () => {
        expect(() => parse('\\left(x\\right|')).toThrow(
          'Mismatched delimiters',
        );
      });
    });
  });

  describe('round trips through the printers', () => {
    test.each([
      ['x>y', 'x\\gt y'],
      ['x<y', 'x\\lt y'],
      ['x\\le y', 'x\\leq y'],
      ['x\\ge y', 'x\\geq y'],
      ['x\\ne y', 'x\\neq y'],
      ['x\\approx 9.14', 'x\\approx9.14'],
      ['2\\pi r', '2\\pi r'],
      ['\\pi', '\\pi'],
      ['\\sqrt{x}', '\\sqrt{x}'],
      ['\\sqrt[3]{x}', '\\sqrt[3]{x}'],
      ['\\sqrt{x+1}+2', '\\sqrt{x+1}+2'],
      ['|x|', '\\left|x\\right|'],
      ['|x-1|+2', '\\left|x-1\\right|+2'],
      ['a-b', 'a-b'],
      ['x^-2', 'x^{-2}'],
      ['30\\degree', '30^{\\circ}'],
      ['30^\\circ', '30^{\\circ}'],
      ['-45^{\\circ}', '-45^{\\circ}'],
      ['(x+30)^\\circ', '\\left(x+30\\right)^{\\circ}'],
      ['\\frac{3\\pi}{2}', '\\frac{3\\pi}{2}'],
    ])('%s prints as %s and re-parses to the same tree', (tex, expected) => {
      const node = parse(tex);
      const printed = print(node);
      expect(printed).toEqual(expected);
      expect(strip(parse(printed))).toEqual(strip(node));
    });
  });

  // Editor.print doesn't handle Max and Min, or named functions in general,
  // yet, so these only round trip through Tex.print of the editor tree.
  describe('max and min round trip through Tex.print', () => {
    test.each([
      ['\\max(a, b, c)', '\\max\\left(a,b,c\\right)'],
      ['\\min A', '\\min A'],
      ['\\min_{x\\in A} x^2', '\\min_{x\\in A}x^{2}'],
      ['\\max_{n} a_n', '\\max_{n}a_{n}'],
    ])('%s prints as %s and re-parses to the same tree', (tex, expected) => {
      const printed = texPrint(texParse(tex));
      expect(printed).toEqual(expected);
      expect(strip(parse(printed))).toEqual(strip(parse(tex)));
    });
  });

  describe('ellipses print as low or centred dots by context', () => {
    test.each([
      ['1,2,\\ldots,n', '1, 2, \\ldots, n'],
      ['1,2,\\cdots,n', '1, 2, \\ldots, n'],
      ['1+2+\\ldots+n', '1+2+\\cdots+n'],
      ['1+2+\\cdots+n', '1+2+\\cdots+n'],
      ['a=\\ldots', 'a=\\cdots'],
      ['\\ldots', '\\ldots'],
    ])('%s prints as %s', (tex, expected) => {
      const node = parse(tex);
      const printed = print(node);
      expect(printed).toEqual(expected);
      expect(strip(parse(printed))).toEqual(strip(node));
    });
  });

  describe('symbols', () => {
    const A = b.identifier('A');
    const B = b.identifier('B');
    const i = b.identifier('i');
    const n = b.identifier('n');

    test('\\sum_{i=0}^{\\infty} i parses with its limits', () => {
      expectParse(
        '\\sum_{i=0}^{\\infty} i',
        b.sum(i, i, num('0'), b.infinity()),
      );
    });

    test.each([
      // constants
      ['\\infty', b.infinity()],
      ['-\\infty', b.neg(b.infinity())],
      ['2\\infty', b.mul([num('2'), b.infinity()], true)],
      ['x^\\infty', b.pow(x, b.infinity())],
      ['x<\\infty', b.lt([x, b.infinity()])],
      ['\\emptyset', b.emptyset()],
      ['\\N', b.naturals()],
      ['\\naturals', b.naturals()],
      ['\\Z', b.integers()],
      ['\\integers', b.integers()],
      ['\\Q', b.rationals()],
      ['\\rationals', b.rationals()],
      ['\\R', b.reals()],
      ['\\reals', b.reals()],
      ['\\C', b.complexes()],
      ['\\complex', b.complexes()],

      // \pm and \mp
      ['x\\pm y', b.plusminus([x, y])],
      ['x\\mp y', b.minusplus([x, y])],
      ['\\pm x', b.unaryplusminus(x)],
      ['\\mp x', b.unaryminusplus(x)],
      ['x+y\\mp z', b.add([x, y, b.unaryminusplus(z)])],

      // set membership
      ['x\\in A', b.in(x, A)],
      ['x\\isin A', b.in(x, A)],
      ['x\\notin A', b.notin(x, A)],
      ['A\\ni x', b.in(x, A)],
      ['A\\contains x', b.in(x, A)],
      ['A\\notni x', b.notin(x, A)],
      ['A\\notcontains x', b.notin(x, A)],
      ['x\\in\\R', b.in(x, b.reals())],

      // subsets: \subseteq allows equal sets and \subset doesn't
      ['A\\subseteq B', b.subset([A, B])],
      ['A\\subeq B', b.subset([A, B])],
      ['A\\subset B', b.propersubset([A, B])],
      ['A\\sub B', b.propersubset([A, B])],
      ['A\\supseteq B', b.superset([A, B])],
      ['A\\supeq B', b.superset([A, B])],
      ['A\\supset B', b.propersuperset([A, B])],
      ['A\\sup B', b.propersuperset([A, B])],
      ['A\\superset B', b.propersuperset([A, B])],
      [
        '\\N\\subset\\Z\\subset\\Q',
        b.propersubset([b.naturals(), b.integers(), b.rationals()]),
      ],

      // union and intersection
      ['A\\cup B', b.union([A, B])],
      ['A\\cap B', b.intersection([A, B])],
      ['A\\cup B\\cap C', b.union([A, b.intersection([B, b.identifier('C')])])],
      ['x\\notin A\\cup B', b.notin(x, b.union([A, B]))],
      ['A\\cap B=\\emptyset', b.eq([b.intersection([A, B]), b.emptyset()])],

      // ellipses
      ['1+\\cdots+n', b.add([num('1'), b.ellipsis(), n])],
      ['1,2,\\ldots,n', b.sequence([num('1'), num('2'), b.ellipsis(), n])],

      // sums and products
      ['\\sum_{i=1}^{n} i', b.sum(i, i, num('1'), n)],
      ['\\sum_{i=1}^n i^2', b.sum(b.pow(i, num('2')), i, num('1'), n)],
      ['\\prod_{i=1}^{n} i', b.product(i, i, num('1'), n)],
      // sums and products without full limits
      ['\\sum x', b.sum(x)],
      ['\\sum x^2', b.sum(b.pow(x, num('2')))],
      ['\\sum xy', b.sum(b.mul([x, y], true))],
      ['\\frac{\\sum x}{n}', b.div(b.sum(x), n)],
      ['\\sum_i a_i', b.sum(b.identifier('a', i), i)],
      ['\\prod_i a_i', b.product(b.identifier('a', i), i)],
      [
        '\\sum_{x\\in S} x',
        b.sum(x, undefined, undefined, undefined, b.in(x, b.identifier('S'))),
      ],
      [
        '\\sum_{i<j} a_i',
        b.sum(
          b.identifier('a', i),
          undefined,
          undefined,
          undefined,
          b.lt([i, b.identifier('j')]),
        ),
      ],
      [
        '\\sum_{i=1} i',
        b.sum(i, undefined, undefined, undefined, b.eq([i, num('1')])),
      ],
      ['\\prod_{i=1}^{\\infty} i', b.product(i, i, num('1'), b.infinity())],
      [
        '\\sum_{i=1}^n 2i+1',
        b.add([b.sum(b.mul([num('2'), i], true), i, num('1'), n), num('1')]),
      ],
      ['2\\sum_{i=1}^n i', b.mul([num('2'), b.sum(i, i, num('1'), n)], true)],
      ['\\sum_{i=1}^n \\frac{1}{i}', b.sum(b.div(num('1'), i), i, num('1'), n)],

      // limits
      [
        '\\lim_{x\\to 0} \\frac{1}{x}',
        b.limit(b.div(num('1'), x), x, b.number('0'), 'both'),
      ],
      ['\\lim_{x\\rightarrow 0} x', b.limit(x, x, b.number('0'), 'both')],
      ['\\lim_{x\\to -1} x', b.limit(x, x, b.neg(b.number('1')), 'both')],
      ['\\lim_{x\\to 0^{+}} x', b.limit(x, x, b.number('0'), 'right')],
      ['\\lim_{x\\to 0^{-}} x', b.limit(x, x, b.number('0'), 'left')],

      // max and min with a list of arguments
      ['\\max(a, b, c)', b.max([a, b.identifier('b'), b.identifier('c')])],
      ['\\min(1, x)', b.min([num('1'), x])],
      ['\\max\\left(x, y\\right)', b.max([x, y])],
      ['\\max(x, y)+1', b.add([b.max([x, y]), num('1')])],
      ['\\max(x, y)^2', b.pow(b.max([x, y]), num('2'))],
      ['2\\min(x, y)', b.mul([num('2'), b.min([x, y])], true)],
      ['\\max(\\min(x, y), z)', b.max([b.min([x, y]), z])],
      // max and min of a single argument, e.g. a set
      ['\\max(A)', b.max([A])],
      ['\\max A', b.max([A])],
      ['\\min A+1', b.add([b.min([A]), num('1')])],
      // an empty subscript is the same as none, as in TeX
      ['\\max_{} A', b.max([A])],
      // max and min with a condition in their subscript
      ['\\max_{x\\in A} x^2', b.max([b.pow(x, num('2'))], b.in(x, A))],
      [
        '\\max_{x \\in A} f(x)',
        b.max([b.mul([b.identifier('f'), x], true)], b.in(x, A)),
      ],
      [
        // `0 \le x \le 1` is parsed as `(0 ≤ x) ≤ 1`, see LessThanOrEquals.
        '\\min_{0 \\le x \\le 1} x^2',
        b.min([b.pow(x, num('2'))], b.lte([b.lte([num('0'), x]), num('1')])),
      ],
      ['\\max_{n} a_n', b.max([b.identifier('a', n)], n)],
      [
        '\\max_{i} 2i+1',
        b.add([b.max([b.mul([num('2'), i], true)], i), num('1')]),
      ],

      // mod and det
      ['a\\mod n', b.mod(a, n)],
      ['7\\mod 3=1', b.eq([b.mod(num('7'), num('3')), num('1')])],
      ['\\det A', b.determinant(A)],
      ['\\det(A)', b.determinant(A)],
    ])('%s', (tex, expected) => {
      expectParse(tex, expected);
    });

    test.each([
      // arrows
      ['x\\to y', "'→' isn't supported yet"],
      ['x\\rightarrow y', "'→' isn't supported yet"],
      ['x\\leftarrow y', "'←' isn't supported yet"],
      ['x\\uparrow', "'↑' isn't supported yet"],
      ['x\\downarrow', "'↓' isn't supported yet"],

      // number sets without a semantic node
      ['\\H', "'ℍ' isn't supported yet"],
      ['\\P', "'ℙ' isn't supported yet"],

      // integrals
      ['\\int x', "'∫' isn't supported yet"],
      ['\\int_0^1 x dx', "'∫' isn't supported yet"],
      ['\\iint x', "'∬' isn't supported yet"],
      ['\\iiint x', "'∭' isn't supported yet"],

      // max and min without an argument
      ['\\max', 'Missing argument for max'],
      ['\\max()', 'Missing argument for max'],
      ['\\min_{x}', 'Missing argument for min'],
      ['\\max_{x\\in A}', 'Missing argument for max'],
      ['\\max^2 x', "'max' can't have a superscript"],

      // named functions
      ['\\arg z', "'arg' isn't supported yet"],
      ['\\lcm x', "'lcm' isn't supported yet"],
      ['\\gcd x', "'gcd' isn't supported yet"],
      ['\\limsup x', "'limsup' isn't supported yet"],
      ['\\liminf x', "'liminf' isn't supported yet"],
      ['\\span x', "'span' isn't supported yet"],
      ['\\rank A', "'rank' isn't supported yet"],
      ['\\null A', "'null' isn't supported yet"],
      ['\\adj A', "'adj' isn't supported yet"],
      ['\\proj x', "'proj' isn't supported yet"],
      ['\\ker A', "'ker' isn't supported yet"],
      ['\\dim A', "'dim' isn't supported yet"],

      // accents
      ['\\vec{v}', "'\\vec' isn't supported yet"],
      ['a\\vec{v}', "'\\vec' isn't supported yet"],
      ['\\hat{x}', "'\\hat' isn't supported yet"],
      ['\\bar{x}', "'\\bar' isn't supported yet"],
      ['\\acute{x}', "'\\acute' isn't supported yet"],
      ['\\grave{x}', "'\\grave' isn't supported yet"],
      ['\\tilde{x}', "'\\tilde' isn't supported yet"],
      ['\\dot{x}', "'\\dot' isn't supported yet"],
      ['\\ddot{x}', "'\\ddot' isn't supported yet"],

      // plain ASCII
      [
        'a/b',
        "'/' isn't supported yet, use a fraction (\\frac in TeX) instead",
      ],
      ['n!', "'!' isn't supported yet"],
      ["f'", "''' isn't supported yet"],
      ['50%', "'%' isn't supported yet"],
      ['a:b', "':' isn't supported yet"],
      ['a;b', "';' isn't supported yet"],
      ['[a]', "'[' isn't supported yet"],
      ['\\left[a\\right]', "'[' isn't supported yet"],
      ['\\{a\\}', "'{' isn't supported yet"],

      // other commands
      ['a\\perp b', "'⊥' isn't supported yet"],
      ['a\\parallel b', "'∥' isn't supported yet"],
      ['f\\circ g', "'∘' isn't supported yet"],

      // incomplete sums, products and limits
      [
        '\\sum^{n} i',
        "The lower limit of '∑' must be of the form 'i=…', where 'i' is a variable",
      ],
      ['\\sum_{i=1}^{n}', 'Missing argument for ∑'],
      [
        '\\sum_{1}^{n} i',
        "The lower limit of '∑' must be of the form 'i=…', where 'i' is a variable",
      ],
      ['\\lim x', "'lim' needs a subscript of the form 'x→a'"],
      ['\\lim_{x=0} x', "The subscript of 'lim' must be of the form 'x→a'"],
      [
        '\\lim_{x\\to\\infty} x',
        "A limit to something other than a number isn't supported yet",
      ],
      ['\\mod n', 'Missing left operand for mod'],
    ])('%s throws', (tex, message) => {
      expect(() => parse(tex)).toThrow(message);
    });

    test('an unknown char still throws "Unexpected character"', () => {
      expect(() => parse('a.b')).toThrow("Unexpected character '.' (U+002E)");
    });
  });
});
