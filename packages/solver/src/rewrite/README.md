# Rewrite engine core

This directory holds the new rewriting core for `@math-blocks/solver`
([#629](https://github.com/math-blocks/math-blocks/issues/629)). See the
[design report](https://claude.ai/artifact/3jC1PBvstDSKgvrokRy5jR) for the
overall plan.

- A **`Rule`** is a named local rewrite. Given a node, it yields zero or more
  `Step`s. Yielding nothing means it fails. Each rule has a `purpose`:
  `'simplify'` rules never make an expression bigger by `weight` (see
  `weight.ts`, checked by `simplify/__tests__/shrink.test.ts`), `'expand'`
  rules such as `distribute` do so on purpose, and `'transform'` rules do
  neither.
- A **`Strategy`** decides where and when rules are applied. Given a node, it
  returns a `Trace`.
- A **`Trace`** lists the strategy's alternatives at one point, most preferred
  first. Each alternative is either `done` (here is the final result) or a
  `step` (here is the step taken, the result after it, and a `next()` function
  that returns the trace from there).

A strategy only sees the node it's applied to, so its results are that node
rewritten, not the top-level expression. When a traversal combinator applies a
strategy at a subterm, it rebuilds the enclosing expression around the result.

Rules produce `DraftStep` values (see `../types.ts`), so each step's `kind`
and fields are type-checked against the `Step` union. A draft step can
leave out `links`; `finishStep` fills them in later.

## Enumeration vs. single-step execution

The obvious design is for a strategy to return one result, `Step | undefined`,
the way transforms do today. That can only answer "what does the solver do
next?" Several planned features need every alternative, not only the one the
solver picks:

- **Classifying a student's step**
  ([#660](https://github.com/math-blocks/math-blocks/issues/660)). A strategy
  often allows several equally good steps. In `2x + 3y + 4x + 5y` it could
  combine the `x` terms or the `y` terms first. A student who does either has
  taken an expected step, not a detour, and telling those apart needs the
  whole set. Recognizing a micro-step (one substep of a step) also starts from
  the candidate steps.
- **Choosing the preferred step**
  ([#657](https://github.com/math-blocks/math-blocks/issues/657)). A hint only
  shows one step, but picking it means comparing the candidates with a
  tie-break (avoid fractions, keep coefficients positive, prefer the leftmost
  position).
- **Explaining combined steps**
  ([#661](https://github.com/math-blocks/math-blocks/issues/661)). When a
  student combines several steps into one, the tutor searches short sequences
  of rule applications for ones that reach the student's expression. The
  search has to try every way each rule can apply.
- **Backtracking.** If the preferred step leads to a dead end (see below),
  `run` falls back to the next alternative.

This is also why a single rule can yield more than one step. A pattern can
match the same node in more than one way, such as the `x` terms or the `y`
terms in the sum above. And some nodes can be rewritten correctly in more than
one way: `12/18` can be reduced to `2/3` in one step or to `6/9` first, and a
student who writes `6/9` has taken a valid step.

Retrofitting alternatives onto single-result combinators would mean rewriting
them, so the result type supports both from the start.

Strategies don't decide whether a student's step is valid. A student may take
any valid step, including ones no strategy would suggest, such as adding the
same arbitrary expression to both sides of an equation. The tutor checks a
step by comparing the problem before and after it: an equation step is valid
if the new equation has the same solutions as the previous one. Matching the
step against a strategy's alternatives only adds detail, such as which rule
the student used or whether the step moved toward a solution.

A `Trace` is a lazy tree of every derivation the strategy allows:

```
trace
├─ step A  (preferred) ── next() ─┬─ step C ── next() ── done
│                                 └─ done
└─ step B ── next() ── done
```

- **Single-step execution:** `run(strategy, node)` follows the first
  alternative at each point and returns the steps taken and the final
  expression. This is what `simplify()` uses.
- **Enumeration:** the `step` branches at the top of `strategy(node, context)`
  are all the candidate next steps, in preference order.

Both are lazy. A trace is an `Iterable` (usually a generator), and the rest of
a derivation is only computed when `next()` is called. `run` computes only the
preferred path, and listing the next steps computes nothing past them.

### Dead ends

A combinator such as `seq(a, b)` has to report `a`'s step before it knows
whether `b` will succeed afterwards. Otherwise it would have to run ahead,
which would defeat the laziness. So the trace returned by `next()` may be
empty. That means the step was allowed, but the strategy can't finish after
it. `run` backtracks past dead ends to the next alternative. An enumeration
service that must only offer steps that lead somewhere can check a
candidate's continuation with `firstDerivationOf(branch.next())`.

### Traces are single-use

Generators can only be iterated once. Code that needs to look at a trace's
alternatives more than once must buffer what it reads. The combinators avoid
this by passing each branch on as they read it: for example, `choice` yields
its first strategy's branches as it reads them, and only moves on to the next
strategy if there were none.

### Call stack

Following a derivation must not use more of the call stack for each step it
takes, or a long derivation overflows it. The engines we measured fit 12,000
to 53,000 calls of a small function on the stack, but the solver's calls are
much bigger: before this was fixed, `repeat` overflowed after about 2,350 steps in Chrome and Node, and
after about 550 in SpiderMonkey, Firefox's engine. Two things keep the depth
fixed:

- `run`, `firstDerivationOf` and `derivationsOf` walk the tree of traces with
  their own stack of open traces instead of recursing.
- Each combinator adds a fixed number of wrappers around a branch's `next`,
  however many steps came before it. `seq` passes its last strategy's trace
  through unwrapped, so that right-recursive strategies such as `repeat`
  don't pile up one wrapper per step.

The depth still grows with how deeply strategies and traversals nest, which
is bounded by the strategy and the expression, not by the derivation's
length. The tests take 10,000-step derivations to check this. Traversals
recurse once per level of the expression, so a deeply nested expression can
still overflow: `simplify` handles `2(2(…(x + 1)))` about 1,000 levels deep
in Chrome and Node, but only about 150 in SpiderMonkey, whose generators use
much more stack. The budget's depth limit (100 levels by default) keeps
public solves inside that. A test checks that the internal `simplify`
manages 500 levels in Node.

### Budget

`budget.ts` bounds how much work one solve can do. Each public solve
(`simplify`, `solveLinear`, `solveQuadratic` and `solveProblem`) runs inside
`withBudget`, which sets up one budget for everything the solve runs,
including the nested `simplify` calls that transforms make for their
substeps:

- **steps:** `fromRule` charges one step for each step a rule yields.
- **size** and **depth:** `run` checks the node it starts from, and `run`
  and `derivationsOf` check the node after each step they follow, against the
  size and depth limits. The depth limit keeps traversals from overflowing
  the call stack (see "Call stack" above).
- **time:** both checks also compare `performance.now()` with the deadline.

When a limit runs out, the check throws `OutOfBudgetError`, which unwinds the
whole solve, and `withBudget` turns it into `{ kind: 'gave-up', reason }`.
Throwing means the older solvers that aren't built from strategies yet, such
as `solveLinear`, stop too, without each of them checking. Code that runs
outside `withBudget`, such as tests that call the internal `simplify`
directly, has no limits.

The defaults (`DEFAULT_SOLVE_LIMITS`) are several times what any test input
needs, and callers can override them with `{ limits }`.

### Paths

`Context.path` holds the ancestors of the node being rewritten, root first,
not including the node. This is the same `path` that `simplify()` passes to
transforms today. Each `step` branch records the full path to the rewritten
subterm, which later services can use to point at the part of the expression
a step applies to.

## Combinators

`combinators.ts` builds strategies from other strategies, using Stratego's
names where possible:

- `identity`: finishes unchanged without a step.
- `seq(a, b, ...)`: applies each strategy to the result of the one before.
- `choice(a, b, ...)`: uses the first strategy that applies.
- `tryS(s)`: `s` if it applies, otherwise `identity`.
- `repeat(s, { max })`: applies `s` until it no longer applies, at most `max`
  times.
- `named(kind, s)`: groups the steps of each derivation of `s` into
  one step of `kind`, with those steps as its `substeps`. The step leaves out
  `links`, so `finishStep` composes them from the substeps' links.
- `guard(predicate, s)`: `s` if `predicate` holds for the node, otherwise
  fails.
- `unordered(a, b, ...)`: every alternative of every strategy, with their
  steps ranked equally (see "Tutoring services" below).

`choice` is left-biased in the same way as the Ideas framework's: a strategy
applies if it can take a first step or finish without one. It doesn't look
further ahead, so `choice(seq(a, b), c)` commits to `seq(a, b)` once `a`
applies, even if `b` then fails. This differs from Stratego's `<+`, which
would fall back to `c`. Looking ahead would mean computing a derivation before
offering its first step, which would defeat the laziness.

## Traversals

`traversals.ts` applies a strategy at the subterms of a node and rebuilds the
expression around the results:

- `bottomup(s)`: applies `s` at every node, children first. Fails if `s` fails
  anywhere, so it's usually given `tryS(...)`.
- `oncebu(s)`: applies `s` once, at the first node where it applies, searching
  each node's children (left to right) before the node itself.
- `oncebuSkippingFailures(s, contextKey)`: `oncebu(s)`, but it remembers the
  subtrees where `s` applied nowhere and skips them next time. Repeated, each
  step only searches the nodes the last step rebuilt, the path from the root
  to the node it rewrote, instead of the whole expression. It's only the same
  as `oncebu(s)` when nodes aren't changed in place and `contextKey` captures
  everything `s` reads from `context.path`. `simplify()` uses it.
- `oncetd(s)`: the same as `oncebu`, but searching each node before its
  children.
- `innermost(s, { max })`: `repeat(oncebu(s), { max })`, so each step is at
  the leftmost-innermost node where `s` applies.
- `atArg(i, s)`: applies `s` to argument `i` of a node, such as one factor of
  a product.
- `atTerm(i, s)`: applies `s` to term `i` of a sum, or to the node itself if
  it isn't a sum. A sum that the term becomes is spliced into the sum, the
  way `applyStep` applies such a step, unless `{ splice: false }` is passed.

`toRule(id, purpose, s)` in `trace.ts` turns a strategy whose steps each
finish it, such as one from `named`, into a rule, so that a strategy built
from small rules can be used where `simplify` expects a rule. `distribute`
and `collect-like-terms` are built this way: each is `named(kind, seq(...))`
over small rules, so their substeps are the steps the engine takes rather
than steps pushed onto an array by hand.

Children are visited in property order, the same order as
`Semantic.util.traverse`. Every node is visited, including non-numeric nodes
such as equations. To apply a strategy only at numeric nodes, the way
`simplify()` does, wrap it in `guard(Semantic.util.isNumeric, s)`.

The `path` a traversal gives `s` holds the node's ancestors as they were when
the traversal reached them. In `bottomup`, a node's children are rewritten
before `s` runs at the node, but the node is still in its children's paths as
it was before. This matches the `path` that `simplify()` has always passed to
transforms. Each step branch's `path` leads from the root to the rewritten
subterm.

`derivationsOf(trace)` in `trace.ts` lazily lists every complete derivation of
a trace. `named` uses it to find the derivations it groups.

## Patterns

`pattern.ts` matches patterns against the semantic AST, so rules can say
what they rewrite declaratively instead of checking node types by hand:

- `bind('a')` matches any node and binds it to `a`. Using the same name twice
  makes the pattern non-linear: the second occurrence only matches a node
  equal to the first.
- `rest('terms')` matches any run of arguments, including none, in an n-ary
  node such as `Add` or `Mul`, and binds them as a list.
- `lit(node)` and `num('1')` match equal nodes (ids and locations are
  ignored).
- `add`, `mul`, `div`, `pow`, `neg` and `eq` match nodes of those types, and
  `node(type, fields, args)` matches any other type.

`match(pattern, node)` gives the bindings of every match, so a rule can offer
one step per match. A pattern with a `rest` or commutative args finds them
lazily; any other pattern matches in at most one way, which is found without
a generator. Arguments match in the order they appear, so steps keep the student's order of terms.
`commutative(pattern)` lets a pattern match its arguments in any order. That
can take a long time (matching modulo associativity and commutativity is
NP-complete in general, and so is matching non-linear patterns), so it makes
at most `maxAttempts` attempts. An attempt is one argument pattern tried at
one argument, and attempts in assignments that fail partway count too.

The bindings are typed: `match(mul(rest('before'), bind('z')), node)` yields
`{ before: readonly Node[]; z: Node }`. A pattern built from the helpers can
also be used as a template: `instantiate(template, bindings)` builds the node
it describes, splicing in each `rest`'s nodes.

`rootTypes(pattern)` gives the node types a pattern can match, and
`indexByNodeType` in `rule-index.ts` groups rules by those types, so that
`simplify` only tries the rules that can match a node's type at that node.

## Declarative rules

`rule()` in `rule.ts` makes a `Rule` from a pattern, a condition and a
replacement:

```ts
const mulByZeroIsZero = rule({
  id: 'mul-by-zero-is-zero',
  purpose: 'simplify',
  kind: StepKind.MultiplyingByZeroIsZero,
  match: mul(rest('before'), bind('z'), rest('after')),
  condition: ({ z }) => isZero(z),
  replace: num('0'),
});
```

- The fields are `match`, `condition` and `replace`, not `lhs` and `rhs`,
  which would clash with the sides of an equation (`left` and `right`, as in
  the `Side` type).
- `condition` and `replace` are type-checked against the bindings of
  `match`.
- Conditions fail closed: a condition returns `true` only when it knows the
  condition holds. If it can't show it, such as `x ≠ 0` for an `x` nothing
  is known about, it returns `false`, and the rule doesn't fire.
- `replace` is either a template (see "Patterns") or a function, so that
  algorithmic rules, such as reducing a fraction by its gcd, stay as code. A
  function can return `undefined` to skip the match, or
  `{ after, substeps }` to give the step substeps.

The rule yields one step per match that meets the condition, skipping a match
whose result equals an earlier one. Its `matches` field gives the node types
its pattern can match, for `indexByNodeType`.

## Equations

`solve-linear/solve-linear.ts` solves a linear relation with
`solveLinearStrategy(ident)`, a labelled sequence of phases, each of which
becomes a step with substeps: simplify both sides, move terms to one side,
and isolate the variable. Each move and each multiplication or division of
both sides is a rule, and `onBothSides` in
`solve-linear/transforms/simplify-both-sides.ts` applies a strategy to each
side of a relation (with `atArg`) and records what it did as one step.
Strategies built with `fromNode` decide their next step from the relation
the steps before them produced, such as which terms to move.

## Tutoring services

`../services` answers a tutor's questions from the same strategies the solver
runs, following the Ideas framework's services:

- `nextSteps(node, strategy)` lists every step the strategy allows from
  `node` (`allfirsts`), and `nextStep(node, strategy)` gives the preferred
  one (`onefirst`). Both leave out steps the strategy can't finish after
  (see "Dead ends"). Give them a strategy whose steps are the ones a student
  takes, such as `getSimplifyStepsStrategy()` rather than
  `getSimplifyStrategy()`, which groups everything into one step.
- `workedSolution(node, strategy)` takes the preferred step again and
  again, following the strategy from where each step leaves it, from any
  expression the student has reached.
- `hintLadder(node, strategy)` gives three hints for the preferred step,
  each with more detail: its kind (the strategy's label, such as
  `MoveTermsToOneSide`), then the first operation in it and the part of the
  expression it applies to, then the expression after the step. They're
  kinds and nodes: the caller words them for its students.
- `similar(a, b)` says whether two expressions or relations are the same
  apart from the order of terms and factors, grouping, parentheses and
  which side of a relation is which. `ready(node)` says whether a student
  has finished: a polynomial written as its canonical form would be, or a
  relation with the variable alone on one side.
- `mistakeRules` in `mistakes.ts` model common algebra mistakes, such as
  `(a + b)^2 -> a^2 + b^2`, for explaining a student's wrong step. A
  `MistakeRule` isn't a `Rule`, and its steps aren't `DraftStep`s, so no
  strategy can use one.
- `diagnose(before, after, strategy)` describes a student's step. Whether
  it's accepted depends only on `checkValidity` (`areEquivalent` or
  `haveSameSolutions`). A valid step is 'expected' if it matches a step from
  `nextSteps`, or the whole expression after one of that step's substeps
  (a micro-step); a 'detour' if a simplify rule anywhere, or the same
  operation on both sides, explains it; and 'unrecognized' otherwise. A
  wrong step is a 'mistake' if a mistake rule anywhere explains it, and
  'invalid' otherwise.
- `explainStep(before, after)` searches short sequences of rules (3 by
  default), breadth first, for every one that reaches a student's step
  that combines several. `diagnose` uses it for a valid step no single rule
  explains ('combined'), and, with mistake rules too, for a wrong one. `diagnoseSteps` follows the strategy across a
  student's steps, and starts it again from the student's expression after
  any step that isn't one of the strategy's own.

The preferred step is chosen by strategy order first: a step offered earlier
wins. Steps the strategy ranks equally share a `tieGroup` on their branch.
`fromRule` gives one to the steps of each rule application, and `unordered`
gives one to all its steps. Among those, `compareTied` prefers the step with
fewer fractions after it, then the one with fewer variable terms with a
negative coefficient, then the leftmost one.

`simplify`'s strategy offers one step at a time: it takes the first node,
bottom-up, where a rule applies, and phase guards leave one rule that
applies there. So the tie-break only decides between steps of strategies
that offer several, such as ones built with `unordered`.
