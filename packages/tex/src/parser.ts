import { types, builders, isAccentType } from '@math-blocks/editor';

import { ESCAPED_CHARS } from './escaped-chars';
import { macros } from './macros';
import { MATRIX_ENVIRONMENTS } from './matrix-environments';

class Parser {
  index: number;
  readonly input: string;
  readonly leftDelims: string[];
  readonly rightDelims: string[];
  // The terminator that ended the last call to parseRow(), or 'right' if it
  // was ended by `\right`.
  // eslint-disable-next-line functional/prefer-readonly-type
  lastTerminator: string | undefined;
  // Indexes of bare `(` and `|` chars that we already know have no matching
  // closing delimiter.  This avoids re-parsing the same text over and over
  // when there are many unmatched delimiters.
  // eslint-disable-next-line functional/prefer-readonly-type
  readonly unmatched: Set<number>;

  constructor(input: string) {
    this.index = 0;
    this.input = input;
    this.leftDelims = [];
    this.rightDelims = [];
    this.lastTerminator = undefined;
    this.unmatched = new Set();
  }

  /**
   * Returns the character at the index, a whole code point, so that a
   * character outside the BMP, such as 𝑥, isn't split into its surrogates.
   */
  peek(): string {
    const codePoint = this.input.codePointAt(this.index);
    return codePoint === undefined ? '' : String.fromCodePoint(codePoint);
  }

  consume(): void {
    this.index += this.peek().length || 1;
  }

  parse(): types.CharRow {
    const [row] = this.parseRow();
    return row;
  }

  parseNode(): types.CharNode {
    if (this.index >= this.input.length) {
      throw new Error('unexpected end of input');
    }
    const char = this.peek();

    switch (char) {
      case '{': {
        this.consume(); // '{'
        const [row] = this.parseRow(['}']);
        return row;
      }
      case '_': {
        this.consume(); // '_'
        const sub = this.parseScript();
        if (this.input[this.index] === '^') {
          this.index += 1;
          const sup = this.parseScript();
          return builders.subsup(sub, sup);
        }
        return builders.subsup(sub);
      }
      case '^': {
        this.consume(); // '^'
        const sup = this.parseScript();
        return builders.subsup(undefined, sup);
      }
      case '\\': {
        this.consume(); // '\\'
        let name = '';
        while (this.index < this.input.length) {
          const nextChar = this.input[this.index];
          if (/[a-zA-Z]/.test(nextChar)) {
            name += nextChar;
            this.index += 1;
          } else {
            break;
          }
        }
        return this.parseCommand(name);
      }
      case '}': {
        throw new Error('unexpected rbrace');
      }
      case ' ': {
        this.consume(); // ' '
        return this.parseNode();
      }
      case '-': {
        this.consume(); // '-'
        // TeX uses the ASCII hyphen-minus for subtraction and negation, but the
        // editor represents them with the minus sign (U+2212).
        return builders.char('\u2212');
      }
      default: {
        this.consume();
        return builders.char(char);
      }
    }
  }

  /**
   * Parses the subscript or superscript after a `_` or `^`.
   *
   * TeX reads `x^-2` as `x^{-}2`, but math input fields produce it for
   * `x^{-2}`, so a leading `-` takes the node after it along with it.
   */
  parseScript(): types.CharNode[] {
    while (this.peek() === ' ') {
      this.consume();
    }
    if (this.index >= this.input.length) {
      throw new Error('expected a subscript or superscript');
    }
    const nodes: types.CharNode[] = [];
    if (this.peek() === '-') {
      this.consume(); // '-'
      nodes.push(builders.char('\u2212'));
      while (this.peek() === ' ') {
        this.consume();
      }
      if (this.index >= this.input.length) {
        return nodes;
      }
    }
    const node = this.parseNode();
    nodes.push(...(node.type === 'row' ? node.children : [node]));
    return nodes;
  }

  /**
   * Parses a bare `(…)` or `|…|`, starting at the opening delimiter, into a
   * delimited node, the same node `\left(…\right)` or `\left|…\right|`
   * produces.  If there's no closing delimiter before the end of the enclosing
   * group, it restores the index and returns null, and the caller treats the
   * opening delimiter as a plain char, e.g. in the interval `[0, 1)`.
   */
  tryParseDelimited(
    open: '(' | '|',
    terminators: readonly Terminator[],
  ): types.CharDelimited | null {
    const start = this.index;
    if (this.unmatched.has(start)) {
      return null;
    }
    const close = open === '(' ? ')' : '|';
    this.consume(); // open
    const [inner] = this.parseRow([close, ...terminators]);
    if (this.lastTerminator === close) {
      return builders.delimited(
        inner.children,
        builders.char(open),
        builders.char(close),
      );
    }
    this.unmatched.add(start);
    this.index = start;
    return null;
  }

  /**
   * Parses the delimiter after `\\left` or `\\right`: a char such as `(`, or
   * `\\{`, `\\}` or `\\|`, which is a double bar.
   */
  parseDelimiter(): string {
    if (this.peek() === '\\') {
      this.consume(); // '\\'
      const char = this.peek();
      this.consume(); // char
      return char === '|' ? '\u2016' : char;
    }
    const char = this.peek();
    this.consume(); // char
    return char;
  }

  parseIdentifier(): string {
    let ident = '';
    while (this.index < this.input.length) {
      const nextChar = this.input[this.index];
      if (/[a-zA-Z]/.test(nextChar)) {
        ident += nextChar;
        this.index += 1;
      } else {
        break;
      }
    }
    return ident;
  }

  parseCommand(name: string): types.CharNode {
    switch (name) {
      case 'frac': {
        const num = this.parseNode();
        const den = this.parseNode();

        return builders.frac(
          num.type === 'row' ? num.children : [num],
          den.type === 'row' ? den.children : [den],
        );
      }
      case 'sqrt': {
        let index: types.CharNode | null = null;
        if (this.input[this.index] === '[') {
          this.consume(); // '['
          [index] = this.parseRow([']']);
        }
        const radicand = this.parseNode();
        // An index in braces, e.g. `\\sqrt[{]}]{x}`, is the group's contents.
        const indexChildren =
          index?.children.length === 1 && index.children[0].type === 'row'
            ? index.children[0].children
            : index?.children;
        return builders.root(
          indexChildren ?? null,
          radicand.type === 'row' ? radicand.children : [radicand],
        );
      }
      case 'mathbb': {
        // Double-struck letters, e.g. `\\mathbb{R}` for the reals.  A letter
        // that the editor has no double-struck char for is kept as it is.
        const arg = this.parseNode();
        const chars = (arg.type === 'row' ? arg.children : [arg]).map((node) =>
          node.type === 'char' && node.value in DOUBLE_STRUCK
            ? builders.char(DOUBLE_STRUCK[node.value])
            : node,
        );
        return chars.length === 1 ? chars[0] : builders.row(chars);
      }
      case 'operatorname': {
        // A function name, e.g. `\\operatorname{rank}`.  A name that isn't in
        // `macros` is kept as its letters.
        const arg = this.parseNode();
        const letters = arg.type === 'row' ? arg.children : [arg];
        const name = letters
          .map((node) => (node.type === 'char' ? node.value : ''))
          .join('');
        if (/^[a-z]+$/i.test(name) && name.length === letters.length) {
          return builders.operatorName(name);
        }
        return letters.length === 1 ? letters[0] : builders.row(letters);
      }
      case 'not': {
        // A negated relation, e.g. `\\not\\ni` for ∌ or `\\not=` for ≠.
        const relation = this.parseNode();
        const negated =
          relation.type === 'char' ? NEGATIONS[relation.value] : undefined;
        if (!negated) {
          throw new Error("\\not isn't followed by a relation it can negate");
        }
        return builders.char(negated);
      }
      case 'left': {
        // TODO: check if it's a valid delimiter
        const leftDelim = this.parseDelimiter();
        const [inner, rightDelim] = this.parseRow(['right']);
        if (!rightDelim) {
          throw new Error('no right delimiter');
        }
        return builders.delimited(
          inner.children,
          builders.char(leftDelim),
          builders.char(rightDelim),
        );
      }
      case 'begin': {
        if (this.peek() !== '{') {
          throw new Error('expected {');
        }
        this.consume(); // '{'
        const startName = this.parseIdentifier();
        if (this.peek() !== '}') {
          throw new Error('expected }');
        }
        this.consume(); // '}'

        const delims = MATRIX_ENVIRONMENTS.get(startName);
        if (delims === undefined) {
          throw new Error('unknown matrix type');
        }

        let cell: types.CharRow;
        let terminator: string | undefined;

        const cells: types.CharRow[] = [];

        let currentCol = 0;
        let colCount = 0;
        let rowCount = 0;

        while (terminator !== 'end' && this.index < this.input.length) {
          [cell, terminator] = this.parseRow(['&', '\\', 'end']);
          // An empty cell can be written as `{}`, e.g. at the bottom of a
          // one-column matrix, where nothing at all would read as a `\\`
          // that ends the last row.
          const isEmptyGroup =
            cell.children.length === 1 &&
            cell.children[0].type === 'row' &&
            cell.children[0].children.length === 0;
          if (
            terminator === 'end' &&
            rowCount > 0 &&
            currentCol === 0 &&
            cell.children.length === 0
          ) {
            // A `\\` right before `\end` ends the last row rather than
            // starting a new one, as it does in TeX.
            break;
          }
          if (isEmptyGroup) {
            cell = builders.row([]);
          }
          if (terminator === '&') {
            currentCol += 1;
            cells.push(cell);
          }
          if (terminator === '\\' || terminator === 'end') {
            cells.push(cell);
            currentCol += 1;
            if (rowCount === 0) {
              colCount = currentCol;
            }
            if (currentCol !== colCount) {
              throw new Error('inconsistent number of columns');
            }
            rowCount += 1;
            currentCol = 0;
          }
        }

        if (terminator !== 'end') {
          throw new Error('expected \\end');
        }

        if (this.peek() !== '{') {
          throw new Error('expected {');
        }
        this.consume(); // '{'
        const endName = this.parseIdentifier();
        if (this.peek() !== '}') {
          throw new Error('expected }');
        }
        this.consume(); // '}'

        if (startName !== endName) {
          throw new Error('mismatched begin/end');
        }

        return builders.matrix(
          cells,
          colCount,
          rowCount,
          delims
            ? {
                left: builders.char(delims[0]),
                right: builders.char(delims[1]),
              }
            : undefined,
        );
      }
      default:
        if (isAccentType(name)) {
          const inner = this.parseNode();
          return builders.accent(
            inner.type === 'row' ? inner.children : [inner],
            name,
          );
        }
        if (BIG_OPERATORS.includes(name)) {
          return this.parseBigOperator(name);
        }
        if (macros[name]) {
          // A function name, such as `\\sin`, is one operator name. Other
          // macros, such as `\\pi`, are one char.
          return macros[name] === name && name.length > 1
            ? builders.operatorName(name)
            : builders.char(macros[name]);
        }
        if (name === 'right') {
          throw new Error('unexpected right delimiter');
        }
        // `\{` and `\}` are literal braces, e.g. for sets, and `\&`, `\%`,
        // `\#` and `\$` are those chars.
        if (name === '' && ESCAPED_CHARS.includes(this.peek())) {
          const char = this.peek();
          this.consume(); // char
          return builders.char(char);
        }
        throw new Error(`unknown command: ${name}`);
    }
  }

  /**
   * Parses a big operator, such as `\\sum`, and the `_` and `^` after it into
   * a 'limits' node, which is what the editor inserts for `\\sum`.  The
   * limits can come in either order, and either can be left out.
   */
  parseBigOperator(name: string): types.CharLimits {
    let lower: types.CharNode[] | undefined;
    let upper: types.CharNode[] | undefined;
    for (;;) {
      while (this.peek() === ' ') {
        this.consume();
      }
      if (this.peek() === '_' && !lower) {
        this.consume(); // '_'
        lower = this.parseScript();
      } else if (this.peek() === '^' && !upper) {
        this.consume(); // '^'
        upper = this.parseScript();
      } else {
        break;
      }
    }
    // `lim`, `max` and `min` are a row of the letters of their name, and they
    // only have an upper limit when one is written.
    return WORD_BIG_OPERATORS.includes(name)
      ? builders.limits(
          builders.row([...name].map((char) => builders.char(char))),
          lower ?? [],
          upper,
        )
      : builders.limits(builders.char(macros[name]), lower ?? [], upper ?? []);
  }

  // TODO: ensure there are no unclosed braces
  // TODO: return the terminator that was used to end the row if there was one
  parseRow(
    terminators: readonly Terminator[] = [],
  ): [types.CharRow, string | undefined] {
    const nodes: types.CharNode[] = [];
    this.lastTerminator = undefined;
    while (this.index < this.input.length) {
      const char = this.input[this.index];

      if (char === '\\') {
        this.consume(); // '\\'
        let name = this.parseIdentifier();

        if (name === '' && this.peek() === '\\') {
          name = '\\';
          this.consume(); // '\\'
        }

        if (isTerminator(name) && terminators.includes(name)) {
          this.lastTerminator = name;
          if (name === 'right') {
            // TODO: check if it's a valid delimiter
            const rightDelim = this.parseDelimiter();
            return [builders.row(nodes), rightDelim];
          } else if (name === 'end' || name === '\\') {
            return [builders.row(nodes), name];
          } else {
            const rightDelim = this.input[this.index];
            return [builders.row(nodes), rightDelim];
          }
        } else {
          nodes.push(this.parseCommand(name));
          continue;
        }
      }

      if (char === ' ') {
        this.consume(); // ' '
        continue;
      }

      // A `|` closes an absolute value only if it comes after an operand,
      // otherwise it opens a new one, e.g. the second `|` in `||x|-1|`.
      const isClosingBar =
        char === '|' &&
        nodes.length > 0 &&
        !isOperator(nodes[nodes.length - 1]);

      if (
        isTerminator(char) &&
        terminators.includes(char) &&
        (char !== '|' || isClosingBar)
      ) {
        this.consume(); // terminator
        this.lastTerminator = char;
        return [builders.row(nodes), char];
      }

      if (char === '(' || char === '|') {
        const delimited = this.tryParseDelimited(char, terminators);
        if (delimited) {
          nodes.push(delimited);
          continue;
        }
      }

      nodes.push(this.parseNode());
    }
    this.lastTerminator = undefined;
    return [builders.row(nodes), undefined];
  }
}

// The double-struck chars that `\\mathbb` gives for each letter.
const DOUBLE_STRUCK: Record<string, string> = {
  C: '\u2102', // C → ℂ
  H: '\u210d', // H → ℍ
  N: '\u2115', // N → ℕ
  P: '\u2119', // P → ℙ
  Q: '\u211a', // Q → ℚ
  R: '\u211d', // R → ℝ
  Z: '\u2124', // Z → ℤ
};

// The negated relation that `\\not` gives for each relation.
const NEGATIONS: Record<string, string> = {
  '=': '\u2260', // = → ≠
  '<': '\u226e', // < → ≮
  '>': '\u226f', // > → ≯
  '\u2264': '\u2270', // ≤ → ≰
  '\u2265': '\u2271', // ≥ → ≱
  '\u2208': '\u2209', // ∈ → ∉
  '\u220b': '\u220c', // ∋ → ∌
  '\u2282': '\u2284', // ⊂ → ⊄
  '\u2283': '\u2285', // ⊃ → ⊅
  '\u2286': '\u2288', // ⊆ → ⊈
  '\u2287': '\u2289', // ⊇ → ⊉
};

// The commands for big operators, which become a 'limits' node with the
// limits written after them.  The editor inserts the same node for them.
const WORD_BIG_OPERATORS = ['lim', 'max', 'min'];
const BIG_OPERATORS = ['sum', 'prod', 'int', ...WORD_BIG_OPERATORS];

type Terminator = '&' | '\\' | '}' | ']' | ')' | '|' | 'right' | 'end';

const isTerminator = (name: string): name is Terminator =>
  ['&', '\\', '}', ']', ')', '|', 'right', 'end'].includes(name);

// Chars after which a `|` opens an absolute value rather than closing one.
const OPERATORS = [
  '+',
  '\u2212',
  '\u00b1',
  '\u2213',
  '*',
  '\u00b7',
  '\u00d7',
  '\u22c5',
  '\u00f7',
  '=',
  '\u2260',
  '<',
  '>',
  '\u2264',
  '\u2265',
  ',',
];

const isOperator = (node: types.CharNode): boolean =>
  node.type === 'char' && OPERATORS.includes(node.value);

export const parse = (input: string): types.CharRow => {
  const parser = new Parser(input);
  return parser.parse();
};
