# @math-blocks/solver

Is able to solve basic equations and simplify basic expressions using steps that
are similar to what a human would do.  This can then be used by intelligent tutors
to provide suggestions to users when they don't know what step to take next or
provide a complete worked solution.

## API
```typescript
const solve = (node: types.Eq, ident: types.Ident) => Step | undefined;
```

Solves an equation for the given identifier.  If the identifier doesn't exist
in `node` or if `solve` doesn't know how to solve the given equation the function
will return `undefined`.

```typescript
const simplify = (node: types.Node) => Step | undefined;
```

Simplifies an expression.  It will return `undefined` if the expression is already
simplified.

```typescript
solveProblem({ type: 'ExpandExpression', expression });
```

Expands an expression, e.g. `(x + 2)(x + 3)` to `x^2 + 5x + 6`, by simplifying it.

```typescript
solveProblem({ type: 'EvaluateExpression', expression, values: { a, b } });
```

Evaluates an expression: a `'substitute-values'` step puts in the value of each
variable that has one, e.g. `8a - 1 + 0.5b` to `8(1/4) - 1 + 0.5(10)`, and a
`'simplify-expression'` step simplifies the result.  With more than one value,
the substitute step has a `'substitute'` substep for each variable, in the order
of `values`.  A variable with a subscript, such as `c_1`, doesn't get the value
of `c`.  An expression with all of its values in already, such as a
student's step part way through, is only simplified.

```typescript
type Step = {
    kind: StepKind;
    before: types.Node;
    after: types.Node;
    substeps: Step[];
    links: NodeLink[];
};
```

`Step` is a common type that's used throughout this package to communicate what
each step is doing.  `before` is the node that is being changed within a step and
may be a descendent of the `node` passed to `solve` or `simplify`.  `after` is 
the node that `before` has been replaced with.  Use `applyStep` to compute the
new node after applying the step to `node`.

`links` says which nodes the step changed, as pairs of node ids: `[before, after]`
for a node that became another, `[undefined, after]` for a new node, and
`[before, undefined]` for a removed one.  Nodes the step doesn't change keep their
ids and aren't listed.  Use `groupLinks` to split them into groups of matching
nodes, e.g. to give each group its own colour.

```typescript
const applyStep = (node: types.Node, step: Step): types.Node;
```

Applies a single step to a given node.  If step couldn't be applied, the original
`node` is returned.

## Notes

Each function that performs steps to simplify an expression or solve an equation
should have the following properties:
- applying all substeps to the `before` should result in a node that is the same
  as `after`
- applying each substep to an expression or equation should result in an equivalent
  expression or equation
  - equivalent expressions have the same value no matter the value of the variables
  - equivalent equations should have all of the same solutions

## TODO
- create a helper to check that two expressions are equivalent
- create a helper to check that two equations are equivalent
- update `solve` to handle linear inequalities
- add tests to check that the general equation of a line can be rewritten in
  standard for by solving for `y`
