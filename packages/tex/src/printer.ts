import { types, NodeType, spacing } from '@math-blocks/editor';
import { UnreachableCaseError } from '@math-blocks/core';

import { ESCAPED_CHARS } from './escaped-chars';
import { macros } from './macros';
import { MATRIX_ENVIRONMENTS } from './matrix-environments';

// Greek letters that look like Latin ones.  LaTeX has no command for them,
// e.g. no `\Alpha`, so they're printed as they are.
const NO_COMMAND = new Set([
  'Alpha',
  'Beta',
  'Epsilon',
  'Zeta',
  'Eta',
  'Iota',
  'Kappa',
  'Mu',
  'Nu',
  'Omicron',
  'Rho',
  'Tau',
  'Chi',
  'omicron',
]);

// The TeX for chars whose last name in `macros` isn't a standard command,
// e.g. `\\isin` or `\\reals`, which LaTeX and MathJax don't know.  `Tex.parse`
// still reads every name in `macros`.
const PRINT_AS: Record<string, string> = {
  '\u2208': '\\in', // ∈
  '\u220b': '\\ni', // ∋
  '\u220c': '\\not\\ni', // ∌
  '\u2283': '\\supset', // ⊃
  '\u2102': '\\mathbb{C}', // ℂ
  '\u210d': '\\mathbb{H}', // ℍ
  '\u2115': '\\mathbb{N}', // ℕ
  '\u2119': '\\mathbb{P}', // ℙ
  '\u211a': '\\mathbb{Q}', // ℚ
  '\u211d': '\\mathbb{R}', // ℝ
  '\u2124': '\\mathbb{Z}', // ℤ
  // `\\degree` needs the gensymb package in LaTeX, but every TeX reader
  // knows a superscript `\\circ`.
  '\u00b0': '^{\\circ}', // °
};

// The TeX command for each Unicode spacing code point that has one. The
// others are printed as `\\hspace` with their width.
const SPACE_COMMANDS: Record<string, string> = {
  '\u2009': '\\,', // thin space
  '\u205F': '\\:', // medium mathematical space
  // TeX's `\\;` is 5/18 em, and `Tex.parse` reads it as this space, the
  // closest code point, so it's printed back as `\\;`.
  '\u2005': '\\;', // four-per-em space
  '\u2002': '\\enspace', // en space
  '\u2003': '\\quad', // em space
  [spacing.NO_BREAK_SPACE]: '~',
};

const printSpace = (char: string): string =>
  SPACE_COMMANDS[char] ??
  `\\hspace{${Number(spacing.SPACE_WIDTHS[char].toFixed(4))}em}`;

// The function names that LaTeX (with amsmath) has a command for.  Other names
// in `macros`, such as `rank` and `sech`, are printed with `\\operatorname`.
const STANDARD_FUNCTIONS = new Set([
  'arccos',
  'arcsin',
  'arctan',
  'arg',
  'cos',
  'cosh',
  'cot',
  'coth',
  'csc',
  'deg',
  'det',
  'dim',
  'exp',
  'gcd',
  'hom',
  'inf',
  'ker',
  'lg',
  'lim',
  'liminf',
  'limsup',
  'ln',
  'log',
  'max',
  'min',
  'mod',
  'Pr',
  'sec',
  'sin',
  'sinh',
  'sup',
  'tan',
  'tanh',
]);

for (const [name, value] of Object.entries(macros)) {
  if (name === value && !STANDARD_FUNCTIONS.has(name)) {
    PRINT_AS[value] = `\\operatorname{${name}}`;
  }
}

/**
 * Prints a colour as the argument of `\\textcolor`.  A hex colour, e.g.
 * `#ff0000`, is printed in xcolor's HTML model and an `rgb()` colour in its
 * RGB model, since LaTeX reads neither form as a colour name.  Any other
 * colour, such as `red`, is printed as its name.
 */
const printColor = (color: string): string => {
  const hex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(color);
  if (hex) {
    const digits =
      hex[1].length === 3
        ? [...hex[1]].map((digit) => digit + digit).join('')
        : hex[1];
    return `[HTML]{${digits}}`;
  }
  const rgb = /^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/.exec(color);
  if (rgb) {
    return `[RGB]{${rgb[1]},${rgb[2]},${rgb[3]}}`;
  }
  return `{${color}}`;
};

// Maps each char to the name of the command that prints it.  When a char has
// several names in `macros`, the last one wins.
const invertedMacros: Record<string, string> = {};
for (const [key, value] of Object.entries(macros)) {
  if (!NO_COMMAND.has(key)) {
    invertedMacros[value] = key;
  }
}

/**
 * Prints a table as a matrix environment, e.g. `\begin{bmatrix}a&b\\c&d\end{bmatrix}`.
 * The environment is picked by the table's delimiters.  Delimiters that no
 * environment has, such as `[` and `)`, are printed with `\left` and
 * `\right` around a `matrix`.
 */
const printTable = (
  node: types.CharTable,
  printNode: (node: types.CharNode) => string,
  printDelimiter: (delim: types.CharAtom) => string,
): string => {
  const rows: string[] = [];
  for (let i = 0; i < node.rowCount; i++) {
    const cells: string[] = [];
    for (let j = 0; j < node.colCount; j++) {
      const cell = node.children[i * node.colCount + j];
      const tex = cell ? printNode(cell) : '';
      // With one column, an empty last cell would leave a `\\` right before
      // `\end`, which ends the last row instead of starting an empty one.
      const isLast = i === node.rowCount - 1 && node.colCount === 1;
      cells.push(tex === '' && isLast && i > 0 ? '{}' : tex);
    }
    rows.push(cells.join('&'));
  }
  const body = rows.join('\\\\');

  const { delimiters } = node;
  const name = [...MATRIX_ENVIRONMENTS].find(([, delims]) =>
    delims && delimiters
      ? delims[0] === delimiters.left.value &&
        delims[1] === delimiters.right.value
      : !delims && !delimiters,
  )?.[0];
  if (name) {
    return `\\begin{${name}}${body}\\end{${name}}`;
  }
  // Only a table with delimiters gets here, since `matrix` has none.
  const left = delimiters ? printDelimiter(delimiters.left) : '.';
  const right = delimiters ? printDelimiter(delimiters.right) : '.';
  return `\\left${left}\\begin{matrix}${body}\\end{matrix}\\right${right}`;
};

/**
 * Whether a letter after `prev` needs a space before it.  A letter right after
 * a command name would become part of the name, e.g. `\\gt` followed by `y`
 * would be read as `\\gty`.  Callers pass the last child's TeX, not all of
 * the row's so far, so that printing a row stays linear in its length.
 */
const needsSpace = (prev: string, next: string): boolean =>
  /\\[a-zA-Z]+$/.test(prev) && /^[a-zA-Z]/.test(next);

type Options = {
  // Use simple delimiters like (, ), [, ], {, }, etc.
  // This is primarily used it testing.
  readonly simpleDelimiters?: boolean;
};

export const print = (node: types.CharNode, options: Options = {}): string => {
  // A delimiter after `\\left` or `\\right`, e.g. `\\{`, `\\|` for a double
  // bar, or `.` for an empty one.
  const printDelimiter = (delim: types.CharAtom): string =>
    delim.value === '\u2016' ? '\\|' : delim.value === '' ? '.' : _print(delim);

  const _print = (node: types.CharNode): string => {
    switch (node.type) {
      case 'char': {
        if (node.value === '\u2212') {
          return '-';
        }
        if (node.value === '\u00b7') {
          return '*';
        }
        // Chars that are special in TeX are escaped, e.g. `&` would split a
        // matrix cell, and `%` would start a comment.
        if (spacing.isSpace(node.value)) {
          return printSpace(node.value);
        }
        if (ESCAPED_CHARS.includes(node.value)) {
          return `\\${node.value}`;
        }
        if (node.value === '\u2016') {
          return '\\|';
        }
        if (node.value in PRINT_AS) {
          return PRINT_AS[node.value];
        }
        if (node.value in invertedMacros) {
          return `\\${invertedMacros[node.value]}`;
        }
        return node.value;
      }
      case 'operatorName': {
        // `\\sin`, or `\\operatorname{rank}` for a name that LaTeX has no
        // command for.
        const { value } = node;
        if (value in PRINT_AS) {
          return PRINT_AS[value];
        }
        if (invertedMacros[value] === value) {
          return `\\${value}`;
        }
        return `\\operatorname{${value}}`;
      }
      case NodeType.Row: {
        // Consecutive children with the same colour and cancel strike are
        // printed as one group, e.g. `\\textcolor{red}{2x}` or `\\cancel{2}`.
        type Run = { style: types.Style; tex: string; last: string };
        const runs: Run[] = [];
        node.children.forEach((child, index) => {
          const run = runs[runs.length - 1];
          let tex = _print(child);
          // A `°` is printed as a superscript, which can't follow another
          // one, so it gets an empty base: `x^{2}{}^{\\circ}`.  `Tex.parse`
          // reads it the same as `x^{2}^{\\circ}`, but LaTeX stops with "Double
          // superscript", and KaTeX and MathJax report one too, so without
          // the `{}` the TeX couldn't be pasted into them.
          if (
            child.type === 'char' &&
            child.value === '\u00b0' &&
            node.children[index - 1]?.type === NodeType.SubSup
          ) {
            tex = `{}${tex}`;
          }
          if (
            run &&
            run.style.color === child.style.color &&
            run.style.cancel === child.style.cancel
          ) {
            run.tex += (needsSpace(run.last, tex) ? ' ' : '') + tex;
            run.last = tex;
          } else {
            runs.push({ style: child.style, tex, last: tex });
          }
        });
        let result = '';
        let prev = '';
        for (const { style, tex, last } of runs) {
          let str = style.cancel !== undefined ? `\\cancel{${tex}}` : tex;
          if (style.color) {
            str = `\\textcolor${printColor(style.color)}{${str}}`;
          }
          if (needsSpace(prev, str)) {
            result += ' ';
          }
          result += str;
          prev = str === tex ? last : str;
        }
        return result;
      }
      case NodeType.Delimited: {
        const left = options.simpleDelimiters
          ? _print(node.leftDelim)
          : `\\left${printDelimiter(node.leftDelim)}`;
        const right = options.simpleDelimiters
          ? _print(node.rightDelim)
          : `\\right${printDelimiter(node.rightDelim)}`;
        const inner = _print(node.children[0]);
        // A letter after a named delimiter, e.g. `\\langle`, would become part
        // of its name.
        const space = /\\[a-zA-Z]+$/.test(left) && /^[a-zA-Z]/.test(inner);
        return `${left}${space ? ' ' : ''}${inner}${right}`;
      }
      case NodeType.Accent: {
        return `\\${node.accent}{${_print(node.children[0])}}`;
      }
      case NodeType.Macro: {
        // A macro holds the name of a command that's still being typed, e.g.
        // 'p', 'm', without the backslash, which the editor draws itself.
        // Right after the backslash is typed, the name is empty, and nothing
        // is printed, since a lone `\\` would join with what follows it.
        const name = node.children[0].children.map(_print).join('');
        return name === '' ? '' : `\\${name}`;
      }
      case NodeType.Table: {
        return printTable(node, _print, printDelimiter);
      }
      case NodeType.SubSup: {
        const [sub, sup] = node.children;
        if (sub && sup) {
          return `_{${_print(sub)}}^{${_print(sup)}}`;
        } else if (sub) {
          return `_{${_print(sub)}}`;
        } else if (sup) {
          return `^{${_print(sup)}}`;
        } else {
          return '';
        }
      }
      // TODO: get rid of limites and use sub/sup instead
      case NodeType.Limits: {
        const [lower, upper] = node.children;
        // `lim` is a row of the letters l, i and m.
        const name =
          node.inner.type === NodeType.Row
            ? node.inner.children
                .map((child) => (child.type === 'char' ? child.value : ''))
                .join('')
            : '';
        let result =
          name in invertedMacros
            ? `\\${invertedMacros[name]}`
            : _print(node.inner);
        // Empty limits, such as the upper limit of `\sum_{i}`, are left out.
        if (lower.children.length > 0) {
          result += `_{${_print(lower)}}`;
        }
        if (upper && upper.children.length > 0) {
          result += `^{${_print(upper)}}`;
        }
        return result;
      }
      case NodeType.Frac: {
        const numerator = _print(node.children[0]);
        const denominator = _print(node.children[1]);
        return `\\frac{${numerator}}{${denominator}}`;
      }
      case NodeType.Root: {
        const radicand = _print(node.children[1]);
        if (!node.children[0]) {
          return `\\sqrt{${radicand}}`;
        }
        // A `]` in the index would end it early, so the index is put in
        // braces, which TeX reads as its contents.
        const index = _print(node.children[0]);
        return index.includes(']')
          ? `\\sqrt[{${index}}]{${radicand}}`
          : `\\sqrt[${index}]{${radicand}}`;
      }
      default: {
        throw new UnreachableCaseError(node);
      }
    }
  };

  return _print(node);
};
