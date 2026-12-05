# 07 Security

Status: proposal, for review. Nothing here is implemented yet.

## Summary

Students use math-blocks in the browser, often as a PWA that works offline.
Everything the browser has, the student has: the generator specs, the solver,
every value in memory, every byte in storage, and the source maps. This doc is
about what that means for grading generated problems in
[practice and assessments](06_infinite_practice.md), and how to stop cheating
scripts that can be shared widely without giving up offline use.

The design rests on four layers, each covering what the others can't:

| Layer                                  | Protects                         | Against                                                   |
| -------------------------------------- | -------------------------------- | --------------------------------------------------------- |
| Checking answers instead of storing them | Answers                        | Scripts that read answers from memory, the page or storage |
| Code integrity checks in the service worker | The app's code              | Scripts that swap cached code, from the PWA or a browser tab |
| Signed assignments                     | Data downloaded from the server  | Scripts that edit an assignment to make it easier          |
| Re-checking the attempt log at sync    | The record of what was done      | Scripts that forge scores                                  |

What stays out of reach is code running in the page itself: browser extensions
and DevTools on desktop computers. Against those, the design makes sure there
is nothing stored to read and nothing in assessments that computes answers, and
it relies on managed devices where the stakes are high.

## What this guards against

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

## Constraints

- **Grading runs on the device.** Requiring a server to score answers would
  break offline use, so the device must be able to grade every problem.
- **A server is optional.** When the device is online it can download
  assignments and sync attempts, and the design uses that when it's
  available, but nothing depends on it.
- **Hints need the solver.** Wherever hints are on, the solver is loaded and
  can be called. The design accepts that, and keeps the solver out only where
  hints are off.
- **Accessibility comes first.** Nothing here may remove the accessible MathML
  or lock out assistive tools.

Because the device grades, it can't be kept from knowing how to grade. The
design instead makes sure the device never stores answers, and that a script
has no stable hooks to use.

## Terms

| Term            | Meaning                                                                                                  |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| Check           | `verify(problem, answer)`: grades an answer against the problem, with no stored answer.                  |
| Assessment mode | How the app runs for an assessment: fixed problems, hints usually off, input recorded.                   |
| Reference       | A params ID encrypted with a teacher's or server's public key; what students see in assessments.         |
| Attempt log     | The record of an attempt: problems, entries, timestamps and input sources. Scores come from it.          |
| Root of trust   | Something page scripts can't change, which the other checks start from. In a PWA, the service worker script. |

## Check answers instead of storing them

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
2. **Assessments don't need the solver** when hints are off (see "Leaving the
   solver out of assessments").
3. **Grading doesn't depend on solver bugs.** The factoring cases the solver
   gets wrong today (see the factoring example in
   [06 Infinite Practice](06_infinite_practice.md)) would still be graded
   correctly.

The generator spec's `answer` stays useful for authoring and tests, and for
`accept`. It never reaches student-facing state.

## Practice and assessment

The two uses of generated problems need different amounts of care:

|                          | Practice                                   | Assessment                                                       |
| ------------------------ | ------------------------------------------ | ---------------------------------------------------------------- |
| Where problems come from | Generated on the device, as many as wanted | Generated per student from an assignment, fixed once generated   |
| Grading                  | `verify` on the device, instant feedback   | `verify` on the device; re-checked from the attempt log at sync  |
| Step feedback            | Live, with `checkStep`                     | Steps recorded, and checked at sync                              |
| Hints                    | Yes, so the solver is loaded               | Off by default; when a teacher turns them on, the solver loads and hint use is logged |
| IDs the student sees     | Seed ID, so problems can be shared         | An encrypted reference only                                      |
| Editor input             | Anything                                   | Untrusted and programmatic input and pastes are recorded, and can be blocked |

Cheating at practice only hurts the student, so practice favours convenience.
The rest of this doc is mostly about assessment mode.

## How a script gets in

A script first needs a way to run code in the app's origin. That depends mostly
on the device. A PWA doesn't add protection by itself, but on some platforms it
removes the usual ways in.

| Platform                              | Extensions and userscripts                                       | DevTools console                                         | Bookmarklets                                                    | Shares storage with browser tabs? |
| ------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------- |
| Desktop Chrome or Edge, installed PWA | Yes; extensions run in PWA windows, userscript managers included | Yes; Chrome makes new users type "allow pasting" first    | Not in the PWA window, which has no bookmarks bar; yes in a tab of the same site | Yes                    |
| Managed school Chromebook             | Often blocked by admin policy                                    | Often blocked (`DeveloperToolsAvailability`)              | Depends on policy                                                | Yes                               |
| Unmanaged Chromebook                  | Yes                                                              | Yes                                                      | In a tab                                                         | Yes                               |
| Android, PWA installed from Chrome    | No; Chrome for Android doesn't run extensions                    | Only with USB debugging and a computer                    | Probably, in a Chrome tab, by typing the bookmark's name into the address bar | Probably; the installed app uses Chrome's profile |
| iOS or iPadOS home-screen app         | No; as far as we know, Safari extensions don't run in home-screen apps | Only with a Mac, a cable and Web Inspector          | No                                                               | No; home-screen apps have their own storage |

The rows marked "probably" or "as far as we know" need checking on real devices
before the design relies on them.

What this means:

- **Desktop computers and unmanaged Chromebooks: everything below is
  plausible.** A userscript in a userscript manager is the realistic way to
  share one, and it runs inside the installed PWA window.
- **Shared storage matters on desktop and Android.** The PWA window and a
  normal browser tab of the same site share IndexedDB, Cache Storage and the
  service worker. A script doesn't need to run inside the PWA: running it once
  in a tab, by pasting into the console or with a bookmarklet, can change what
  the PWA loads next time. On Android this is the only plausible way in, and it
  is easy to share ("add this bookmark, open the site, tap it"). The code
  integrity checks below exist mainly for this.
- **Managed school Chromebooks are much harder.** With extensions and DevTools
  blocked, little is left. This is common for assessments in schools, and it
  does more than anything in the app can.
- **iOS home-screen apps are realistically out of reach.** Students there will
  use Photomath on their phone instead.

## Reaching the solver

Not exposing the solver as a global stops someone typing a call into the
console, and little else. Once a script runs in the page (or brings its own
code), these are its options:

| Approach                | What the script does                                                                                      | Works across builds?    | Effort            |
| ----------------------- | --------------------------------------------------------------------------------------------------------- | ----------------------- | ----------------- |
| Bring its own copy      | Bundles `@math-blocks/solver` from npm, and reads the problem from the accessible MathML or from TeX with our public packages | Yes          | Low               |
| Use the hint UI         | Requests hints and reads the steps from the page                                                          | Mostly                  | Very low          |
| Load our chunk          | Finds the solver's code-split file (modulepreload links, resource timing, the precache manifest), imports it, and tries each export on a known problem | No | Medium |
| React internals         | Walks from a DOM node's fiber to component props, state and hooks, or registers as the React DevTools hook before React loads | Mostly | Medium     |
| Bundler registry        | Uses a module registry the bundler leaves as a global, such as webpack's `webpackChunk…` array            | Depends on the bundler  | Low if one exists |
| Patch built-ins         | Wraps `Worker.postMessage`, promise methods and the like before the page loads, to capture values in transit | Yes                  | Medium            |
| Rewrite the code        | Changes the JavaScript before it runs: through an extension, or by replacing a cached chunk in Cache Storage | No, except the cache  | Medium to high    |

The first approach is the one that matters. The solver is public, so a script
doesn't need our copy, and nothing the app hides changes that. The second is
sanctioned use where hints are on. The rest depend on how the app is built, and
"What this adds" below lists what reduces each.

## Scripts and their guards

| Script              | How it works                                                                                         | Guard                                                                                                                                                                                  | What's left                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Answer reader       | Reads `answer`, `params` or `solution` from component state, the page or storage.                    | `verify` instead of stored answers. Student-facing state holds only the problem; params are discarded after generating; params IDs never go in URLs, the page or storage.              | Nothing to read.                                                                                                |
| Seed replayer       | Reads the seed ID and calls the published `fromId` to recompute the params, and so the answer.       | Students see an encrypted reference, not a seed ID. The saved state is the problem itself, so a reload doesn't need the seed.                                                         | Capturing the seed at the moment of generation, which means hooking a minified bundle that changes every build. |
| Auto-solver         | Reads the problem from the page, solves it, and shows or fills in the answer.                        | No solver in assessments with hints off, and no globals to call.                                                                                                                       | A script can bundle its own solver and read the accessible MathML. That is Photomath with less friction; accepted. The accessibility tree stays. |
| Auto-filler         | Types the answer with synthetic events, or calls the editor's imperative API.                        | In assessment mode the editor records events whose `isTrusted` is false, programmatic input and pastes in the attempt log, and can ignore them (see the accessibility note below).  | Extensions using `chrome.debugger` can send trusted events, but the browser shows a warning bar while they do.   |
| Reroller            | Changes the seed or reloads until it gets an easy problem.                                           | The seed comes from the assignment, not from the URL or storage. Problems are saved when first generated, so a reload gives the same set; any regeneration is logged.                 | Nothing useful.                                                                                                 |
| Answer sharing      | A posted list of answers for an assignment.                                                          | Each student gets different numbers, with the same variant at each index, so the set stays fair and a shared list doesn't apply.                                                       | Nothing useful.                                                                                                 |
| Cache poisoner      | Replaces a cached chunk or page in Cache Storage, from the PWA or a browser tab, so the app loads modified code from then on. | The service worker checks every cached response against hashes built into its own script before serving it.                                                     | Code changed in memory by an extension with `chrome.debugger`; out of scope.                                    |
| Assignment tamperer | Edits a downloaded assignment in IndexedDB: easier variants, smaller ranges, or the same salt for every student. | Assignments are signed on the server; the app checks the signature before using one.                                                                              | Nothing, while the checking code is protected by the service worker.                                            |
| Score forger        | Edits the score or progress in storage.                                                              | Store the attempt log, not a score; the score is computed from it. When the device syncs, the server or the teacher's app re-checks the log with `verify`.                            | With no sync at all, a forged local score. Its stakes are low because nobody else relies on it.                 |

**Accessibility comes first.** Some assistive tools, such as switch access
software and some dictation extensions, enter text with synthetic events or the
editor's API. Assessment mode should therefore record that input in the attempt
log rather than block it, unless a teacher turns blocking on, and an
accommodation setting turns blocking off for a student. The accessible MathML
stays in every mode.

## Leaving the solver out of assessments

Hints need the solver, so practice always loads it. Assessments with hints off
don't need it, and leaving it out means nothing on the page computes answers.
Today that isn't possible: `@math-blocks/grader` depends on
`@math-blocks/solver`, and `checkStep` solves both steps and compares the
results. Its result even includes the answers (`answer`, or `prevAnswer` and
`nextAnswer`), so `checkStep(problem, problem)` returns the problem's answer.
Four changes make it possible.

### Answer checks without the solver

`verify` lives in its own module of the grader, built only on
`@math-blocks/semantic`:

- substitution, with `Semantic.util.evalNode`, which already evaluates nodes to
  exact fractions
- for factoring, a small polynomial routine that multiplies factors out and
  compares coefficients, plus the gcd and discriminant checks
- for simplifying, `Semantic.util.normalize` and evaluation at random points

It is exposed as a subpath export, `@math-blocks/grader/verify`, so importing it
can't pull in `checkStep` and the solver. Marking the grader
`"sideEffects": false` helps tree-shaking, but the separate entry point is what
guarantees it.

### Steps in assessments

Checking a step means deciding whether two equations have the same solutions,
which needs something that can find solutions. The options:

- **Check steps at sync** (proposed). Assessment mode records the steps in the
  attempt log and gives live feedback on the final answer only, with `verify`.
  At sync, the teacher's app or the server runs `checkStep` on the logged
  steps, with the full solver. Offline still works, and nothing on the
  assessment page computes answers.
- **A lightweight equivalence check.** For linear equations, evaluating
  `lhs − rhs` at two points gives the coefficients exactly. It's small, but it
  computes answers, so it's an answer oracle in miniature.
- **Keep live step checking**, and accept the solver in assessments.

### The generator's runtime and authoring parts

Generating on the device has to work without the solver too, so
`@math-blocks/generator` splits in two:

- **Runtime** (`@math-blocks/generator`): `generate`, `build`, `canonical`,
  IDs, references and `redact`. It imports only `@math-blocks/semantic`.
- **Authoring** (`@math-blocks/generator/authoring`): `extractFeatures`,
  `roundTrip`, `compare`, the drafting tools, and predicates that use solver
  features. These run in tests, the CLI and authoring tools.

Predicates that read the solver's steps, such as "distributes a negative", are
turned into predicates on params at authoring time. The runtime spec says
`a < 0`, and an authoring test samples thousands of problems and asserts that
`a < 0` matches `distributesNegative` exactly. A generator whose predicates
can't be turned into param predicates has its assessment problems generated at
download time instead (see "Seeds for assessments").

### Code splitting, and enforcing it

- The assessment route never imports the solver; practice loads it with a
  dynamic `import()` when a hint is asked for.
- In an offline PWA that offers hints, the service worker caches the solver's
  chunk, so it is on the device, and any page of the site can import it by its
  URL. "Out of the bundle" then means "not loaded on the assessment page". A
  separate assessment build, without the solver in its precache, is the only
  way to keep it off the device entirely.
- A CI test bundles the assessment entry point (an esbuild metafile is enough)
  and fails if any module from `packages/solver` appears in it.
  `no-restricted-imports` lint rules cover `packages/grader/src/verify/` and the
  generator's runtime files. Without these, one stray import brings the solver
  back.

This doesn't stop a script that brings its own copy of the solver. It means a
script can't use one that's already loaded, and it keeps the assessment bundle
small. For simple problems it barely matters, since solving `a(x + b) = c`
takes a few lines; it matters more for factoring, systems and simplifying, and
for keeping worked solutions out of reach.

## Seeds for assessments

When an assignment is downloaded, it comes with a salt for each student.
Problem seeds are `HMAC(salt, studentId | index)`, computed on the device, and
variants are allocated by index from the assignment's own seed, so every
student gets the same variant at the same position.

The salt is readable on the device. It doesn't need to be secret: its job is
to give each student different numbers, so that answers can't be shared, and
it does that whether or not the student can read it. It does need to be
unchanged, which signing the assignment ensures.

A stronger option, when it's worth it: generate the problems at download time,
on the server, and send only the problems. The device then doesn't need the
generator for assessments at all, and `verify` still grades offline.

## Signed assignments

An assignment packet holds the generator specs, the variant allocation and the
salts (or, with the stronger option, the problems). The server signs each
packet with a private key that never leaves the server, and the app checks the
signature with a public key built into the app before using the packet.

This stops a script, including one run from a browser tab, from editing a
stored assignment to make it easier or to give every student the same numbers.
It holds because the code that checks the signature is itself protected by the
service worker's integrity checks.

Signing only works for data that comes from somewhere else. Data the device
creates, such as the attempt log, can't be protected this way, because the
device would hold the key. That is why the attempt log is re-checked at sync
instead.

## References instead of IDs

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

## Code integrity in the PWA

**Subresource Integrity alone isn't enough.** `<script integrity="sha384-…">`
and `<link rel="modulepreload" integrity="…">` make the browser refuse a file
whose hash doesn't match, and recent Chromium versions accept an `integrity`
map in import maps, which covers dynamic `import()` (support in Firefox and
Safari varies). But the hashes live in `index.html`, which an offline PWA also
caches. A script that can replace a cached chunk can replace the cached page,
with hashes for its own chunk. Subresource Integrity was designed against a
compromised CDN, not against code running in the app's own origin.

**The root of trust is the service worker script.** The browser stores the
installed service worker itself, outside Cache Storage, so page JavaScript
can't edit it. Updates are fetched from the network and byte-compared by the
browser. A page can't register a replacement, since service worker scripts
must be real files served by the site (`blob:` and `data:` URLs aren't
allowed). A page can unregister it, but then the next load fetches real code
from the server, or fails while offline: an outage, not tampering.

The chain of checks:

1. The service worker script holds a hash for every file it serves, built in
   at build time: `index.html`, every chunk, fonts and other assets.
2. Before serving a response from Cache Storage, the service worker hashes it
   with `crypto.subtle.digest` and compares. On a mismatch it refetches from the
   network, or when offline it refuses and shows an error page. Workbox's
   precache manifest has revision hashes but doesn't check content when
   serving, so this needs a small plugin.
3. Optionally, `index.html` carries Subresource Integrity hashes on its
   scripts, modulepreload links and import map as a second layer. Once the
   service worker has checked `index.html`, its hashes can be trusted, and they
   protect fetches that don't go through the service worker.

Separately, `fetch(url, { integrity })` works for fonts. If the font loader
fetches the WOFF subsets with hashes, a tampered font CDN can't change them.
That protects against supply-chain attacks rather than cheating, but costs
little.

Integrity checks don't help against the other approaches in "Reaching the
solver": those don't change any file.

## Making scripts fragile

A script that works for everyone depends on things that are the same for
everyone and stay the same across builds. Assessment mode removes those:

- no `window` globals, and no `data-*` attributes that carry anything about
  answers
- internal state in private class fields (`#field`) and module closures, which
  the console can't reach without breakpoints
- internal property names mangled per build, so a script written against one
  release breaks on the next
- ES module output with no runtime module registry. Vite and Rollup produce
  this; webpack's `webpackChunk…` global gives a script every module. Apps
  built on math-blocks choose their own bundler, so this is advice in the docs.
- solver results kept only as long as they're shown: when a hint is shown, the
  app keeps the steps revealed so far, not the whole solution

None of these stop a person with dev tools. They stop a script from being
written once and working for long.

## The attempt log

The record of an attempt is a log, not a score:

- each problem, as a Semantic tree
- each step and answer the student entered, with timestamps
- how each entry arrived: typed with trusted events, pasted, or set
  programmatically
- each hint shown; hints are revealed one step at a time
- focus changes and time per problem

The score is computed from the log with `verify` and, at sync, `checkStep`.
On sync, the server or the teacher's app runs the same checks on the same log,
which catches forged scores without needing a server to grade in the moment.
The input, hint and timing details are signals for a teacher to read, not
automatic penalties. A script that brings its own solver never shows up in the
hint log; logging hints records honest use, which is still most use.

Hashing or signing the log on the device was considered and left out: the
device holds any key it would sign with, so a script can re-sign a forged log.
Re-checking at sync is what actually catches forgery.

## Deployment advice

Some protection can only come from how math-blocks is deployed. The docs for
people deploying it should say:

- For high-stakes assessments, use managed devices with extensions and DevTools
  turned off. On a managed Chromebook this does more than anything in the app.
- Optionally, require the installed app for assessments. The
  `(display-mode: standalone)` media query tells the app whether it is running
  as an installed PWA. On iOS and Android that limits assessments to the
  hardest places to script; on desktop it does nothing, since extensions run in
  PWA windows. It can also be spoofed, so it's an extra hurdle, not a
  guarantee.
- Prefer bundlers that emit ES modules with no global module registry.

## What this adds to the packages

- `@math-blocks/grader`: `verify(problem, answer)` for each kind of problem, as
  the subpath export `@math-blocks/grader/verify`, which doesn't import the
  solver.
- `@math-blocks/generator`:
  - a runtime entry point that doesn't import the solver, and an `authoring`
    entry point that does
  - `redact(generated)`, which returns only `{ problem, reference }`
  - `reference(generated, publicKey)` and, for key holders,
    `fromReference(reference, privateKey)`
  - seeds from a salt: `generate(gen, { salt, studentId, index })`
  - signed assignment packets, and a check for them
- `@math-blocks/react`: an assessment mode for the editor that records
  untrusted and programmatic input and pastes in the attempt log, and can
  ignore them when a teacher turns that on.
- Apps and the demo: a service worker plugin that checks cached responses
  against hashes built into the service worker.

```ts
// @math-blocks/grader/verify
verify(problem, answer): boolean;

// @math-blocks/generator
generate(gen, { salt, studentId, index }): Generated; // assessment seeds
redact(generated): { problem; reference };
reference(generated, publicKey): string;
fromReference(reference, privateKey): Generated;
signAssignment(packet, privateKey): SignedAssignment; // on the server
openAssignment(signed, publicKey): Assignment; // throws if the signature fails
```

## Considered: WASM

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

## Plan

1. `verify` in `@math-blocks/grader/verify` for each kind of problem the
   generators produce, so grading never needs a stored answer.
2. The generator's runtime and authoring entry points, with the CI test and
   lint rules that keep the solver out of the runtime.
3. The service worker integrity plugin, used by the demo.
4. Assessment support: salted seeds, `redact`, references, signed assignment
   packets, and the attempt log.
5. The editor's assessment mode in `@math-blocks/react`.
6. Deployment docs.

## Open questions

1. **Who holds the private keys** for references and for signing assignments?
   A school, a teacher, or the server that hands out assignments. It decides
   who can turn a reference back into a problem, and how keys are rotated.
2. **Should assessment mode block untrusted input by default?** Blocking stops
   simple auto-fill scripts, but can lock out assistive tools. The proposal is
   to record by default and let teachers turn blocking on.
3. **Step feedback in assessments:** check steps at sync (proposed), use a
   lightweight equivalence check, or keep live checking with the solver?
4. **Do the "probably" rows in "How a script gets in" hold?** Bookmarklets in
   Chrome for Android, storage shared between Chrome and installed apps on
   Android, and extensions in iOS home-screen apps all need checking on real
   devices.
5. **Is import-map `integrity` supported widely enough** to use as the second
   layer, or should the service worker check be the only one?
