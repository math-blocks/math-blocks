---
'@math-blocks/solver': patch
---

When `solveProblem` differentiates an equation, a term that it differentiates with the product or quotient rule now has substeps:

1. Recall the rule, with the new `StepKind.RecallFact`. The step doesn't change the line: its `before` and `after` are the same node, and its new `fact` field holds the rule as an equation, e.g. `d/dx(f(x)g(x)) = f′(x)g(x) + f(x)g′(x)`, and which rule it is, as a new `FactKind`.
2. Identify what the rule's functions stand for, with the new `StepKind.IdentifyFunctions`, e.g. `f(x) = x` and `g(x) = e^x`. Like 'recall fact', it doesn't change the line. Its `values` field holds the parts by function name, and its `definitions` field holds them as a `Sequence` of equations to show.
3. Substitute the term's parts into the rule, with the new `StepKind.SubstituteIntoFact`, e.g. `d/dx(xe^x)` → `d/dx(x)·e^x + x d/dx(e^x)`. Its `values` field says what it put in for each of the rule's functions, e.g. `{ f: x, g: e^x }`.
4. Differentiate each part, with a step each.
5. Simplify the result.

The rule is stated with functions the problem doesn't use, e.g. `u` and `v` for `f(x) = xe^x`. In a sum, a product's substituted sum goes in parentheses so that it stays one term, and a 'drop parentheses' step takes them away at the end. The new `Fact` type and `FactKind` enum are exported.

`StepKind` has new members, so a `switch` over it that checks it's exhaustive needs a case for each.
