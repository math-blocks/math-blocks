# 06 Infinite Practice

Status: proposal, for review. Nothing here is implemented yet.

## Summary

Infinite practice takes an existing problem set, such as "multiply these
binomials", "solve these linear equations" or "solve these systems", and
generates as many new problems like it as a student wants. A new package,
`@math-blocks/generator`, holds the generators. The generated problems
aren't only for practice: the same generators can produce quizzes, tests and
other kinds of assessment.

Each kind of problem has a **generator**: a declarative spec that describes the
parameters of a problem, the ranges they come from, the variants that a set
mixes together, and the properties every generated problem must have. A
generator is judged by one test: it must be able to reproduce every problem in
the original set, as well as produce new problems with the same properties.

Every generated problem has an **identifier** that recreates it exactly, so a
problem can be shared, saved, or reported as a bug. Identifiers recreate the
answer too, so in assessments students see an encrypted reference instead (see
"Who sees what").

Grading runs on the student's device, so math-blocks keeps working offline. It
checks answers against the problem instead of storing them, which leaves
nothing for a shared cheating script to read.

## Goals

- Describe the constraints of a problem set precisely:
  - number domains for coefficients and answers (integers in a range, nonzero,
    rationals with small denominators, distinct values)
  - the mix of solution types in a set (for example, some polynomials with
    repeated zeros and some without), with weights
  - properties of the solution path (for example, "distributes a negative")
  - how problems are written (which side the variable is on, term order)
- Check that a generator reproduces the original set: every original problem is
  something the generator could have produced.
- Generate problems deterministically from a seed, and recreate any single
  problem from its identifier.
- Grade on the device, offline, without storing answers, and leave nothing a
  shared script can use to read or fill in answers.
- Reuse what already exists: `@math-blocks/semantic` for the AST and
  `@math-blocks/solver` for solving and step traces.

## Non-goals (for now)

- Grading steps. `@math-blocks/grader` already does that; this design only
  adds answer checks to it (`verify`).
- Stopping students from using other tools, such as Photomath or Wolfram
  Alpha.
- Adaptive difficulty and spaced repetition. Variants make room for these
  later, but they are not part of this design.
- Inferring a finished generator with no person involved. The inference tool
  described below drafts a spec; a person reviews it before it ships.
- Word problems.

## Terms

| Term           | Meaning                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------ |
| Problem set    | The original problems for one exercise, as authored by a person.                                 |
| Generator      | A spec for one kind of problem: params, variants, build, match and predicates.                   |
| Param          | A named value a generator chooses, such as a coefficient, a root, or which side a term goes on.  |
| Domain         | The set of values a param can take, such as `int(-10, 10, { exclude: [0] })`.                    |
| Variant        | One kind of problem within a generator, with a weight, such as "repeated root".                  |
| Features       | Properties read from a problem and its solution, such as the answer's kind or the steps it uses. |
| Predicate      | A test on params or features that every generated problem must pass.                             |
| Seed ID        | A short identifier that recreates a problem from a seed: `linear/distribute@1:neg#k3f9c2`.       |
| Params ID      | An identifier that lists the params themselves: `linear/distribute@1:neg?x=6&a=-3&b=2`.          |
| Reference      | A params ID encrypted with a teacher's or server's public key; what students see in assessments. |
| Check          | `verify(problem, answer)`: grades an answer against the problem, with no stored answer.          |
| Attempt log    | The record of an attempt: problems, entries, timestamps and input sources. Scores come from it.  |

## What exists today

- `@math-blocks/semantic` defines the AST and its builders (`builders.add`,
  `builders.mul`, `builders.pow`, …). Every node gets an `id` from `getId()`,
  a global counter, so the same problem built twice has different ids.
- `@math-blocks/solver` exports `solveProblem(problem)`, which takes one of the
  `Problem` types:
  - `Factor`
  - `SimplifyExpression`
  - `SolveLinearRelation`
  - `SolveQuadraticEquation`
  - `SolveSystemOfEquations`

  It returns a `Solution`: an `answer` and a tree of `Step`s, each with a
  `message` such as `'distribute'`, `'reduce fraction'` or
  `'do the same operation to both sides'`, and some with extra data such as
  `numberOfSolutions` or the `operation` and `value` applied to both sides.
- Nothing in the repo uses a seeded random number generator.

The step trace is the most useful part. It lets a generator check properties of
the solution path ("this problem needs a negative distributed") from what the
solver actually did, instead of guessing from how the problem looks.

## Package

The package is `@math-blocks/generator`. It is named for what it does, not for
one use of its output: generated problems can be used for practice or for
assessment of various kinds. The name could be confused with JavaScript
generator functions, but in this repo the context makes the meaning clear, and
the proposed API has no generator functions in it.

Other names considered:

- `@math-blocks/practice`: matches the feature's name, but ties the package to
  one use of the problems it generates.
- `@math-blocks/problems` or `@math-blocks/problem-gen`: accurate, but clunky.
- `@math-blocks/drill`: short, but old-fashioned.

It depends on `@math-blocks/semantic`, `@math-blocks/solver` and
`@math-blocks/core`. Adding it means adding a row to the package tables in
`README.md` (`pnpm check-readme` fails otherwise).

## How a problem is made

```
seed ──► PRNG ──► sample params ──► build ──► Semantic node ──► solveProblem
                    │  (domains,                                   │
                    │   variant)                                   ▼
                    │                                       extract features
                    │                                              │
                    └──────────── retry ◄── reject ◄── predicates ─┘
                                                          │ accept
                                                          ▼
                                            Problem + ID + params
```

### Three strategies

**A. Answer-first (backward construction).** Choose the answer, then build a
problem around it.

- Linear equation: choose `x = 6`, choose `a` and `b`, compute `c = a(x + b)`.
- Zeros of a polynomial: choose the roots and their multiplicities, then
  expand `(x − r₁)^m₁ (x − r₂)^m₂ …`.
- System of two equations: choose `(x, y)`, choose a coefficient matrix with a
  nonzero determinant, then compute the right-hand sides.

This guarantees "nice" answers by construction and wastes no samples. Each kind
of problem needs its own builder.

**B. Forward template with rejection sampling.** Fill a template such as
`a(x + b) = c` with random numbers, solve it, and keep it only if it passes the
predicates. This is general, but tight constraints waste most samples (random
coefficients rarely give integer answers), and it relies on the solver handling
every problem.

**C. Hybrid (proposed).** Use answer-first construction for the shape of the
answer. Use the solver to verify the problem (it is solvable and its answer is
the one we built in) and to extract features. Use rejection sampling only for
the soft constraints that remain, such as "distributes a negative", "no `1x`
coefficients" or "the answer isn't also a coefficient". Most constraints are
about the answer, which construction handles. The rest are about the solution
path, which the step trace exposes.

## The generator spec

A generator has an id, a version, an ordered list of params, weighted variants,
a `build` function, an optional `match` function, and predicates. It can be
written in TypeScript, as below, or in a JSON data form that is safe to
evaluate (see "What this means for the spec format" under inference).

```ts
import { defineGenerator, int, oneOf } from '@math-blocks/generator';

export const linearDistribute = defineGenerator({
  id: 'linear/distribute',
  version: 1,

  // Sampled in this order. Changing the order changes every seed ID, so it
  // needs a version bump.
  params: {
    x: int(-10, 10), // the answer
    a: int(-6, 6, { exclude: [-1, 0, 1] }),
    b: int(-9, 9, { exclude: [0] }),
    side: oneOf(['left', 'right'] as const), // presentation is a param too
  },

  variants: {
    pos: { weight: 2, where: (p) => p.a > 0 },
    neg: { weight: 1, where: (p) => p.a < 0 },
  },

  // a(x + b) = c, with c derived from the answer.
  build: (p, b) => {
    const lhs = b.mul([b.num(p.a), b.add([b.id('x'), b.num(p.b)])]);
    const rhs = b.num(p.a * (p.x + p.b));
    return p.side === 'left' ? b.eq([lhs, rhs]) : b.eq([rhs, lhs]);
  },

  problem: (node) => ({
    type: 'SolveLinearRelation',
    relation: node,
    variable: 'x',
  }),

  // Every generated problem must pass.
  accept: (f) => f.answer.kind === 'integer' && f.answer.value !== 0,
});
```

### Domains

Domains are small objects that can sample a value from a PRNG, test whether a
value belongs to them, and print themselves for error messages.

| Domain                                         | Values                                                         |
| ---------------------------------------------- | -------------------------------------------------------------- |
| `int(min, max, { exclude })`                   | Integers in `[min, max]`, minus the excluded values.           |
| `nonzero(min, max)`                            | Shorthand for `int(min, max, { exclude: [0] })`.               |
| `rational({ num, den, reduced, properOnly })`  | Fractions `p/q` with `p` and `q` from ranges; can skip whole numbers. |
| `oneOf(values)`                                | One of a fixed list, such as `'left' \| 'right'` or variable names. |
| `distinct(domain, n)`                          | `n` different values from a domain, such as a polynomial's roots. |
| `multiset(domain, sizes)`                      | Values with multiplicities, such as roots `{2, 2, −3}`.        |

All arithmetic uses integers and exact rationals. Floating point would make
generation depend on rounding, which breaks determinism and makes answers
inexact.

### Derived params

Some values follow from the others, such as `c = a(x + b)`. They are computed
in `build`, not sampled, so they never fail a range check by accident. When a
derived value has its own limit (for example "keep `c` under 100"), that limit
is a predicate on params:

```ts
where: (p) => Math.abs(p.a * (p.x + p.b)) <= 100,
```

A variant can also tie some params to others with `derive`. A difference of
squares `(px + q)(rx + s)` needs `r = p` and `s = −q`; sampling `r` and `s`
and rejecting mismatches would throw away almost every sample, so the variant
computes them instead:

```ts
diffSquares: { params: { p: int(1, 4), q: int(1, 9) }, derive: (p) => ({ r: p.p, s: -p.q }) },
```

Derived params count as params: they appear in the params ID, and `match`
recovers them like any other.

### Variants

A variant is a weighted subset of the param space, defined by a predicate. A
problem set that mixes kinds of problems gets one variant per kind. A uniform
set has one variant.

Generating a variant samples params and retries until its `where` passes. When
a variant is narrow, it can give its own domains instead, so it doesn't reject
most samples:

```ts
variants: {
  simple:   { weight: 3, params: { roots: distinct(int(-6, 6), 3) } },
  repeated: { weight: 1, params: { roots: multiset(int(-6, 6), [2, 1]) } },
},
```

### Known answers

An answer-first generator already knows the answer, so the spec says what it is
with `answer: (params, builders) → node`. This gives two things:

- Tests and authoring tools have an answer even for problems the solver can't
  solve.
- `accept` can compare the solver's answer with the known one, which is how a
  generator notices when the solver is wrong (see the factoring example).

`answer` is optional. A generator built by forward sampling, with no answer
built in, relies on the solver alone. Students are graded with `verify`, not
with `answer`, and `answer` never reaches student-facing state (see "Who sees
what").

### Canonical params

Some problems can be built from more than one set of params. `(x + 2)(x + 3)`
and `(x + 3)(x + 2)` multiply out to the same trinomial, as do
`(−x − 2)(x + 3)` and `−(x + 2)(x + 3)`. Without a single choice of params,
the same problem gets two params IDs, and the duplicate check, which compares
problems, still catches it but wastes the sample.

`canonical: (params) → params` maps every set of params to one chosen
representative, such as factors in a fixed order with positive leading
coefficients. Generation applies it after sampling, so both orders stay
equally likely and no samples are rejected for being in the wrong order.
`match` returns canonical params, and the round-trip check compares params
after `canonical`.

### Features

`extractFeatures(problem, solution)` reads properties from a problem and its
solution. Predicates and the set-level checks use the same features.

| Feature                 | Read from                                                                   |
| ----------------------- | --------------------------------------------------------------------------- |
| `answer.kind`           | `integer`, `rational`, `irrational`, `none` or `infinite`, from the answer node and `numberOfSolutions`. |
| `answer.value(s)`       | The answer's values, for range checks.                                      |
| `multiplicities`        | For polynomial zeros: how often each root occurs.                           |
| `steps`                 | The set of step `message`s in the solution tree.                            |
| `distributesNegative`   | Whether a `'distribute'` step multiplies by a negative factor.              |
| `bothSidesOps`          | The `operation`s of `'do the same operation to both sides'` steps.          |
| `coefficients`          | The numbers that appear in the problem, for magnitude limits.               |
| `stepCount`             | The number of steps, as a rough measure of length.                          |

Features from the step trace depend on the solver. If the solver changes the
steps it takes, these features change too. The round-trip tests below catch
that.

### Degenerate cases

Every generator needs to rule out problems that look wrong or are trivial:

- coefficients of `0` or `±1` where they would be written as `0x` or `1x`
- `x + 0`, `x · 1`, or a term that cancels itself
- roots that coincide when the variant says they shouldn't
- the answer appearing as a coefficient (a student could guess it)
- the same problem twice in one set

These are predicates, not special cases inside `build`, so they show up in the
spec where a reviewer can see them. `@math-blocks/generator` ships common ones,
such as `noUnitCoefficients` and `answerNotInProblem`.

## Reproducing the original set

A generator is correct for a problem set when it can produce every problem in
the set, and the new problems it produces resemble the set. There are two
checks.

### Exact membership

Each generator can have an inverse, `match(node) → params | null`, that finds
the params that would build a given problem. An original problem passes when:

1. `match` finds params for it,
2. those params are in their domains,
3. they satisfy some variant's `where` and every predicate, and
4. `build(params)` is structurally equal to the original.

`match` has to recover sampled params from derived values. For `a(x + b) = c`
it reads `a`, `b` and `c`, then computes `x = c / a − b`, which must be an
integer in the domain of `x`.

Writing `build` and `match` separately for every generator would be tedious and
easy to get out of sync. The proposal is a small template language that gives
both directions from one definition:

```ts
template: tmpl`${'a'}(x + ${'b'}) = ${(p) => p.a * (p.x + p.b)}`,
solveFor: { x: (h) => h.c / h.a - h.b },
```

The template is parsed into a Semantic tree with holes. Building fills the
holes. Matching unifies the tree with a problem, binding each hole to a number,
then uses `solveFor` to recover the sampled params. Matching handles the
presentation params (side, term order) by trying each combination; there are
only a few.

Templates don't fit every generator. For a factoring problem, the template is
the factored form `k(px + q)(rx + s)`, but the problem is its expansion: the
holes aren't visible in the problem at all. Matching it means factoring the
problem. So a generator can give `match` as a plain function instead of a
template; for factoring, a small routine that factors integer quadratics (see
the factoring example).

Structural equality ignores node `id`s, since `getId()` gives different ids
each time, and compares numbers by value.

### Statistical similarity

Exact membership shows that the generator can produce the originals. It doesn't
show that its new problems look like them. For that, generate a large sample
(say 500 problems), extract features from both the sample and the originals,
and check that:

- every variant is matched by at least one original (no variant the author
  didn't ask for)
- every original falls in some variant (already implied by exact membership)
- the shares of each variant are close to the shares in the originals
- feature ranges agree: answers, coefficient sizes and step counts in the
  sample cover the originals' ranges and don't go far beyond them

Small sets don't pin down the weights. A problem set of eight problems where
two have repeated roots is consistent with many weights, so this check reports
differences instead of failing on them.

### As a test

Each real problem set becomes a fixture next to its generator:

```ts
// packages/generator/src/linear/__tests__/linear-distribute.test.ts
const originals = parseAll([
  '3(x + 2) = 15',
  '-4(x - 3) = 8',
  '24 = 6(x + 1)',
  // …
]);

test('reproduces the original set', () => {
  expect(roundTrip(linearDistribute, originals)).toEqual({
    unmatched: [],
    unusedVariants: [],
  });
});

test('generates problems like the originals', () => {
  const report = compare(linearDistribute, originals, { seed: 'test', count: 500 });
  expect(report.outOfRange).toEqual([]);
});
```

## Seeds and identifiers

### The random number generator

Nothing in the package calls `Math.random`. A small seeded PRNG (sfc32, seeded
through splitmix32) is passed explicitly to every domain. The package owns this
code rather than taking a dependency, because its exact output is part of the
ID format.

### Seeds for a set and for one problem

A set is generated from a set seed and a count. Each problem's seed is derived
from the set seed and its index, not drawn from a shared stream:

```
problemSeed(i) = hash(`${setSeed}:${generatorId}@${version}:${i}`)
```

Problem 7 is the same no matter how many samples problems 1 to 6 rejected, and
it can be regenerated on its own. Retries for one problem draw from that
problem's own stream, so they are deterministic too.

Variants are assigned to indices before sampling, so a set of 12 with weights
2:1 gets 8 and 4 rather than whatever chance gives. The allocation uses largest
remainders, then a shuffle seeded by the set seed. The variant is part of the
ID, so a problem doesn't depend on the rest of its set.

### Two kinds of ID

| ID        | Example                                       | Survives                                  | Breaks when                            |
| --------- | --------------------------------------------- | ----------------------------------------- | -------------------------------------- |
| Seed ID   | `linear/distribute@1:neg#k3f9c2`              | Changes to `build`'s presentation code.   | Domains, param order or sampling change. |
| Params ID | `linear/distribute@1:neg?x=6&a=-3&b=2&side=left` | Any change to sampling.                  | The params or `build` change meaning.  |

- Seed IDs are short, so they are what a person shares or types.
- Params IDs are what authoring tools and teachers save. They depend only on
  `build`, so they keep working after sampling changes. Rationals are written
  `x=3/4`; lists are written `roots=2,2,-3`.
- `version` is in both. Changing how a generator samples, or what its params
  mean, bumps the version. The package keeps old versions of a generator
  registered so old IDs keep working, or fails with a clear error when an old
  version is removed.

`fromId(id)` accepts either kind and returns the problem, its params and its
variant.

Both kinds recreate the answer with public code. Students see them in
practice, where sharing problems is useful, but not in assessments, where they
see an encrypted reference instead (see "Who sees what").

### Duplicates

Within a set, a candidate that is structurally equal to an earlier problem, or
to one of the originals, is rejected and its problem retries. This is
deterministic, because it only depends on earlier indices and the originals.

A retry for a duplicate draws a new seed, `hash(problemSeed, k)` for the `k`th
retry, and the seed ID records the seed that was used. The ID then recreates
the problem without needing the rest of its set. (Retries for predicates don't
need this: they happen inside one seed's stream, so the seed alone replays
them.)

### Things that would break determinism

- `Math.random`, `Date.now` or floating point anywhere in sampling
- iterating a `Set` or object whose insertion order depends on input
- depending on node `id`s
- a rejection loop with no limit: each problem has `maxAttempts` (say 1,000),
  and running out is an error that names the variant and the predicate that
  rejected most samples

## Who sees what

Students use math-blocks in the browser, often as a PWA that works offline.
Everything the browser has, the student has: the generator specs, the solver,
every value in memory, every byte in storage, and the source maps. This
section is about what that means for generated problems.

### What this guards against

- **In scope: attacks that can be written once as a script and shared**, such
  as a bookmarklet, userscript or browser extension that reads answers, fills
  them in, rerolls for easy problems, or edits scores. One script can affect
  every student who installs it, so these are worth designing against.
- **Out of scope: a student solving the problem with another tool**, such as
  Photomath or Wolfram Alpha. Nothing in the page can prevent that, so the
  design doesn't try.
- **Out of scope: a determined student with dev tools** stepping through the
  code by hand. The aim is that this takes effort and doesn't turn into a
  script that keeps working for everyone.

### Constraints

- **Grading runs on the device.** Requiring a server to score answers would
  break offline use, so the device must be able to grade every problem.
- **A server is optional.** When the device is online it can download
  assignments and sync attempts, and the design uses that when it's
  available, but nothing depends on it.

Because the device grades, it can't be kept from knowing how to grade. The
design instead makes sure the device never stores answers, and that a script
has no stable hooks to use.

### Check answers instead of storing them

Grading doesn't need the answer if it checks the student's answer against the
problem:

| Problem                    | Check                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Linear equation            | Substitute the student's `x`; both sides must be equal.                                                            |
| System of equations        | Substitute the student's values into every equation.                                                               |
| Quadratic equation, zeros  | Substitute each root; check the number of roots and their multiplicities with the discriminant or polynomial division. |
| Factoring                  | Multiply the student's answer out and compare it with the problem; then check that the common factor is out and no factor factors further over the integers. |
| Simplifying                | Check equivalence with the original (normal forms, or values at random points), and that the answer is in the required form. |

The checks are plain arithmetic on Semantic trees, and they work offline. They
belong in `@math-blocks/grader` as `verify(problem, answer)`, next to
`checkStep`. Checking answers has three effects:

1. **No answer is stored anywhere**: not in memory, not in the page, not in
   storage. A script can't read an answer that doesn't exist.
2. **The student-facing bundle doesn't need the solver.** Grading doesn't use
   it, so it only loads for hints, which an assessment can leave out. An
   auto-solving script then has to bring its own solver.
3. **Grading doesn't depend on solver bugs.** The factoring cases the solver
   gets wrong today (see the factoring example) would still be graded
   correctly.

The spec's `answer` stays useful for authoring and tests, and for `accept`. It
never reaches student-facing state.

### Practice and assessment

The two uses of generated problems need different amounts of care:

|                         | Practice                                   | Assessment                                                     |
| ----------------------- | ------------------------------------------ | -------------------------------------------------------------- |
| Where problems come from | Generated on the device, as many as wanted | Generated per student from an assignment, fixed once generated |
| Grading                 | `verify` on the device, instant feedback   | `verify` on the device; re-checked from the attempt log at sync |
| Solver in the bundle    | Yes, for hints and worked solutions        | No                                                             |
| IDs the student sees    | Seed ID, so problems can be shared         | An encrypted reference only                                    |
| Editor input            | Anything                                   | Untrusted and programmatic input and pastes are recorded, and can be blocked |

Cheating at practice only hurts the student, so practice favours convenience.
The rest of this section is mostly about assessment mode.

### Scripts and their guards

| Script            | How it works                                                                                         | Guard                                                                                                                                                                                  | What's left                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Answer reader     | Reads `answer`, `params` or `solution` from component state, the page or storage.                    | `verify` instead of stored answers. Student-facing state holds only the problem; params are discarded after generating; params IDs never go in URLs, the page or storage.              | Nothing to read.                                                                                                |
| Seed replayer     | Reads the seed ID and calls the published `fromId` to recompute the params, and so the answer.       | Students see an encrypted reference, not a seed ID. The saved state is the problem itself, so a reload doesn't need the seed.                                                         | Capturing the seed at the moment of generation, which means hooking a minified bundle that changes every build. |
| Auto-solver       | Reads the problem from the page, solves it, and shows or fills in the answer.                        | No solver in the assessment bundle, and no globals to call.                                                                                                                            | A script can bundle its own solver and read the accessible MathML. That is Photomath with less friction; accepted. The accessibility tree stays. |
| Auto-filler       | Types the answer with synthetic events, or calls the editor's imperative API.                        | In assessment mode the editor records events whose `isTrusted` is false, programmatic input and pastes in the attempt log, and can ignore them (see the accessibility note below).  | Extensions using `chrome.debugger` can send trusted events, but the browser shows a warning bar while they do.   |
| Reroller          | Changes the seed or reloads until it gets an easy problem.                                           | The seed comes from the assignment, not from the URL or storage. Problems are saved when first generated, so a reload gives the same set; any regeneration is logged.                 | Nothing useful.                                                                                                 |
| Answer sharing    | A posted list of answers for an assignment.                                                          | Each student gets different numbers, with the same variant at each index, so the set stays fair and a shared list doesn't apply.                                                       | Nothing useful.                                                                                                 |
| Score forger      | Edits the score or progress in storage.                                                              | Store the attempt log, not a score; the score is computed from it. When the device syncs, the server or the teacher's app re-checks the log with `verify`.                            | With no sync at all, a forged local score. Its stakes are low because nobody else relies on it.                 |

**Accessibility comes first.** Some assistive tools, such as switch access
software and some dictation extensions, enter text with synthetic events or the
editor's API. Assessment mode should therefore record that input in the attempt
log rather than block it, unless a teacher turns blocking on, and an
accommodation setting turns blocking off for a student. The accessible MathML
stays in every mode.

### Seeds for assessments

When an assignment is downloaded, it comes with a salt for each student.
Problem seeds are `HMAC(salt, studentId | index)`, computed on the device, and
variants are allocated by index from the assignment's own seed, so every
student gets the same variant at the same position.

The salt is readable on the device. It doesn't need to be secret: its job is
to give each student different numbers, so that answers can't be shared, and
it does that whether or not the student can read it.

A stronger option, when it's worth it: generate the problems at download time,
on the server, and send only the problems. The device then doesn't need the
generator for assessments at all, and `verify` still grades offline.

### References instead of IDs

Seed IDs and params IDs recreate a problem, and so its answer, with public
code. They are for authors, tests and teachers. Students see a **reference**
instead: the params ID encrypted with a public key that belongs to the teacher,
school or server.

- The device makes the reference with the public key, using WebCrypto (HPKE,
  or ECDH with AES-GCM). It never needs to read it back, so it never needs the
  private key, and it works offline.
- Whoever holds the private key can turn a reference back into the problem:
  for a bug report, a question from a student, or a teacher reviewing an
  attempt.
- A reference is about 200 characters, too long to type, so the app offers it
  through a copy button or a link. It starts with a key ID, so keys can be
  rotated.

### Making scripts fragile

A script that works for everyone depends on things that are the same for
everyone and stay the same across builds. Assessment mode removes those:

- no `window` globals, and no `data-*` attributes that carry anything about
  answers
- internal state in private class fields (`#field`) and module closures, which
  the console can't reach without breakpoints
- internal property names mangled per build, so a script written against one
  release breaks on the next

None of these stop a person with dev tools. They stop a script from being
written once and working for long.

### The attempt log

The record of an attempt is a log, not a score:

- each problem, as a Semantic tree
- each step and answer the student entered, with timestamps
- how each entry arrived: typed with trusted events, pasted, or set
  programmatically
- focus changes and time per problem

The score is computed from the log with `verify` and `checkStep`. On sync, the
server or the teacher's app runs the same checks on the same log, which catches
forged scores without needing a server to grade in the moment. The input and
timing details are signals for a teacher to read, not automatic penalties.

Hashing or signing the log on the device was considered and left out: the
device holds any key it would sign with, so a script can re-sign a forged log.
Re-checking at sync is what actually catches forgery.

### What this adds to the packages

- `@math-blocks/grader`: `verify(problem, answer)` for each kind of problem.
- `@math-blocks/generator`:
  - `redact(generated)`, which returns only `{ problem, reference }`
  - `reference(generated, publicKey)` and, for key holders,
    `fromReference(reference, privateKey)`
  - seeds from a salt: `generate(gen, { salt, studentId, index })`
- `@math-blocks/react`: an assessment mode for the editor that records
  untrusted and programmatic input and pastes in the attempt log, and can
  ignore them when a teacher turns that on. This is a
  separate change from the generator package.

### Considered: WASM

Moving the generator, solver or grader into a WASM bundle doesn't help with
any of the scripts above:

- Exports can be called from JavaScript, and so by a script. The glue code
  even names them.
- WASM memory is an `ArrayBuffer` that JavaScript can read. Values are harder
  to find than named properties, not hidden.
- The `.wasm` file is public. A script can fetch and instantiate it and call
  its exports, the same as importing the npm package.
- It adds a hook that is the same for every build: a content script that runs
  before the page can wrap `WebAssembly.instantiate` and capture every
  instance, export and memory. That is easier for a shared script than mangled
  JavaScript.
- Input events, `isTrusted` checks and the attempt log have to live in
  JavaScript anyway.

The cost would be large: two copies of the Semantic node types, converting
trees at the boundary, a larger bundle, harder debugging, and a second language
for contributors. Speed, not security, would be the reason to revisit WASM, for
example if `checkStep`'s search gets slow on long problems.

## Drafting a spec from examples

Writing a generator by hand means reading a problem set and working out its
template, its ranges, its variants and its unstated rules. The inference tool
does that first pass: given the original problems, it drafts a spec, explains
the evidence for each part, and checks the draft with the same round-trip tests
a hand-written generator has to pass. A person reviews and edits the draft.

There are two routes to a draft: a deterministic pipeline, and a language
model that drafts the spec and uses the pipeline's steps as tools to check it.
They share most of their code. The proposal is to try the language model first
(see "Drafting with a language model"), because it is cheap to test, and to
build deterministic steps where it proves unreliable.

This part has the most unknowns, so this section covers the pipeline, a worked
example, the hard cases, the language-model route, and how to measure whether
either works.

### The pipeline

1. **Parse** each original into a Semantic tree.
2. **Extract a skeleton** from each tree: replace every number with a hole.
3. **Group** problems by skeleton, and generalize skeletons that differ only a
   little into one template.
4. **Choose the params**: decide which holes are sampled and which are derived
   from the answer.
5. **Infer domains** for the sampled params from their observed values.
6. **Solve** each original and extract features.
7. **Infer variants** from the features that vary across the set.
8. **Infer predicates** from the features that hold for every original, but
   only the ones that are unlikely to hold by chance.
9. **Verify** the draft with `roundTrip`, `compare` and a leave-one-out test.
10. **Emit** the spec, in its data form or as TypeScript, with a comment on each line saying
    why it is there.

Steps 2 to 5 are about the shape and numbers of the problems. Steps 6 to 8 are
about their solutions. Step 9 is what makes the draft trustworthy.

### Skeletons

A skeleton is the problem with its numbers removed: `3(x + 2) = 15` becomes
`□(x + □) = □`. Before comparing skeletons, they are put in a fixed form so
that writing choices don't create false differences:

- **Signs go into holes.** `x − 4` is `Add[x, Neg(4)]`; a negated number
  becomes a signed hole, so `5(x − 4)` and `3(x + 2)` have the same skeleton.
- **Sides are a presentation param.** `21 = 7(x − 1)` is the same skeleton
  flipped; the tool records `side` as a param instead of a second template.
- **Commutative arguments are sorted** by a fixed order (variables before
  numbers, higher degree first), and the original order is recorded as a
  presentation param when the set mixes orders.
- **Variable names are a param** when the set uses more than one.

Problems with equal skeletons share a template. When skeletons differ, the
tool tries to generalize them, using anti-unification: the most specific
template that both skeletons are instances of. `□x + □ = □` and
`□x + □ = □x + □` generalize to `□x + □ = □x + □` with an optional term. When
the most specific common template is too general (just `□ = □`), the tool
keeps separate templates and makes each one a variant.

Anti-unification is simple for trees in a fixed order. Commutative operators
make it harder, since terms can pair up in many ways; sorting arguments first
keeps the common cases simple, and the tool falls back to separate templates
when sorting isn't enough.

### Choosing the params

The holes of a template are the numbers a student sees. A good generator
doesn't sample all of them: it samples the answer and derives one hole from it,
which is the answer-first strategy. Inference has to find that
reparameterization.

For equations, the existing solver can do it. Replace the holes with symbols
`a`, `b`, `c` and solve the template for one of them, treating `x` as a known
value: `solveLinear` already solves for one variable and leaves the others in
the answer, so solving `a(x + b) = c` for `c` gives `c = a(x + b)`. The tool
tries each hole and prefers one that:

- appears alone, as a constant term (it's easy to derive and to read)
- has the widest observed range, since it absorbs the variation of the others
- maps every original's other holes and answer back to its observed value

For problems that aren't equations, the answer-first form depends on the kind
of problem. For a polynomial in standard form, the tool calls `factor` on each
original; if every original factors into linear factors, the params become the
roots and their multiplicities. Kinds the tool doesn't know about keep their
surface holes as params, and the draft says so.

### Choosing domains

For each sampled param, the tool looks at the observed values:

- **Kind:** all integers gives `int`; any fraction gives `rational`, with the
  observed denominators.
- **Sign:** all positive or all negative gives a one-signed domain, unless the
  sign is what separates two variants.
- **Exclusions:** values on the degenerate list (`0`, and `±1` for a
  coefficient) that never appear are excluded.
- **Distinctness:** values that are never equal within a problem (roots,
  usually) become `distinct`.
- **Range:** the observed range is widened, because a set of eight problems
  rarely shows the full range its author had in mind.

Widening is the most arbitrary step. The proposal is to extend each end by the
average gap between observed values, `(max − min) / (n − 1)`, round to the
nearest of 5, 6, 8, 10, 12, 15, 20, 25, 30, 50, 100, and make the range
symmetric when both signs appear. The leave-one-out test below is how to tune
this rule: widen too little and held-out problems fall outside; widen too much
and generated problems stop resembling the set.

Derived holes get ranges too. Their limits become predicates on params, such as
`|a(x + b)| ≤ 25`, because sampling the free params from widened domains can
otherwise produce derived values far larger than any in the set.

### Variants

After solving every original, the tool has a feature table: one row per
problem, one column per feature. Each feature falls into one of three groups:

- **Constant across the set**: a candidate predicate (next section).
- **Takes a few values, each seen more than once**: a candidate variant
  feature. Examples: `answer.kind`, the multiplicity pattern,
  `distributesNegative`, `numberOfSolutions`, which template was used.
- **Takes many values**: a range, not a variant (step count, answer value).

Variants are the combinations of variant features that actually occur, with
weights from their counts. The tool doesn't take the full cross product: with
three binary features it would propose eight variants for a set that shows
three of them. A feature seen only once is reported as a possible outlier, not
made into its own variant (see "Hard cases").

### Predicates, and telling intent from coincidence

A small set has many properties that hold by accident. If every answer in a set
of eight happens to be nonzero, that might be a rule or might be chance. The
tool shouldn't turn every accident into a rule, or the generator will be
needlessly narrow; it shouldn't drop real rules either.

The test is how surprising the property is. For each candidate predicate, the
tool estimates how often it holds for problems from the draft generator
*without* that predicate, by sampling. If it holds with probability `p` for
one problem, then it holds for all `n` originals by chance with probability
about `pⁿ`. A small `pⁿ` means the author probably intended it.

- In a set of eight, "the answer is nonzero" holds by chance with probability
  about (20/21)⁸ ≈ 0.68. Not surprising; the tool leaves it out and mentions it.
- If the template's holes were sampled independently, "the answer is an
  integer" would hold about one time in four, so for eight problems about one
  time in 65,000. Very surprising; this is the evidence that the set is built
  answer-first, and it confirms the reparameterization above.

Candidate predicates come from a curated list rather than being invented: the
degenerate-case checks, "answer is an integer", "answer is not in the
problem", "coefficients share no common factor" (so a student can't divide
through first), "no term cancels", limits on derived values, and each step
feature. A curated list keeps the draft readable and stops the tool from
fitting rules like "`b` is never 6".

### Worked example

Eight originals for "solve using the distributive property":

| #   | Problem            | Answer | Distributes a negative |
| --- | ------------------ | ------ | ---------------------- |
| 1   | `3(x + 2) = 15`    | 3      | no                     |
| 2   | `5(x − 4) = 10`    | 6      | no                     |
| 3   | `−2(x + 7) = 6`    | −10    | yes                    |
| 4   | `4(x + 1) = −20`   | −6     | no                     |
| 5   | `21 = 7(x − 1)`    | 4      | no                     |
| 6   | `−3(x − 5) = −9`   | 8      | yes                    |
| 7   | `6(x + 3) = 12`    | −1     | no                     |
| 8   | `−4(x − 2) = 20`   | −3     | yes                    |

What the tool finds:

- **Skeleton:** all eight are `□(x + □) = □` once signs go into holes; #5 is
  flipped, so `side` is a param (7 left, 1 right).
- **Params:** solving for the constant gives `c = a(x + b)`, so the sampled
  params are `a`, `b` and `x`, and `c` is derived.
- **Domains:**
  - `x` observed from −10 to 8; widened to `int(-12, 12)`.
  - `|a|` observed from 2 to 7, never ±1 or 0; widened to `|a|` from 2 to 8.
  - `b` observed from −5 to 7, never 0, but ±1 do appear; widened to
    `int(-8, 8, { exclude: [0] })`.
  - `c` observed from −20 to 21; this becomes the predicate `|c| ≤ 25`.
- **Variants:** `distributesNegative` splits the set 5 to 3, and lines up
  exactly with the sign of `a`. Two variants, `pos` (weight 5) and `neg`
  (weight 3).
- **Predicates:** integer answers are very surprising under independent holes
  and are already guaranteed by construction. A nonzero answer is not
  surprising and is left out, with a note.

The emitted draft:

```ts
// Drafted from 8 problems. Review before use.
export const draft = defineGenerator({
  id: 'draft/distribute',
  version: 1,
  params: {
    x: int(-12, 12), // observed −10…8, widened
    a: int(-8, 8, { exclude: [-1, 0, 1] }), // |a| observed 2…7; ±1 never seen
    b: int(-8, 8, { exclude: [0] }), // observed −5…7; ±1 seen, 0 never
    side: oneOf(['left', 'right'] as const), // 7 left, 1 right
  },
  variants: {
    pos: { weight: 5, where: (p) => p.a > 0 }, // #1 #2 #4 #5 #7
    neg: { weight: 3, where: (p) => p.a < 0 }, // #3 #6 #8: distributes a negative
  },
  template: tmpl`${'a'}(x + ${'b'}) = ${(p) => p.a * (p.x + p.b)}`,
  where: (p) => Math.abs(p.a * (p.x + p.b)) <= 25, // c observed −20…21
  // Not added: answer ≠ 0 (holds by chance with p ≈ 0.68 for 8 problems).
});
```

The `side` weights are a question for the reviewer: one flipped problem out of
eight could mean "flip one in eight" or "flipping happens sometimes".

### Hard cases

- **Very small sets.** Four problems pin down almost nothing. The tool should
  still draft a spec, but mark weak evidence: a range from four values, a
  variant seen once, a predicate whose `pⁿ` isn't small.
- **The challenge problem.** Sets often end with one harder problem. It shows
  up as a single-member variant, or as a skeleton nothing else shares. The
  tool reports it as a possible outlier and lets the reviewer choose between a
  low-weight variant and leaving it out.
- **Mixed structure.** "Solve these linear equations" may mix
  `ax + b = c`, `ax + b = cx + d` and `a(x + b) = c`. Anti-unification may
  give one template with optional parts, or several templates; the tool
  proposes both and the reviewer picks.
- **Rules the features can't see.** An author may avoid coefficients that
  share a factor, or keep every intermediate number small. These are only
  inferred if they are on the curated predicate list, so the list should grow
  as real sets turn up new rules.
- **Writing conventions.** Some sets always write `x` first, or never write a
  leading negative. These become presentation params or predicates; they
  matter for whether generated problems look like the set.
- **Kinds the tool doesn't understand.** If there is no answer-first form, the
  draft samples surface holes with rejection sampling. It works, but may be
  slow, and the tool reports the acceptance rate.

### Drafting with a language model

A language model can probably draft most specs on its own: reading eight
problems and writing `a(x + b) = c, a ≠ 0, ±1, some with a negative` is the
kind of pattern-spotting it is good at. Where it is weak is everything around
that: arithmetic over many problems, checking that every original fits, noticing
that a range is too narrow, and telling a rule from a coincidence. Those are
exactly the deterministic steps above.

So the two approaches combine well, and the proposal is to make the language
model the drafter and the deterministic steps its tools. The model writes the
spec; the tools check it and tell it what's wrong.

#### Tools

| Tool                                | Gives the model                                                                                                     |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `parseProblems(texts)`              | Semantic trees and skeletons, or the parse error for each problem, so the model never parses notation by eye.        |
| `featureTable(problems)`            | One row per problem: its answer, answer kind, multiplicities, step features, numbers and skeleton. Exact arithmetic. |
| `solveFor(template, hole)`          | The derived form of a hole, such as `c = a(x + b)`, from the solver. Finds the answer-first parameterization.        |
| `validateSpec(spec)`                | Whether a spec is well formed, with errors that point at the field.                                                  |
| `roundTrip(spec, problems)`         | Each original that doesn't match, and why: no skeleton match, `b = 0` outside its domain, predicate `abs(c) <= 20` failed. |
| `sample(spec, { seed, count })`     | Generated problems with their variants and IDs, for the model (and a person) to compare with the originals by eye.   |
| `compare(spec, problems)`           | Variant shares and feature ranges, generated against original, with the differences called out.                      |
| `surprise(spec, predicate, problems)` | The chance the predicate holds for every original by accident: the intent-or-coincidence test.                    |
| `acceptance(spec)`                  | The acceptance rate of each variant, so the model notices a spec that rejects almost every sample.                  |
| `holdOut(spec, problems)`           | Which originals the spec still matches after the domains are refit without each one: a cheap leave-one-out.          |

The loop the model follows:

1. Parse the originals and read the feature table.
2. Draft a spec, using `solveFor` to choose derived params.
3. Run `roundTrip`; fix the spec until every original matches.
4. Run `compare`, `sample` and `acceptance`; adjust domains, variants and
   weights.
5. Run `surprise` on each predicate it added; drop the ones that aren't
   surprising, or mark them as a question for the reviewer.
6. Emit the spec with a comment on each part giving its evidence, and a list
   of questions for the reviewer (like the `side` weights in the worked example).

The tools are useful without a model too. A person writing a generator by hand
runs the same checks, and the deterministic inference above is a fixed
sequence of the same tools.

#### What this means for the spec format

A model's spec is code that someone else wrote. If specs are TypeScript with
arbitrary functions (`where: (p) => …`), checking a draft means running
untrusted code. So specs should have a **data form**: JSON with a small
expression language for predicates and derived values, such as
`"where": "abs(a * (x + b)) <= 25"`. The data form is:

- safe to evaluate, since the expression language has only arithmetic,
  comparisons and a few functions (`abs`, `gcd`, `sign`)
- easy for a model to write and for `validateSpec` to check field by field
- easy to diff, store and load, for example from a problem-set database

`defineGenerator` in TypeScript stays, and compiles to the same internal form.
Generators that need code the data form can't express stay in TypeScript and
are written by hand.

#### How to deliver the tools

- **A CLI** in the package (`pnpm generator round-trip spec.json set.tex`).
  It's the simplest, it's what tests and people use, and any agent can call it.
- **A Claude Code skill** in the repo (`.claude/skills/draft-generator/`) that
  describes the loop above and calls the CLI. This needs nothing beyond the
  CLI, so it's the cheapest way to try the approach.
- **An MCP server** wrapping the same functions, if drafting moves out of the
  repo, for example into an authoring tool for teachers.

#### Testing the hunch first

Whether a model can draft specs well is cheap to find out before building most
of this. Once the data form and `roundTrip` exist (both needed anyway), give a
model the spec format's documentation and three to five real problem sets, and
let it iterate with only `roundTrip`. Where it goes wrong shows which tools
matter: if it gets arithmetic wrong, `featureTable`; if its ranges are too
tight, `compare` and `holdOut`; if it adds rules from coincidences, `surprise`.
The recovery benchmark below then compares the model alone, the model with
tools, and the deterministic pipeline on the same sets.

### Measuring the tool

Two tests tell whether inference works, without needing anyone to rate
problems by hand:

- **Leave-one-out.** Draft a spec from all but one original, then check whether
  the held-out problem is in the draft's support. The share of held-out
  problems that are matched measures whether the tool widens enough.
- **Recovery.** Take a hand-written generator, sample `n` problems from it,
  draft a spec from them, and compare the draft with the real generator: does
  it find the same template, similar domains, the same variants with similar
  weights, and the same predicates? Running this for `n` = 5, 10, 20 shows how
  many problems the tool needs.

Recovery also measures over-widening, which leave-one-out can't: the overlap
between the draft's domains and the true ones, in both directions.

## Examples

### Solving linear equations with the distributive property

Answer-first, as in the spec above. Variants:

- `pos`: `a > 0`
- `neg`: `a < 0`, so the solution distributes a negative

`accept` can check the step trace instead of the sign of `a`:
`f.distributesNegative === (variant === 'neg')`. That is more honest when the
problem has several terms that could be distributed.

Rational answers: choose `x = p/q` in lowest terms and `a = q·k`, so that
`a·x` is an integer and the equation has integer coefficients.

### Zeros of a polynomial

Params are the roots, with multiplicities from the variant. `build` expands
the product into standard form. Variants:

- `simple`: three distinct integer roots
- `repeated`: one double root and one single root
- `rational`: one root is `p/q`, built from a factor `(qx − p)`

`solveProblem` handles quadratics (`SolveQuadraticEquation`) and factoring
(`Factor`), but has no "find the zeros of a cubic" problem type. Until it does,
a generator for cubics verifies its answer by substituting each root and by
checking that the expanded form has the right degree. A `FindZeros` problem
type is an open question below.

### Factoring quadratics

Every problem is a factored form `k(px + q)(rx + s)`, multiplied out into
`ax² + bx + c`:

- `a = k·p·r`
- `b = k(p·s + q·r)`
- `c = k·q·s`

The params are `k`, `p`, `q`, `r` and `s`; `a`, `b` and `c` are derived, so
they can't be sampled out of range. The kinds of problem a factoring set
usually mixes become variants, mostly by fixing or tying some of the five
params:

| Variant         | Factored form                       | Example                              |
| --------------- | ----------------------------------- | ------------------------------------ |
| `monic`         | `(x + q)(x + s)`                    | `x² + 5x + 6 = (x + 2)(x + 3)`       |
| `nonMonic`      | `(px + q)(rx + s)`, with `p·r > 1`  | `6x² + 5x + 1 = (2x + 1)(3x + 1)`    |
| `gcf`           | `k(…)`, with `k > 1`                | `2x² + 10x + 12 = 2(x + 2)(x + 3)`   |
| `diffSquares`   | `(px + q)(px − q)`                  | `4x² − 9 = (2x + 3)(2x − 3)`         |
| `perfectSquare` | `(px + q)²`                         | `x² − 6x + 9 = (x − 3)²`             |

```ts
const primitive = (m: number, n: number) => gcd(m, Math.abs(n)) === 1;

export const factorQuadratic = defineGenerator({
  id: 'factor/quadratic',
  version: 1,

  // k(px + q)(rx + s), multiplied out.
  params: {
    k: int(1, 1),
    p: int(1, 1),
    q: int(-9, 9, { exclude: [0] }),
    r: int(1, 1),
    s: int(-9, 9, { exclude: [0] }),
    v: oneOf(['x'] as const),
  },

  variants: {
    monic: {
      weight: 4,
      // Keep variants disjoint: q = −s is a difference of squares, q = s a
      // perfect square.
      where: (p) => p.q !== p.s && p.q !== -p.s,
    },
    nonMonic: {
      weight: 3,
      params: { p: int(1, 4), r: int(2, 5) },
      where: (p) =>
        primitive(p.p, p.q) && // no hidden common factor
        primitive(p.r, p.s) &&
        !(p.p === p.r && Math.abs(p.q) === Math.abs(p.s)),
    },
    gcf: {
      weight: 2,
      params: { k: int(2, 6), p: int(1, 2), r: int(1, 3) },
      where: (p) => primitive(p.p, p.q) && primitive(p.r, p.s) && p.q !== -p.s,
    },
    diffSquares: {
      weight: 1,
      params: { p: int(1, 4), q: int(1, 9) },
      derive: (p) => ({ r: p.p, s: -p.q }),
      where: (p) => primitive(p.p, p.q),
    },
    perfectSquare: {
      weight: 1,
      params: { p: int(1, 3) },
      derive: (p) => ({ r: p.p, s: p.q }),
      where: (p) => primitive(p.p, p.q),
    },
  },

  // Factors in a fixed order, so each problem has one set of params.
  canonical: (p) =>
    p.p > p.r || (p.p === p.r && p.q > p.s)
      ? { ...p, p: p.r, q: p.s, r: p.p, s: p.q }
      : p,

  build: (p, b) =>
    b.poly(p.v, [p.k * p.p * p.r, p.k * (p.p * p.s + p.q * p.r), p.k * p.q * p.s]),
  answer: (p, b) => b.factored(p.k, [[p.p, p.q], [p.r, p.s]], p.v),
  problem: (node) => ({ type: 'Factor', expression: node }),
  match: matchFactorable, // factors the problem; see below

  where: (p) =>
    Math.abs(p.k * (p.p * p.s + p.q * p.r)) <= 40 &&
    Math.abs(p.k * p.q * p.s) <= 72,
  accept: (f, p) => sameFactorization(f.answer, p),
});
```

`b.poly` writes a polynomial in standard form, leaving out zero terms and unit
coefficients and turning negative terms into subtraction. `b.factored` writes
a factored form, collapsing equal factors into a square. `sameFactorization`
compares two factored forms up to the order of the factors and moving a sign
between factors.

IDs look like `factor/quadratic@1:nonMonic#0k2f9qd` and
`factor/quadratic@1:nonMonic?k=1&p=2&q=1&r=3&s=1&v=x`.

Things to note:

- **"No hidden common factor" is the important predicate.** Without
  `gcd(p, q) = 1`, `nonMonic` would produce `(2x + 4)(x + 3)`, which is a `gcf`
  problem in disguise.
- **Negative leading coefficients go into `k`.** With `p` and `r` kept
  positive by `canonical`, a "factor out −1" variant is just `k: oneOf([-1])`.
- **Matching runs the other way.** `matchFactorable` reads `a`, `b` and `c`
  (sorting terms by degree first), takes `k` as their greatest common divisor,
  with the sign of `a`, and checks whether the discriminant of the rest is a
  perfect square. If it is, the factors follow from the two roots, and the
  result goes through `canonical`. A problem whose discriminant isn't a perfect
  square doesn't match this generator.
- **"Doesn't factor" is a separate generator.** Sets often include a trinomial
  that doesn't factor over the integers. That can't be built from factors: it's
  a different param space (`a`, `b`, `c` with a discriminant that isn't a
  perfect square), sampled forward. It belongs in its own generator,
  `factor/quadratic-prime`, mixed into the set (open question 5).
- **The data form needs `gcd` and `isSquare`** to express these predicates
  (open question 7).

#### What the solver can check today

`factor` in `@math-blocks/solver` handles trinomials by splitting the linear
term. At the time of writing it gives:

| Input            | Solver gives                         | Expected            |
| ---------------- | ------------------------------------ | ------------------- |
| `x² + 5x + 6`    | `(x + 2)(x + 3)`                     | same                |
| `x² − 6x + 9`    | `(x − 3)(x − 3)`                     | same, as a product  |
| `6x² + 5x + 1`   | `(6x + 2)(x + 0.5)`                  | `(2x + 1)(3x + 1)`  |
| `6x² + x − 2`    | `(6x − 3)(x + 0.(6))`                | `(2x − 1)(3x + 2)`  |
| `2x² + 10x + 12` | `(2x + 4)(x + 3)`                    | `2(x + 2)(x + 3)`   |
| `4x² − 9`        | no step (it only handles trinomials) | `(2x + 3)(2x − 3)`  |
| `x² + x − 1`     | throws "Parameters must be integer"  | no step             |

So only `monic` and `perfectSquare` pass `accept` today. That is the verifier
working as intended: a generator is a cheap way to find solver gaps, since it
produces every kind of problem in a set. Until `factor` handles the other
cases, those variants rely on `answer` and skip the solver check, and their
step features (such as `'split linear term'`) aren't available.

### Systems of two linear equations

Choose `(x, y)` and a matrix `[[a, b], [c, d]]` with `ad − bc ≠ 0`, then
compute `e = ax + by` and `f = cx + dy`. Variants:

- `substitution`: one coefficient is `±1`, so solving for a variable is easy
- `elimination`: no coefficient is `±1`, and one pair of coefficients is equal
  or opposite
- `none` and `infinite`: `ad − bc = 0`, with consistent or inconsistent right
  sides

The solver reports `numberOfSolutions`, so the features can check the last two
variants.

## API sketch

```ts
// Defining
defineGenerator(spec): Generator;
int, nonzero, rational, oneOf, distinct, multiset; // domains
tmpl; // bidirectional templates
gcd, isSquare, sameFactorization; // helpers for predicates and accept

// Generating
generate(gen, { seed, variant? }): Generated;
generateSet(gen, { seed, count, exclude? }): Generated[];
fromId(id): Generated;
generate(gen, { salt, studentId, index }): Generated; // assessment seeds
redact(generated): { problem; reference };
reference(generated, publicKey): string;
fromReference(reference, privateKey): Generated;

type Generated = {
  readonly id: string;        // seed ID
  readonly paramsId: string;  // params ID
  readonly variant: string;
  readonly params: Readonly<Record<string, Value>>;
  readonly problem: Problem;  // from @math-blocks/solver
  readonly answer?: Node;     // from the spec's answer, when it has one
  readonly solution?: Solution; // absent when the solver can't solve it
  readonly features: Features;
};

// Checking
extractFeatures(problem, solution): Features;
roundTrip(gen, originals): { unmatched; unusedVariants };
verify(problem, answer): boolean; // in @math-blocks/grader
compare(gen, originals, { seed, count }): SimilarityReport;
```

## Testing

Following the repo's testing rules, all of this is pure logic, so it gets
Vitest unit tests next to the code:

- the PRNG's output for fixed seeds (a golden list, since IDs depend on it)
- each domain: sampling stays in range, and `contains` agrees with sampling
- `generate` is deterministic: the same seed gives a structurally equal problem
- seed IDs and params IDs round-trip through `fromId`
- each generator: the round-trip test against its original problem sets, and
  an acceptance-rate test that fails if a variant rejects more than 99% of
  samples

A demo page would need e2e tests only for its own wiring, such as loading a
problem from an ID in the URL.

## Plan

1. The package, the PRNG, domains, `defineGenerator` and the spec's data form,
   `generate`, seed and params IDs, and `extractFeatures`. Two hand-written
   generators: linear with distribution, and quadratic zeros with
   multiplicities.
2. `tmpl`, `match`, `roundTrip` and `compare`, with fixtures from real problem
   sets, and a CLI for them.
3. A spike: a language model drafts specs for three to five real problem sets
   with only `roundTrip`, through a Claude Code skill. Its failures decide
   which drafting tools to build next.
4. The drafting tools the spike shows are needed (`featureTable`, `solveFor`,
   `surprise`, `holdOut`, …), and the recovery benchmark.
5. Systems of equations, rational-answer domains, and more generators, drafted
   with the tools.
6. `verify` in `@math-blocks/grader` for each kind of problem the generators
   produce, so grading never needs a stored answer.
7. A demo page, "Infinite practice", that generates a set, shows each
   problem's ID, and loads a problem from an ID.
8. Assessment support: salted seeds, `redact`, references, the attempt log,
   and the editor's assessment mode.
9. Deterministic inference (skeletons, widening, variants) for the parts the
   model does unreliably, if any.

## Open questions

1. **Where do the original problem sets come from?** A fixture format is
   needed. TeX is the obvious choice, since `@math-blocks/tex` already parses
   it into editor trees, which the editor's parser turns into Semantic trees.
2. **Should the solver get a `FindZeros` problem type?** Without one, the
   polynomial generators verify answers by substitution instead of through the
   solver, and can't check step features.
3. **How strict is the similarity check?** Failing on weight differences would
   make small sets flaky; never failing makes the check easy to ignore. The
   proposal is to fail on range violations and report weight differences.
4. **How long must old IDs keep working?** Keeping every version of every
   generator is simple but grows forever. Params IDs make it cheaper, since
   they survive most changes.
5. **Should a set mix generators?** A review set might draw from several
   exercises, and a factoring set needs `factor/quadratic` and
   `factor/quadratic-prime` together. That fits the design (a set seed and an
   index per generator), but the ID format would need to name the mix.
6. **How much should inference widen ranges?** Too little, and the generator
   only repeats the originals' numbers; too much, and the problems stop
   resembling the set. See "Choosing domains" under inference.
7. **How expressive is the spec's data form?** Arithmetic, comparisons, `abs`,
   `gcd`, `sign` and `isSquare` cover the examples here, though factoring's
   `match` is a function that the data form can't express. Whether real
   problem sets need more (loops over roots, conditions on intermediate steps)
   decides how many generators stay in TypeScript.
8. **Who holds the private key for references?** A school, a teacher, or the
   server that hands out assignments. It decides who can turn a reference back
   into a problem, and how keys are rotated.
9. **Should assessment mode block untrusted input by default?** Blocking stops
   simple auto-fill scripts, but can lock out assistive tools. The proposal is
   to record by default and let teachers turn blocking on.
