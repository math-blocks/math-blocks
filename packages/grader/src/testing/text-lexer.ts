type Ident = { readonly type: 'identifier'; readonly name: string };
type Num = { readonly type: 'number'; readonly value: string };
type Trig = { readonly type: 'trig'; readonly name: string };
type Plus = { readonly type: 'plus' };
type Minus = { readonly type: 'minus' };
type PlusMinus = { readonly type: 'plusminus' };
type MinusPlus = { readonly type: 'minusplus' };
type Comma = { readonly type: 'comma' };
type Times = { readonly type: 'times' };
type Slash = { readonly type: 'slash' };
type Eq = { readonly type: 'eq' };
type Lt = { readonly type: 'lt' };
type Lte = { readonly type: 'lte' };
type Gt = { readonly type: 'gt' };
type Gte = { readonly type: 'gte' };
type Caret = { readonly type: 'caret' };
type Underscore = { readonly type: 'underscore' };
type LParen = { readonly type: 'lparen' };
type RParen = { readonly type: 'rparen' };
type Ellipsis = { readonly type: 'ellipsis' };
type EOL = { readonly type: 'eol' };
/** `√` or `∛`, a square or cube root of what follows it. */
type RootToken = { readonly type: 'root'; readonly index: '2' | '3' };

export type Token =
  | Ident
  | Num
  | Trig
  | Eq
  | Lt
  | Lte
  | Gt
  | Gte
  | Plus
  | Minus
  | PlusMinus
  | MinusPlus
  | Comma
  | Times
  | Slash
  | Caret
  | Underscore
  | LParen
  | RParen
  | Ellipsis
  | RootToken
  | EOL;

const TOKEN_REGEX =
  /([1-9]*[0-9]\.?[0-9]*|\.[0-9]+)|(\+|-|±|∓|,|\*|\/|=|<|>|≤|≥|\^|_|\(|\)|\.\.\.|√|∛)|(sin|cos|tan|[a-z])/gi;

export const identifier = (name: string): Token => ({
  type: 'identifier',
  name,
});
export const number = (value: string): Token => ({ type: 'number', value });

const eq = (): Token => ({ type: 'eq' });
const lt = (): Token => ({ type: 'lt' });
const lte = (): Token => ({ type: 'lte' });
const gt = (): Token => ({ type: 'gt' });
const gte = (): Token => ({ type: 'gte' });
const plus = (): Token => ({ type: 'plus' });
const minus = (): Token => ({ type: 'minus' });
const times = (): Token => ({ type: 'times' });
const slash = (): Token => ({ type: 'slash' });
const caret = (): Token => ({ type: 'caret' });
const underscore = (): Token => ({ type: 'underscore' });
const lparen = (): Token => ({ type: 'lparen' });
const rparen = (): Token => ({ type: 'rparen' });
const ellipsis = (): Token => ({ type: 'ellipsis' });

const stringToToken: {
  readonly [key: string]: () => Token;
} = {
  '=': eq,
  '>': gt,
  '≥': gte,
  '<': lt,
  '≤': lte,
  '+': plus,
  '-': minus,
  '±': () => ({ type: 'plusminus' }),
  '∓': () => ({ type: 'minusplus' }),
  ',': () => ({ type: 'comma' }),
  '*': times,
  '/': slash,
  '(': lparen,
  ')': rparen,
  '^': caret,
  _: underscore,
  '...': ellipsis,
  '√': () => ({ type: 'root', index: '2' }),
  '∛': () => ({ type: 'root', index: '3' }),
};

export const lex = (str: string): Token[] => {
  const tokens: Token[] = [];

  const matches = str.matchAll(TOKEN_REGEX);

  for (const match of matches) {
    const [, value, sym, name] = match;
    if (value) {
      tokens.push(number(value));
    } else if (sym) {
      if (sym in stringToToken) {
        tokens.push(stringToToken[sym]());
      } else {
        throw new Error(`Unexpected symbol token: ${sym}`);
      }
    } else if (name) {
      tokens.push(identifier(name));
    }
  }

  return tokens;
};
