# @math-blocks/semantic

## 0.4.2

### Patch Changes

- adfd47a: `util.getAngleUnit` takes an optional `{multiplesOfPi}` option. It's `'radian'` by default, which reads a multiple of π such as `3π/2` as an angle in radians. `'number'` reads it as a plain number with no unit, for problems such as the area `9π` of a circle or the circumference `2πr`.
- 32b359b: Add a `Quantity` node for a value with a unit of measure, built with `builders.quantity(arg, unit)`, and the `Unit` type for its units. Degrees are the first unit, so `30°` is `(Quantity 30 :unit degree)`. Add `util.isMultipleOfPi`, which tells whether a node is a multiple of π such as `3π/2` or `π/6 + 2kπ`, and `util.getAngleUnit`, which says whether an angle is in degrees or, as a multiple of π, in radians. The serializer and `util.normalize` print `Quantity` nodes.

## 0.4.1

### Patch Changes

- d9caa7a: Add `util.isRational`, which says whether a node is a rational number made only of numbers, such as `2`, `-\frac{3}{4}` or `2^3`. Unlike `util.isNumber`, it's false for anything with a root in it, such as `\sqrt{3}`, and for a power whose exponent isn't a whole number. Those can't be evaluated with `util.evalNode`.
- c485aa3: The snapshot serializer prints `Derivative` and `PartialDerivative` nodes, e.g. `(Derivative :arg y :bvar x :degree 1)`, instead of throwing.

## 0.4.0

### Minor Changes

- 2339691: `Sum` and `Product` nodes take an optional `condition`, and their `bvar`, `lower` and `upper` are optional too, for sums such as `\sum x`, `\sum_i a_i` and `\sum_{x \in S} x`. `builders.sum` and `builders.product` take the condition after `upper`, so `loc` moves from the fifth argument to the sixth. `normalize`'s `print` leaves out the parts a node doesn't have.

### Patch Changes

- 08f0c8b: Add `Max` and `Min` nodes and their builders, `builders.max(args, condition?, loc?)` and `builders.min(args, condition?, loc?)`. `args` holds one or more args: a list such as `max(a, b, c)`, or a single arg such as the set in `max S`. With a `condition`, the node is the maximum or minimum of its one arg over the values that satisfy the condition, e.g. `\max_{x \in S} f(x)` has the arg `f(x)` and the condition `x ∈ S`. `serializer` and `normalize` handle them, and `normalize` sorts their args. Code with an exhaustive `switch` over `Node['type']` needs cases for them.

## 0.3.0

### Minor Changes

- d72f506: Breaking: the package only ships ES modules, and its `package.json` sets `"type": "module"`. The CommonJS build and the `require` condition in `exports` are gone. `dist/index.js` and `dist/index.d.ts` are now the ES module build and its types; the separate `dist/index.mjs` and `dist/index.d.mts` files are gone. Import the package with `import`, or with `require` on Node 20.19 or later, where `require` can load ES modules.

### Patch Changes

- f933327: Fix `serializer` printing the wrong symbols for the rationals (`√` instead of `ℚ`) and reals (`∝` instead of `ℝ`).
- 4aba637: Add nodes and builders for the hyperbolic functions and their inverses: `Sinh`, `Cosh`, `Tanh`, `Coth`, `Sech`, `Csch` and `ArcSinh`, `ArcCosh`, `ArcTanh`, `ArcCoth`, `ArcSech`, `ArcCsch` (`builders.sinh` … `builders.arccsch`). They have the same shape as the trig nodes, and `serializer` and `normalize` handle them. Code with an exhaustive `switch` over `Node['type']` needs cases for them.
- Updated dependencies [d72f506]
  - @math-blocks/core@0.2.0

## 0.2.0

### Minor Changes

- 71b9d02: Build with tsdown instead of Rollup. The package now ships an ES module build (`dist/index.mjs`, typed by `dist/index.d.mts`) alongside the CommonJS build (`dist/index.js`, typed by `dist/index.d.ts`), and adds an `exports` map in `package.json` that picks the right one for `import` and `require`.

  Breaking: the `exports` map only allows importing the package root (and `package.json`). Deep imports into `dist`, such as `@math-blocks/semantic/dist/index.js`, no longer resolve. Declaration files for internal modules, tests and stories are no longer published; `dist/index.d.ts` and `dist/index.d.mts` hold the whole public API.

### Patch Changes

- 274cb55: Fix the published types referencing `OneOrMore` and `TwoOrMore` without declaring them. Projects with `skipLibCheck: false` got "Cannot find name" errors, and with `skipLibCheck: true` those types became `any`, so `args` on sums, products, equations and other n-ary nodes went unchecked. The types now import them from `@math-blocks/core`.
- 47f0afb: Lint fixes from oxlint's type-aware rules in `serializer`, `util.normalize`, `util.traverse` and `util.traverseNumeric`: removed unneeded template literals, joined an array explicitly, and typed `Object.entries` values as `unknown`. No change in behavior.
- Updated dependencies [274cb55]
- Updated dependencies [71b9d02]
- Updated dependencies [47f0afb]
  - @math-blocks/core@0.1.0

## 0.1.2

### Patch Changes

- 7d29fdc: Add `repository`, `bugs` and `homepage` to `package.json`, so npm links to the source and the issue tracker.
- 5422428: Add `util.isSimplifiedNumber`, which returns true if a node is a number written in simplest form: an integer, a decimal without trailing zeros, or a fraction of integers in lowest terms, optionally negated. For example `2`, `-2.5` and `\frac{5}{2}` are simplified, while `5 \cdot \frac{1}{2}`, `\frac{4}{2}` and `2.0` aren't. Roots and constants such as `\pi` aren't handled yet.
- c9c0185: Export `serializer`, a jest snapshot serializer that prints semantic nodes as s-expressions. It replaces the `serializer` from the deprecated `@math-blocks/testing` package, so switching is a change of import path: `import { serializer } from '@math-blocks/semantic'`. Unlike the old one, its `test` only matches objects whose `type` is the type of a semantic node, so it no longer claims `null`, primitives or other packages' nodes.
- Updated dependencies [7d29fdc]
  - @math-blocks/core@0.0.13

## 0.1.1

### Patch Changes

- 548281d: Fix `util.isNumeric` returning `false` for `Sum` nodes. `NodeType.Summation` was `'Summation'`, but `Sum` nodes have type `'Sum'`. `NodeType.Summation` is now `'Sum'`.
- 778d07d: Fix the values of `NodeType.PlusMinus`, `NodeType.MinusPlus`, `NodeType.Vector` and `NodeType.Matrix`. They were lowercase (`'plusminus'`, `'minusplus'`, `'vector'`, `'matrix'`) and didn't match the `type` of the nodes the builders create, so comparing a node's type against them never matched.
- 0a9084e: Fix `util.normalize` for `Derivative` nodes. It printed the degree as `[object Object]` and left out the variable, so derivatives with different degrees or variables normalized to the same string. It now prints `(Derivative <arg> :bvar <bvar> :degree <degree>)`.
- a5e4ccc: Fix `builders.numRel` so it keeps its `loc` argument. It used to accept `loc` but leave it off the node it returned.

## 0.1.0

### Minor Changes

- 7c4fdbe: Update builders.matrix and builders.table to take a flat array of children

### Patch Changes

- 0062515: Add optional 'style' property to all nodes
