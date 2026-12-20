# @math-blocks/solver

## 0.4.1

### Patch Changes

- Updated dependencies
  - @math-blocks/semantic@0.4.2

## 0.4.0

### Minor Changes

- 17bc735: `solveProblem` can differentiate an equation with the new `Differentiate` problem, which names the variable to differentiate with respect to:

  - A function definition, `f(x) = x^3 - 4x^2 + 5`, gives `f′(x) = 3x^2 - 8x`. `f(x)` has to be a `Function` node, which `Editor.parse` makes when its `functions` option lists `f`. With more than one argument, as in `f(x, y) = x^2 y`, the derivatives are partial: `∂f/∂y = x^2`.
  - An equation in two variables with one of them alone on a side, such as `y = x^2 - 6x + 1`, gives `dy/dx = 2x - 6`. Differentiating `x = 2y + 3` with respect to `x` first solves it for `y`, then gives `dy/dx = 1/2`.
  - An equation in three or more variables solved for one of them, such as `z = x^2 y + 3y`, gives a partial derivative: `∂z/∂x = 2xy`.

  `e` is Euler's number only when it's an `E` node (`Editor.parse`'s `constants` option); a variable named `e` is like any other variable. The steps differentiate both sides, split a sum into one derivative per term (the new `StepKind.SumRule`), apply a rule to each term, and simplify.

  `getApplicableProblems` offers it for each variable where it works. A function definition's kind is the new `NodeKind` `'function'`, its variables leave out the function's name, and it isn't offered to be solved.

  `Problem` and `NodeKind` have new members, so a `switch` over them that checks it's exhaustive needs a case for each.

- 7fd2762: Remove the deprecated `message` field from `Step`. Use `step.kind` (a `StepKind`) to tell steps apart, and word any text you show for a step in your app, where it can also be translated.
- d9caa7a: `simplify` and the `SimplifyExpression` problem simplify square, cube and other roots:

  - A root that comes out exactly is evaluated: `\sqrt{4} → 2`, `\sqrt[3]{-8} → -2`, `\sqrt{\frac{9}{16}} → \frac{3}{4}`, `\sqrt{0.25} → 0.5`, `\sqrt{x^2} → |x|` and `\sqrt{x^4} → x^2` (the new `StepKind.EvaluateRoot`).
  - A root of a whole number is written in simplest radical form, `\sqrt{75} → 5\sqrt{3}` (`StepKind.SimplifyRadical`), with substeps `\sqrt{25 \cdot 3}` (`FactorRadicand`), `\sqrt{25}\sqrt{3}` (`SplitRoot`) and `5\sqrt{3}` (`EvaluateRoot`).
  - Roots with the same index are multiplied, `\sqrt{2}\sqrt{8} → \sqrt{2 \cdot 8} → \sqrt{16} → 4` (`StepKind.MultiplyRadicals`).
  - Like radicals are collected like like terms, `2\sqrt{3} + 5\sqrt{3} → 7\sqrt{3}`.

  A product of products is written as one product with the rational numbers first, so that they can be multiplied: `(2x)(3x) → (2)(3)(x)(x) → 6xx → 6x^2` and `2\sqrt{3} \cdot 5\sqrt{6} → 30\sqrt{2}` (`StepKind.RegroupFactors`). Before, `simplify` returned no step for these.

  Expressions and equations with roots in them no longer throw `cannot parse a number from Root node`.

  `StepKind` and `Step` have new members, so a `switch` over them that checks it's exhaustive needs a case for each.

- 055a65c: `simplify` rewrites subtracting a negative as adding, in a step of the new kind `StepKind.SubtractingNegativeIsAdding`. `x - -3` now simplifies to `x + 3` and `3k - -1` to `3k + 1`, where before there was no solution, and `5k + -2k - -1` simplifies to `3k + 1` instead of `3k - -1`. Expressions that already simplified get the new step first: `2 - -3` goes `2 + 3`, then `5`. A `switch` over every `StepKind` needs a case for the new kind.

### Patch Changes

- 4d40fbf: `simplify` cancels repeated negation, so `--x` becomes `x` and `---9` becomes `-9`, in a new step of kind `StepKind.NegativeOfNegativeIsPositive`. Solving `x=--1` now gives `x=1`.
- a6ef3c9: Differentiating applies the chain rule to a power of anything with the variable in it, not just to powers of Euler's number, so `(2x + 1)^3` and `(x^2 + 1)^5` can be differentiated. A `ChainRule` step writes `n·u′·u^(n−1)`, with the differentiation of `u` as its substep, and simplifying gives answers like `10x(x^2 + 1)^4`. The exponent still has to be a constant.
- fbd06b9: Collecting like terms reads every number in a term as part of its coefficient, wherever it's written, so `x · 6 - 2x` simplifies to `4x` instead of `-x`, and `8 · 1/9 · x` has the coefficient `8/9` instead of `8`. A power of a number, such as `7^3` in `x · 7^3`, is left in the term until it's been evaluated.
- 5bc46cb: Simplifying keeps decimals as decimals when the result ends, e.g. `1.3b+7.8-3.2b` simplifies to `-1.9b+7.8` instead of `-\frac{19b}{10}+7.8`, and `\frac{x}{2.5}` to `0.4x`. The result is still a fraction when an input is a fraction or the decimal would repeat. Solving a linear equation with a decimal coefficient whose reciprocal isn't a whole number divides both sides by it, e.g. `\frac{-1.9x}{-1.9}=\frac{2.2}{-1.9}`, which also fixes `-1.9x=2.2` returning no solution.
- 6e6a1ad: A "distribute division" step over a negative denominator now has substeps: divide each term, then take the negative out of each term's denominator. They use the new step kinds `DivideEachTerm`, `DividingTwoNegativesIsPositive` and `DividingPositiveByNegativeIsNegative`. The steps themselves, and their results, are the same as before.
- b290e15: Distributing writes a fraction times a whole number as a fraction, e.g. `2(\frac{1}{3} + x) -> \frac{2}{3} + 2x`, instead of `fraction.js`'s repeating decimal (`0.(6)`), and keeps the sign of a negative coefficient, e.g. `(x - 1)(--1) -> --x - 1`.
- 61f2e63: Dropping a zero at the start of a sum writes the subtraction after it as a negative, so `0 - 2y` simplifies to a well-formed `-2y`. Before, it left a lone subtraction, and solving `x = 0 - 2y` for `y` gave up after running out of depth.

  Reducing a fraction also moves a negative sign in front when there's nothing to cancel, so `\frac{-1}{x^2}` simplifies to `-\frac{1}{x^2}`, the way reducing `\frac{-4}{6}` already gives `-\frac{2}{3}`.

- 7f84617: Adding the numbers in a sum whose only like terms are numbers, such as `2 - 2 + 7y/3` or `x + 1 + 4`, is an 'evaluate addition' step instead of 'collect like terms'. 'Collect like terms' is now only used when there are like terms with variables to collect, such as `2x + x`.
- 7233eb5: Simplifying a product splits a negated product into its factors, so `(-2)(-0.5x)` simplifies to `x` instead of stopping at `2(0.5x)`, and a factor with two negatives, such as `--6`, counts as positive. This fixes solving a linear equation whose only variable term has a negative decimal coefficient, such as `-0.5x=2.5` or `2.5=2-0.5x`, which returned no solution.
- 779a28a: `solveProblem` no longer splits a rational expression in a derivative into a fraction per term, so the quotient rule's answer is one fraction with a simplified numerator: `\frac{x^2}{x-1}` now gives `\frac{x^2-2x}{(x-1)^2}` instead of three fractions over `(x-1)^2`. `simplify` now writes a power of a power with one exponent, as in `(x^2)^3 -> x^{2 \cdot 3} -> x^6`, with the new `StepKind.PowerOfPower`.
- 5269005: "Simplify multiplication" steps now have substeps: multiplying two negatives is a positive (one for each pair), multiplying a negative by a positive is negative (for a negative left over), and the new `DropMultiplyingByOne` step kind for dropping factors of one. When only one of these applies, the step is that one instead of a "simplify multiplication" step, e.g. `1x -> x` is a "drop multiplying by one" step. The results are the same as before.
- 8574dbf: Solving a linear relation whose variable is already alone on one side now simplifies the other side, e.g. `x=\frac{12}{2}` solves to `x=6` and `b=(-4)(-1)` to `b=4`. It used to return the relation unchanged with no steps.
- a0d0d04: `solveQuadratic` and `solveProblem` solve a quadratic equation by taking square roots when it can't be factored and the variable only appears inside a square, e.g. `x^2 = 7` → `x = \pm\sqrt{7}` → `x = \sqrt{7}, x = -\sqrt{7}`, `3x^2 - 12 = 0` → `x^2 = 4` → … and `(x - 1)^2 = 4` → `x - 1 = \pm 2` → `x = 3, x = -1`. This adds three step kinds, `StepKind.IsolateSquare`, `StepKind.TakeSquareRootOfBothSides` and `StepKind.SplitPlusMinus`, and two section kinds, `SectionKind.IsolateSquare` and `SectionKind.TakeSquareRoot`. `x^2 = 0` has the single answer `x = 0`. `x^2 = -4` has no real solutions: the 'solve quadratic' step and the solution have `numberOfSolutions: NumberOfSolutions.None`, and the answer is the equation with the square alone on one side. `solveLinear` treats a root of a number, such as `\sqrt{7}` in `x - 1 = \sqrt{7}`, as a number.
- ae7c103: Add an `EvaluateExpression` problem to `solveProblem`, with `values` for the expression's variables, e.g. `8a - 1 + 0.5b` with `a = 1/4` and `b = 10`. Its solution starts with a new `StepKind.SubstituteValues` step that puts in the values, with a `StepKind.Substitute` substep for each variable when there's more than one, and then simplifies. The `Values` type is exported too.
- 8d7c1bf: `SimplifyExpression` now fully expands products of polynomials. A product of a sum and two or more other factors, such as `2x(2x - 5)`, is distributed, so `(2x + 5)(2x - 5)` simplifies to `4x^2 - 25` instead of stopping at `2x(2x - 5) + 10x - 25`. A product of three or more factors with two or more sums, such as `6(x + 2)(x - 5)` or `(x + 1)(x + 2)(x + 3)`, has its sums multiplied together a pair at a time, where before it got no solution.
- af9de95: `simplify` and `solveProblem` no longer add a "simplify multiplication" step that leaves the math written the same, such as `-3.5x -> -3.5x` for `(-3.5)(x)`. A product whose only negative factor is the first one is left as it is. `reduce-fraction` now handles negative factors, e.g. `\frac{(-a)(b)}{b} -> -a` rather than `--a`, and "subtracting a negative is adding" applies to `a - (-b)(c)` too.
- Updated dependencies
  - @math-blocks/semantic@0.4.1

## 0.3.0

### Minor Changes

- a52f62c: Collect like terms without rewriting subtraction as adding the inverse. A `CollectLikeTerms` step no longer has `SubtractionIsAddingInverse` or `AddingInverseIsSubtraction` substeps: `2x - x` goes `2x - 1x`, `(2 - 1)x`, `1x`, `x`. The new `WriteCoefficients` step kind writes the coefficients of like terms in front, e.g. `x -> 1x` and `x/3 -> 1/3 x`. Like terms that cancel go through `(1 - 1)x` and `0x` before the zero is dropped, instead of jumping straight to `0`.
- 05b9b94: The `Factor` problem type is renamed to `FactorPolynomial`, to leave room for factoring things other than polynomials. Pass `{ type: 'FactorPolynomial', expression }` to `solveProblem` instead of `{ type: 'Factor', expression }`.
- 133513d: Isolate a variable with a fractional coefficient by multiplying both sides by the coefficient's reciprocal in one step, instead of multiplying by the denominator and then dividing by the numerator. `7y/3 = -3` now goes `3/7 * 7y/3 = 3/7 * -3`, then `y = -9/7`. The reciprocal goes in front of each side, and a negative reciprocal flips an inequality. Integer coefficients still divide both sides, and a coefficient of `-1` still multiplies both sides by `-1`.
- 67c2b64: Group the steps of linear-relation solutions by strategy. The substeps of a `StepKind.SolveForVariable` step are now strategy steps, and their substeps are the concrete operations:

  - `StepKind.SimplifyBothSides`, `StepKind.SimplifyLeftHandSide` or `StepKind.SimplifyRightHandSide` to simplify the relation first.
  - `StepKind.MoveTermsToOneSide` to move terms by adding or subtracting them on both sides.
  - `StepKind.IsolateVariable` (new) to remove the variable's coefficient by multiplying or dividing both sides.

  For example, the first substep of the solution to `2x + 5 = 10` is now a `MoveTermsToOneSide` step whose first substep subtracts 5 from both sides. Previously it was the "subtract 5" step itself, so callers that read the `substeps` of a `SolveForVariable` step directly will see different steps.

- 7d5b0b3: `Step.section` now says what each part of a solution sets out to do, instead of being `true`. It's a `Section` with a `SectionKind` (`SolveFor`, `SubstituteBack`, `Factor` or `SplitIntoCases`) and, for `SolveFor` and `SubstituteBack`, the `variable`. It's set only on the step that starts a part, so a system's sections are solving the first equation for one variable, substituting into the second and solving it for the other, and substituting back. A quadratic's are factoring, splitting into cases, and solving each case. `Section` and `SectionKind` are exported.
- 5692fe9: `simplify` takes one step at a time: after each step it looks for the next one from the bottom of the expression again, and it writes repeated factors as powers (`xx` as `x^2`) only once nothing else applies anywhere. Some step orders change, such as `\frac{x}{2}-\frac{x}{3}` ending with `1x -> x` instead of reducing `\frac{1x}{6}`, and some results change. Powers of one (`3^1`) are now dropped before any other rule sees them. In a solve, a loop of rules now runs until the budget gives up instead of stopping silently after a fixed number of passes.
- defb1fc: Give each solve a budget of steps, expression size, nesting depth and time. `simplify`, `solveLinear`, `solveQuadratic` and `solveProblem` now return `{ kind: 'gave-up', reason }` when they run out, instead of megabytes of steps or a crash, so their return types include the new `GaveUp` type. Check for it with `isGaveUp`. Each of them takes an optional `{ limits }` argument to override `DEFAULT_SOLVE_LIMITS` (200 steps, 500 nodes, 100 levels of nesting, 1 second).
- a6a9b88: Add a `StepKind` enum and a `kind` field to every `Step`. `kind` is now the discriminant of `Step`, so callers can `switch (step.kind)` with exhaustive type checking instead of comparing against English strings. The enum's values are stable: new ones may be added, but existing ones won't be renamed or reused. `Step.message` still has the same text but is deprecated and will be removed in a future release. Also removes the `'test'` variant from `Step`. It was only meant for the solver's own tests, but removing it from an exported type is a breaking change, hence the minor bump.
- 5c2e932: Say which nodes each step changes. Every `Step` now has a required `links` field: a list of `NodeLink` pairs of node ids, `[before, after]` for a node that became another, `[undefined, after]` for a new node, and `[before, undefined]` for a removed one. A parent step's links are composed from its substeps', so they go straight from its `before` to its `after`. The new `groupLinks` function splits a step's links into groups of matching nodes, for example to give each group its own colour. The `NodeId`, `NodeLink` and `LinkGroup` types are exported too.

### Patch Changes

- 976d836: Keep both signs when writing a doubly negated term with a common denominator, so `1/3 - -2` shows `1/3 - -6/3` instead of `1/3 - 6/3`.
- cdf66e6: Nine of `simplify`'s rules are now declarative rules, written as a pattern, a condition and a replacement: dropping `+ 0`, dropping powers of one, multiplying by zero, writing `+ -b` as `- b`, dropping parentheses, dividing by a fraction, multiplying fractions, and multiplying and dividing powers. `simplify` takes the same steps as before.
- 1283dd2: `simplify`'s rules for evaluating sums, products and fractions of numbers are now declarative rules. `simplify` takes the same steps as before.
- 78876ab: `simplify` looks its rules up through a new index of rules by node type, the groundwork for declarative rules. It takes the same steps as before.
- 8c93bda: `simplify` is faster again: at each node it only tries the rules that can rewrite that type of node, instead of all 19. It takes the same steps as before.
- 0877b10: `simplify` is much faster on big expressions. Each step skips the parts of the expression where no rule applied in an earlier step, instead of searching the whole expression again. It takes the same steps as before: simplifying `(x+y)^2(x+y)^2(x+y)^2` with raised limits takes the same 287 steps in about 0.15 s instead of 2.5 s.
- 89a9399: `distribute` and `collect like terms` steps are now built from small rules, so their substeps come from the rewrite engine. Two fixes come with it: distributing no longer records a "negation is the same as multiplying by negative one" substep for a negation it leaves alone (such as `-x` in `-x + 2(y + 1)`), and the "multiply each term" substep starts from the product as it's written, so an explicit product stays explicit. `simplify multiplication` and `distribute division` are now declarative rules, with the same steps as before.
- 0550285: `solveLinear` now runs as a strategy on the rewrite engine: simplify both sides, move terms to one side and isolate the variable are phases built from rules. It takes the same steps as before.
- 9c36f8c: Show substeps when adding fractions. Adding numbers where one is a fraction, whether on their own (`EvaluateAddition`) or as the coefficients of like terms (`ComputeNewCoefficients`), now has substeps: the new `WriteWithCommonDenominator` step writes each term over the common denominator, the new `AddNumerators` step adds the numerators, and a `ReduceFraction` step follows if the sum isn't in lowest terms. For example, `1/3 + 2 -> 1/3 + 6/3 -> 7/3`.
- 4ae8215: Add `getApplicableProblems(node)`, which returns each `Problem` that `solveProblem` can solve for a node, with the variable filled in for linear and quadratic problems (one for each variable). It also says what kind of thing the node is, such as a linear equation or a system of linear equations, and lists its variables. A problem is only included when its answer differs from the node, so `x^2 + 5x + 6` can be factored but not simplified.
- 4dc1e24: When collecting like terms, add the numbers in their own `EvaluateAddition` step instead of grouping them with the variable terms. Collecting `2 - 2 + 7y/3` no longer has `FactorVariablePartOfLikeTerms` or `ComputeNewCoefficients` substeps, since there are no variable terms to factor.
- d6aaa07: Each substep of a system's solution says which equations it reads in a new `Step.inputs`: the given equations by index, and earlier steps' results by the index of the step. The first input is the equation the step starts from, and a 'substitute' step also lists the equation it takes its substitution from. For `3x − y = 6, x + 2y = −1`, substituting `x = 2 + y/3` into the second equation reads the second given equation and the result of the first step. `EquationRef` is exported.
- b6f3869: Fix the "evaluate addition" step on a sum that also has terms that aren't numbers, so `6 + 4 + x` becomes `x + 10` instead of `(x)(10)`.
- b6d7307: "Factor variable part of like terms" now links each term's coefficient to its own place in the sum of coefficients, and the terms' variable parts to the one variable part they're factored into, instead of linking each whole term to the new term. For example, `3x − 1y + 1y → 3x + (−1 + 1)y` now has three groups: `1 → −1`, `1 → 1` and `y, y → y`. "Collect like terms" still links whole terms, e.g. `3x, x → 4x`.
- 04f7a6e: When a step does the same operation to both sides, its `value` is now a fresh copy, and only the terms added to each side are linked to it. The term already in the equation, such as the `y` in `3x − y = 6` before adding `y` to both sides, is no longer part of that group.
- 6b27737: Fix `simplify` throwing "Maximum call stack size exceeded" on expressions that take more than about 1,300 steps, such as `(x+y)^2` multiplied by itself five times. The call stack no longer grows with the number of steps.
- e0d5c4d: `simplify` now picks which rule to apply by phases and guards instead of the order of its rule list. Its steps are unchanged.
- 3fd4855: `simplify` now runs on the rewrite engine's strategy combinators instead of its own loop. Its steps are unchanged.
- 05b9b94: `solveProblem` returns `undefined` instead of an answer that isn't one. That covers solving something that isn't a relation (or a system of equations) as a linear or quadratic relation, solving for a variable that isn't in the relation, and a result that doesn't end up solved for the variable. A relation between numbers, such as `1 = 2`, is still its own answer.

  `solveLinear` no longer treats a relation such as `y = 3` as already solved for `x`.

  A `Solution` for a linear relation or a system of equations now has `numberOfSolutions`, which says whether there's one solution, none, or infinitely many. `NumberOfSolutions` and the `Solution` type are exported.

- 7433a1e: Link the steps of factoring a quadratic, splitting a factored equation and substituting into a system's equations. Factoring gives each appearance of the variable its own ids, and reuses the terms it doesn't change from one step to the next, so they keep their ids. Splitting `(x + 2)(x + 3) = 0` links each factor to its own equation and gives each equation its own zero. A substitution links each appearance of the variable to the expression that replaces it.
- 7099e88: Give more steps their own links, and stop steps from putting the same node in more than one place. Distributing (`2(x + y)`, `(6 + y)/3`) and doing the same operation to both sides now give each copy of the factor, denominator or value its own ids, linked to the node it copies. "Collect like terms" links each group of like terms to the term it becomes, so `3x + 2y + x + y` gives two groups. "Compute new coefficients" leaves a coefficient that's already a number as it is, and is left out when there's nothing to compute, so a solution no longer has a step that goes from `3x + 0` to `3x + 0`.
- 378b5ae: `solveProblem` lists a system's answer in the sorted order of its variables, e.g. `x = 11/7, y = -9/7` for `3x - y = 6, x + 2y = -1`. It used to list `y` first. A system with no solution or infinitely many still lists the relation between numbers first, e.g. `0 = -6`.
- 9d61d0b: `simplify` builds its tidy phases from per-rule tidy timings (attached, immediate or deferred). The default timings keep its steps unchanged. Adds two `StepKind` values, `WriteAsOneFraction` and `MultiplyByReciprocal`. They're for the rewrite inside a 'multiply fractions' or 'dividing by a fraction' step that has tidy steps attached, and the default timings don't produce them yet.
- Updated dependencies
  - @math-blocks/semantic@0.4.0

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
