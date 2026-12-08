import * as Semantic from '@math-blocks/semantic';

const { NodeType } = Semantic;

const IGNORED_KEYS = ['id', 'loc', 'source', 'subtraction'];

const isNode = (value: unknown): value is Semantic.types.Node =>
  typeof value === 'object' && value !== null && 'type' in value;

/**
 * Returns a string that's the same for two trees that are written the same
 * way, so that a step between them doesn't change anything a student can see.
 *
 * Trees that differ only in their ids are written the same. So are these
 * pairs, which differ in their structure but not in how they're written:
 *
 * - A product that starts with a negative number and its negation, e.g.
 *   `Mul[Neg[3.5], x]` and `Neg[Mul[3.5, x]]`, which are both `-3.5x`.
 * - A negative written as subtraction and one written as a negative sign,
 *   when there's no term before it for the subtraction to come after, e.g. a
 *   leading `-4` in a sum, or `-4` on its own.
 *
 * Everything else, including the order of terms and factors, counts.
 */
export const writtenForm = (node: Semantic.types.Node): string =>
  key(node, false);

const key = (node: Semantic.types.Node, isSubtraction: boolean): string => {
  if (node.type === NodeType.Identifier && !node.subscript) {
    return node.name;
  }
  if (node.type === NodeType.Number) {
    return node.value;
  }
  if (node.type === NodeType.Neg) {
    const sign = isSubtraction && node.subtraction ? 'sub' : 'neg';
    return `(${sign} ${key(node.arg, false)})`;
  }
  if (node.type === NodeType.Mul) {
    const [first, ...rest] = node.args;
    if (first.type === NodeType.Neg && !first.subtraction) {
      // `Mul[Neg[a], b]` is written like `Neg[Mul[a, b]]`.
      const product: Semantic.types.Mul = {
        ...node,
        args: [first.arg, ...rest] as Semantic.types.Mul['args'],
      };
      return `(neg ${key(product, false)})`;
    }
  }
  if (node.type === NodeType.Add) {
    // Only a term after the first one can be written as subtraction.
    const terms = node.args.map((arg, index) => key(arg, index > 0));
    return `(${node.type} ${terms.join(' ')})`;
  }

  const children: string[] = [];
  for (const [name, value] of Object.entries(node)) {
    if (name === 'type' || IGNORED_KEYS.includes(name) || value === undefined) {
      continue;
    }
    if (Array.isArray(value)) {
      children.push(
        ...value.map((v) => (isNode(v) ? key(v, false) : JSON.stringify(v))),
      );
    } else if (isNode(value)) {
      children.push(`${name}:${key(value, false)}`);
    } else {
      children.push(`${name}:${JSON.stringify(value)}`);
    }
  }
  return `(${node.type} ${children.join(' ')})`;
};
