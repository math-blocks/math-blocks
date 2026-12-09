import * as Editor from '@math-blocks/editor';

import { operators, macros } from '../macros';
import { rowFromClipboard, selectionToTeX } from '../clipboard';
import { parse } from '../parser';
import { print } from '../printer';

const { makeSelection, makeRangeSelection } = Editor.SelectionUtils;

describe('operators', () => {
  test('are the macros that stand for themselves', () => {
    expect(operators).toEqual(
      expect.arrayContaining(['sin', 'cos', 'lim', 'log', 'max']),
    );
    for (const name of operators) {
      expect(macros[name]).toBe(name);
    }
    expect(operators).not.toContain('infty');
  });
});

describe('selectionToTeX', () => {
  const math = parse('x^{2}+\\frac{1}{2}');

  test('prints the selected part of the row', () => {
    expect(selectionToTeX(math, makeRangeSelection([], 0, [], 2))).toBe(
      'x^{2}',
    );
    expect(
      selectionToTeX(math, makeRangeSelection([], 0, [], math.children.length)),
    ).toBe(print(math));
  });

  test('gives null when nothing is selected', () => {
    expect(selectionToTeX(math, makeSelection([], 1))).toBe(null);
  });
});

describe('rowFromClipboard', () => {
  const tex = (text: string): string | null => {
    const row = rowFromClipboard(text);
    return row && print(row);
  };

  test('reads TeX, and what selectionToTeX copies', () => {
    const math = parse('x^{2}+\\frac{1}{2}');
    const copied = selectionToTeX(
      math,
      makeRangeSelection([], 0, [], math.children.length),
    );
    expect(copied).not.toBe(null);
    expect(tex(copied ?? '')).toBe(copied);
  });

  test.each([['$x+1$'], ['$$x+1$$'], ['\\(x+1\\)'], ['\\[x+1\\]']])(
    'drops the delimiters around %j',
    (text) => {
      expect(tex(text)).toBe('x+1');
    },
  );

  test('keeps dollar signs in text with more than one piece of math', () => {
    expect(tex('$x$ and $y$')).toContain('$');
  });

  test('reads line breaks and tabs as spaces', () => {
    expect(tex('\\frac{a}\n{b}\t+1')).toBe('\\frac{a}{b}+1');
  });

  test("gives null for text that isn't TeX it understands", () => {
    expect(rowFromClipboard('x^')).toBe(null);
  });
});
