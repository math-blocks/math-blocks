import * as Semantic from '@math-blocks/semantic';

import { parse, print } from '../../test-util';

import {
  add,
  cannotMatch,
  commutative,
  div,
  eq,
  instantiate,
  lit,
  match,
  matchFirst,
  mul,
  neg,
  node,
  num,
  pow,
  rest,
  rootTypes,
  bind,
  type Bindings,
  type Pattern,
} from '../pattern';

type Node = Semantic.types.Node;

// Prints each binding of each match, e.g. 'a=x b=[y, z]'.
const printMatches = (pattern: Pattern, input: string): readonly string[] =>
  [...match(pattern, parse(input))].map(printBindings);

const printBindings = (bindings: Bindings): string =>
  Object.entries(bindings)
    .map(([name, value]) =>
      Array.isArray(value)
        ? `${name}=[${(value as readonly Node[]).map(print).join(', ')}]`
        : `${name}=${print(value as Node)}`,
    )
    .join(' ');

describe('match', () => {
  describe('variables and literals', () => {
    test('a variable matches any node', () => {
      expect(printMatches(bind('a'), 'x + 1')).toEqual(['a=x+1']);
    });

    test('a variable with a test only matches nodes that pass it', () => {
      const number = bind('n', Semantic.util.isNumber);
      expect(printMatches(number, '2')).toEqual(['n=2']);
      expect(printMatches(number, 'x')).toEqual([]);
    });

    test('a literal matches a deeply equal node, ignoring ids', () => {
      expect(printMatches(lit(parse('x + 1')), 'x + 1')).toEqual(['']);
      expect(printMatches(lit(parse('x + 1')), 'x + 2')).toEqual([]);
    });

    test('num matches the number, including negative ones', () => {
      expect(printMatches(num('1'), '1')).toEqual(['']);
      expect(printMatches(num('-1'), '-1')).toEqual(['']);
      expect(printMatches(num('1'), '-1')).toEqual([]);
    });

    test('node patterns check the type and each field', () => {
      expect(printMatches(pow(bind('base'), num('1')), 'x^1')).toEqual([
        'base=x',
      ]);
      expect(printMatches(pow(bind('base'), num('1')), 'x^2')).toEqual([]);
      expect(printMatches(pow(bind('base'), num('1')), 'x')).toEqual([]);
    });

    test('a field pattern can be a value to compare', () => {
      const sub = neg(bind('a'), { subtraction: true });
      const plain = neg(bind('a'), { subtraction: false });
      const either = neg(bind('a'));
      const difference = parse('x - y');
      if (difference.type !== Semantic.NodeType.Add) {
        throw new Error('expected a sum');
      }
      const term = difference.args[1];
      expect([...match(sub, term)]).toHaveLength(1);
      expect([...match(plain, term)]).toHaveLength(0);
      expect([...match(either, term)]).toHaveLength(1);
    });

    test("a variable's test must pass", () => {
      const isNumber = (node: Node): boolean =>
        node.type === Semantic.NodeType.Number;
      expect(
        printMatches(
          mul(rest('before'), bind('n', isNumber), rest('after')),
          '(2)(x)(3)',
        ),
      ).toEqual(['before=[] n=2 after=[x, 3]', 'before=[2, x] n=3 after=[]']);
    });

    test('a repeated variable only matches equal nodes', () => {
      const square = mul(bind('a'), bind('a'));
      expect(printMatches(square, '(x+1)(x+1)')).toEqual(['a=x+1']);
      expect(printMatches(square, '(x+1)(x+2)')).toEqual([]);
    });

    test('eq matches the two sides of an equation', () => {
      expect(printMatches(eq(bind('left'), bind('right')), '2x = 5')).toEqual([
        'left=2x right=5',
      ]);
    });

    test('div matches the numerator and denominator', () => {
      expect(
        printMatches(
          div(bind('n'), div(bind('a'), bind('b'))),
          '\\frac{x}{\\frac{1}{y}}',
        ),
      ).toEqual(['n=x a=1 b=y']);
    });
  });

  describe('rest variables', () => {
    test('match any run of arguments, shortest first', () => {
      expect(
        printMatches(mul(rest('before'), bind('x'), rest('after')), '2xy'),
      ).toEqual([
        'before=[] x=2 after=[x, y]',
        'before=[2] x=x after=[y]',
        'before=[2, x] x=y after=[]',
      ]);
    });

    test('match empty runs', () => {
      expect(printMatches(add(rest('terms'), bind('last')), 'a + b')).toEqual([
        'terms=[a] last=b',
      ]);
      expect(
        printMatches(add(bind('a'), bind('b'), rest('more')), 'a + b'),
      ).toEqual(['a=a b=b more=[]']);
    });

    test('two rest variables split the arguments every way', () => {
      expect(printMatches(add(rest('a'), rest('b')), 'x + y')).toEqual([
        'a=[] b=[x, y]',
        'a=[x] b=[y]',
        'a=[x, y] b=[]',
      ]);
    });

    test('segments must match elsewhere when repeated', () => {
      const repeated = add(rest('a'), rest('a'));
      expect(printMatches(repeated, 'x + y + x + y')).toEqual(['a=[x, y]']);
      expect(printMatches(repeated, 'x + y + y + x')).toEqual([]);
    });

    test('nested patterns can bind inside a segment match', () => {
      const pattern = add(
        rest('before'),
        mul(num('0'), bind('x')),
        rest('after'),
      );
      expect(printMatches(pattern, 'a + 0b + c + 0d')).toEqual([
        'before=[a] x=b after=[c, 0d]',
        'before=[a, 0b, c] x=d after=[]',
      ]);
    });

    test("without commutativity, arguments match in the order they're in", () => {
      expect(printMatches(add(bind('x'), num('1')), '1 + x')).toEqual([]);
    });

    test('a rest variable outside an argument list throws', () => {
      expect(() => [...match(rest('a'), parse('x'))]).toThrow(TypeError);
      expect(() => node(Semantic.NodeType.Power, { base: rest('a') })).toThrow(
        TypeError,
      );
    });

    test('a rest variable nested in a field or argument still matches', () => {
      // A field pattern with a rest variable inside.
      const powOfSum = pow(add(rest('terms')), bind('exp'));
      expect(printMatches(powOfSum, '(a+b)^2')).toEqual(['terms=[a, b] exp=2']);
      expect(printMatches(powOfSum, 'x^2')).toEqual([]);
      expect(printMatches(powOfSum, 'x')).toEqual([]);
      // A field compared to a value, beside a field with a rest variable.
      const subtractedSum = node(Semantic.NodeType.Neg, {
        subtraction: true,
        arg: add(rest('terms')),
      });
      const sum = parse('b + c');
      expect(
        [...match(subtractedSum, Semantic.builders.neg(sum, true))].map(
          printBindings,
        ),
      ).toEqual(['terms=[b, c]']);
      expect([
        ...match(subtractedSum, Semantic.builders.neg(sum, false)),
      ]).toEqual([]);
      // A field that isn't a node, and a node without args.
      expect(
        printMatches(
          node(Semantic.NodeType.Identifier, { name: add(rest('t')) }),
          'x',
        ),
      ).toEqual([]);
      expect(
        printMatches(
          node(Semantic.NodeType.Power, {}, [add(rest('t'))]),
          'x^2',
        ),
      ).toEqual([]);
      // Arguments after one with a rest variable inside.
      const productThenTerm = add(mul(rest('factors')), bind('x'));
      expect(printMatches(productThenTerm, 'ab + c')).toEqual([
        'factors=[a, b] x=c',
      ]);
      expect(printMatches(productThenTerm, 'ab + c + d')).toEqual([]);
      expect(
        printMatches(add(bind('a'), bind('b'), mul(rest('factors'))), 'a + b'),
      ).toEqual([]);
    });

    test('a pattern only matches the type it names', () => {
      expect(printMatches(add(rest('terms')), '2x')).toEqual([]);
    });

    test('more argument patterns than arguments don’t match', () => {
      expect(
        printMatches(add(bind('a'), bind('b'), bind('c')), 'x + y'),
      ).toEqual([]);
    });

    test('args patterns and node patterns only match nodes', () => {
      // A power has no args, and an identifier's name is a string.
      expect(
        printMatches(node(Semantic.NodeType.Power, {}, [bind('a')]), 'x^2'),
      ).toEqual([]);
      expect(
        printMatches(
          node(Semantic.NodeType.Identifier, { name: bind('a') }),
          'x',
        ),
      ).toEqual([]);
      expect(() =>
        node(Semantic.NodeType.Add, { args: bind('a') }, undefined),
      ).toThrow(TypeError);
    });
  });

  describe('commutative', () => {
    test('arguments match in any order', () => {
      expect(
        printMatches(commutative(add(bind('x'), num('1'))), '1 + y'),
      ).toEqual(['x=y']);
    });

    test('a rest variable gets the arguments left over, in order', () => {
      expect(
        printMatches(commutative(add(num('0'), rest('others'))), 'a + 0 + b'),
      ).toEqual(['others=[a, b]']);
    });

    test('every assignment of patterns to arguments is tried', () => {
      expect(
        printMatches(commutative(mul(bind('a'), bind('b'))), '(x)(y)'),
      ).toEqual(['a=x b=y', 'a=y b=x']);
    });

    test('maxAttempts counts attempts that fail partway', () => {
      let tests = 0;
      const counted = (pass: boolean) => (): boolean => {
        tests++;
        return pass;
      };
      // The last pattern never matches, so every assignment fails at its
      // last step. Without counting those attempts, 10 terms would take
      // 10 * 9 * 8 * 7 = 5,040 tests.
      const pattern = commutative(
        add(
          bind('a', counted(true)),
          bind('b', counted(true)),
          bind('c', counted(true)),
          bind('d', counted(false)),
        ),
        { maxAttempts: 100 },
      );
      const sum = parse('a + b + c + d + e + f + g + h + i + j');
      expect([...match(pattern, sum)]).toEqual([]);
      expect(tests).toBeLessThanOrEqual(100);
    });

    test('maxAttempts caps the attempts made', () => {
      const pattern = (max: number): Pattern =>
        commutative(add(bind('a'), bind('b'), bind('c')), { maxAttempts: max });
      // All 3! = 6 assignments take 3 + 6 + 6 = 15 attempts.
      expect(printMatches(pattern(15), 'x + y + z')).toHaveLength(6);
      expect(printMatches(pattern(14), 'x + y + z')).toHaveLength(5);
      // The fourth assignment is complete after 10 attempts.
      expect(printMatches(pattern(10), 'x + y + z')).toEqual([
        'a=x b=y c=z',
        'a=x b=z c=y',
        'a=y b=x c=z',
        'a=y b=z c=x',
      ]);
    });

    test('rejects a pattern without args or with two rest variables, and a bad cap', () => {
      expect(() => commutative(bind('a'))).toThrow(TypeError);
      expect(() => commutative(add(bind('a'), rest('r'), rest('s')))).toThrow(
        TypeError,
      );
      expect(() => commutative(add(bind('a')), { maxAttempts: 0 })).toThrow(
        RangeError,
      );
    });

    test('too few or too many arguments don’t match', () => {
      expect(
        printMatches(commutative(add(bind('a'), bind('b'))), 'x+y+z'),
      ).toEqual([]);
      expect(
        printMatches(commutative(add(bind('a'), bind('b'), rest('r'))), 'x'),
      ).toEqual([]);
    });
  });

  test('matches are found lazily', () => {
    // A product of 40 factors has 40 matches. Taking the first shouldn't
    // need the rest.
    const factors = Array.from({ length: 40 }, (_, i) =>
      Semantic.builders.identifier(`x_${i}`),
    );
    const product = Semantic.builders.mul(factors, true);
    let seen = 0;
    for (const bindings of match(
      mul(rest('before'), bind('x'), rest('after')),
      product,
    )) {
      seen++;
      expect(print(bindings.x)).toEqual('x_0');
      break;
    }
    expect(seen).toBe(1);
  });

  test('matchFirst returns the first match or undefined', () => {
    expect(
      matchFirst(pow(bind('b'), bind('e')), parse('x^2'))?.e,
    ).toBeDefined();
    expect(matchFirst(pow(bind('b'), bind('e')), parse('x'))).toBeUndefined();
  });

  test('bindings are typed by the pattern', () => {
    const bindings = matchFirst(
      mul(rest('before'), pow(bind('base'), bind('exp')), rest('after')),
      parse('2x^3'),
    );
    if (!bindings) {
      throw new Error('expected a match');
    }
    // These would be type errors if the bindings weren't inferred.
    const before: readonly Node[] = bindings.before;
    const base: Node = bindings.base;
    expect(before.map(print)).toEqual(['2']);
    expect(print(base)).toEqual('x');
  });
});

describe('rootTypes', () => {
  test('gives the type a pattern matches, or undefined for any type', () => {
    expect(rootTypes(pow(bind('b'), num('1')))).toEqual([
      Semantic.NodeType.Power,
    ]);
    expect(rootTypes(num('1'))).toEqual([Semantic.NodeType.Number]);
    expect(rootTypes(bind('a'))).toBeUndefined();
  });

  test('a root with an index is indexed under Root, and matches its index', () => {
    const cubeRoot = node(Semantic.NodeType.Root, {
      radicand: bind('r'),
      index: num('3'),
    });
    // Only the type of the pattern's root node counts, not its fields, so
    // the pattern is tried at every root and its index is checked then.
    expect(rootTypes(cubeRoot)).toEqual([Semantic.NodeType.Root]);
    expect(printMatches(cubeRoot, '\\sqrt[3]{x}')).toEqual(['r=x']);
    expect(printMatches(cubeRoot, '\\sqrt{x}')).toEqual([]);
  });
});

describe('instantiate', () => {
  test('puts in bound variables and splices rest variables', () => {
    const bindings = matchFirst(
      add(rest('before'), num('0'), rest('after')),
      parse('a + 0 + b + c'),
    );
    if (!bindings) {
      throw new Error('expected a match');
    }
    expect(
      print(instantiate(add(rest('before'), rest('after')), bindings)),
    ).toEqual('a+b+c');
  });

  test('builds sums and products with the builders', () => {
    const bindings = { a: parse('x'), none: [] };
    expect(print(instantiate(add(rest('none'), bind('a')), bindings))).toEqual(
      'x',
    );
    expect(print(instantiate(add(rest('none')), bindings))).toEqual('0');
    expect(print(instantiate(mul(rest('none')), bindings))).toEqual('1');
    expect(print(instantiate(pow(bind('a'), num('2')), bindings))).toEqual(
      'x^{2}',
    );
    expect(print(instantiate(neg(bind('a')), bindings))).toEqual('-x');
    expect(print(instantiate(div(num('1'), bind('a')), bindings))).toEqual(
      '\\frac{1}{x}',
    );
    expect(print(instantiate(eq(bind('a'), num('1')), bindings))).toEqual(
      'x=1',
    );
  });

  test('copies literals with new ids', () => {
    const template = add(num('0'), bind('a'));
    const first = instantiate(template, { a: parse('x') });
    const second = instantiate(template, { a: parse('x') });
    if (
      first.type !== Semantic.NodeType.Add ||
      second.type !== Semantic.NodeType.Add
    ) {
      throw new Error('expected sums');
    }
    expect(first.args[0].id).not.toEqual(second.args[0].id);
    expect(Semantic.util.deepEquals(first.args[0], second.args[0])).toBe(true);
  });

  test('copies nested literals with new ids', () => {
    const literal = parse('1 + 2');
    const copy = instantiate(lit(literal), {});
    if (
      literal.type !== Semantic.NodeType.Add ||
      copy.type !== Semantic.NodeType.Add
    ) {
      throw new Error('expected sums');
    }
    expect(copy.id).not.toEqual(literal.id);
    expect(copy.args[1].id).not.toEqual(literal.args[1].id);
    expect(Semantic.util.deepEquals(copy, literal)).toBe(true);
  });

  test('throws for unbound variables and match-only patterns', () => {
    expect(() => instantiate(bind('a'), {})).toThrow(TypeError);
    expect(() => instantiate(rest('a'), { a: [parse('x')] })).toThrow(
      TypeError,
    );
    expect(() => instantiate(add(rest('a')), { a: parse('x') })).toThrow(
      TypeError,
    );
    expect(() =>
      instantiate(node(Semantic.NodeType.Mul, { implicit: true }), {}),
    ).toThrow(TypeError);
    expect(() =>
      instantiate(commutative(add(bind('a'), bind('b'))), {
        a: parse('x'),
        b: parse('y'),
      }),
    ).toThrow(TypeError);
  });
});

describe('cannotMatch', () => {
  test('rules out a match from the root and the types of the args', () => {
    const zeroFactor = mul(rest('before'), num('0'), rest('after'));
    expect(cannotMatch(zeroFactor, parse('2x0'))).toBe(false);
    // No factor is a number, so none could be 0.
    expect(cannotMatch(zeroFactor, parse('xy'))).toBe(true);
    // Only the type is checked, so a number that isn't 0 might be.
    expect(cannotMatch(zeroFactor, parse('2x'))).toBe(false);
    expect(cannotMatch(zeroFactor, parse('x + 0'))).toBe(true);
    expect(cannotMatch(mul(bind('a'), bind('b'), bind('c')), parse('xy'))).toBe(
      true,
    );
    expect(
      cannotMatch(node(Semantic.NodeType.Power, {}, [bind('a')]), parse('x^2')),
    ).toBe(true);
    expect(cannotMatch(pow(bind('b'), num('1')), parse('x^2'))).toBe(false);
    expect(cannotMatch(bind('n', Semantic.util.isNumber), parse('x'))).toBe(
      true,
    );
    expect(cannotMatch(bind('n'), parse('x'))).toBe(false);
  });
});
