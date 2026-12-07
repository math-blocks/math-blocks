// TeX as MathJax, KaTeX, Wikipedia and other editors write it, which uses
// commands that the editor has no node for.  Each is read into the nearest
// thing the editor has, shown here by printing it back.
import { parse } from '../parser';
import { print } from '../printer';

describe('TeX from other tools', () => {
  test.each([
    // Spacing is read as the Unicode space of the same width, or the closest
    // one, and printed back as TeX. A negative space and a line break are
    // left out.
    ['\\int_0^1 f(x)\\,dx', '\\int_{0}^{1}f\\left(x\\right)\\,dx'],
    ['a\\thinspace b', 'a\\,b'],
    ['a\\>b', 'a\\:b'],
    ['a\\medspace b', 'a\\:b'],
    ['a\\thickspace b', 'a\\;b'],
    ['a\\qquad b', 'a\\quad\\quad b'],
    ['a\\ b', 'a~b'],
    ['a\\!b', 'ab'],
    ['a\\\\b', 'ab'],
    // Fonts and text.
    ['\\mathrm{d}x', 'dx'],
    ['\\mathbf{v}', 'v'],
    ['\\boldsymbol{\\alpha}', '\\alpha'],
    ['\\operatorname{sin}x', '\\sin x'],
    ['x\\text{ if }y', 'xify'],
    ['\\text{50\\%}', '50\\%'],
    ['\\displaystyle\\sum_{i=1}^n i', '\\sum_{i=1}^{n}i'],
    ['\\sum\\limits_{i=1}^{n}i', '\\sum_{i=1}^{n}i'],
    // Fractions and binomials.
    ['\\dfrac{1}{2}', '\\frac{1}{2}'],
    ['\\tfrac12', '\\frac{1}{2}'],
    ['\\binom{n}{k}', '\\begin{pmatrix}n\\\\k\\end{pmatrix}'],
    ['a \\over b', '\\frac{a}{b}'],
    ['1+{a+b \\over c}', '1+\\frac{a+b}{c}'],
    ['{n \\choose k}', '\\begin{pmatrix}n\\\\k\\end{pmatrix}'],
    // Symbols.
    ['\\varepsilon', '\\epsilon'],
    ['\\varphi', '\\phi'],
    ['\\partial f', '\\partial f'],
    ['\\nabla f', '\\nabla f'],
    ['\\forall x\\exists y', '\\forall x\\exists y'],
    ['\\varnothing', '\\emptyset'],
    ['a\\equiv b\\pmod{n}', 'a\\equiv b\\left(\\mod n\\right)'],
    ['d\\mid n', 'd|n'],
    ['1,\\dots,n', '1,\\ldots,n'],
    ['\\exp x', '\\exp x'],
    // Accents.
    ['\\overline{x}', '\\bar{x}'],
    // Delimiters.
    ['\\langle u,v\\rangle', '\\langle u,v\\rangle'],
    ['\\lvert x\\rvert', '|x|'],
    ['\\|v\\|', '\\|v\\|'],
    ['\\lfloor x\\rfloor', '\\lfloor x\\rfloor'],
    ['\\left\\lvert x \\right\\rvert', '\\left|x\\right|'],
    ['\\left\\Vert x \\right\\Vert', '\\left\\|x\\right\\|'],
    ['\\left\\langle u \\right\\rangle', '\\left\\langle u\\right\\rangle'],
    ['\\left\\lbrace x \\right\\rbrace', '\\left\\{x\\right\\}'],
    ['\\left\\lceil x\\right\\rceil', '\\left\\lceil x\\right\\rceil'],
    [
      '\\left.\\frac{dy}{dx}\\right|_{x=0}',
      '\\left.\\frac{dy}{dx}\\right|_{x=0}',
    ],
    ['\\left(x\\right.', '\\left(x\\right.'],
    // Environments.
    [
      '\\begin{cases}1&x>0\\\\0&x\\le0\\end{cases}',
      '\\begin{cases}1&x\\gt0\\\\0&x\\leq0\\end{cases}',
    ],
    [
      '\\begin{aligned}x&=1\\\\y&=2\\end{aligned}',
      '\\begin{matrix}x&=1\\\\y&=2\\end{matrix}',
    ],
    ['\\begin{align*}x&=1\\end{align*}', '\\begin{matrix}x&=1\\end{matrix}'],
    [
      '\\begin{array}{cc}a&b\\\\c&d\\end{array}',
      '\\begin{matrix}a&b\\\\c&d\\end{matrix}',
    ],
    // Any other command keeps its last argument, or its name if it has none.
    ['\\foo{abc}+1', 'abc+1'],
    ['\\foo{a}{b}', 'b'],
    ['\\colorbox{red}{x}+1', 'x+1'],
    ['\\href{http://a.b}{x}', 'x'],
    ['\\foo{}x', 'x'],
    // An `\\hspace` is the space of that width, if there is one.
    ['a\\hspace{1em}b', 'a\\quad b'],
    ['a\\hspace{ 0.3333em }b', 'a\\hspace{0.3333em}b'],
    ['a\\hspace*{.25em}b', 'a\\;b'],
    ['a\\hspace{2em}b', 'ab'],
    ['a\\hspace{3mu}b', 'ab'],
    // Commands whose argument is a setting are left out with it.
    ['x\\phantom{0}', 'x'],
    ['x=1\\tag{a{b}\\}}', 'x=1'],
    ['\\aleph+1', 'aleph+1'],
    ['\\foo {a} {b}', 'b'],
    // Names on `Object.prototype` aren't commands either.
    ['\\toString', 'toString'],
    ['\\constructor{a}', 'a'],
    // More of the above, written in other ways.
    ['a\\bmod n', 'a\\mod n'],
    ['\\mathrm{dx}', 'dx'],
    ['\\text {if}', 'if'],
    ['\\text x', 'x'],
    ['\\text{a{b}c}', 'abc'],
    ['\\text{a\\,b}', 'ab'],
    ['\\text{x\\alpha}', 'x\\alpha'],
    ['\\text{\\foo}', 'foo'],
    ['\\text{a\\\\b}', 'ab'],
    // A command that gives nothing, with nothing after it. `\!` is a negative
    // thin space, which no code point stands for, so it's left out.
    ['x^\\!', 'x^{}'],
    ['\\sqrt\\! x', '\\sqrt{x}'],
    ['{\\sqrt\\!}', '\\sqrt{}'],
    ['a\\frac\\displaystyle{1}{2}', 'a\\frac{1}{2}'],
    // A space is an argument, as it is in TeX.
    ['x^\\,', 'x^{\\,}'],
    ['\\sqrt\\, x', '\\sqrt{\\,}x'],
    ['x^\\qquad', 'x^{\\quad\\quad}'],
    ['\\left \\langle u\\right \\rangle', '\\left\\langle u\\right\\rangle'],
  ])('%s', (tex, expected) => {
    expect(print(parse(tex))).toBe(expected);
  });

  test.each([
    ['\\left\\foo x\\right)', 'unknown delimiter: \\foo'],
    ['\\left(x\\right\\bar', 'unknown delimiter: \\bar'],
    ['\\end{matrix}', 'unexpected \\end'],
    ['\\~', 'unknown command: \\~'],
    ['\\text{abc', 'expected }'],
    ['\\hspace 1em', 'expected {'],
    ['\\hspace{1em', 'expected }'],
    ['\\left', 'expected a delimiter'],
    ['\\left\\constructor x\\right)', 'unknown delimiter: \\constructor'],
  ])('%s throws', (tex, message) => {
    expect(() => parse(tex)).toThrow(message);
  });
});
