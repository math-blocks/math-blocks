// Sample math for the demo pages, built with the editor's node builders.
import { builders as b } from '@math-blocks/editor';
import type { types } from '@math-blocks/editor';

type Node = types.CharNode;

// One char node for each character of `text`, by code point, so that a char
// outside the BMP, such as 𝑥, stays in one piece.
export const chars = (text: string): Node[] => [...text].map((c) => b.char(c));

const sup = (text: string): Node => b.subsup(undefined, chars(text));

// x = (−b ± √(b² − 4ac)) / 2a
export const quadraticFormula = (): types.CharRow =>
  b.row([
    ...chars('x='),
    b.frac(
      [
        ...chars('−b±'),
        b.root(null, [b.char('b'), sup('2'), ...chars('−4ac')]),
      ],
      chars('2a'),
    ),
  ]);

// 2x + 5 = 10
export const linearEquation = (): types.CharRow => b.row(chars('2x+5=10'));

// x = 2, 3
export const roots = (): types.CharRow => b.row(chars('x=2,3'));

// (x + 1 = 4, which is missing its closing parenthesis.
export const unclosed = (): types.CharRow => b.row(chars('(x+1=4'));

// A polynomial too long for a narrow field.
export const longPolynomial = (): types.CharRow =>
  b.row([
    ...chars('y=8x'),
    sup('6'),
    ...chars('−5x'),
    sup('5'),
    ...chars('+3x'),
    sup('4'),
    ...chars('−2x'),
    sup('3'),
    ...chars('+7x'),
    sup('2'),
    ...chars('−x+12'),
  ]);
