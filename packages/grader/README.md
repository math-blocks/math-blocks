# @math-blocks/grader

Checks whether a step a student writes is valid, and generates worked
solutions for expression problems.

It depends on `@math-blocks/semantic` and `@math-blocks/solver`.

## API

```typescript
checkStep(prev: Semantic.types.Node, next: Semantic.types.Node): CheckStepResult
```

Checks whether `next` is a valid step from `prev` by running the solver on
both and comparing their solutions:

- Expressions are simplified.
- Equations and inequalities are solved for their variable. Both steps must
  use the same single variable.

The result's `status` is one of:

- `'equivalent'`: both steps have the same solution, returned as `answer`.
- `'not-equivalent'`: the solutions differ. Both are returned, as
  `prevAnswer` and `nextAnswer`.
- `'unknown'`: the solver couldn't solve one of the steps, so `checkStep`
  can't tell. `reason` is a code that says why, for the app to word itself:
  - `'gave-up'`: the solver ran out of its budget. `limit` says which one
    (`'steps'`, `'size'`, `'depth'` or `'time'`).
  - `'not-one-variable'`: the steps are equations or inequalities that don't
    share exactly one variable.
  - `'unsolved-relation'`: the solver can't solve the equation or inequality,
    such as a cubic.

The comparison ignores differences that don't change the meaning:

- the order of terms and factors
- which side of an equation is which, and flipped inequalities such as
  `x < 3` and `3 > x`
- implicit versus explicit multiplication
- the order of a quadratic's solutions

Two identities, such as `0 = 0` and `1 = 1`, count as equivalent. So do two
contradictions.

`checkStep` only says whether a step is valid. It doesn't say which rule the
student applied, or what mistake they made.

```typescript
generateSolution(problem: ExpressionProblem, options?: GenerateSolutionOptions): GenerateSolutionResult
```

Generates a worked solution for an action on an expression, for hints and
"Show me how". `problem.action` is one of `'evaluate'` (with `values` to put
in for the variables), `'expand'`, `'factor'` or `'simplify'`.

Each step is one line a student could write. It has the whole expression
`before` and `after` it, a `kind` (a solver `StepKind`, for the app to word as
a hint), and the solver's own `step`, whose `before` and `after` are just the
part that changes.

- An evaluate problem's first step, `StepKind.Substitute`, puts in all the
  values, e.g. `8a - 1 + 0.5b` to `8(1/4) - 1 + 0.5(10)`. With more than one
  value, its `substeps` put them in one variable at a time.
- A solver step that only groups others is replaced by its substeps.
- A step whose `after` prints the same as its `before` is left out. Pass
  `options.print` to use the app's own printer; the default ignores ids and
  treats `Mul[Neg[3.5], x]` and `Neg[Mul[3.5, x]]` as the same `-3.5x`.
- Pass the student's latest correct step as `options.from` to get the rest of
  the solution from there. If it's a line of the solution, the solution
  continues along it; otherwise it's worked out again from the student's
  step.

The result's `status` is `'solved'` (with `steps` and `answer`),
`'not-equivalent'` (`from` isn't equivalent to the problem's expression),
`'gave-up'` (with `limit`) or `'unsupported'` (the solver can't do the action
on that expression).
