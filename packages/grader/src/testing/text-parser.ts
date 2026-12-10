import { UnreachableCaseError } from '@math-blocks/core';
import type { OneOrMore } from '@math-blocks/core';
import * as Parser from '@math-blocks/parser';
import * as Semantic from '@math-blocks/semantic';

import { lex } from './text-lexer';

import type { Token } from './text-lexer';

const { NodeType } = Semantic;

type Operator =
  | 'add'
  | 'sub'
  | 'mul.exp'
  | 'div'
  | 'mul.imp'
  | 'neg'
  | 'caret'
  | 'eq'
  | 'lt'
  | 'lte'
  | 'gt'
  | 'gte'
  | 'comma'
  | 'nul';

type NAryOperator =
  | 'add'
  | 'sub'
  | 'mul.exp'
  | 'mul.imp'
  | 'eq'
  | 'lt'
  | 'lte'
  | 'gt'
  | 'gte';

type Node = Semantic.types.Node;

type TextParser = Parser.IParser<Token, Node, Operator>;

const EOL: Token = { type: 'eol' };

// NOTE: we don't use a default param here since we want individual
// nodes to be created for the index of each root.
// const root = (radicand: Node, index?: Node): Semantic.Root => ({
//     type: "root",
//     args: [radicand, index || number("2")],
// });

const getPrefixParselet = (
  token: Token,
): Parser.PrefixParselet<Token, Node, Operator> => {
  switch (token.type) {
    case 'identifier':
      return {
        parse: () => Semantic.builders.identifier(token.name),
      };
    case 'number':
      return {
        parse: () => Semantic.builders.number(token.value),
      };
    case 'minus':
      return {
        parse: (parser) =>
          Semantic.builders.neg(parser.parseWithOperator('neg'), false),
      };
    case 'plusminus':
      return {
        parse: (parser) =>
          Semantic.builders.unaryplusminus(parser.parseWithOperator('neg')),
      };
    case 'minusplus':
      return {
        parse: (parser) =>
          Semantic.builders.unaryminusplus(parser.parseWithOperator('neg')),
      };
    case 'root':
      // `√75`, `∛8`, or `√(2*8)` for a radicand of more than one token.
      return {
        parse: (parser) => {
          const radicand = parser.parseWithOperator('caret');
          return Semantic.builders.root(
            radicand.type === NodeType.Parens ? radicand.arg : radicand,
            Semantic.builders.number(token.index),
            token.index === '2',
          );
        },
      };
    case 'lparen':
      return {
        parse: (parser) => {
          const result = parser.parse();
          const nextToken = parser.consume();
          if (nextToken.type !== 'rparen') {
            throw new Error('unmatched left paren');
          }
          return Semantic.builders.parens(result);
        },
      };
    default:
      throw new Error(`Unexpected '${token.type}' token`);
  }
};

// let rec parseMulByParens = (parser: Parser.parser) => {
//   let expr = parser.parse(getOpPrecedence(Mul(`Implicit)));
//   switch (parser.peek(0).t) {
//   | LEFT_PAREN
//   | ELLIPSES => [expr] @ parseMulByParens(parser)
//   | _ => [expr]
//   };
// };

const parseMulByParen = (
  parser: TextParser,
): OneOrMore<Semantic.types.Node> => {
  const expr = parser.parseWithOperator('mul.imp');
  if (parser.peek().type === 'lparen') {
    return [expr, ...parseMulByParen(parser)];
  }
  return [expr];
};

const getInfixParselet = (
  token: Token,
): Parser.InfixParselet<Token, Node, Operator> | null => {
  switch (token.type) {
    case 'comma':
      // A list of solutions, e.g. `x = 2, x = -2`.
      return {
        op: 'comma',
        parse: (parser, left): Semantic.types.Sequence => {
          const args: Node[] = [left];
          while (parser.peek().type === 'comma') {
            parser.consume();
            args.push(parser.parseWithOperator('comma'));
          }
          // @ts-expect-error: TypeScript doesn't know there are two or more.
          return Semantic.builders.sequence(args);
        },
      };
    case 'eq':
      return { op: 'eq', parse: parseNaryInfix('eq') };
    case 'lt':
      return { op: 'lt', parse: parseNaryInfix('lt') };
    case 'lte':
      return { op: 'lt', parse: parseNaryInfix('lte') };
    case 'gt':
      return { op: 'gt', parse: parseNaryInfix('gt') };
    case 'gte':
      return { op: 'gt', parse: parseNaryInfix('gte') };
    case 'plus':
      return { op: 'add', parse: parseNaryInfix('add') };
    case 'minus':
      return { op: 'add', parse: parseNaryInfix('sub') };
    case 'times':
      return { op: 'mul.exp', parse: parseNaryInfix('mul.exp') };
    case 'slash':
      return {
        op: 'div',
        parse: (parser, left): Semantic.types.Div => {
          parser.consume();
          return Semantic.builders.div(left, parser.parseWithOperator('div'));
        },
      };
    case 'caret':
      return {
        op: 'caret',
        parse: (parser, left): Semantic.types.Pow => {
          parser.consume();
          // exponents are right-associative
          return Semantic.builders.pow(
            left,
            parser.parseWithOperator('caret', 'right'),
          );
        },
      };
    case 'identifier':
      return { op: 'mul.imp', parse: parseNaryInfix('mul.imp') };
    case 'number':
      return { op: 'mul.imp', parse: parseNaryInfix('mul.imp') };
    case 'root':
      return { op: 'mul.imp', parse: parseNaryInfix('mul.imp') };
    case 'lparen':
      return {
        op: 'mul.imp',
        parse: (parser, left) => {
          const [right, ...rest] = parseMulByParen(parser);
          return Semantic.builders.mul([left, right, ...rest], true);
        },
      };
    case 'rparen':
      return {
        op: 'nul',
        parse: (): Semantic.types.Node => {
          throw new Error('mismatched parens');
        },
      };
    default:
      return null;
  }
};

const parseNaryInfix =
  (op: NAryOperator) =>
  (parser: TextParser, left: Node): Node => {
    const [right, ...rest] = parseNaryArgs(parser, op);
    switch (op) {
      case 'add':
      case 'sub':
        return Semantic.builders.add([left, right, ...rest]);
      case 'mul.imp':
        return Semantic.builders.mul([left, right, ...rest], true);
      case 'mul.exp':
        return Semantic.builders.mul([left, right, ...rest], false);
      case 'eq':
        return Semantic.builders.eq([left, right, ...rest]);
      case 'lt':
        return Semantic.builders.lt([left, right, ...rest]);
      case 'lte':
        return Semantic.builders.lte([left, right, ...rest]);
      case 'gt':
        return Semantic.builders.gt([left, right, ...rest]);
      case 'gte':
        return Semantic.builders.gte([left, right, ...rest]);
      default:
        throw new UnreachableCaseError(op);
    }
  };

const parseNaryArgs = (
  parser: TextParser,
  op: NAryOperator,
): OneOrMore<Node> => {
  const token = parser.peek();

  if (
    token.type === 'identifier' ||
    token.type === 'number' ||
    token.type === 'root'
  ) {
    // implicit multiplication
  } else {
    // an explicit operation, e.g. plus, times, etc.
    parser.consume();
  }
  let expr: Node = parser.parseWithOperator(op);
  if (op === 'sub') {
    expr = Semantic.builders.neg(expr, true);
  }
  const nextToken = parser.peek();

  if (
    (op === 'add' || op === 'sub') &&
    (nextToken.type === 'plus' || nextToken.type === 'minus')
  ) {
    op = nextToken.type === 'minus' ? 'sub' : 'add';
    return [expr, ...parseNaryArgs(parser, op)];
  } else if (op === 'mul.exp' && nextToken.type === 'times') {
    return [expr, ...parseNaryArgs(parser, op)];
  } else if (
    op === 'mul.imp' &&
    (nextToken.type === 'identifier' || nextToken.type === 'root')
  ) {
    return [expr, ...parseNaryArgs(parser, op)];
  } else if (op === 'eq' && nextToken.type === 'eq') {
    return [expr, ...parseNaryArgs(parser, op)];
  } else if (op === 'lt' && nextToken.type === 'lt') {
    return [expr, ...parseNaryArgs(parser, op)];
  } else if (op === 'gt' && nextToken.type === 'gt') {
    return [expr, ...parseNaryArgs(parser, op)];
  } else {
    return [expr];
  }
};

const getOpPrecedence = (op: Operator): number => {
  switch (op) {
    case 'nul':
      return 0;
    case 'comma':
      return 1;
    case 'lt':
    case 'lte':
    case 'gt':
    case 'gte':
    case 'eq':
      return 2;
    case 'add':
    case 'sub':
      return 3;
    case 'mul.exp':
      return 5;
    case 'div': // this is to encourage wrapping fractions in parens before a negative
      return 6;
    case 'neg':
      return 7;
    case 'mul.imp':
      return 8;
    case 'caret':
      return 10;
  }
};

const textParser = Parser.parserFactory<Token, Node, Operator>(
  getPrefixParselet,
  getInfixParselet,
  getOpPrecedence,
  EOL,
);

// WARNING: This function mutates `node`.
const removeExcessParens = (node: Semantic.types.Node): Semantic.types.Node => {
  const path: Semantic.types.Node[] = [];

  return Semantic.util.traverse(node, {
    enter: (node) => {
      path.push(node);
    },
    exit: (node) => {
      path.pop();
      const parent = path[path.length - 1];
      if (!parent) {
        return;
      }

      if (node.type === NodeType.Parens) {
        const { arg } = node;
        if (parent.type === NodeType.Parens) {
          return;
        }
        if (parent.type === NodeType.Mul && parent.implicit) {
          return arg;
        }
        if (arg.type === NodeType.Identifier || arg.type === NodeType.Number) {
          return;
        }
        if (arg.type === NodeType.Mul && parent.type === NodeType.Add) {
          return;
        }
        if (arg.type === NodeType.Neg && parent.type !== NodeType.Power) {
          return;
        }
        return arg;
      }
    },
  });
};

export const parse = (input: string): Semantic.types.Node => {
  const tokens = lex(input);
  const result = textParser.parse(tokens);
  return removeExcessParens(result);
};
