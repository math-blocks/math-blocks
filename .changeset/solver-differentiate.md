---
'@math-blocks/solver': minor
---

`solveProblem` can differentiate the equation of a function or a graph with the new `Differentiate` problem, e.g. `f(x) = x^3 - 4x^2 + 5` gives `f′(x) = 3x^2 - 8x` and `y = x^2 - 6x + 1` gives `dy/dx = 2x - 6`. The steps differentiate both sides, split a sum into one derivative per term (the new `StepKind.SumRule`), apply a rule to each term, and simplify.

`getApplicableProblems` offers it for `f(x) = …` and `y = …`. Since the editor parses `f(x)` as `f` times `x`, an equation shaped like a function definition (a single letter before a single-letter variable in parentheses, with no `f` on the right side) is read as one: its kind is the new `NodeKind` `'function'`, and its problem's `relation` has a `Function` node on the left. It's no longer offered to be solved for `f` or `x`.

`Problem` and `NodeKind` have new members, so a `switch` over them that checks it's exhaustive needs a case for each.
