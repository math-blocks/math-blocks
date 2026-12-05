// Sample math for the field and renderer demo pages, built with the editor's
// node builders.
import { builders as b } from '@math-blocks/editor';
import type { types } from '@math-blocks/editor';

type Node = types.CharNode;

// One char node for each character of `text`, by code point, so that a char
// outside the BMP, such as 𝑥, stays in one piece.
export const chars = (text: string): Node[] => [...text].map((c) => b.char(c));

const sup = (text: string): Node => b.subsup(undefined, chars(text));

// The node with `style` added, e.g. a color or a cancel mark.
export const styled = <T extends Node>(
  node: T,
  style: types.CharRow['style'],
): T => ({ ...node, style: { ...node.style, ...style } });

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

// x^□ + □/□ + √□, with an empty superscript, numerator, denominator and
// radicand, for showing the placeholders in empty rows.
export const emptyTemplates = (): types.CharRow =>
  b.row([
    b.char('x'),
    b.subsup(undefined, []),
    b.char('+'),
    b.frac([], []),
    b.char('+'),
    b.root(null, []),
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

// e^{iπ} + 1 = 0
export const eulersIdentity = (): types.CharRow =>
  b.row([b.char('e'), sup('iπ'), ...chars('+1=0')]);

// Σ_{n=1}^∞ 1/n² = π²/6, the Basel problem.
export const baselSum = (): types.CharRow =>
  b.row([
    b.limits(b.char('∑'), chars('n=1'), chars('∞')),
    b.frac(chars('1'), [b.char('n'), sup('2')]),
    b.char('='),
    b.frac([b.char('π'), sup('2')], chars('6')),
  ]);

// ∫₀¹ x² dx = 1/3
export const parabolaArea = (): types.CharRow =>
  b.row([
    b.limits(b.char('∫'), chars('0'), chars('1')),
    b.char('x'),
    sup('2'),
    ...chars('dx='),
    b.frac(chars('1'), chars('3')),
  ]);
