import { builders, util, AccentType } from '@math-blocks/editor';
import type { types } from '@math-blocks/editor';

import { parse } from '../parser';

describe('Parser', () => {
  test('ASCII hyphen-minus becomes a minus sign', () => {
    const row = parse('a-b');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.char('a'),
          builders.char('\u2212'),
          builders.char('b'),
        ]),
      ),
    ).toBe(true);
  });

  test('subsup', () => {
    const row = parse('x_0^1');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.char('x'),
          builders.subsup([builders.char('0')], [builders.char('1')]),
        ]),
      ),
    ).toBe(true);
  });

  test('sub', () => {
    const row = parse('a_n');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.char('a'),
          builders.subsup([builders.char('n')]),
        ]),
      ),
    ).toBe(true);
  });

  test('sub with braces', () => {
    const row = parse('a_{n+1}');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.char('a'),
          builders.subsup([
            builders.char('n'),
            builders.char('+'),
            builders.char('1'),
          ]),
        ]),
      ),
    ).toBe(true);
  });

  test('sup', () => {
    const row = parse('x^2y^2');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.char('x'),
          builders.subsup(undefined, [builders.char('2')]),
          builders.char('y'),
          builders.subsup(undefined, [builders.char('2')]),
        ]),
      ),
    ).toBe(true);
  });

  test('sup with braces', () => {
    const row = parse('a^{b^c}');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.char('a'),
          builders.subsup(undefined, [
            builders.char('b'),
            builders.subsup(undefined, [builders.char('c')]),
          ]),
        ]),
      ),
    ).toBe(true);
  });

  test('infty', () => {
    const row = parse('\\infty');

    expect(util.isEqual(row, builders.row([builders.char('\u221E')]))).toBe(
      true,
    );
  });

  test('subsup with braces', () => {
    const row = parse('x_{i=0}^{10}');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.char('x'),
          builders.subsup(
            [builders.char('i'), builders.char('='), builders.char('0')],
            [builders.char('1'), builders.char('0')],
          ),
        ]),
      ),
    ).toBe(true);
  });

  describe('big operators', () => {
    const chars = (str: string): types.CharNode[] =>
      [...str].map((c) => builders.char(c));
    const lim = (): types.CharRow => builders.row(chars('lim'));

    test.each([
      [
        '\\sum_{i=0}^{10}',
        builders.limits(builders.char('\u2211'), chars('i=0'), chars('10')),
      ],
      // The limits can come in either order, with spaces before them.
      [
        '\\sum ^{n} _{i=0}',
        builders.limits(builders.char('\u2211'), chars('i=0'), chars('n')),
      ],
      ['\\sum', builders.limits(builders.char('\u2211'), [], [])],
      ['\\prod_i', builders.limits(builders.char('\u220F'), chars('i'), [])],
      [
        '\\int_0^1',
        builders.limits(builders.char('\u222B'), chars('0'), chars('1')),
      ],
      ['\\lim_{x\\rightarrow0}', builders.limits(lim(), chars('x\u21920'))],
      ['\\lim', builders.limits(lim(), [])],
    ])('%s is a limits node', (tex, expected) => {
      expect(util.isEqual(parse(tex), builders.row([expected]))).toBe(true);
    });

    test('the operator is followed by the rest of the row', () => {
      const row = parse('\\sum_{i}i+1');

      expect(
        util.isEqual(
          row,
          builders.row([
            builders.limits(builders.char('\u2211'), chars('i'), []),
            ...chars('i+1'),
          ]),
        ),
      ).toBe(true);
    });

    test('\\iint, which has no limits node, is a char', () => {
      const row = parse('\\iint_D');

      expect(
        util.isEqual(
          row,
          builders.row([builders.char('\u222C'), builders.subsup(chars('D'))]),
        ),
      ).toBe(true);
    });
  });

  test('delimiters with parens', () => {
    const row = parse('a+\\left(x-1\\right)-b');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.char('a'),
          builders.char('+'),
          builders.delimited(
            [builders.char('x'), builders.char('\u2212'), builders.char('1')],
            builders.char('('),
            builders.char(')'),
          ),
          builders.char('\u2212'),
          builders.char('b'),
        ]),
      ),
    ).toBe(true);
  });

  test('delimiters with brackets', () => {
    const row = parse('\\left[x-1\\right]');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.delimited(
            [builders.char('x'), builders.char('\u2212'), builders.char('1')],
            builders.char('['),
            builders.char(']'),
          ),
        ]),
      ),
    ).toBe(true);
  });

  test('frac 1/x', () => {
    const row = parse('\\frac1x');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.frac([builders.char('1')], [builders.char('x')]),
        ]),
      ),
    ).toBe(true);
  });

  test('frac x/y', () => {
    const row = parse('\\frac xy');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.frac([builders.char('x')], [builders.char('y')]),
        ]),
      ),
    ).toBe(true);
  });

  test('frac with braces', () => {
    const row = parse('\\frac{x+1}{x-1}');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.frac(
            [builders.char('x'), builders.char('+'), builders.char('1')],
            [builders.char('x'), builders.char('\u2212'), builders.char('1')],
          ),
        ]),
      ),
    ).toBe(true);
  });

  test('\\sqrt x', () => {
    const row = parse('\\sqrt x');

    expect(
      util.isEqual(
        row,
        builders.row([builders.root(null, [builders.char('x')])]),
      ),
    ).toBe(true);
  });

  test('\\sqrt[n]x', () => {
    const row = parse('\\sqrt[n]x');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.root([builders.char('n')], [builders.char('x')]),
        ]),
      ),
    ).toBe(true);
  });

  test('\\sqrt{x+1}', () => {
    const row = parse('\\sqrt{x+1}');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.root(null, [
            builders.char('x'),
            builders.char('+'),
            builders.char('1'),
          ]),
        ]),
      ),
    ).toBe(true);
  });

  test('\\sqrt[n-1]{x+1}', () => {
    const row = parse('\\sqrt[n-1]{x+1}');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.root(
            [builders.char('n'), builders.char('\u2212'), builders.char('1')],
            [builders.char('x'), builders.char('+'), builders.char('1')],
          ),
        ]),
      ),
    ).toBe(true);
  });

  test('\\vec{u}+\\hat v', () => {
    const row = parse('\\vec{u}+\\hat v');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.accent([builders.char('u')], AccentType.Vec),
          builders.char('+'),
          builders.accent([builders.char('v')], AccentType.Hat),
        ]),
      ),
    ).toBe(true);
  });

  test('bmatrix', () => {
    const row = parse('\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.matrix(
            [
              builders.row([builders.char('a')]),
              builders.row([builders.char('b')]),
              builders.row([builders.char('c')]),
              builders.row([builders.char('d')]),
            ],
            2,
            2,
            {
              left: builders.char('['),
              right: builders.char(']'),
            },
          ),
        ]),
      ),
    ).toBe(true);
  });

  test('pmatrix', () => {
    const row = parse('\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}');

    expect(
      util.isEqual(
        row,
        builders.row([
          builders.matrix(
            [
              builders.row([builders.char('a')]),
              builders.row([builders.char('b')]),
              builders.row([builders.char('c')]),
              builders.row([builders.char('d')]),
            ],
            2,
            2,
            {
              left: builders.char('('),
              right: builders.char(')'),
            },
          ),
        ]),
      ),
    ).toBe(true);
  });

  // The shape of a parsed matrix: its row and column counts, delimiters and
  // the TeX of each cell, row by row.
  const shape = (tex: string): unknown => {
    const [node] = parse(tex).children;
    if (node.type !== 'table') {
      throw new Error('not a matrix');
    }
    const cellText = (cell: (typeof node.children)[number]): string =>
      cell
        ? cell.children
            .map((c) => (c.type === 'char' ? c.value : c.type))
            .join('')
        : '';
    return {
      rowCount: node.rowCount,
      colCount: node.colCount,
      delimiters: node.delimiters
        ? [node.delimiters.left.value, node.delimiters.right.value]
        : null,
      cells: node.children.map(cellText),
    };
  };

  test.each([
    ['matrix', null],
    ['pmatrix', ['(', ')']],
    ['bmatrix', ['[', ']']],
    ['Bmatrix', ['{', '}']],
    ['vmatrix', ['|', '|']],
    ['Vmatrix', ['\u2016', '\u2016']],
  ])('%s', (name, delimiters) => {
    expect(shape(`\\begin{${name}}a&b\\\\c&d\\end{${name}}`)).toEqual({
      rowCount: 2,
      colCount: 2,
      delimiters,
      cells: ['a', 'b', 'c', 'd'],
    });
  });

  test('matrix with more columns than rows', () => {
    expect(shape('\\begin{bmatrix}a&b&c\\\\d&e+1&f\\end{bmatrix}')).toEqual({
      rowCount: 2,
      colCount: 3,
      delimiters: ['[', ']'],
      cells: ['a', 'b', 'c', 'd', 'e+1', 'f'],
    });
  });

  test('matrix with one row', () => {
    expect(shape('\\begin{pmatrix}a&b&c\\end{pmatrix}')).toEqual({
      rowCount: 1,
      colCount: 3,
      delimiters: ['(', ')'],
      cells: ['a', 'b', 'c'],
    });
  });

  test('matrix with one column', () => {
    expect(shape('\\begin{pmatrix}a\\\\b\\\\c\\end{pmatrix}')).toEqual({
      rowCount: 3,
      colCount: 1,
      delimiters: ['(', ')'],
      cells: ['a', 'b', 'c'],
    });
  });

  test('matrix with a \\\\ after its last row', () => {
    expect(shape('\\begin{bmatrix}a&b\\\\c&d\\\\\\end{bmatrix}')).toEqual({
      rowCount: 2,
      colCount: 2,
      delimiters: ['[', ']'],
      cells: ['a', 'b', 'c', 'd'],
    });
  });

  test('matrix with spaces', () => {
    expect(shape('\\begin{bmatrix} a & b \\\\ c & -d \\end{bmatrix}')).toEqual({
      rowCount: 2,
      colCount: 2,
      delimiters: ['[', ']'],
      cells: ['a', 'b', 'c', '\u2212d'],
    });
  });

  test('matrix (inconsistent column count)', () => {
    expect(() => {
      parse('\\begin{bmatrix}a&b\\\\c\\end{bmatrix}');
    }).toThrowErrorMatchingInlineSnapshot(
      `[Error: inconsistent number of columns]`,
    );
  });

  test('matrix (missing \\end)', () => {
    expect(() =>
      parse('\\begin{bmatrix}a&b\\\\c&d'),
    ).toThrowErrorMatchingInlineSnapshot(`[Error: expected \\end]`);
  });

  test('matrix (mismatched begin/end)', () => {
    expect(() =>
      parse('\\begin{bmatrix}a&b\\\\c&d\\end{pmatrix}'),
    ).toThrowErrorMatchingInlineSnapshot(`[Error: mismatched begin/end]`);
  });

  test('matrix (inconsistent column count in the last row)', () => {
    expect(() =>
      parse('\\begin{bmatrix}a&b\\\\c&d&e\\end{bmatrix}'),
    ).toThrowErrorMatchingInlineSnapshot(
      `[Error: inconsistent number of columns]`,
    );
  });

  test('matrix (unknown matrix type)', () => {
    expect(() =>
      parse('\\begin{kmatrix}a&b\\\\c&d\\end{kmatrix}'),
    ).toThrowErrorMatchingInlineSnapshot(`[Error: unknown matrix type]`);
  });

  test('unexpected rbrace', () => {
    expect(() => parse('}')).toThrowErrorMatchingInlineSnapshot(
      `[Error: unexpected rbrace]`,
    );
  });

  test('no right delimiter', () => {
    expect(() => parse('\\left(a+b')).toThrowErrorMatchingInlineSnapshot(
      `[Error: no right delimiter]`,
    );
  });

  test('an unknown delimiter', () => {
    expect(() =>
      parse('\\left\\foo x\\right)'),
    ).toThrowErrorMatchingInlineSnapshot(`[Error: unknown delimiter: \\foo]`);
  });

  test('unexpected right delimiter', () => {
    expect(() => parse('\\right)')).toThrowErrorMatchingInlineSnapshot(
      `[Error: unexpected right delimiter]`,
    );
  });

  describe('bare delimiters', () => {
    const { row, char, delimited } = builders;

    test('(a) becomes a delimited node', () => {
      expect(
        util.isEqual(
          parse('(a)'),
          row([delimited([char('a')], char('('), char(')'))]),
        ),
      ).toBe(true);
    });

    test('nested parens', () => {
      expect(
        util.isEqual(
          parse('((a)b)'),
          row([
            delimited(
              [delimited([char('a')], char('('), char(')')), char('b')],
              char('('),
              char(')'),
            ),
          ]),
        ),
      ).toBe(true);
    });

    test('an unmatched paren stays a plain char', () => {
      expect(
        util.isEqual(
          parse('[0,1)'),
          row([char('['), char('0'), char(','), char('1'), char(')')]),
        ),
      ).toBe(true);
      expect(util.isEqual(parse('(a'), row([char('('), char('a')]))).toBe(true);
    });

    test('a paren group ends at the end of its enclosing group', () => {
      expect(
        util.isEqual(
          parse('\\frac{(a}{b)}'),
          row([builders.frac([char('('), char('a')], [char('b'), char(')')])]),
        ),
      ).toBe(true);
    });

    test('|x| becomes a delimited node', () => {
      expect(
        util.isEqual(
          parse('|x|'),
          row([delimited([char('x')], char('|'), char('|'))]),
        ),
      ).toBe(true);
    });

    test('a bar after an operator opens a new absolute value', () => {
      expect(
        util.isEqual(
          parse('|x|+|y|'),
          row([
            delimited([char('x')], char('|'), char('|')),
            char('+'),
            delimited([char('y')], char('|'), char('|')),
          ]),
        ),
      ).toBe(true);
    });

    test('many unmatched parens', () => {
      const input = '('.repeat(1000);
      expect(parse(input).children).toHaveLength(1000);
    });
  });

  describe('superscripts with a leading minus', () => {
    test('x^-2 is x^{-2}', () => {
      expect(
        util.isEqual(
          parse('x^-2'),
          builders.row([builders.char('x'), util.sup('−2')]),
        ),
      ).toBe(true);
    });

    test('x_-1', () => {
      expect(
        util.isEqual(
          parse('x_-1'),
          builders.row([builders.char('x'), util.sub('−1')]),
        ),
      ).toBe(true);
    });

    test('a missing superscript throws', () => {
      expect(() => parse('x^')).toThrowErrorMatchingInlineSnapshot(
        `[Error: expected a subscript or superscript]`,
      );
    });
  });

  test('\\div and \\ne', () => {
    expect(
      util.isEqual(
        parse('a\\div b\\ne c'),
        builders.row([
          builders.char('a'),
          builders.char('÷'),
          builders.char('b'),
          builders.char('≠'),
          builders.char('c'),
        ]),
      ),
    ).toBe(true);
  });

  test('trailing whitespace is ignored', () => {
    expect(util.isEqual(parse('x  '), builders.row([builders.char('x')]))).toBe(
      true,
    );
  });

  test.each([
    ['\\cup', '\u222a'],
    ['\\cap', '\u2229'],
    ['\\emptyset', '\u2205'],
    ['\\ldots', '\u2026'],
    ['\\cdots', '\u22ef'],
    ['\\to', '\u2192'],
    ['\\approx', '\u2248'],
    ['\\perp', '\u22a5'],
    ['\\parallel', '\u2225'],
    ['\\circ', '\u2218'],
    ['\\{', '{'],
    ['\\}', '}'],
  ])('%s becomes the char %s', (tex, expected) => {
    expect(
      util.isEqual(parse(tex), builders.row([builders.char(expected)])),
    ).toBe(true);
  });
});

describe('degrees', () => {
  test.each(['30^\\circ', '30^{\\circ}', '30 ^ \\circ', '30\\degree'])(
    '%s is 30 followed by the char °',
    (tex) => {
      expect(
        util.isEqual(
          parse(tex),
          builders.row([
            builders.char('3'),
            builders.char('0'),
            builders.char('\u00b0'),
          ]),
        ),
      ).toBe(true);
    },
  );

  test('a subscript keeps a superscript \\circ as a subsup', () => {
    expect(
      util.isEqual(
        parse('x_1^\\circ'),
        builders.row([
          builders.char('x'),
          builders.subsup([builders.char('1')], [builders.char('\u2218')]),
        ]),
      ),
    ).toBe(true);
  });

  test('a superscript with more than \\circ in it stays a subsup', () => {
    expect(
      util.isEqual(
        parse('f^{\\circ 2}'),
        builders.row([
          builders.char('f'),
          builders.subsup(undefined, [
            builders.char('\u2218'),
            builders.char('2'),
          ]),
        ]),
      ),
    ).toBe(true);
  });
});

describe('brace groups', () => {
  // The editor can't edit a row inside a row, so a group that's only a group
  // in TeX goes into the row around it.
  const hasNestedRow = (node: types.CharNode): boolean =>
    node.type === 'row'
      ? node.children.some(
          (child) => child.type === 'row' || hasNestedRow(child),
        )
      : 'children' in node &&
        node.children.some((child) => child !== null && hasNestedRow(child));

  test.each([
    ['{-3z-z}', '-3z-z'],
    ['{-3z-z}=', '-3z-z='],
    ['a{b+c}d', 'ab+cd'],
    ['{{x}}', 'x'],
    ['{}x', 'x'],
    ['\\textcolor{red}{x}+{y}', '\\textcolor{red}{x}+y'],
    ['\\mathbb{RC}', '\\mathbb{R}\\mathbb{C}'],
    ['\\frac{{a}b}{c}', '\\frac{ab}{c}'],
    ['x^{{2}}', 'x^2'],
    [
      '\\begin{pmatrix}{a}&b\\end{pmatrix}',
      '\\begin{pmatrix}a&b\\end{pmatrix}',
    ],
  ])('%s parses the same as %s', (grouped, ungrouped) => {
    const row = parse(grouped);

    expect(util.isEqual(row, parse(ungrouped))).toBe(true);
    expect(hasNestedRow(row)).toBe(false);
  });
});

describe('\\mathbb and \\not', () => {
  const chars = (row: types.CharRow): string[] =>
    row.children.map((node) => (node.type === 'char' ? node.value : node.type));

  test.each([
    ['\\mathbb{R}', ['ℝ']],
    ['\\mathbb R', ['ℝ']],
    ['x\\in\\mathbb{Z}', ['x', '∈', 'ℤ']],
    // There's no double-struck char for A, so it's kept as it is.
    ['\\mathbb{A}', ['A']],
    ['\\not\\in', ['∉']],
    ['\\not\\ni', ['∌']],
    ['a\\not=b', ['a', '≠', 'b']],
    ['A\\not\\subset B', ['A', '⊄', 'B']],
  ])('%s', (tex, expected) => {
    expect(chars(parse(tex))).toEqual(expected);
  });

  test('\\not before something that is not a relation throws', () => {
    expect(() => parse('\\not x')).toThrow(
      "\\not isn't followed by a relation it can negate",
    );
  });
});

describe('characters outside the BMP', () => {
  const chars = (row: types.CharRow): string[] =>
    row.children.map((node) => (node.type === 'char' ? node.value : node.type));

  test.each([
    ['\u{1d465}+1', ['\u{1d465}', '+', '1']],
    ['\u{1d453}(\u{1d465})', ['\u{1d453}', 'delimited']],
    ['\\left\u{1d465}\\right)', ['delimited']],
    ['x^\u{1d466}', ['x', 'subsup']],
  ])('%s becomes one char per code point', (tex, expected) => {
    expect(chars(parse(tex))).toEqual(expected);
  });

  test('a script holds the whole character', () => {
    const [, subsup] = parse('x^\u{1d466}').children;

    expect(subsup.type === 'subsup' && subsup.children[1]?.children).toEqual([
      expect.objectContaining({ type: 'char', value: '\u{1d466}' }),
    ]);
  });
});
