/**
 * Converts a Semantic AST to an Editor AST.
 */
import { getId } from '@math-blocks/core';
import * as Semantic from '@math-blocks/semantic';

import * as types from '../char/types';
import * as builders from '../char/builders';

const separators = {
  [Semantic.NodeType.Equals]: '=',
  [Semantic.NodeType.NotEquals]: '\u2260',
  [Semantic.NodeType.LessThan]: '<',
  [Semantic.NodeType.GreaterThan]: '>',
  [Semantic.NodeType.LessThanOrEquals]: '\u2264',
  [Semantic.NodeType.GreaterThanOrEquals]: '\u2265',
  ['Sequence']: ', ',
};

// The sign that each unary operator is written with.
const UNARY_SIGNS: Readonly<
  Record<'Neg' | 'UnaryPlusMinus' | 'UnaryMinusPlus', string>
> = {
  [Semantic.NodeType.Neg]: '\u2212',
  UnaryPlusMinus: '\u00B1',
  UnaryMinusPlus: '\u2213',
};

// The nodes whose args are joined by binary operators or relations, where an
// ellipsis is printed as centred dots.
const CENTERED_DOTS_PARENTS: readonly Semantic.types.Node['type'][] = [
  Semantic.NodeType.Add,
  Semantic.NodeType.Mul,
  Semantic.NodeType.Equals,
  Semantic.NodeType.NotEquals,
  Semantic.NodeType.LessThan,
  Semantic.NodeType.LessThanOrEquals,
  Semantic.NodeType.GreaterThan,
  Semantic.NodeType.GreaterThanOrEquals,
];

// The name that each function of one argument is written with, e.g. `\sin`.
const FUNCTION_NAMES: Readonly<
  Partial<Record<Semantic.types.Node['type'], string>>
> = {
  Sin: 'sin',
  Cos: 'cos',
  Tan: 'tan',
  Cot: 'cot',
  Sec: 'sec',
  Csc: 'csc',
  ArcSin: 'arcsin',
  ArcCos: 'arccos',
  ArcTan: 'arctan',
  ArcCot: 'arccot',
  ArcSec: 'arcsec',
  ArcCsc: 'arccsc',
  Sinh: 'sinh',
  Cosh: 'cosh',
  Tanh: 'tanh',
  Coth: 'coth',
  Sech: 'sech',
  Csch: 'csch',
  ArcSinh: 'arcsinh',
  ArcCosh: 'arccosh',
  ArcTanh: 'arctanh',
  ArcCoth: 'arccoth',
  ArcSech: 'arcsech',
  ArcCsch: 'arccsch',
  Ln: 'ln',
};

type NamedFunction = Semantic.types.Node & {
  readonly arg: Semantic.types.Node;
};

/**
 * Whether `node` is a function of one argument that's written with its name,
 * such as `\sin x` or `\ln x`.
 */
const isNamedFunction = (node: Semantic.types.Node): boolean =>
  node.type in FUNCTION_NAMES;

/**
 * The named function that `node` starts with, if it's written as one, e.g.
 * the `\sin` of `\sin x` or of `\sin^2 x`.
 */
const leadingFunction = (
  node: Semantic.types.Node,
): NamedFunction | undefined => {
  if (isNamedFunction(node)) {
    return node as NamedFunction;
  }
  if (node.type === Semantic.NodeType.Power && isPowerOfFunction(node)) {
    return node.base as NamedFunction;
  }
  return undefined;
};

const isMinusOne = (node: Semantic.types.Node): boolean =>
  (node.type === Semantic.NodeType.Neg &&
    node.arg.type === Semantic.NodeType.Number &&
    node.arg.value === '1') ||
  (node.type === Semantic.NodeType.Number && node.value === '-1');

/**
 * Whether a power is written with its exponent on the function's name, as in
 * `\sin^2 x`.  `\sin^{-1} x` is arcsin, so a power of -1 is `(\sin x)^{-1}`.
 */
const isPowerOfFunction = (node: Semantic.types.Pow): boolean =>
  isNamedFunction(node.base) && !isMinusOne(node.exp);

/**
 * Whether a function's argument can be written without parentheses, as in
 * `\sin x` or `\sin 2`.  Anything longer is written in parentheses, e.g.
 * `\sin(2x)`, so that it reads the same to a student as to the parser.
 */
const isBareArg = (node: Semantic.types.Node): boolean =>
  node.type === Semantic.NodeType.Identifier ||
  node.type === Semantic.NodeType.Number ||
  node.type === Semantic.NodeType.Pi ||
  node.type === 'E';

/**
 * Convert Semantic tree to CharNode tree.
 * @param {Semantic.types.Node} expr
 * @param {boolean} oneToOne This affects when to wrap children of a 'Mul' node in parens.
 * @returns {Editor.types.CharRow}
 */
export const print = (
  expr: Semantic.types.Node,
  oneToOne = false,
): types.CharRow => {
  // The types of the nodes being printed, outermost first, so that a node
  // can look at its parent.
  const ancestors: Semantic.types.Node['type'][] = [];

  // TODO: handle canceling of terms
  const _print = (
    style: types.Style,
    expr: Semantic.types.Node,
  ): types.CharNode => {
    ancestors.push(expr.type);
    try {
      return _printNode(style, expr);
    } finally {
      ancestors.pop();
    }
  };

  const _printNode = (
    style: types.Style,
    expr: Semantic.types.Node,
  ): types.CharNode => {
    if (expr.style) {
      style = { ...style, color: expr.style.color };
    }

    const makeChar = (value: string): types.CharAtom => {
      return {
        id: getId(),
        type: 'char',
        value,
        style,
      };
    };

    let result: types.CharNode;

    switch (expr.type) {
      case Semantic.NodeType.Identifier: {
        // TODO: handle multi-character identifiers, e.g. sin, cos, etc.
        // TODO: handle subscripts

        result = makeChar(expr.name);
        break;
      }
      case Semantic.NodeType.Number: {
        // How do we avoid creating a bunch of ids that we immediately
        // throw away because this number is part of a larger expression
        // and thus contained within a larger row?
        result = builders.row(
          expr.value.split('').map((char) => makeChar(char)),
        );
        break;
      }
      case Semantic.NodeType.Add: {
        const children: types.CharNode[] = [];

        for (let i = 0; i < expr.args.length; i++) {
          const arg = expr.args[i];
          if (i > 0) {
            const isSubtraction =
              arg.type === Semantic.NodeType.Neg && arg.subtraction;
            const operator = isSubtraction ? makeChar('\u2212') : makeChar('+');
            // A subtracted term's minus is its own sign, so it takes the
            // term's colour, and so does the plus before a negative term,
            // since `+ −6` reads as one unit. Any other plus only joins the
            // terms, so it keeps the colour of the sum.
            if (arg.type === Semantic.NodeType.Neg && arg.style?.color) {
              operator.style = {
                color: arg.style.color,
              };
            }
            children.push(operator);
          } else {
            if (arg.type === Semantic.NodeType.Neg && arg.subtraction) {
              console.warn(
                'leading subtraction term should be simple negation',
              );
              children.push(makeChar('\u2212'));
            }
          }

          // number is returned as a row so if we do this check, every
          // number will be encapsulated in parens.
          const node = _print(style, arg);
          if (node.type === 'row') {
            const inner =
              arg.type === Semantic.NodeType.Neg && arg.subtraction
                ? // strip off the leading "-"
                  node.children.slice(1)
                : node.children;

            if (arg.type === Semantic.NodeType.Add) {
              children.push(
                builders.delimited(inner, makeChar('('), makeChar(')')),
              );
            } else {
              children.push(...inner);
            }
          } else {
            children.push(node);
          }
        }

        result = builders.row(children);
        break;
      }
      case Semantic.NodeType.Mul: {
        const children: types.CharNode[] = [];

        const wrapAll = expr.args.some((arg, index) => {
          if (arg.type === Semantic.NodeType.Number && index > 0) {
            return true;
          }
          // `2·3°` would print as `23°`, so a number of degrees is wrapped
          // like a number.
          if (
            arg.type === Semantic.NodeType.Quantity &&
            arg.arg.type === Semantic.NodeType.Number &&
            index > 0
          ) {
            return true;
          }
          if (arg.type === Semantic.NodeType.Neg && (index > 0 || oneToOne)) {
            return true;
          }
          if (
            arg.type === Semantic.NodeType.Div &&
            expr.implicit &&
            index > 0
          ) {
            return true;
          }
          if (arg.type === Semantic.NodeType.Mul && expr.implicit) {
            return true;
          }
          return false;
        });

        // `\sin x \cos x` is sin(x)·cos(x), but `\sin x y` and even
        // `\sin(x) y` are sin(xy), so a function that another factor
        // follows is put in parentheses, e.g. `(\sin x) y`, unless the next
        // factor is a function too.
        const wrapFunction = (index: number): boolean => {
          const next = expr.args[index + 1];
          return (
            expr.implicit &&
            next !== undefined &&
            leadingFunction(expr.args[index]) !== undefined &&
            leadingFunction(next) === undefined
          );
        };

        for (const [index, arg] of expr.args.entries()) {
          // TODO: we probably also want to wrap things like (a * b)(x * y)
          const wrap =
            (wrapAll && expr.implicit) ||
            arg.type === Semantic.NodeType.Add ||
            wrapFunction(index);

          if (wrap) {
            children.push(
              builders.delimited(
                _getChildren(style, arg),
                makeChar('('),
                makeChar(')'),
              ),
            );
          } else {
            children.push(..._getChildren(style, arg));
          }

          if (!expr.implicit) {
            children.push(makeChar('\u00B7'));
          }
        }

        if (!expr.implicit) {
          children.pop(); // remove extra "*"
        }

        result = builders.row(children);
        break;
      }
      case Semantic.NodeType.Neg:
      case 'UnaryPlusMinus':
      case 'UnaryMinusPlus': {
        const sign = makeChar(UNARY_SIGNS[expr.type]);
        if (
          expr.arg.type === Semantic.NodeType.Number ||
          expr.arg.type === Semantic.NodeType.Identifier ||
          expr.arg.type === Semantic.NodeType.Pi ||
          expr.arg.type === Semantic.NodeType.Ellipsis ||
          expr.arg.type === Semantic.NodeType.Div ||
          (expr.arg.type === Semantic.NodeType.Neg && !expr.arg.subtraction) ||
          (expr.arg.type === Semantic.NodeType.Mul && expr.arg.implicit) ||
          expr.arg.type === Semantic.NodeType.Power || // pow has a higher precedence
          expr.arg.type === Semantic.NodeType.Root ||
          expr.arg.type === Semantic.NodeType.Quantity || // so does °
          expr.arg.type === Semantic.NodeType.Function ||
          isNamedFunction(expr.arg) ||
          expr.arg.type === Semantic.NodeType.Derivative ||
          expr.arg.type === Semantic.NodeType.PartialDerivative ||
          expr.arg.type === 'E'
        ) {
          result = builders.row([sign, ..._getChildren(style, expr.arg)]);
        } else {
          result = builders.row([
            sign,
            builders.delimited(
              _getChildren(style, expr.arg),
              makeChar('('),
              makeChar(')'),
            ),
          ]);
        }
        break;
      }
      case Semantic.NodeType.Div: {
        const numerator = _print(style, expr.args[0]);
        const denominator = _print(style, expr.args[1]);
        result = builders.frac(
          numerator.type === 'row' ? numerator.children : [numerator],
          denominator.type === 'row' ? denominator.children : [denominator],
        );
        break;
      }
      case Semantic.NodeType.LessThan:
      case Semantic.NodeType.LessThanOrEquals:
      case Semantic.NodeType.GreaterThan:
      case Semantic.NodeType.GreaterThanOrEquals:
      case Semantic.NodeType.Equals:
      case Semantic.NodeType.NotEquals:
      case 'Sequence': {
        const children: types.CharNode[] = [];
        const separator = separators[expr.type];

        for (const arg of expr.args) {
          children.push(..._getChildren(style, arg));
          children.push(makeChar(separator));
        }

        children.pop(); // remove extra "="

        result = builders.row(children);
        break;
      }
      case Semantic.NodeType.Power: {
        const { base, exp } = expr;

        if (isPowerOfFunction(expr)) {
          // `\sin^2 x`, which is how students write (sin x)^2.
          const func = base as NamedFunction;
          result = builders.row([
            builders.operatorName(FUNCTION_NAMES[func.type]!),
            builders.subsup(undefined, _getChildren(style, exp)),
            ..._printArg(style, func),
          ]);
        } else if (
          base.type === Semantic.NodeType.Identifier ||
          base.type === Semantic.NodeType.Number ||
          base.type === 'E'
        ) {
          result = builders.row([
            ..._getChildren(style, base),
            builders.subsup(undefined, _getChildren(style, exp)),
          ]);
        } else {
          result = builders.row([
            builders.delimited(
              _getChildren(style, base),
              makeChar('('),
              makeChar(')'),
            ),
            builders.subsup(undefined, _getChildren(style, exp)),
          ]);
        }
        break;
      }
      case Semantic.NodeType.Function: {
        // f(x), or f(x, y) with more than one argument.
        result = builders.row([
          ..._getChildren(style, expr.func),
          builders.delimited(
            _getArgs(style, expr.args),
            makeChar('('),
            makeChar(')'),
          ),
        ]);
        break;
      }
      case Semantic.NodeType.Derivative: {
        const { arg, bvar, degree } = expr;
        const order =
          degree.type === Semantic.NodeType.Number ? Number(degree.value) : NaN;
        // Lagrange's notation for a function of the variable alone, e.g.
        // f′(x). With respect to anything else it would read as a different
        // derivative, so those use Leibniz's notation, e.g. df/dy.
        const [onlyArg, ...otherArgs] =
          arg.type === Semantic.NodeType.Function ? arg.args : [];
        if (
          arg.type === Semantic.NodeType.Function &&
          otherArgs.length === 0 &&
          onlyArg?.type === Semantic.NodeType.Identifier &&
          bvar.type === Semantic.NodeType.Identifier &&
          onlyArg.name === bvar.name &&
          Number.isInteger(order) &&
          order >= 1 &&
          order <= 3
        ) {
          result = builders.row([
            ..._getChildren(style, arg.func),
            ...Array.from({ length: order }, () => makeChar('\u2032')),
            builders.delimited(
              _getArgs(style, arg.args),
              makeChar('('),
              makeChar(')'),
            ),
          ]);
          break;
        }
        // Leibniz's notation otherwise: dy/dx, df/dy, or d/dx(x² + 3x).
        const name = arg.type === Semantic.NodeType.Function ? arg.func : arg;
        const power = (children: types.CharNode[]): types.CharNode[] =>
          order === 1
            ? children
            : [
                ...children,
                builders.subsup(undefined, _getChildren(style, degree)),
              ];
        const isName = name.type === Semantic.NodeType.Identifier;
        const fraction = builders.frac(
          [
            ...power([makeChar('d')]),
            ...(isName ? _getChildren(style, name) : []),
          ],
          [makeChar('d'), ...power(_getChildren(style, bvar))],
        );
        result = isName
          ? fraction
          : builders.row([
              fraction,
              builders.delimited(
                _getChildren(style, arg),
                makeChar('('),
                makeChar(')'),
              ),
            ]);
        break;
      }
      case Semantic.NodeType.PartialDerivative: {
        // ∂z/∂x, or ∂/∂x(x²y) for an expression. A function's arguments are
        // left out, as in ∂f/∂x.
        const { arg, bvars, degrees } = expr;
        const partial = (): types.CharAtom => makeChar('\u2202');
        const name = arg.type === Semantic.NodeType.Function ? arg.func : arg;
        const isName = name.type === Semantic.NodeType.Identifier;
        const order = degrees.reduce(
          (sum, degree) =>
            sum +
            (degree.type === Semantic.NodeType.Number
              ? Number(degree.value)
              : NaN),
          0,
        );
        const denominator = bvars.flatMap((bvar, index) => {
          const degree = degrees[index];
          const once =
            degree?.type === Semantic.NodeType.Number && degree.value === '1';
          return [
            partial(),
            ..._getChildren(style, bvar),
            ...(once || !degree
              ? []
              : [builders.subsup(undefined, _getChildren(style, degree))]),
          ];
        });
        const numerator = [
          partial(),
          ...(order === 1 || Number.isNaN(order)
            ? []
            : [builders.subsup(undefined, [makeChar(String(order))])]),
          ...(isName ? _getChildren(style, name) : []),
        ];
        const fraction = builders.frac(numerator, denominator);
        result = isName
          ? fraction
          : builders.row([
              fraction,
              builders.delimited(
                _getChildren(style, arg),
                makeChar('('),
                makeChar(')'),
              ),
            ]);
        break;
      }
      case 'E': {
        result = makeChar('e');
        break;
      }
      case Semantic.NodeType.Pi: {
        result = makeChar('\u03C0');
        break;
      }
      case Semantic.NodeType.Ellipsis: {
        // Like amsmath's `\dots`: centred dots between binary operators and
        // relations, e.g. `1 + 2 + \cdots + n` and `a_1 a_2 \cdots a_n`, and
        // low dots anywhere else, e.g. in the list `1, 2, \ldots, n`. A
        // minus sign doesn't count as a parent, so `1 - \cdots` has centred
        // dots too.
        const parent = ancestors
          .slice(0, -1)
          .findLast((type) => type !== Semantic.NodeType.Neg);
        result = makeChar(
          parent !== undefined && CENTERED_DOTS_PARENTS.includes(parent)
            ? '\u22ef'
            : '\u2026',
        );
        break;
      }
      case Semantic.NodeType.Quantity: {
        // e.g. 30°.  An arg that's more than a single number or letter is
        // put in parens, e.g. (x + 30)°, so the unit applies to all of it.
        const { arg } = expr;
        const degree = makeChar('\u00B0');
        if (
          arg.type === Semantic.NodeType.Number ||
          arg.type === Semantic.NodeType.Identifier ||
          arg.type === Semantic.NodeType.Div
        ) {
          result = builders.row([..._getChildren(style, arg), degree]);
        } else {
          result = builders.row([
            builders.delimited(
              _getChildren(style, arg),
              makeChar('('),
              makeChar(')'),
            ),
            degree,
          ]);
        }
        break;
      }
      case Semantic.NodeType.Root: {
        // Semantic.builders.sqrt() creates a root with index 2 and `sqrt` set.
        const index = expr.sqrt ? null : _getChildren(style, expr.index);
        result = builders.root(index, _getChildren(style, expr.radicand));
        break;
      }
      case Semantic.NodeType.AbsoluteValue: {
        result = builders.delimited(
          _getChildren(style, expr.arg),
          makeChar('|'),
          makeChar('|'),
        );
        break;
      }
      case Semantic.NodeType.Parens: {
        const children: types.CharNode[] = [
          builders.delimited(
            _getChildren(style, expr.arg),
            makeChar('('),
            makeChar(')'),
          ),
        ];

        result = builders.row(children);
        break;
      }
      default: {
        if (isNamedFunction(expr)) {
          result = builders.row([
            builders.operatorName(FUNCTION_NAMES[expr.type]!),
            ..._printArg(style, expr as NamedFunction),
          ]);
          break;
        }
        throw new Error(`print doesn't handle ${expr.type} nodes yet`);
      }
    }

    if (style.color) {
      return {
        ...result,
        style: { ...result.style, color: style.color },
      };
    }
    return result;
  };

  const _getChildren = (
    context: types.Style,
    expr: Semantic.types.Node,
  ): types.CharNode[] => {
    const children: types.CharNode[] = [];

    const node = _print(context, expr);
    if (node.type === 'row') {
      children.push(...node.children);
    } else {
      children.push(node);
    }

    return children;
  };

  // A named function's argument, in parentheses unless it's a single symbol.
  const _printArg = (
    context: types.Style,
    func: NamedFunction,
  ): types.CharNode[] =>
    isBareArg(func.arg)
      ? _getChildren(context, func.arg)
      : [
          builders.delimited(
            _getChildren(context, func.arg),
            { ...builders.char('('), style: context },
            { ...builders.char(')'), style: context },
          ),
        ];

  // A function's arguments, separated by commas.
  const _getArgs = (
    context: types.Style,
    args: readonly Semantic.types.Node[],
  ): types.CharNode[] =>
    args.flatMap((arg, index) => [
      ...(index > 0 ? [{ ...builders.char(','), style: context }] : []),
      ..._getChildren(context, arg),
    ]);

  const node = _print({}, expr);
  if (node.type === 'row') {
    return node;
  }
  return builders.row([node]);
};
