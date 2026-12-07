import { getId } from '@math-blocks/core';
import * as Semantic from '@math-blocks/semantic';

type Node = Semantic.types.Node;
type NodeType = Semantic.NodeType;

/**
 * What a pattern's variables matched: a node for each `v` variable and a
 * list of nodes for each `rest` variable.
 */
export type Bindings = { readonly [name: string]: Node | readonly Node[] };

/** Bindings with no variables, the bindings of a pattern without any. */
export type NoBindings = Record<never, never>;

/**
 * A pattern for the semantic AST, built with `v`, `rest`, `lit`, `num`,
 * `add`, `mul`, `div`, `pow`, `neg`, `eq` and `node`.
 *
 * `B` lists the variables the pattern binds and what each binds to, so
 * conditions and replacements that take a match's bindings are type-checked
 * against the pattern. It's only there for the type checker: no pattern has
 * a `bindings` property.
 */
export type Pattern<B extends Bindings = Bindings> = PatternBody & {
  readonly bindings?: B;
};

type PatternBody =
  | {
      /** Matches any node and binds it to `name`. */
      readonly kind: 'var';
      readonly name: string;
      /** A test the node must pass, if any. See `v`. */
      readonly test?: (node: Node) => boolean;
    }
  | {
      /**
       * Matches any run of arguments, including none, in the argument list of
       * an n-ary node such as `Add` or `Mul`, and binds them to `name`.
       */
      readonly kind: 'rest';
      readonly name: string;
    }
  | {
      /** Matches a node that `Semantic.util.deepEquals` this one. */
      readonly kind: 'literal';
      readonly node: Node;
    }
  | NodePattern;

/** A field of a node pattern: a pattern for a node, or a value to compare. */
type FieldPattern = Pattern | string | number | boolean;

type NodePattern = {
  /** Matches a node of type `type` whose fields match `fields`. */
  readonly kind: 'node';
  readonly type: NodeType;
  /**
   * Patterns for the node's fields other than `args`, by name. A field with
   * no entry matches anything. A pattern matches a node, and a string,
   * number or boolean matches a field equal to it, such as
   * `{ subtraction: true }` for a `Neg`.
   */
  readonly fields: { readonly [name: string]: FieldPattern };
  /**
   * Patterns for the node's `args`, which may include `rest` variables, or
   * `undefined` to match any `args`.
   */
  readonly args?: readonly Pattern[];
  /**
   * Whether `args` match in any order, and how many orders to try at most
   * (see `commutative`). `undefined` means they match in the order they
   * appear.
   */
  readonly commutative?: { readonly maxAttempts: number };
  /**
   * Builds a node of this type from its instantiated fields and args, for
   * using the pattern as a template (see `instantiate`). Only the helpers
   * that build nodes of one type, such as `add` and `pow`, set it.
   */
  readonly build?: (
    fields: { readonly [name: string]: Node | string | number | boolean },
    args: readonly Node[],
  ) => Node;
};

/** The bindings of a pattern. */
export type BindingsOf<P> = P extends Pattern<infer B> ? B : never;

type UnionToIntersection<U> = (
  U extends unknown ? (x: U) => void : never
) extends (x: infer I) => void
  ? I
  : never;

/** The bindings of every pattern in `Ps`, together. */
export type MergedBindings<Ps extends readonly Pattern[]> = NoBindings &
  UnionToIntersection<BindingsOf<Ps[number]>>;

/**
 * The most attempts a commutative pattern makes by default, where an attempt
 * is one argument pattern tried at one argument. Trying every order of six
 * argument patterns takes 1,956 attempts. See `commutative`.
 */
export const DEFAULT_MAX_ATTEMPTS = 2000;

/**
 * A variable: matches any node and binds it to `name`.
 *
 * A name used more than once in a pattern makes the pattern non-linear: the
 * second occurrence only matches a node that `Semantic.util.deepEquals` the
 * first. That's allowed, but matching such patterns can be slow, since
 * matching modulo associativity and commutativity is NP-complete in general.
 *
 * A variable can have a test, such as `v('zero', isZero)`, that the node
 * must pass. It does the same as checking the node in a rule's condition,
 * but it's checked as soon as the variable meets a node, so a pattern such
 * as `mul(rest('before'), v('zero', isZero), rest('after'))` doesn't build
 * the bindings of every factor only for the condition to turn them down.
 *
 * @param name The name to bind the node to.
 * @param test A test the node must pass, if any.
 * @returns The pattern.
 */
export const v = <N extends string>(
  name: N,
  test?: (node: Node) => boolean,
): Pattern<{ readonly [K in N]: Node }> =>
  test ? { kind: 'var', name, test } : { kind: 'var', name };

/**
 * A rest variable: matches any run of arguments, including an empty one, in
 * the arguments of an n-ary pattern such as `add` or `mul`, and binds them to
 * `name`. It can't be used anywhere else.
 *
 * In a pattern whose arguments match in order, a rest variable tries the
 * shortest run first, so `mul(rest('before'), v('x'), rest('after'))` matches
 * `x` at each factor from left to right.
 *
 * @param name The name to bind the arguments to.
 * @returns The pattern.
 */
export const rest = <N extends string>(
  name: N,
): Pattern<{ readonly [K in N]: readonly Node[] }> => ({ kind: 'rest', name });

/**
 * Matches a node that `Semantic.util.deepEquals` `node`, so ids and source
 * locations don't matter.
 *
 * @param node The node to match.
 * @returns The pattern.
 */
export const lit = (node: Node): Pattern<NoBindings> => ({
  kind: 'literal',
  node,
});

/**
 * Matches the number `value`, written the way `Semantic.builders.number`
 * writes it, so `num('-1')` matches `Neg(1)`.
 *
 * @param value The number, e.g. '0' or '1'.
 * @returns The pattern.
 */
export const num = (value: string): Pattern<NoBindings> =>
  lit(Semantic.builders.number(value));

const checkFields = (
  type: NodeType,
  fields: { readonly [name: string]: FieldPattern },
): void => {
  for (const [name, field] of Object.entries(fields)) {
    if (name === 'args') {
      throw new TypeError(
        `node(${type}): pass the args as the third argument, not as a field`,
      );
    }
    if (typeof field === 'object' && field.kind === 'rest') {
      throw new TypeError(
        `node(${type}): rest('${field.name}') can only be one of the args, ` +
          `not the field '${name}'`,
      );
    }
  }
};

/**
 * Matches a node of type `type` whose fields match `fields` and whose `args`
 * match `args`. Use the helpers for particular types, such as `add` and
 * `pow`, where there is one: they can also be used as templates.
 *
 * @param type The type of node to match.
 * @param fields Patterns for the node's fields other than `args`, by name.
 *   A field with no entry matches anything. A string, number or boolean
 *   matches a field equal to it.
 * @param args Patterns for the node's `args`, which may include `rest`
 *   variables, or `undefined` to match any `args`.
 * @returns The pattern.
 * @throws If a field is a `rest` variable or is called `args`.
 */
export const node = <
  F extends { readonly [name: string]: FieldPattern },
  const A extends readonly Pattern[] = [],
>(
  type: NodeType,
  fields: F,
  args?: A,
): Pattern<MergedBindings<[...A, ...Extract<F[keyof F], Pattern>[]]>> => {
  checkFields(type, fields);
  return { kind: 'node', type, fields, args };
};

const withBuild = <B extends Bindings>(
  pattern: Pattern<B>,
  build: NonNullable<NodePattern['build']>,
): Pattern<B> => ({ ...(pattern as NodePattern), build });

const asNode = (value: Node | string | number | boolean): Node => {
  if (typeof value !== 'object') {
    throw new TypeError(`expected a node, got ${String(value)}`);
  }
  return value;
};

/**
 * Matches an `Add` whose terms match `terms`, in order (see `commutative`).
 * As a template, it builds the sum with `Semantic.builders.add`, so a sum of
 * one term is that term and a sum of none is `0`.
 *
 * @param terms Patterns for the terms, which may include `rest` variables.
 * @returns The pattern.
 */
export const add = <const Ps extends readonly Pattern[]>(
  ...terms: Ps
): Pattern<MergedBindings<Ps>> =>
  withBuild(node(Semantic.NodeType.Add, {}, terms), (_fields, args) =>
    Semantic.builders.add(args),
  );

/**
 * Matches a `Mul` whose factors match `factors`, in order (see
 * `commutative`), whether it's written implicitly or not. As a template, it
 * builds an implicit product with `Semantic.builders.mul`, so a product of
 * one factor is that factor and a product of none is `1`. Use
 * `node(NodeType.Mul, { implicit }, factors)` to match only one way of
 * writing it.
 *
 * @param factors Patterns for the factors, which may include `rest`
 *   variables.
 * @returns The pattern.
 */
export const mul = <const Ps extends readonly Pattern[]>(
  ...factors: Ps
): Pattern<MergedBindings<Ps>> =>
  withBuild(node(Semantic.NodeType.Mul, {}, factors), (_fields, args) =>
    Semantic.builders.mul(args, true),
  );

/**
 * Matches a `Div` whose numerator and denominator match `numerator` and
 * `denominator`.
 *
 * @param numerator The pattern for the numerator.
 * @param denominator The pattern for the denominator.
 * @returns The pattern.
 */
export const div = <N extends Bindings, D extends Bindings>(
  numerator: Pattern<N>,
  denominator: Pattern<D>,
): Pattern<NoBindings & N & D> =>
  withBuild(
    node(Semantic.NodeType.Div, {}, [numerator, denominator]),
    (_fields, [n, d]) => Semantic.builders.div(n, d),
  ) as Pattern<NoBindings & N & D>;

/**
 * Matches a `Power` whose base and exponent match `base` and `exp`.
 *
 * @param base The pattern for the base.
 * @param exp The pattern for the exponent.
 * @returns The pattern.
 */
export const pow = <B1 extends Bindings, B2 extends Bindings>(
  base: Pattern<B1>,
  exp: Pattern<B2>,
): Pattern<NoBindings & B1 & B2> =>
  withBuild(node(Semantic.NodeType.Power, { base, exp }), (fields) =>
    Semantic.builders.pow(asNode(fields.base), asNode(fields.exp)),
  ) as Pattern<NoBindings & B1 & B2>;

/**
 * Matches a `Neg` whose argument matches `arg`.
 *
 * @param arg The pattern for the argument.
 * @param options `subtraction`: match only a negation that is (`true`) or
 *   isn't (`false`) written as subtraction. Leave it out to match both. As a
 *   template, it builds a negation that isn't subtraction unless this is
 *   `true`.
 * @returns The pattern.
 */
export const neg = <B extends Bindings>(
  arg: Pattern<B>,
  options: { readonly subtraction?: boolean } = {},
): Pattern<NoBindings & B> =>
  withBuild(
    node(
      Semantic.NodeType.Neg,
      options.subtraction === undefined
        ? { arg }
        : { arg, subtraction: options.subtraction },
    ),
    (fields) =>
      Semantic.builders.neg(asNode(fields.arg), fields.subtraction === true),
  ) as Pattern<NoBindings & B>;

/**
 * Matches an equation whose sides match `left` and `right`.
 *
 * @param left The pattern for the left side.
 * @param right The pattern for the right side.
 * @returns The pattern.
 */
export const eq = <L extends Bindings, R extends Bindings>(
  left: Pattern<L>,
  right: Pattern<R>,
): Pattern<NoBindings & L & R> =>
  withBuild(
    node(Semantic.NodeType.Equals, {}, [left, right]),
    (_fields, [l, r]) => Semantic.builders.eq([l, r]),
  ) as Pattern<NoBindings & L & R>;

/**
 * Makes an n-ary pattern, such as `add(...)` or `mul(...)`, match its
 * arguments in any order. Each argument pattern that isn't a `rest` variable
 * matches a different argument of the node, and the pattern's `rest`
 * variable, if it has one, matches the arguments left over, in the order they
 * appear. Without this, arguments match in the order they appear, so steps
 * keep the student's order of terms.
 *
 * Trying every order can take a long time, so at most `maxAttempts`
 * attempts are made, where an attempt is one argument pattern tried at one
 * argument. Attempts that fail partway through an assignment count too, so
 * the cap bounds the work even when nothing matches. Matches that would only
 * be found after that are silently left out.
 *
 * @param pattern An n-ary pattern.
 * @param options `maxAttempts`: the most attempts to make. Defaults to
 *   `DEFAULT_MAX_ATTEMPTS`.
 * @returns The pattern.
 * @throws If `pattern` has no argument patterns, has more than one `rest`
 *   variable, or `maxAttempts` isn't a positive integer.
 */
export const commutative = <B extends Bindings>(
  pattern: Pattern<B>,
  options: { readonly maxAttempts?: number } = {},
): Pattern<B> => {
  const { maxAttempts = DEFAULT_MAX_ATTEMPTS } = options;
  if (pattern.kind !== 'node' || !pattern.args) {
    throw new TypeError('commutative: the pattern must have argument patterns');
  }
  if (pattern.args.filter((p) => p.kind === 'rest').length > 1) {
    throw new TypeError(
      'commutative: a pattern can have at most one rest variable',
    );
  }
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1) {
    throw new RangeError(
      `commutative: maxAttempts must be a positive integer, got ${maxAttempts}`,
    );
  }
  return { ...pattern, commutative: { maxAttempts } };
};

// Binds `name` to `value`, or checks `value` against what `name` is already
// bound to. Returns undefined if they differ.
const bind = (
  bindings: Bindings,
  name: string,
  value: Node | readonly Node[],
): Bindings | undefined => {
  if (Object.prototype.hasOwnProperty.call(bindings, name)) {
    return Semantic.util.deepEquals(bindings[name], value)
      ? bindings
      : undefined;
  }
  return { ...bindings, [name]: value };
};

function* matchAt(
  pattern: Pattern,
  value: Node,
  bindings: Bindings,
): Generator<Bindings> {
  switch (pattern.kind) {
    case 'var': {
      if (pattern.test && !pattern.test(value)) {
        return;
      }
      const bound = bind(bindings, pattern.name, value);
      if (bound) {
        yield bound;
      }
      return;
    }
    case 'rest':
      throw new TypeError(
        `rest('${pattern.name}') can only be one of the args of an n-ary pattern`,
      );
    case 'literal':
      if (Semantic.util.deepEquals(pattern.node, value)) {
        yield bindings;
      }
      return;
    case 'node':
      if (value.type !== pattern.type) {
        return;
      }
      yield* matchFields(
        pattern,
        value,
        Object.entries(pattern.fields),
        0,
        bindings,
      );
  }
}

function* matchFields(
  pattern: NodePattern,
  value: Node,
  fields: readonly (readonly [string, FieldPattern])[],
  index: number,
  bindings: Bindings,
): Generator<Bindings> {
  if (index === fields.length) {
    if (!pattern.args) {
      yield bindings;
      return;
    }
    const args = 'args' in value ? value.args : undefined;
    if (!Array.isArray(args)) {
      return;
    }
    yield* pattern.commutative
      ? matchUnordered(pattern.args, args, bindings, {
          left: pattern.commutative.maxAttempts,
        })
      : matchInOrder(pattern.args, 0, args, 0, bindings);
    return;
  }
  const [name, fieldPattern] = fields[index];
  const field: unknown = (value as Record<string, unknown>)[name];
  if (typeof fieldPattern !== 'object') {
    if (field === fieldPattern) {
      yield* matchFields(pattern, value, fields, index + 1, bindings);
    }
    return;
  }
  if (typeof field !== 'object' || field === null || Array.isArray(field)) {
    return;
  }
  for (const bound of matchAt(fieldPattern, field as Node, bindings)) {
    yield* matchFields(pattern, value, fields, index + 1, bound);
  }
}

// Whether `pattern` might match `value`, from a quick look at its root: the
// node's type, or a variable's test. `false` means it can't.
const mightMatch = (pattern: Pattern, value: Node): boolean => {
  switch (pattern.kind) {
    case 'var':
      return !pattern.test || pattern.test(value);
    case 'rest':
      return true;
    case 'literal':
      return pattern.node.type === value.type;
    case 'node':
      return pattern.type === value.type;
  }
};

// Matches `patterns[i..]` against `args[j..]`, in order.
function* matchInOrder(
  patterns: readonly Pattern[],
  i: number,
  args: readonly Node[],
  j: number,
  bindings: Bindings,
): Generator<Bindings> {
  if (i === patterns.length) {
    if (j === args.length) {
      yield bindings;
    }
    return;
  }
  const pattern = patterns[i];
  if (pattern.kind === 'rest') {
    // Every pattern after this one that isn't a rest variable needs an
    // argument of its own.
    const needed = patterns
      .slice(i + 1)
      .filter((p) => p.kind !== 'rest').length;
    const next = patterns[i + 1] as Pattern | undefined;
    for (let k = j; k <= args.length - needed; k++) {
      // Skip a split where the next pattern can't match the argument after
      // the run, without building the run.
      if (next && k < args.length && !mightMatch(next, args[k])) {
        continue;
      }
      const bound = bind(bindings, pattern.name, args.slice(j, k));
      if (bound) {
        yield* matchInOrder(patterns, i + 1, args, k, bound);
      }
    }
    return;
  }
  if (j === args.length) {
    return;
  }
  for (const bound of matchAt(pattern, args[j], bindings)) {
    yield* matchInOrder(patterns, i + 1, args, j + 1, bound);
  }
}

// Matches `patterns` against `args` in any order. Each pattern that isn't a
// rest variable gets an argument of its own, and the rest variable, if any,
// gets the arguments left over, in order. `budget.left` counts down the
// attempts still allowed, where an attempt is one pattern tried at one
// argument, so failed partial assignments use it up too.
function* matchUnordered(
  patterns: readonly Pattern[],
  args: readonly Node[],
  bindings: Bindings,
  budget: { left: number },
): Generator<Bindings> {
  const restPattern = patterns.find((p) => p.kind === 'rest');
  const elements = patterns.filter((p) => p.kind !== 'rest');
  if (
    restPattern
      ? elements.length > args.length
      : elements.length !== args.length
  ) {
    return;
  }
  const used: boolean[] = args.map(() => false);

  function* place(i: number, b: Bindings): Generator<Bindings> {
    if (i === elements.length) {
      if (!restPattern) {
        yield b;
        return;
      }
      const bound = bind(
        b,
        (restPattern as { readonly name: string }).name,
        args.filter((_arg, k) => !used[k]),
      );
      if (bound) {
        yield bound;
      }
      return;
    }
    for (let k = 0; k < args.length && budget.left > 0; k++) {
      if (used[k]) {
        continue;
      }
      budget.left--;
      for (const bound of matchAt(elements[i], args[k], b)) {
        used[k] = true;
        try {
          yield* place(i + 1, bound);
        } finally {
          used[k] = false;
        }
      }
    }
  }

  yield* place(0, bindings);
}

/**
 * Every way `pattern` matches `value`, as the bindings of its variables.
 *
 * Matches are found lazily, in a fixed order: fields before args, and each
 * argument pattern tried at each argument from left to right, with rest
 * variables taking the shortest run first. A pattern without variables
 * that matches yields one empty set of bindings. Different ways of matching
 * can give the same bindings, such as `add(rest('a'), v('x'), rest('b'))`
 * against a sum with the same term twice; each is yielded.
 *
 * @param pattern The pattern.
 * @param value The node to match it against.
 * @returns The bindings of each match.
 * @throws If a `rest` variable is used anywhere but in an argument list.
 */
export function* match<B extends Bindings>(
  pattern: Pattern<B>,
  value: Node,
): Generator<B> {
  yield* matchAt(pattern, value, {}) as Generator<B>;
}

/**
 * The first way `pattern` matches `value`, if there is one.
 *
 * @param pattern The pattern.
 * @param value The node to match it against.
 * @returns The bindings of the first match, or `undefined`.
 * @throws If a `rest` variable is used anywhere but in an argument list.
 */
export const matchFirst = <B extends Bindings>(
  pattern: Pattern<B>,
  value: Node,
): B | undefined => {
  for (const bindings of match(pattern, value)) {
    return bindings;
  }
  return undefined;
};

/**
 * The types of node that `pattern` can match, or `undefined` if it can match
 * a node of any type (a variable).
 *
 * @param pattern The pattern.
 * @returns The node types.
 */
export const rootTypes = (
  pattern: Pattern,
): readonly NodeType[] | undefined => {
  switch (pattern.kind) {
    case 'var':
    case 'rest':
      return undefined;
    case 'literal':
      // Every node's `type` is one of the `NodeType` values.
      return [pattern.node.type as NodeType];
    case 'node':
      return [pattern.type];
  }
};

const isNode = (value: unknown): value is Node =>
  typeof value === 'object' && value !== null && 'type' in value;

// A deep copy of `node` with new ids, so that a template's literal doesn't
// put the same node, with the same id, in every result.
const copyWithNewIds = (node: Node): Node => {
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(node) as [string, unknown][]) {
    copy[key] = Array.isArray(value)
      ? (value as unknown[]).map((item) =>
          isNode(item) ? copyWithNewIds(item) : item,
        )
      : isNode(value)
        ? copyWithNewIds(value)
        : value;
  }
  copy.id = getId();
  return copy as unknown as Node;
};

const instantiateField = (
  field: FieldPattern,
  bindings: Bindings,
): Node | string | number | boolean =>
  typeof field === 'object' ? instantiate(field, bindings) : field;

/**
 * Builds the node that `template` describes, putting in what each variable
 * is bound to. A `rest` variable's nodes become arguments of the node around
 * it. Each literal is copied with new ids, so that nodes in different
 * results never share an id.
 *
 * @param template A pattern built with `v`, `rest`, `lit`, `num` and the
 *   helpers for particular node types, such as `add`, `mul` and `pow`.
 * @param bindings What the template's variables are bound to.
 * @returns The node.
 * @throws If a variable isn't bound, a `rest` variable isn't one of the args
 *   of an n-ary template, or the template uses a pattern from `node()` or
 *   `commutative()`, which say what to match, not what to build.
 */
export const instantiate = (template: Pattern, bindings: Bindings): Node => {
  switch (template.kind) {
    case 'var': {
      const value = bindings[template.name];
      if (value === undefined || Array.isArray(value)) {
        throw new TypeError(
          `instantiate: '${template.name}' isn't bound to a node`,
        );
      }
      return value as Node;
    }
    case 'rest':
      throw new TypeError(
        `instantiate: rest('${template.name}') can only be one of the args of an n-ary template`,
      );
    case 'literal':
      return copyWithNewIds(template.node);
    case 'node': {
      if (!template.build || template.commutative) {
        throw new TypeError(
          `instantiate: a ${template.type} pattern from node() or commutative() can't be used as a template`,
        );
      }
      const fields = Object.fromEntries(
        Object.entries(template.fields).map(([name, field]) => [
          name,
          instantiateField(field, bindings),
        ]),
      );
      const args = (template.args ?? []).flatMap((arg) => {
        if (arg.kind !== 'rest') {
          return [instantiate(arg, bindings)];
        }
        const value = bindings[arg.name];
        if (!Array.isArray(value)) {
          throw new TypeError(
            `instantiate: '${arg.name}' isn't bound to a list of nodes`,
          );
        }
        return value as readonly Node[];
      });
      return template.build(fields, args);
    }
  }
};
