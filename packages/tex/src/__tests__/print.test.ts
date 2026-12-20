import { builders, AccentType } from '@math-blocks/editor';
import type { types } from '@math-blocks/editor';

import { print } from '../printer';
import { parse } from '../parser';

describe('print', () => {
  test('subsup', () => {
    const output = print(
      builders.row([
        builders.char('\u222b'),
        builders.subsup([builders.char('0')], [builders.char('1')]),
      ]),
    );

    expect(output).toEqual('\\int_{0}^{1}');
  });

  test('sub', () => {
    const output = print(
      builders.row([builders.char('a'), builders.subsup([builders.char('n')])]),
    );

    expect(output).toEqual('a_{n}');
  });

  test('sup', () => {
    const output = print(
      builders.row([
        builders.char('x'),
        builders.subsup(undefined, [builders.char('2')]),
        builders.char('y'),
        builders.subsup(undefined, [builders.char('2')]),
      ]),
    );

    expect(output).toEqual('x^{2}y^{2}');
  });

  describe('degrees', () => {
    test('° is a superscript \\circ', () => {
      const output = print(
        builders.row([
          builders.char('3'),
          builders.char('0'),
          builders.char('\u00b0'),
        ]),
      );

      expect(output).toEqual('30^{\\circ}');
    });

    // `x^{2}^{\\circ}` would be a double superscript, which LaTeX, KaTeX
    // and MathJax all reject, so the `{}` is what makes the TeX usable
    // outside this package.
    test('° after a superscript has an empty base', () => {
      const output = print(
        builders.row([
          builders.char('x'),
          builders.subsup(undefined, [builders.char('2')]),
          builders.char('\u00b0'),
        ]),
      );

      expect(output).toEqual('x^{2}{}^{\\circ}');
    });
  });

  test('sup (nested)', () => {
    const output = print(
      builders.row([
        builders.char('a'),
        builders.subsup(undefined, [
          builders.char('b'),
          builders.subsup(undefined, [builders.char('c')]),
        ]),
      ]),
    );

    expect(output).toEqual('a^{b^{c}}');
  });

  test('limits', () => {
    const output = print(
      builders.limits(
        builders.row([builders.char('lim')]),
        [builders.char('x'), builders.char('\u2192'), builders.char('0')],
        undefined,
      ),
    );

    expect(output).toEqual('\\lim_{x\\rightarrow0}');
  });

  describe('big operators', () => {
    const chars = (str: string): types.CharNode[] =>
      [...str].map((c) => builders.char(c));

    test.each([
      [
        builders.limits(builders.char('\u2211'), chars('i=0'), chars('n')),
        '\\sum_{i=0}^{n}',
      ],
      // Empty limits are left out.
      [builders.limits(builders.char('\u2211'), chars('i'), []), '\\sum_{i}'],
      [builders.limits(builders.char('\u220F'), [], chars('n')), '\\prod^{n}'],
      [builders.limits(builders.char('\u222B'), [], []), '\\int'],
      [
        builders.limits(builders.row(chars('lim')), chars('x\u21920')),
        '\\lim_{x\\rightarrow0}',
      ],
      [builders.limits(builders.row(chars('lim')), []), '\\lim'],
    ])('prints big operator %$', (node, expected) => {
      expect(print(builders.row([node]))).toEqual(expected);
    });

    test('a letter after an operator with no limits is separated by a space', () => {
      const row = builders.row([
        builders.limits(builders.row(chars('lim')), []),
        builders.char('x'),
      ]);

      expect(print(row)).toEqual('\\lim x');
    });
  });

  test('delimiters', () => {
    const output = print(
      builders.row([
        builders.delimited(
          [builders.char('x'), builders.char('-'), builders.char('1')],
          builders.char('('),
          builders.char(')'),
        ),
      ]),
    );

    expect(output).toEqual('\\left(x-1\\right)');
  });

  test('frac', () => {
    const output = print(
      builders.row([builders.frac([builders.char('x')], [builders.char('y')])]),
    );

    expect(output).toEqual('\\frac{x}{y}');
  });

  test('sqrt', () => {
    const output = print(
      builders.row([builders.root(null, [builders.char('x')])]),
    );

    expect(output).toEqual('\\sqrt{x}');
  });

  test('nth-root', () => {
    const output = print(
      builders.row([builders.root([builders.char('n')], [builders.char('x')])]),
    );

    expect(output).toEqual('\\sqrt[n]{x}');
  });

  test('accents', () => {
    const output = print(
      builders.row([
        builders.accent([builders.char('u')], AccentType.Vec),
        builders.char('+'),
        builders.accent([builders.char('v')], AccentType.Hat),
      ]),
    );

    expect(output).toEqual('\\vec{u}+\\hat{v}');
  });

  describe('a command that is still being typed', () => {
    // The editor's macro node holds only the command's name, without the
    // backslash.
    const macro = (name: string): types.CharMacro =>
      builders.macro([...name].map((c) => builders.char(c)));
    const chars = (str: string): types.CharNode[] =>
      [...str].map((c) => builders.char(c));

    test('prints with its backslash', () => {
      expect(print(builders.row([macro('pm')]))).toEqual('\\pm');
    });

    test('after other math', () => {
      expect(print(builders.row([...chars('x=\u2212b'), macro('pm')]))).toEqual(
        'x=-b\\pm',
      );
    });

    test('a letter after it is separated by a space', () => {
      expect(print(builders.row([macro('pm'), builders.char('x')]))).toEqual(
        '\\pm x',
      );
    });

    test('an empty command prints nothing', () => {
      expect(print(builders.row([...chars('x'), macro('')]))).toEqual('x');
    });
  });

  test.each(['sinh', 'cosh', 'tanh', 'coth'])(
    'prints the hyperbolic function %s as a command',
    (name) => {
      expect(print(parse(`\\${name} x`))).toEqual(`\\${name} x`);
    },
  );

  // LaTeX has no `\sech`, `\csch` or `\arcsinh`.
  test.each(['sech', 'csch', 'arcsinh'])(
    'prints the hyperbolic function %s with \\operatorname',
    (name) => {
      expect(print(parse(`\\${name} x`))).toEqual(`\\operatorname{${name}}x`);
    },
  );

  describe('command names', () => {
    test('a letter after a command name is separated by a space', () => {
      const output = print(
        builders.row([
          builders.char('x'),
          builders.char('>'),
          builders.char('y'),
          builders.char('≤'),
          builders.char('π'),
          builders.char('r'),
        ]),
      );

      expect(output).toEqual('x\\gt y\\leq\\pi r');
    });

    test('a digit or symbol after a command name is not separated', () => {
      const output = print(
        builders.row([
          builders.char('x'),
          builders.char('<'),
          builders.char('3'),
          builders.char('⋅'),
          builders.char('('),
        ]),
      );

      expect(output).toEqual('x\\lt3\\cdot(');
    });

    test('a letter after a nested row ending in a command', () => {
      const output = print(
        builders.row([
          builders.char('2'),
          builders.row([builders.char('π')]),
          builders.char('r'),
        ]),
      );

      expect(output).toEqual('2\\pi r');
    });
  });

  test('\\div and \\neq', () => {
    const output = print(
      builders.row([
        builders.char('a'),
        builders.char('÷'),
        builders.char('b'),
        builders.char('≠'),
        builders.char('c'),
      ]),
    );

    expect(output).toEqual('a\\div b\\neq c');
  });

  test('absolute value', () => {
    const output = print(
      builders.row([
        builders.delimited(
          [builders.char('x')],
          builders.char('|'),
          builders.char('|'),
        ),
      ]),
    );

    expect(output).toEqual('\\left|x\\right|');
  });

  test.each([
    ['\u222a', '\\cup'],
    ['\u2229', '\\cap'],
    ['\u2205', '\\emptyset'],
    ['\u2026', '\\ldots'],
    ['\u22ef', '\\cdots'],
    // `\to` is a synonym, but `\rightarrow` is printed.
    ['\u2192', '\\rightarrow'],
    ['{', '\\{'],
    ['}', '\\}'],
  ])('%s prints as %s', (char, expected) => {
    expect(print(builders.row([builders.char(char)]))).toEqual(expected);
  });
});

// Removes ids, so that trees built by the parser and by builders can be
// compared with `toEqual`, which gives a readable diff on failure.
const strip = (node: types.CharNode): unknown =>
  JSON.parse(
    JSON.stringify(node, (key, value: unknown) =>
      key === 'id' ? undefined : value,
    ),
  );

describe('matrices', () => {
  const { row, char, matrix } = builders;
  const cells = (...values: string[]): types.CharRow[] =>
    values.map((value) => row([...value].map((c) => char(c))));

  // Each kind of matrix, by its delimiters, and the environment it prints as.
  test.each([
    ['matrix', undefined],
    ['pmatrix', ['(', ')']],
    ['bmatrix', ['[', ']']],
    ['Bmatrix', ['{', '}']],
    ['vmatrix', ['|', '|']],
    ['Vmatrix', ['‖', '‖']],
  ] as const)('%s', (name, delims) => {
    const node = matrix(
      cells('a', 'b', 'c', 'd', 'e+1', 'f'),
      3,
      2,
      delims && { left: char(delims[0]), right: char(delims[1]) },
    );
    const tex = print(row([char('A'), char('='), node]));

    expect(tex).toBe(`A=\\begin{${name}}a&b&c\\\\d&e+1&f\\end{${name}}`);
    // It parses back to the same matrix: the same cells, in the same rows and
    // columns, with the same delimiters.
    expect(strip(parse(tex))).toEqual(strip(row([char('A'), char('='), node])));
  });

  test('a 3×3 matrix', () => {
    const node = matrix(
      cells('a', 'b', 'c', 'd', 'e+1', 'f', '0', '0', '1'),
      3,
      3,
      { left: char('['), right: char(']') },
    );
    const tex = print(row([char('A'), char('='), node]));

    expect(tex).toBe(
      'A=\\begin{bmatrix}a&b&c\\\\d&e+1&f\\\\0&0&1\\end{bmatrix}',
    );
    expect(strip(parse(tex))).toEqual(strip(row([char('A'), char('='), node])));
  });

  test('a cell with other nodes in it', () => {
    const node = matrix(
      [
        row([builders.frac([char('1')], [char('2')])]),
        row([char('x'), builders.subsup(undefined, [char('2')])]),
        row([char('π')]),
        row([]),
      ],
      2,
      2,
      { left: char('('), right: char(')') },
    );
    const tex = print(row([node]));

    expect(tex).toBe(
      '\\begin{pmatrix}\\frac{1}{2}&x^{2}\\\\\\pi&\\end{pmatrix}',
    );
    expect(strip(parse(tex))).toEqual(strip(row([node])));
  });

  test('a matrix in a matrix', () => {
    const inner = matrix(cells('a', 'b'), 1, 2, {
      left: char('('),
      right: char(')'),
    });
    const node = matrix([row([inner]), ...cells('c')], 2, 1, {
      left: char('['),
      right: char(']'),
    });
    const tex = print(row([node]));

    expect(tex).toBe(
      '\\begin{bmatrix}\\begin{pmatrix}a\\\\b\\end{pmatrix}&c\\end{bmatrix}',
    );
    expect(strip(parse(tex))).toEqual(strip(row([node])));
  });

  test('an empty cell', () => {
    const node = matrix([row([char('a')]), null], 2, 1);

    expect(print(row([node]))).toBe('\\begin{matrix}a&\\end{matrix}');
  });

  test('delimiters no environment has', () => {
    const node = matrix(cells('a', 'b'), 2, 1, {
      left: char('['),
      right: char(')'),
    });

    expect(print(row([node]))).toBe(
      '\\left[\\begin{matrix}a&b\\end{matrix}\\right)',
    );
  });

  test('braces and double bars that no environment has are escaped', () => {
    const node = matrix(cells('a', 'b'), 2, 1, {
      left: char('{'),
      right: char('\u2016'),
    });
    const tex = print(row([node]));

    expect(tex).toBe('\\left\\{\\begin{matrix}a&b\\end{matrix}\\right\\|');
    expect(strip(parse(tex))).toEqual(
      strip(
        row([
          builders.delimited(
            [matrix(cells('a', 'b'), 2, 1)],
            char('{'),
            char('\u2016'),
          ),
        ]),
      ),
    );
  });

  test.each([
    ['an empty', row([])],
    ['a missing', null],
  ])('a one-column matrix with %s last cell keeps its last row', (_, last) => {
    const node = matrix([row([char('a')]), last], 1, 2, {
      left: char('('),
      right: char(')'),
    });
    const tex = print(row([node]));

    expect(tex).toBe('\\begin{pmatrix}a\\\\{}\\end{pmatrix}');
    expect(strip(parse(tex))).toEqual(
      strip(
        row([
          matrix([row([char('a')]), row([])], 1, 2, {
            left: char('('),
            right: char(')'),
          }),
        ]),
      ),
    );
  });

  test.each(['{}', ' { } ', '{{}}', '{}{}', '\\textcolor{red}{}'])(
    'a one-column matrix with %s as its last cell keeps its last row',
    (last) => {
      expect(
        strip(parse(`\\begin{pmatrix}a\\\\${last}\\end{pmatrix}`)),
      ).toEqual(
        strip(
          row([
            matrix([row([char('a')]), row([])], 1, 2, {
              left: char('('),
              right: char(')'),
            }),
          ]),
        ),
      );
    },
  );

  test('a \\\\ before \\end with only spaces after it ends the last row', () => {
    expect(strip(parse('\\begin{matrix}a\\\\ \\end{matrix}'))).toEqual(
      strip(row([matrix([row([char('a')])], 1, 1)])),
    );
  });

  test('a one-column matrix with an empty cell above the last', () => {
    const node = matrix([row([]), row([char('a')])], 1, 2);
    const tex = print(row([node]));

    expect(tex).toBe('\\begin{matrix}\\\\a\\end{matrix}');
    expect(strip(parse(tex))).toEqual(strip(row([node])));
  });
});

describe('delimiters', () => {
  test.each([
    ['{', '}', '\\left\\{x\\right\\}'],
    ['\u2016', '\u2016', '\\left\\|x\\right\\|'],
    ['(', ')', '\\left(x\\right)'],
  ])('%s%s prints and parses back', (left, right, expected) => {
    const node = builders.row([
      builders.delimited(
        [builders.char('x')],
        builders.char(left),
        builders.char(right),
      ),
    ]);
    const tex = print(node);

    expect(tex).toBe(expected);
    expect(strip(parse(tex))).toEqual(strip(node));
  });
});

describe('greek letters', () => {
  test.each([
    ['Γ', '\\Gamma'],
    ['Δ', '\\Delta'],
    ['Ω', '\\Omega'],
    ['γ', '\\gamma'],
    ['δ', '\\delta'],
  ])('%s prints as %s and parses back', (value, expected) => {
    const node = builders.row([builders.char(value)]);
    const tex = print(node);

    expect(tex).toBe(expected);
    expect(strip(parse(tex))).toEqual(strip(node));
  });

  // LaTeX has no `\Alpha` or `\omicron`, since they look like Latin letters.
  test.each(['Α', 'Κ', 'Ο', 'ο'])(
    '%s has no command, so it prints as it is',
    (value) => {
      const node = builders.row([builders.char(value)]);
      const tex = print(node);

      expect(tex).toBe(value);
      expect(strip(parse(tex))).toEqual(strip(node));
    },
  );

  test('an uppercase letter before a letter is separated from it', () => {
    expect(print(builders.row([builders.char('Γ'), builders.char('x')]))).toBe(
      '\\Gamma x',
    );
  });
});

describe('chars with several names', () => {
  test.each([
    ['∈', '\\in'],
    ['∋', '\\ni'],
    ['∌', '\\not\\ni'],
    ['⊃', '\\supset'],
    ['⊂', '\\subset'],
    ['≠', '\\neq'],
    ['ℂ', '\\mathbb{C}'],
    ['ℍ', '\\mathbb{H}'],
    ['ℕ', '\\mathbb{N}'],
    ['ℙ', '\\mathbb{P}'],
    ['ℚ', '\\mathbb{Q}'],
    ['ℝ', '\\mathbb{R}'],
    ['ℤ', '\\mathbb{Z}'],
  ])('%s prints as the standard command %s and parses back', (value, tex) => {
    const node = builders.row([builders.char(value)]);

    expect(print(node)).toBe(tex);
    expect(strip(parse(tex))).toEqual(strip(node));
  });

  test('a letter after \\not\\ni is separated from it', () => {
    const node = builders.row([
      builders.char('A'),
      builders.char('∌'),
      builders.char('x'),
    ]);
    const tex = print(node);

    expect(tex).toBe('A\\not\\ni x');
    expect(strip(parse(tex))).toEqual(strip(node));
  });
});

describe('function names', () => {
  test.each(['sin', 'arctan', 'sinh', 'gcd', 'det', 'log', 'ln'])(
    '%s has a command',
    (name) => {
      const node = builders.row([builders.operatorName(name)]);
      const tex = print(node);

      expect(tex).toBe(`\\${name}`);
      expect(strip(parse(tex))).toEqual(strip(node));
    },
  );

  test('a function name stored as one char, as older trees have it, still prints', () => {
    expect(print(builders.row([builders.char('sin')]))).toBe('\\sin');
    expect(print(builders.row([builders.char('rank')]))).toBe(
      '\\operatorname{rank}',
    );
  });

  // `\max` and `\min` are big operators like `\lim`, so a condition in
  // their subscript goes below them in display style.
  test.each(['max', 'min'])('%s is a limits node', (name) => {
    const node = builders.row([
      builders.limits(
        builders.row([...name].map((char) => builders.char(char))),
        [builders.char('x')],
      ),
    ]);
    const tex = print(node);

    expect(tex).toBe(`\\${name}_{x}`);
    expect(strip(parse(tex))).toEqual(strip(node));
  });

  test.each([
    'span',
    'rank',
    'null',
    'adj',
    'proj',
    'lcm',
    'arccot',
    'arcsec',
    'arccsc',
    'sech',
    'csch',
    'arcsinh',
    'arccosh',
    'arctanh',
    'arccoth',
    'arcsech',
    'arccsch',
  ])(
    "%s isn't a standard command, so it prints with \\operatorname",
    (name) => {
      const node = builders.row([builders.operatorName(name)]);
      const tex = print(node);

      expect(tex).toBe(`\\operatorname{${name}}`);
      expect(strip(parse(tex))).toEqual(strip(node));
    },
  );

  test('a letter after \\operatorname needs no space', () => {
    const node = builders.row([
      builders.operatorName('rank'),
      builders.char('A'),
    ]);

    expect(print(node)).toBe('\\operatorname{rank}A');
  });

  test('\\operatorname with a name that has no macro is an operator name', () => {
    const node = parse('\\operatorname{foo}');

    expect(strip(node)).toEqual(
      strip(builders.row([builders.operatorName('foo')])),
    );
    expect(print(node)).toBe('\\operatorname{foo}');
  });

  test('\\operatorname with something other than letters keeps it', () => {
    const node = parse('\\operatorname{f_1}');

    expect(node.children.map((child) => child.type)).toEqual([
      'char',
      'subsup',
    ]);
  });
});

describe('special chars', () => {
  test.each(['&', '%', '#', '$', '{', '}'])(
    '%s is escaped and parses back',
    (value) => {
      const node = builders.row([
        builders.char('5'),
        builders.char(value),
        builders.char('x'),
      ]);
      const tex = print(node);

      expect(tex).toBe(`5\\${value}x`);
      expect(strip(parse(tex))).toEqual(strip(node));
    },
  );

  test('& in a matrix cell stays in that cell', () => {
    const { char, row, matrix } = builders;
    const node = matrix([row([char('&')]), row([char('b')])], 2, 1);
    const tex = print(row([node]));

    expect(tex).toBe('\\begin{matrix}\\&&b\\end{matrix}');
    expect(strip(parse(tex))).toEqual(strip(row([node])));
  });
});

describe('root index', () => {
  const { char, row, root } = builders;

  test.each([
    [[char('3')], '\\sqrt[3]{x}'],
    [[char(']')], '\\sqrt[{]}]{x}'],
    [[char('['), char('a'), char(']')], '\\sqrt[{[a]}]{x}'],
  ])('%#: prints as %s and parses back', (index, expected) => {
    const node = row([root(index, [char('x')])]);
    const tex = print(node);

    expect(tex).toBe(expected);
    expect(strip(parse(tex))).toEqual(strip(node));
  });
});

describe('spacing', () => {
  const printChars = (...chars: string[]): string =>
    print(builders.row(chars.map((char) => builders.char(char))));

  test.each([
    ['\u2009', 'thin space', '\\,'],
    ['\u205F', 'medium mathematical space', '\\:'],
    ['\u2005', 'four-per-em space', '\\;'],
    ['\u2002', 'en space', '\\enspace '],
    ['\u2003', 'em space', '\\quad '],
    ['\u00A0', 'no-break space', '~'],
  ])('%s (%s) prints as %s', (char, _name, tex) => {
    expect(printChars('a', char, 'b')).toEqual(`a${tex}b`);
  });

  test.each([
    ['\u200A', 'hair space', '0.0417em'],
    ['\u2004', 'three-per-em space', '0.3333em'],
    ['\u2006', 'six-per-em space', '0.1667em'],
  ])('%s (%s) prints as an \\hspace of %s', (char, _name, width) => {
    expect(printChars('a', char, 'b')).toEqual(`a\\hspace{${width}}b`);
  });

  test.each([
    ['\u200A', 'hair space'],
    ['\u2009', 'thin space'],
    ['\u205F', 'medium mathematical space'],
    ['\u2004', 'three-per-em space'],
    ['\u2005', 'four-per-em space'],
    ['\u2002', 'en space'],
    ['\u2003', 'em space'],
    ['\u00A0', 'no-break space'],
  ])('%s (%s) is parsed back from what it prints as', (char) => {
    const tex = printChars('a', char, 'b');
    const chars = parse(tex).children.map((child) =>
      child.type === 'char' ? child.value : child.type,
    );
    expect(chars).toEqual(['a', char, 'b']);
  });

  test('a six-per-em space is parsed back as a thin space, which is as wide', () => {
    const tex = printChars('a', '\u2006', 'b');
    expect(parse(tex).children[1]).toMatchObject({ value: '\u2009' });
  });

  test('a letter after \\quad is kept apart from the command name', () => {
    // U+2003 em space
    expect(printChars('a', '\u2003', 'b', '\u2003', '1')).toEqual(
      'a\\quad b\\quad1',
    );
  });
});
