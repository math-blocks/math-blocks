import { getId } from '@math-blocks/core';
import {
  types,
  builders,
  isAccentType,
  AccentType,
  spacing,
} from '@math-blocks/editor';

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
        // `30^\\circ` and `30^{\\circ}` are `30°`.
        if (
          sup.length === 1 &&
          sup[0].type === 'char' &&
          sup[0].value === '\u2218'
        ) {
          return builders.char('\u00b0');
        }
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
        const node = this.parseCommand(name);
        if (node) {
          return node;
        }
        // A command that gives nothing, such as the space `\\,`, is skipped.
        // If nothing follows it, e.g. in `x^\\,`, the node is empty.
        while (this.peek() === ' ') {
          this.consume();
        }
        if (this.index >= this.input.length || this.peek() === '}') {
          return builders.row([]);
        }
        return this.parseNode();
      }
      case '}': {
        throw new Error('unexpected rbrace');
      }
      case ' ': {
        this.consume(); // ' '
        return this.parseNode();
      }
      case '~': {
        this.consume(); // '~'
        return builders.char(spacing.NO_BREAK_SPACE);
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
   * Parses the delimiter after `\\left` or `\\right`: a char such as `(`,
   * `\\{`, `\\}` or `\\|`, which is a double bar, or a named delimiter such
   * as `\\langle`.  `.` is no delimiter at all.
   */
  parseDelimiter(): string {
    while (this.peek() === ' ') {
      this.consume();
    }
    if (this.peek() === '\\') {
      this.consume(); // '\\'
      const name = this.parseIdentifier();
      if (name !== '') {
        const delim = lookup(NAMED_DELIMITERS, name);
        if (delim === undefined) {
          throw new Error(`unknown delimiter: \\${name}`);
        }
        return delim;
      }
      const char = this.peek();
      this.consume(); // char
      return char === '|' ? '\u2016' : char;
    }
    if (this.index >= this.input.length) {
      throw new Error('expected a delimiter');
    }
    const char = this.peek();
    this.consume(); // char
    return char;
  }

  /**
   * Parses the colour argument of `\\textcolor` or `\\color`, e.g. `{red}`,
   * and returns it as a CSS colour.  A colour model before it is converted,
   * e.g. `[HTML]{FF0000}` gives `#FF0000` and `[rgb]{1,0,0}` gives
   * `rgb(255, 0, 0)`.  Returns undefined for a model it doesn't know, such as
   * `cmyk`, so that the chars keep their own colour.
   */
  parseColor(): string | undefined {
    let model = '';
    if (this.peek() === '[') {
      const end = this.input.indexOf(']', this.index);
      if (end === -1) {
        throw new Error('expected ]');
      }
      model = this.input.slice(this.index + 1, end).trim();
      this.index = end + 1;
    }
    while (this.peek() === ' ') {
      this.consume();
    }
    if (this.peek() !== '{') {
      throw new Error('expected {');
    }
    const end = this.input.indexOf('}', this.index);
    if (end === -1) {
      throw new Error('expected }');
    }
    const color = this.input.slice(this.index + 1, end).trim();
    this.index = end + 1;
    return model === '' ? color : convertColor(model, color);
  }

  /** Parses an environment's name, e.g. `matrix` or `align*`. */
  parseEnvironmentName(): string {
    const name = this.parseIdentifier();
    if (this.peek() === '*') {
      this.consume(); // '*'
      return `${name}*`;
    }
    return name;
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

  /**
   * Parses the command with the given name, whose backslash and name have
   * been read, and the arguments after it.  Returns null for a command that
   * gives nothing, such as `\\displaystyle`, which only says how TeX should
   * draw the math.
   */
  parseCommand(name: string): types.CharNode | null {
    switch (name) {
      case 'dfrac':
      case 'tfrac':
      case 'cfrac':
      case 'frac': {
        const num = this.parseNode();
        const den = this.parseNode();

        return builders.frac(
          num.type === 'row' ? num.children : [num],
          den.type === 'row' ? den.children : [den],
        );
      }
      case 'hspace': {
        return this.parseHspace();
      }
      case 'sqrt': {
        let index: types.CharNode | null = null;
        if (this.input[this.index] === '[') {
          this.consume(); // '['
          [index] = this.parseRow([']']);
        }
        const radicand = this.parseNode();
        return builders.root(
          index?.children ?? null,
          radicand.type === 'row' ? radicand.children : [radicand],
        );
      }
      case 'textcolor':
      case 'color': {
        // `\\textcolor{red}{x}`.  In a row, `\\color{red}` colours the rest of
        // the row and is handled by parseRow().  Anywhere else, e.g. in
        // `x^\\color{red}y`, it colours the node after it.
        const color = this.parseColor();
        const arg = this.parseNode();
        return color === undefined ? arg : withStyle(arg, { color });
      }
      case 'cancel':
      case 'bcancel':
      case 'xcancel': {
        // TODO(#1307): `\\cancel` strikes with a slash, `\\bcancel` with a
        // backslash and `\\xcancel` with both, an X.  The editor draws only the
        // slash, so all three are read as `\\cancel` for now.
        const arg = this.parseNode();
        return withStyle(arg, { cancel: getId() });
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
        // A function name, e.g. `\\operatorname{rank}`, is an operator name
        // whether or not it's in `macros`.  Anything other than letters,
        // such as `\\operatorname{f_1}`, is kept as it is.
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
      case 'binom':
      case 'dbinom':
      case 'tbinom': {
        const top = this.parseNode();
        const bottom = this.parseNode();
        return binom(top, bottom);
      }
      case 'text':
      case 'textrm':
      case 'textit':
      case 'textbf':
      case 'textnormal':
      case 'mbox': {
        return this.parseText();
      }
      case 'overline': {
        const inner = this.parseNode();
        return builders.accent(
          inner.type === 'row' ? inner.children : [inner],
          AccentType.Bar,
        );
      }
      case 'pmod': {
        // `a \\equiv b \\pmod{n}` is written `(mod n)` after the `b`.
        const arg = this.parseNode();
        return builders.delimited(
          [
            builders.operatorName('mod'),
            ...(arg.type === 'row' ? arg.children : [arg]),
          ],
          builders.char('('),
          builders.char(')'),
        );
      }
      case 'bmod': {
        return builders.operatorName('mod');
      }
      case 'left': {
        const leftDelim = this.parseDelimiter();
        const [inner, rightDelim] = this.parseRow(['right']);
        if (!rightDelim) {
          throw new Error('no right delimiter');
        }
        // `.` is an empty delimiter, e.g. `\\left.\\frac{dy}{dx}\\right|`,
        // which is an empty char, so that the other one still stretches.
        return builders.delimited(
          inner.children,
          builders.char(leftDelim === '.' ? '' : leftDelim),
          builders.char(rightDelim === '.' ? '' : rightDelim),
        );
      }
      case 'begin': {
        if (this.peek() !== '{') {
          throw new Error('expected {');
        }
        this.consume(); // '{'
        const startName = this.parseEnvironmentName();
        if (this.peek() !== '}') {
          throw new Error('expected }');
        }
        this.consume(); // '}'

        const delims = MATRIX_ENVIRONMENTS.has(startName)
          ? MATRIX_ENVIRONMENTS.get(startName)
          : OTHER_ENVIRONMENTS.has(startName)
            ? null
            : undefined;
        if (delims === undefined) {
          throw new Error('unknown matrix type');
        }
        if (startName === 'array') {
          // Skip the column spec, e.g. `{cc}`, which the editor doesn't use.
          this.parseNode();
        }

        let cell: types.CharRow;
        let terminator: string | undefined;

        const cells: types.CharRow[] = [];

        let currentCol = 0;
        let colCount = 0;
        let rowCount = 0;

        while (terminator !== 'end' && this.index < this.input.length) {
          const cellStart = this.index;
          [cell, terminator] = this.parseRow(['&', '\\', 'end']);
          if (
            terminator === 'end' &&
            rowCount > 0 &&
            currentCol === 0 &&
            /^\s*\\end$/.test(this.input.slice(cellStart, this.index))
          ) {
            // A `\\` right before `\end` ends the last row rather than
            // starting a new one, as it does in TeX.  An empty last row is
            // written with something in it, e.g. `{}` at the bottom of a
            // one-column matrix, which parses to nothing.
            break;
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
        const endName = this.parseEnvironmentName();
        if (this.peek() !== '}') {
          throw new Error('expected }');
        }
        this.consume(); // '}'

        if (startName !== endName) {
          throw new Error('mismatched begin/end');
        }

        const matrix = builders.matrix(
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
        return matrix;
      }
      default: {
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
        const value = lookup(macros, name) ?? lookup(PARSE_ONLY_MACROS, name);
        if (value !== undefined) {
          // A function name, such as `\\sin`, is one operator name. Other
          // macros, such as `\\pi`, are one char.
          return value === name && name.length > 1
            ? builders.operatorName(name)
            : builders.char(value);
        }
        const spaces = spacingChars(name);
        if (spaces) {
          // A row inside a row only where one node is expected, e.g. in
          // `x^\\qquad`. parseRow puts the spaces in its own row.
          return spaces.length === 1 ? spaces[0] : builders.row(spaces);
        }
        if (IGNORED_COMMANDS.includes(name)) {
          return null;
        }
        if (SETTING_COMMANDS.includes(name)) {
          // Its argument is a setting, such as the length in `\\vspace{1em}`,
          // and not math, so it's skipped along with the command.
          this.skipBracedArgument();
          return null;
        }
        if (FONT_COMMANDS.includes(name)) {
          // The editor has no fonts, so `\mathrm{d}` is just its contents.
          const arg = this.parseNode();
          return arg.type === 'row' && arg.children.length === 1
            ? arg.children[0]
            : arg;
        }
        if (name === 'right') {
          throw new Error('unexpected right delimiter');
        }
        if (name === 'end') {
          throw new Error('unexpected \\end');
        }
        if (name === '') {
          return this.parseSymbolCommand();
        }
        return this.parseUnknownCommand(name);
      }
    }
  }

  /**
   * Parses a command whose name is a single symbol, e.g. `\\{` or `\\,`,
   * after its backslash.
   */
  parseSymbolCommand(): types.CharNode | null {
    const char = this.peek();
    // `\\{` and `\\}` are literal braces, e.g. for sets, and `\\&`, `\\%`,
    // `\\#` and `\\$` are those chars.
    if (ESCAPED_CHARS.includes(char)) {
      this.consume(); // char
      return builders.char(char);
    }
    if (char === '|') {
      this.consume(); // '|'
      return builders.char('\u2016');
    }
    // Spacing, such as `\\,`, is the code point of the same width. A
    // negative space, `\\!`, has none, so it's left out.
    if (isSpacingSymbol(char)) {
      this.consume(); // char
      const space = SPACING_SYMBOLS[char];
      return space === null ? null : builders.char(space);
    }
    throw new Error(`unknown command: \\${char}`);
  }

  /**
   * Parses the length after `\\hspace`, e.g. `{0.25em}`, into the spacing
   * code point of that width, which is how `print` writes the spaces that
   * have no command of their own. Any other length is left out, as is
   * `\\hspace*`, the space TeX keeps at the start of a line.
   */
  parseHspace(): types.CharNode | null {
    if (this.peek() === '*') {
      this.consume(); // '*'
    }
    const length = this.skipBracedArgument().trim();
    const match = /^(\d*\.?\d+)\s*em$/.exec(length);
    if (!match) {
      return null;
    }
    const width = Number(match[1]);
    const space = Object.keys(spacing.SPACE_WIDTHS).find(
      // `print` rounds the width to 4 decimal places.
      (char) => Math.abs(spacing.SPACE_WIDTHS[char] - width) < 0.00005,
    );
    return space === undefined ? null : builders.char(space);
  }

  /**
   * Skips a braced argument, e.g. `{1em}`, without parsing what's in it, and
   * returns what's inside the braces.
   */
  skipBracedArgument(): string {
    while (this.peek() === ' ') {
      this.consume();
    }
    if (this.peek() !== '{') {
      throw new Error('expected {');
    }
    const start = this.index + 1;
    let depth = 0;
    while (this.index < this.input.length) {
      const char = this.peek();
      this.consume(); // char
      if (char === '\\') {
        this.consume(); // the escaped char, e.g. `\\}`
      } else if (char === '{') {
        depth += 1;
      } else if (char === '}') {
        depth -= 1;
        if (depth === 0) {
          return this.input.slice(start, this.index - 1);
        }
      }
    }
    throw new Error('expected }');
  }

  /**
   * Parses a command that isn't known, such as `\\foo{abc}`, so that the
   * rest of a paste still lands: the contents of its last braced argument, or
   * its name as letters if it has none.  Only the last argument is kept,
   * since the ones before it are usually settings, such as the colour in
   * `\\colorbox{red}{x}` or the URL in `\\href{url}{x}`.
   */
  parseUnknownCommand(name: string): types.CharNode {
    let args: readonly types.CharNode[] | undefined;
    for (;;) {
      const start = this.index;
      while (this.peek() === ' ') {
        this.consume();
      }
      if (this.peek() !== '{') {
        this.index = start;
        break;
      }
      const arg = this.parseNode();
      args = arg.type === 'row' ? arg.children : [arg];
    }
    if (args) {
      return args.length === 1 ? args[0] : builders.row(args);
    }
    return builders.row([...name].map((char) => builders.char(char)));
  }

  /**
   * Parses the braced argument of `\\text` and similar commands, e.g. `{if }`,
   * into its chars.  Spaces are left out, since the editor does its own
   * spacing.
   */
  parseText(): types.CharNode {
    while (this.peek() === ' ') {
      this.consume();
    }
    if (this.peek() !== '{') {
      const char = this.peek();
      this.consume(); // char
      return builders.char(char);
    }
    this.consume(); // '{'
    const chars: types.CharNode[] = [];
    let depth = 0;
    while (this.index < this.input.length) {
      const char = this.peek();
      this.consume(); // char
      if (char === '}' && depth === 0) {
        return chars.length === 1 ? chars[0] : builders.row(chars);
      }
      if (char === '{') {
        depth += 1;
      } else if (char === '}') {
        depth -= 1;
      } else if (char === '\\') {
        chars.push(...this.parseTextCommand());
      } else if (char !== ' ') {
        chars.push(builders.char(char));
      }
    }
    throw new Error('expected }');
  }

  /**
   * Parses a command inside `\\text{…}`, after its backslash, into the chars
   * it stands for.  An escaped char, e.g. `\\%`, is the char itself, spacing
   * such as `\\,` and line breaks are left out, and a symbol such as `\\alpha` is its char.
   * Any other command is kept as its name's letters.
   */
  parseTextCommand(): types.CharNode[] {
    const char = this.peek();
    if (ESCAPED_CHARS.includes(char)) {
      this.consume(); // char
      return [builders.char(char)];
    }
    // Spacing, and the line break `\\\\`, are left out.
    if (isSpacingSymbol(char) || char === '\\') {
      this.consume(); // char
      return [];
    }
    const name = this.parseIdentifier();
    if (name === '') {
      this.consume(); // char
      return [builders.char(char)];
    }
    const value = lookup(macros, name) ?? lookup(PARSE_ONLY_MACROS, name);
    return [...(value ?? name)].map((c) => builders.char(c));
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
      const limits = /^\\(no|display)?limits(?![a-zA-Z])/.exec(
        this.input.slice(this.index, this.index + 16),
      );
      if (limits) {
        // `\\sum\\limits_{i}` only says where to draw the limits.
        this.index += limits[0].length;
      } else if (this.peek() === '_' && !lower) {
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

  /**
   * Makes a row of the nodes, or a fraction or binomial of them if there was
   * an infix `\\over` or `\\choose` among them, e.g. `{a \\over b}`.
   */
  finishRow(
    parsed: types.CharNode[],
    over: Over | undefined,
    colors: readonly ColorSwitch[],
  ): types.CharRow {
    // Each node takes the colour of the last `\\color` before it. A colour
    // in a model the editor can't convert, such as `\\color[cmyk]{…}`,
    // leaves the colour as it was.
    let next = 0;
    let color: string | undefined;
    const nodes = parsed.map((node, i) => {
      while (next < colors.length && colors[next].index <= i) {
        color = colors[next].color ?? color;
        next++;
      }
      return color === undefined ? node : withStyle(node, { color });
    });
    if (!over) {
      return builders.row(nodes);
    }
    const top = nodes.slice(0, over.index);
    const bottom = nodes.slice(over.index);
    return builders.row([
      over.name === 'over'
        ? builders.frac(top, bottom)
        : binom(builders.row(top), builders.row(bottom)),
    ]);
  }

  // TODO: ensure there are no unclosed braces
  // TODO: return the terminator that was used to end the row if there was one
  parseRow(
    terminators: readonly Terminator[] = [],
  ): [types.CharRow, string | undefined] {
    const nodes: types.CharNode[] = [];
    // Where an infix `\\over` or `\\choose` was, if there was one.
    let over: Over | undefined;
    // Where each `\\color{…}` without an argument was, which colours the
    // nodes after it.
    const colors: ColorSwitch[] = [];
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
            const rightDelim = this.parseDelimiter();
            return [this.finishRow(nodes, over, colors), rightDelim];
          } else if (name === 'end' || name === '\\') {
            return [this.finishRow(nodes, over, colors), name];
          } else {
            const rightDelim = this.input[this.index];
            return [this.finishRow(nodes, over, colors), rightDelim];
          }
        } else if (name === 'color') {
          // `\\color{red}` colours the rest of its group, as in LaTeX, KaTeX
          // and MathJax, even when a group follows it, e.g. `\\color{red}{a}+b`.
          colors.push({ index: nodes.length, color: this.parseColor() });
          continue;
        } else if (name === 'over' || name === 'choose') {
          over = { index: nodes.length, name };
          continue;
        } else if (name === '\\') {
          // A line break outside a table, which the editor has no use for.
          continue;
        } else {
          const spaces = spacingChars(name);
          if (spaces) {
            nodes.push(...spaces);
            continue;
          }
          const node = this.parseCommand(name);
          if (node) {
            pushNode(nodes, node);
          }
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
        return [this.finishRow(nodes, over, colors), char];
      }

      if (char === '(' || char === '|') {
        const delimited = this.tryParseDelimited(char, terminators);
        if (delimited) {
          nodes.push(delimited);
          continue;
        }
      }

      pushNode(nodes, this.parseNode());
    }
    this.lastTerminator = undefined;
    return [this.finishRow(nodes, over, colors), undefined];
  }
}

/**
 * Adds a node to a row.  A row, such as a brace group in `{-3z-z}=`, is only a
 * group in TeX, and the editor has no way to edit a row inside a row, so its
 * children go into the row instead.
 */
const pushNode = (nodes: types.CharNode[], node: types.CharNode): void => {
  if (node.type === 'row') {
    nodes.push(...node.children);
  } else {
    nodes.push(node);
  }
};

/**
 * Adds to the style of a node, or of each node in a group, e.g. the `2x` in
 * `\\textcolor{red}{2x}`.  An inner style wins, e.g. a colour set inside the
 * group.
 */
const withStyle = (
  node: types.CharNode,
  style: types.Style,
): types.CharNode => {
  if (node.type === 'row') {
    const children = node.children.map((child) => withStyle(child, style));
    return children.length === 1 ? children[0] : builders.row(children);
  }
  return { ...node, style: { ...style, ...node.style } };
};

// A `\\color{…}` without an argument, before the node at `index`.
type ColorSwitch = {
  readonly index: number;
  readonly color: string | undefined;
};

/**
 * Converts a colour written in an `xcolor` model, e.g. `[RGB]{255,0,0}`, to
 * a CSS colour, or returns undefined if the model or value isn't understood.
 */
const convertColor = (model: string, value: string): string | undefined => {
  if (model === 'HTML') {
    return /^[0-9a-fA-F]{6}$/.test(value) ? `#${value}` : undefined;
  }
  const parts = value.split(',').map((part) => Number(part.trim()));
  if (parts.some((part) => !Number.isFinite(part))) {
    return undefined;
  }
  const rgb = (r: number, g: number, b: number): string =>
    `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  if (model === 'RGB' && parts.length === 3) {
    return rgb(parts[0], parts[1], parts[2]);
  }
  if (model === 'rgb' && parts.length === 3) {
    return rgb(parts[0] * 255, parts[1] * 255, parts[2] * 255);
  }
  if (model === 'gray' && parts.length === 1) {
    return rgb(parts[0] * 255, parts[0] * 255, parts[0] * 255);
  }
  return undefined;
};

type Over = { readonly index: number; readonly name: 'over' | 'choose' };

/**
 * A binomial coefficient, e.g. `\\binom{n}{k}`.  The editor has no node for
 * it, so it's a one-column table in parentheses, which looks the same.
 */
const binom = (top: types.CharNode, bottom: types.CharNode): types.CharTable =>
  builders.matrix(
    [
      top.type === 'row' ? top : builders.row([top]),
      bottom.type === 'row' ? bottom : builders.row([bottom]),
    ],
    1,
    2,
    { left: builders.char('('), right: builders.char(')') },
  );

/**
 * Looks up a command's name in a table.  Only the table's own keys count, so
 * that `\\constructor` or `\\toString` isn't found on `Object.prototype`.
 */
const lookup = (
  table: Readonly<Record<string, string>>,
  name: string,
): string | undefined =>
  Object.prototype.hasOwnProperty.call(table, name) ? table[name] : undefined;

// Delimiters that are written as a command after `\\left` or `\\right`.  The
// ones with their own char, such as `\\langle`, come from `macros`.
const NAMED_DELIMITERS: Record<string, string> = {
  vert: '|',
  lvert: '|',
  rvert: '|',
  Vert: '\u2016',
  lVert: '\u2016',
  rVert: '\u2016',
  lbrace: '{',
  rbrace: '}',
  lbrack: '[',
  rbrack: ']',
  ...Object.fromEntries(
    ['langle', 'rangle', 'lfloor', 'rfloor', 'lceil', 'rceil'].map((name) => [
      name,
      macros[name],
    ]),
  ),
};

// Other names for chars in `macros`, which `Tex.parse` reads but `Tex.print`
// doesn't print.  They're kept out of `macros` so that the printer doesn't
// pick them.
const PARSE_ONLY_MACROS: Record<string, string> = {
  ...NAMED_DELIMITERS,
  // `\\degree` is from the gensymb package.  `Tex.print` prints `°` as
  // `^{\\circ}`.
  degree: '\u00b0',
  varepsilon: '\u03b5',
  varphi: '\u03c6',
  vartheta: '\u03b8',
  varnothing: '\u2205',
  dots: '\u2026',
  dotsc: '\u2026',
  dotsb: '\u22ef',
  // The font subsets have no ∣ (U+2223) or ℓ (U+2113), so these are read as
  // the nearest chars they do have.
  mid: '|',
  ell: 'l',
};

// Commands that only change how TeX draws math, which the editor decides
// for itself.
const IGNORED_COMMANDS = [
  'displaystyle',
  'textstyle',
  'scriptstyle',
  'scriptscriptstyle',
  'limits',
  'nolimits',
  'displaylimits',
];

const THIN_SPACE = '\u2009';
const MEDIUM_SPACE = '\u205F';
// TeX's thick space, `\\;`, is 5mu (5/18 em). No code point is that wide, so
// it's read as the four-per-em space (1/4 em), the closest, and `print`
// prints that back as `\\;`.
const THICK_SPACE = '\u2005';
const EN_SPACE = '\u2002';
const EM_SPACE = '\u2003';

// The spacing commands whose name is a symbol, e.g. `\\,`, and the code point
// of the same width that each is read as. `\\!` is a negative thin space,
// which no code point stands for, so it's left out.
const SPACING_SYMBOLS: Record<string, string | null> = {
  ',': THIN_SPACE,
  ':': MEDIUM_SPACE,
  '>': MEDIUM_SPACE,
  ';': THICK_SPACE,
  ' ': spacing.NO_BREAK_SPACE,
  '!': null,
};

const isSpacingSymbol = (char: string): boolean =>
  Object.prototype.hasOwnProperty.call(SPACING_SYMBOLS, char);

// The spacing commands whose name is letters, and the code points each is
// read as. `\\qquad` is two em spaces, since no code point is 2 em wide.
const SPACING_COMMANDS: Record<string, string> = {
  thinspace: THIN_SPACE,
  medspace: MEDIUM_SPACE,
  thickspace: THICK_SPACE,
  enspace: EN_SPACE,
  quad: EM_SPACE,
  qquad: EM_SPACE + EM_SPACE,
};

// The space chars for a spacing command, such as `\\quad`, or undefined if
// `name` isn't one.
const spacingChars = (name: string): types.CharAtom[] | undefined => {
  const spaces = lookup(SPACING_COMMANDS, name);
  return spaces === undefined
    ? undefined
    : [...spaces].map((char) => builders.char(char));
};

// Font commands, whose argument is kept as it is.
// Commands whose one argument is a setting rather than math, which the editor
// has nowhere to keep.  `\\color` is read as a colour instead.
const SETTING_COMMANDS = [
  'vspace',
  'phantom',
  'hphantom',
  'vphantom',
  'label',
  'tag',
];

const FONT_COMMANDS = [
  'mathrm',
  'mathit',
  'mathbf',
  'mathsf',
  'mathtt',
  'mathcal',
  'mathscr',
  'mathfrak',
  'mathnormal',
  'boldsymbol',
  'bm',
  'underline',
];

// Environments that aren't matrices but are read as tables without
// delimiters, e.g. `aligned`.
const OTHER_ENVIRONMENTS = new Set([
  'aligned',
  'align',
  'align*',
  'gathered',
  'array',
]);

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
