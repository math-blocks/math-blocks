# @math-blocks/solver

## 0.3.0

### Minor Changes

- 05b9b94: The `Factor` problem type is renamed to `FactorPolynomial`, to leave room for factoring things other than polynomials. Pass `{ type: 'FactorPolynomial', expression }` to `solveProblem` instead of `{ type: 'Factor', expression }`.
- 67c2b64: Group the steps of linear-relation solutions by strategy. The substeps of a `StepKind.SolveForVariable` step are now strategy steps, and their substeps are the concrete operations:

  - `StepKind.SimplifyBothSides`, `StepKind.SimplifyLeftHandSide` or `StepKind.SimplifyRightHandSide` to simplify the relation first.
  - `StepKind.MoveTermsToOneSide` to move terms by adding or subtracting them on both sides.
  - `StepKind.IsolateVariable` (new) to remove the variable's coefficient by multiplying or dividing both sides.

  For example, the first substep of the solution to `2x + 5 = 10` is now a `MoveTermsToOneSide` step whose first substep subtracts 5 from both sides. Previously it was the "subtract 5" step itself, so callers that read the `substeps` of a `SolveForVariable` step directly will see different steps.

- a6a9b88: Add a `StepKind` enum and a `kind` field to every `Step`. `kind` is now the discriminant of `Step`, so callers can `switch (step.kind)` with exhaustive type checking instead of comparing against English strings. The enum's values are stable: new ones may be added, but existing ones won't be renamed or reused. `Step.message` still has the same text but is deprecated and will be removed in a future release. Also removes the `'test'` variant from `Step`. It was only meant for the solver's own tests, but removing it from an exported type is a breaking change, hence the minor bump.

### Patch Changes

- 4ae8215: Add `getApplicableProblems(node)`, which returns each `Problem` that `solveProblem` can solve for a node, with the variable filled in for linear and quadratic problems (one for each variable). It also says what kind of thing the node is, such as a linear equation or a system of linear equations, and lists its variables. A problem is only included when its answer differs from the node, so `x^2 + 5x + 6` can be factored but not simplified.
- 05b9b94: `solveProblem` returns `undefined` instead of an answer that isn't one. That covers solving something that isn't a relation (or a system of equations) as a linear or quadratic relation, solving for a variable that isn't in the relation, and a result that doesn't end up solved for the variable. A relation between numbers, such as `1 = 2`, is still its own answer.

  `solveLinear` no longer treats a relation such as `y = 3` as already solved for `x`.

  A `Solution` for a linear relation or a system of equations now has `numberOfSolutions`, which says whether there's one solution, none, or infinitely many. `NumberOfSolutions` and the `Solution` type are exported.

- 378b5ae: `solveProblem` lists a system's answer in the sorted order of its variables, e.g. `x = 11/7, y = -9/7` for `3x - y = 6, x + 2y = -1`. It used to list `y` first. A system with no solution or infinitely many still lists the relation between numbers first, e.g. `0 = -6`.

## 0.2.0

### Minor Changes

- d72f506: Breaking: the package only ships ES modules, and its `package.json` sets `"type": "module"`. The CommonJS build and the `require` condition in `exports` are gone. `dist/index.js` and `dist/index.d.ts` are now the ES module build and its types; the separate `dist/index.mjs` and `dist/index.d.mts` files are gone. Import the package with `import`, or with `require` on Node 20.19 or later, where `require` can load ES modules.

### Patch Changes

- Updated dependencies [d72f506]
- Updated dependencies [d72f506]
- Updated dependencies [f933327]
- Updated dependencies [4aba637]
  - @math-blocks/core@0.2.0
  - @math-blocks/semantic@0.3.0

## 0.1.1

### Patch Changes

- cc25bba: Lint fix from `prefer-nullish-coalescing`: the `multiply-powers` and `divide-powers` transforms use `??` instead of `||` for array fallbacks. No change in behavior.

## 0.1.0

### Minor Changes

- 71b9d02: Build with tsdown instead of Rollup. The package now ships an ES module build (`dist/index.mjs`, typed by `dist/index.d.mts`) alongside the CommonJS build (`dist/index.js`, typed by `dist/index.d.ts`), and adds an `exports` map in `package.json` that picks the right one for `import` and `require`.

  Breaking: the `exports` map only allows importing the package root (and `package.json`). Deep imports into `dist`, such as `@math-blocks/solver/dist/index.js`, no longer resolve. Declaration files for internal modules, tests and stories are no longer published; `dist/index.d.ts` and `dist/index.d.mts` hold the whole public API.

### Patch Changes

- Updated dependencies [274cb55]
- Updated dependencies [274cb55]
- Updated dependencies [71b9d02]
- Updated dependencies [71b9d02]
- Updated dependencies [47f0afb]
- Updated dependencies [47f0afb]
  - @math-blocks/core@0.1.0
  - @math-blocks/semantic@0.2.0

## 0.0.15

### Patch Changes

- 7d29fdc: Add `repository`, `bugs` and `homepage` to `package.json`, so npm links to the source and the issue tracker.
- e9dd416: Fix `solveLinear` (and `solveProblem` with `SolveLinearRelation`) leaving relations unsolved when the variable's coefficient is -1. It now multiplies both sides by -1, so `-x > 2` solves to `x < -2`, and `4b + 5 = 1 + 5b` to `b = 4` instead of `-b = -4`. If the solver can't isolate the variable, it now returns nothing instead of a step whose answer isn't solved.

  Also fix `simplify` not reducing fractions with a numerator of 1 and a negative denominator, and turning `0/-b` and `0 * -1` into `-0`. `\frac{1}{-3}` now simplifies to `-\frac{1}{3}`, `\frac{0}{-1}` to `0`, and `\frac{1+2x}{-1}` to `-1-2x`.

- Updated dependencies [7d29fdc]
- Updated dependencies [5422428]
- Updated dependencies [c9c0185]
  - @math-blocks/semantic@0.1.2

## 0.0.14

### Patch Changes

- 8abe461: Simplifying an expression now expands the square of a sum, e.g. `(x + 1)^2` becomes `x^2 + 2x + 1`. Squares inside a fraction are left alone so that factors can still cancel.

  Distributing a product of two sums now multiplies each term of the left sum by the right sum, so `(x + 1)(x + 3)` starts with `x(x + 3) + (x + 3)` instead of `(x + 1)x + 3(x + 1)`.

- 4035999: Fix declared dependencies: add `fraction.js`, which the solver loads at runtime, and stop listing `@math-blocks/core`, `@math-blocks/editor`, `@math-blocks/parser` and `@math-blocks/tex`, which it never loads. The editor and TeX packages are only used by tests, so they're now dev dependencies.
- Updated dependencies [548281d]
- Updated dependencies [778d07d]
- Updated dependencies [0a9084e]
- Updated dependencies [a5e4ccc]
  - @math-blocks/semantic@0.1.1

## 0.0.13

### Patch Changes

- 4507a65: Remove uses of 'print' from non-test code
- 43efdf8: Initial support for differentiation
- 2d0464c: Remove dependency on @math-blocks/testing
- Updated dependencies [7c4fdbe]
- Updated dependencies [7c4fdbe]
- Updated dependencies [7c4fdbe]
- Updated dependencies [cf4d1ba]
- Updated dependencies [0062515]
- Updated dependencies [0062515]
- Updated dependencies [2d0464c]
- Updated dependencies [0062515]
- Updated dependencies [7c4fdbe]
  - @math-blocks/editor@0.0.13
  - @math-blocks/semantic@0.1.0
  - @math-blocks/tex@0.1.0
  - @math-blocks/parser@0.0.13
