import { builders } from '@math-blocks/editor';
import type { types } from '@math-blocks/editor';

import { print } from '../printer';
import { parse } from '../parser';

const { char, row, frac } = builders;

const colored = (value: string, color: string): types.CharAtom => ({
  ...char(value),
  style: { color },
});

const cancelled = (value: string, cancel: number): types.CharAtom => ({
  ...char(value),
  style: { cancel },
});

// The colours and cancel strikes of each char, in order, ignoring ids.
const styles = (node: types.CharNode): unknown[] => {
  if (node.type === 'char') {
    return [{ value: node.value, ...node.style }];
  }
  const own = node.style.color ? [{ type: node.type, ...node.style }] : [];
  const children = node.type === 'row' ? node.children : [];
  return [...own, ...children.flatMap(styles)];
};

// Cancel ids are new on every parse, so compare which chars share one.
const cancelGroups = (node: types.CharRow): string[] => {
  const groups = new Map<number, string>();
  const visit = (n: types.CharNode): void => {
    if (n.type === 'char' && n.style.cancel !== undefined) {
      groups.set(n.style.cancel, (groups.get(n.style.cancel) ?? '') + n.value);
    }
    if (n.type !== 'char' && n.type !== 'operatorName') {
      for (const child of n.children) {
        if (child) {
          visit(child);
        }
      }
    }
  };
  visit(node);
  return [...groups.values()];
};

describe('colours', () => {
  test('a run of chars with the same colour is one group', () => {
    const node = row([
      char('1'),
      char('+'),
      colored('2', 'red'),
      colored('x', 'red'),
      colored('y', 'blue'),
    ]);
    const tex = print(node);

    expect(tex).toBe('1+\\textcolor{red}{2x}\\textcolor{blue}{y}');
    expect(styles(parse(tex))).toEqual(styles(node));
  });

  test.each([
    ['red', '\\textcolor{red}{x}', 'red'],
    ['#ff0000', '\\textcolor[HTML]{ff0000}{x}', '#ff0000'],
    ['#F00', '\\textcolor[HTML]{FF0000}{x}', '#FF0000'],
    ['rgb(255, 128, 0)', '\\textcolor[RGB]{255,128,0}{x}', 'rgb(255, 128, 0)'],
  ])(
    'the colour %s is printed as LaTeX reads it',
    (color, expected, parsed) => {
      const tex = print(row([colored('x', color)]));
      expect(tex).toBe(expected);
      expect(styles(parse(tex))).toEqual([{ value: 'x', color: parsed }]);
    },
  );

  test('a coloured fraction', () => {
    const node = row([
      { ...frac([char('1')], [char('2')]), style: { color: 'red' } },
    ]);
    const tex = print(node);

    expect(tex).toBe('\\textcolor{red}{\\frac{1}{2}}');
    expect(parse(tex).children[0]).toMatchObject({
      type: 'frac',
      style: { color: 'red' },
    });
  });

  test('a command before a coloured group needs no space', () => {
    expect(print(row([char('π'), colored('x', 'red')]))).toBe(
      '\\pi\\textcolor{red}{x}',
    );
  });

  test('a letter after a command inside a group is separated', () => {
    expect(print(row([colored('π', 'red'), colored('r', 'red')]))).toBe(
      '\\textcolor{red}{\\pi r}',
    );
  });

  test.each([
    ['\\textcolor{red}{x}', 'red'],
    ['\\color{red}{x}', 'red'],
    ['\\textcolor[HTML]{FF0000}{x}', '#FF0000'],
    ['\\textcolor{#ff0000}{x}', '#ff0000'],
    ['\\textcolor {red}{x}', 'red'],
    ['\\textcolor[RGB]{255,0,0}{x}', 'rgb(255, 0, 0)'],
    ['\\textcolor[rgb]{1, 0.5, 0}{x}', 'rgb(255, 128, 0)'],
    ['\\textcolor[gray]{0.5}{x}', 'rgb(128, 128, 128)'],
  ])('%s', (tex, color) => {
    expect(styles(parse(tex))).toEqual([{ value: 'x', color }]);
  });

  test('\\color colours the rest of its group even when a group follows it', () => {
    expect(styles(parse('\\color{red}{a}+b'))).toEqual([
      { value: 'a', color: 'red' },
      { value: '+', color: 'red' },
      { value: 'b', color: 'red' },
    ]);
  });

  test('\\color in a script colours the node after it', () => {
    const [, script] = parse('x^\\color{red}y').children;
    expect(script.type).toBe('subsup');
    if (script.type === 'subsup') {
      expect(styles(script.children[1] ?? row([]))).toEqual([
        { value: 'y', color: 'red' },
      ]);
    }
  });

  test('\\color without an argument colours the rest of its group', () => {
    expect(styles(parse('a{b\\color{red}cd}e'))).toEqual([
      { value: 'a' },
      { value: 'b' },
      { value: 'c', color: 'red' },
      { value: 'd', color: 'red' },
      { value: 'e' },
    ]);
  });

  test.each([
    ['\\textcolor[HTML{x}', 'expected ]'],
    ['\\textcolor x', 'expected {'],
    ['\\textcolor{red', 'expected }'],
  ])('%s throws %s', (tex, message) => {
    expect(() => parse(tex)).toThrow(message);
  });

  test.each([
    '\\textcolor[cmyk]{0,1,1,0}{x}',
    '\\textcolor[HTML]{red}{x}',
    '\\textcolor[RGB]{255,0}{x}',
    '\\textcolor[rgb]{a,b,c}{x}',
    '\\color[cmyk]{0,1,1,0}x',
  ])("%s has a colour it can't convert, so it's left out", (tex) => {
    expect(styles(parse(tex))).toEqual([{ value: 'x' }]);
  });

  test('\\color colours the rest of its group, up to and past \\over', () => {
    const [node] = parse('a\\color{red}b\\over c').children;
    expect(node.type).toBe('frac');
    if (node.type === 'frac') {
      expect(styles(node.children[0])).toEqual([
        { value: 'a' },
        { value: 'b', color: 'red' },
      ]);
      expect(styles(node.children[1])).toEqual([{ value: 'c', color: 'red' }]);
    }
  });

  test("a \\color it can't convert keeps the colour before it", () => {
    expect(styles(parse('\\color{red}a\\color[cmyk]{0,1,1,0}b'))).toEqual([
      { value: 'a', color: 'red' },
      { value: 'b', color: 'red' },
    ]);
  });

  test('a later \\color takes over from an earlier one', () => {
    expect(styles(parse('\\color{red}a\\color{blue}b'))).toEqual([
      { value: 'a', color: 'red' },
      { value: 'b', color: 'blue' },
    ]);
  });

  test('an inner colour wins', () => {
    expect(styles(parse('\\textcolor{red}{a\\textcolor{blue}{b}}'))).toEqual([
      { value: 'a', color: 'red' },
      { value: 'b', color: 'blue' },
    ]);
  });
});

describe('cancel strikes', () => {
  test('chars with the same cancel id are one strike', () => {
    const node = row([
      frac([cancelled('2', 1), char('x')], [cancelled('2', 2), char('y')]),
    ]);
    const tex = print(node);

    expect(tex).toBe('\\frac{\\cancel{2}x}{\\cancel{2}y}');
    expect(cancelGroups(parse(tex))).toEqual(['2', '2']);
  });

  test('a strike over several chars', () => {
    const node = row([cancelled('1', 1), cancelled('0', 1), char('x')]);
    const tex = print(node);

    expect(tex).toBe('\\cancel{10}x');
    expect(cancelGroups(parse(tex))).toEqual(['10']);
  });

  test('a coloured strike', () => {
    const node = row([
      { ...char('2'), style: { color: 'red', cancel: 1 } },
      char('x'),
    ]);
    const tex = print(node);

    expect(tex).toBe('\\textcolor{red}{\\cancel{2}}x');
    expect(styles(parse(tex))[0]).toMatchObject({ value: '2', color: 'red' });
    expect(cancelGroups(parse(tex))).toEqual(['2']);
  });

  test.each(['\\bcancel{2}', '\\xcancel{2}'])('%s', (tex) => {
    expect(cancelGroups(parse(tex))).toEqual(['2']);
  });
});
