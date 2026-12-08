# @math-blocks/grader

Checks whether a step a student writes is valid.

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

### Expression problems

```typescript
checkExpressionStep(
  problem: ExpressionProblem,
  prev: Semantic.types.Node,
  next: Semantic.types.Node,
  options?: { answerForms?: readonly AnswerForm[] },
): CheckExpressionStepResult
```

Checks a step of a problem that asks for an expression to be rewritten. The
problem is the solver's own `Problem`, so the same object gives the solver's
solution for hints. `problem.type` is one of:

- `'EvaluateExpression'`, with the variables' `values`, such as `8a - 1 + 0.5b` when
  `a = 1/4` and `b = 10`. A step is correct when it equals `prev` once
  `prev` has the values that `next` put in. A variable counts as put in
  once it no longer appears in `next`, so substituting some or all of the
  values is correct, but replacing a variable in only some of the places it
  appears isn't.
- `'ExpandExpression'`, such as `(x + 2)(x + 3)`, and `'FactorPolynomial'`,
  such as `x^2 - 3x - 10`. A step is correct when it's equivalent to `prev`.

Expressions are compared by their exact values at several random rational
points, so term and factor order don't matter. Expressions with anything
other than the four operations and whole-number powers, such as roots, are
compared with the solver instead, as in `checkStep`.

The result's `status` is `'correct'`, `'incorrect'` or `'unknown'` (with a
`reason`, as for `checkStep`). A correct step also has an `answer`:

- `'final'`: the step is in one of the answer forms and fully simplified.
- `'needs-simplifying'`: it's in an answer form but not simplified, such as
  `\frac{10}{4}` or `x^2 + 3x + 2x + 6`.
- `'none'`: it isn't in any answer form yet.

For an evaluate problem, a correct step also lists the variables it still
hasn't substituted, in alphabetical order, as `unsubstituted`. For
`5c + cd` when `c = 1/5` and `d = 15`, the step `5(1/5) + (1/5)d` is
correct with `unsubstituted: ['d']`, and the next step,
`5(1/5) + (1/5)(15)`, has `unsubstituted: []`. A variable with a subscript,
such as `c_1`, is a different variable from `c`.

`options.answerForms` lists the forms that count as the answer:

| Form                         | The answer               | Needs simplifying       | Not the answer       |
| ---------------------------- | ------------------------ | ----------------------- | -------------------- |
| `'simplified-number'`        | `5/2`, `2.5`             | `10/4`, `5 \cdot 1/2`   | `x`                  |
| `'standard-form-polynomial'` | `x^2 + 5x + 6`           | `x^2 + 3x + 2x + 6`     | `6 + 5x + x^2`       |
| `'product-of-binomials'`     | `(x + 2)(x - 5)`, either order, `2(x + 2)(x - 5)` | `(x + 4/2)(x - 5)` | `(x - 4)^2`, `x(x - 5)` |
| `'power-of-binomial'`        | `(x - 4)^2`              | `(x - 4/1)^2`           | `(x - 4)(x - 4)`     |

The defaults are `'simplified-number'` for evaluate,
`'standard-form-polynomial'` for expand, and both binomial forms for factor.
`getAnswerStatus(node, answerForms)` checks a node against the forms on its
own, without checking its value.
