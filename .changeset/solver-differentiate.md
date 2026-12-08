---
'@math-blocks/solver': minor
---

`solveProblem` can differentiate an equation with the new `Differentiate` problem, which names the variable to differentiate with respect to:

- A function definition, `f(x) = x^3 - 4x^2 + 5`, gives `f′(x) = 3x^2 - 8x`. `f(x)` has to be a `Function` node, which `Editor.parse` makes when its `functions` option lists `f`. With more than one argument, as in `f(x, y) = x^2 y`, the derivatives are partial: `∂f/∂y = x^2`.
- An equation in two variables with one of them alone on a side, such as `y = x^2 - 6x + 1`, gives `dy/dx = 2x - 6`. Differentiating `x = 2y + 3` with respect to `x` first solves it for `y`, then gives `dy/dx = 1/2`.
- An equation in three or more variables solved for one of them, such as `z = x^2 y + 3y`, gives a partial derivative: `∂z/∂x = 2xy`.

`e` is Euler's number only when it's an `E` node (`Editor.parse`'s `constants` option); a variable named `e` is like any other variable. The steps differentiate both sides, split a sum into one derivative per term (the new `StepKind.SumRule`), apply a rule to each term, and simplify.

`getApplicableProblems` offers it for each variable where it works. A function definition's kind is the new `NodeKind` `'function'`, its variables leave out the function's name, and it isn't offered to be solved.

`Problem` and `NodeKind` have new members, so a `switch` over them that checks it's exhaustive needs a case for each.
