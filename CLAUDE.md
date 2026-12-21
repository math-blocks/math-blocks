## GitHub issues

- When creating issues with `gh`, do not escape strings or backticks in the Markdown body. `gh` passes the body through as-is, and escaping produces literal backslashes in the rendered issue.
- Always set an issue type on a new issue. The repo has three: `Bug`, `Feature`, and `Task`. Pass it with `gh issue create --type <name>`.
  - `Bug` — a package does the wrong thing on valid input, crashes, or renders, parses, or solves something incorrectly.
  - `Feature` — new user-facing capability, such as a new editor interaction, a new kind of expression, or a new solver operation.
  - `Task` — internal engineering work with no change to behavior. Refactors, renames, cleanups, performance work, tests, docs, dependency bumps, and milestone plumbing.

## Code comments

- Only put an issue or PR number in a comment that's an explicit `TODO`, in the form `// TODO(#888): min, max, limsup and liminf.` Anywhere else, a ticket number makes readers think there's still work to do. Write the information itself in the comment instead, or put it in a `.md` file in the repo and point the comment at that file.
- Links to external resources, such as the OpenType spec, are fine.

## Changesets

- Add a changeset (a Markdown file in `.changeset/`) when a PR changes what a package exports. That includes adding, removing, or changing an export, and changing an existing export so that it uses new code.
- Don't add one when the new code isn't exported and no existing export uses it yet. The package's public API hasn't changed, so there's nothing to release. Say so in the PR description, because the changeset bot will report "No Changeset found".
- Pick the bump level from the most significant change to that package. All packages are still below 1.0, so breaking changes bump `minor`, not `major`:
  - `patch` — backward-compatible changes: new exports, new features, and bug fixes. For example, adding a `print` function to `@math-blocks/tex`.
  - `minor` — breaking changes to an export: removing or renaming it, or changing its arguments, return type, or behavior in a way existing callers would notice. For example, `@math-blocks/tex` exporting a `parse` function instead of the `Parser` class.
  - `major` — don't use it. It's reserved for a package's 1.0 release, which is the maintainer's call.
- When a PR changes the exports of several packages, give each package its own changeset with its own bump level.

## Stacked PRs

- Stack PRs whenever a later PR builds on an earlier one that hasn't merged yet. Builds on means it uses the earlier PR's code, edits the same files, or needs the earlier PR's behavior to work or to be tested. Don't open both against `main` and leave the overlap for the reviewer to untangle. PRs that don't depend on each other go off `main` separately.
- Plan the stack before opening the first PR. If you find out later that an open PR depends on another one, restack: merge the lower branch into the higher one and change the higher PR's base.
- Stack them in a single chain, `main` ← A ← B ← C, so the maintainer can make one GitHub stack from it. Each PR's base is the branch of the PR below it, and its branch contains that branch. Never base two open PRs on the same branch. If two PRs each depend only on A, still chain them: put the one more likely to merge first lower.
- Start each PR's description with the whole chain, marking the PR, e.g. `` **Stack:** `main` ← #1 (`a`) ← **#2 (`b`)** ← #3 (`c`) ``, and say that the PRs merge from the bottom up.
- Each PR's diff and description cover only its own changes, and it adds changesets only for its own changes.
- When a lower branch changes (a review fix, or `main` merged in), merge it into each branch above it, in order, and run the checks on each before pushing. Merge instead of rebasing, so updating the stack never needs a force-push.
- To bring a branch up to date, fetch the branches one at a time and merge each one by name: `git fetch origin <branch>`, then `git merge origin/<branch>`. Never merge `FETCH_HEAD`. After a fetch of several branches it names only one of them, and not always the one you meant.
- Before pushing a branch that other open PRs are based on, run `pnpm check-stack <branch>`. GitHub marks a PR as merged and closes it as soon as its base branch contains its head commit, and a PR closed that way can't be reopened. The script fails if the push would do that to any PR based on the branch.

## Solver

When the solver learns a new area of math, such as a new kind of equation, a new simplification, or a new calculus operation, the PR needs both of these:

- **A SymPy oracle check.** Add the new problems to the oracle in `oracle/` (`problems.ts` generates random problems, `oracle.test.ts` checks the solver against SymPy through `sympy.ts` and `sympy_oracle.py`), so that SymPy checks the solver's answer and every step it takes. If `sympy_oracle.py` can't answer the question the new area needs yet, add a query to it. Run it with `pnpm test:oracle`; the README says how to install SymPy.
- **Substeps.** Each step that does more than one operation breaks down into `substeps` that a student could follow, so the solver never jumps straight from the problem to the answer. Test the substeps, not just the final result, and check their links with `checkLinks` from `packages/solver/src/test-util.ts`.

## Tests

- Test behaviour at the lowest level that can see it:
  - Pure logic, like the reducer, parser, solver and typesetter, gets Vitest unit tests next to the code.
  - Components get React Testing Library tests in `packages/react/src/__tests__/`. That covers keyboard shortcuts, clicks, focus, the keypad, copying and pasting through `ClipboardEvent`, the selection model, and props and data attributes.
  - Layout gets SVG snapshot tests (`renderer.test.tsx`).
  - Types, such as an API rejecting a bad argument at compile time, get TSTyche tests in `*.typetest.ts` files next to the code (`pnpm test:types`). Pair each `.not.toBeCallableWith()` with a `toBeCallableWith()` that changes only the bad part, so the test can't pass on an unrelated error. Don't use a bare `@ts-expect-error` as an assertion in a Vitest test.
- Add an e2e test in `e2e/` only when the behaviour needs a real browser, which jsdom can't fake:
  - **Real layout and hit-testing:** measured bounding boxes, scrolling, a drag over glyphs at real coordinates, or `elementFromPoint`.
  - **Native text selection** across HTML and SVG: `caretPositionFromPoint`, the page's selection highlight, or `::selection` colours read from the browser.
  - **The system clipboard:** a copy that's pasted into another field, or into another editor.
  - **Fonts and network:** font subsets loading, or a failed load.
  - **Cross-browser differences,** such as WebKit's Mac user agent changing the editor's Mod key.
  - **The demo app's own wiring,** such as routing, the table of contents, page controls, and logic that lives only in a demo page.
- Before adding an e2e test, check whether a unit or React Testing Library test already covers the behaviour. If it does, don't add the e2e test. If the only gap is a real browser, add one e2e test for that gap, not one for each case.
- Keep e2e tests to a smoke test per real-browser path. Leave the edge cases to the unit and component tests.

## Screenshots and videos

- Attach screenshots and videos to the PR or issue they're for with `gh`'s `--attach` option, which needs `gh` 2.99.0 or later. Attachments are stored by GitHub, not in the repo. Post them in the chat too.
- If `gh` is older than 2.99.0 or attaching fails, post them in the chat instead, and say so. The maintainer copies them into the PR or issue by hand.
- Never commit images or videos to the repo to show them on GitHub. That includes a PR's branch and an orphan or scratch branch used for a `raw.githubusercontent.com` URL.

## README

- When you add, rename, or remove a package, update the package tables in `README.md`. `pnpm check-readme` (run in CI's lint job) fails until each package in `packages/` has a row linking its name to its folder, and every `packages/` link points at a package that exists.
