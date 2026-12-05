# 07 Security

Status: proposal, for review. Nothing here is implemented yet.

## Summary

Students use math-blocks in the browser, often as a PWA that works offline.
Everything the browser has, the student has: the generator specs, the solver,
every value in memory, every byte in storage, and the source maps. This doc is
about what that means for grading generated problems in
[practice and assessments](06_infinite_practice.md), and how to stop cheating
scripts that can be shared widely without giving up offline use.

The design rests on five layers, each covering what the others can't:

| Layer                                  | Protects                         | Against                                                   |
| -------------------------------------- | -------------------------------- | --------------------------------------------------------- |
| Checking answers instead of storing them | Answers                        | Scripts that read answers from memory, the page or storage |
| A solver only in the service worker or on the server | Hints             | Hints taken without a record, and hints where they aren't allowed |
| Code integrity checks in the service worker | The app's code              | Scripts that swap cached code, from the PWA or a browser tab |
| Signed assignments                     | Data downloaded from the server  | Scripts that edit an assignment to make it easier          |
| Re-checking the attempt log at sync    | The record of what was done      | Scripts that forge scores                                  |

Hints cost points and can be turned off, so they need the most care. A hint
from math-blocks is always recorded before it is shown, and a teacher can turn
hints off across the whole app. The one thing an offline device can't
guarantee is that a hint record survives until the next sync; for that, the
server answers hint requests whenever the device is online, and an assignment
can require a connection for hints. The server is also the fallback whenever
the service worker isn't available.

What stays out of reach is code running in the page itself: browser extensions
and DevTools on desktop computers. Against those, the design makes sure there
is nothing stored to read and no solver a page can reach outside the hint
rules, and it relies on managed devices where the stakes are high.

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
- **Hints need the solver.** Wherever hints are on, the solver has to be on
  the device. The design keeps it out of pages, in the service worker, so that
  it can only be reached through rules.
- **Hints are recorded and cost points.** Every hint a student sees is
  recorded, and hint use lowers the score.
- **Hints can be turned off.** Some assessments allow no hints at all.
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
| Hint record     | The attempt-log entry the service worker writes before it shows a hint.                                  |
| Hint lock       | The service worker and the server refusing every hint request, from any page, while an assessment with hints off is active. |
| Witness         | Someone the student doesn't control who sees a record when it is made: the server, or a teacher's device. |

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
2. **Assessments don't need the solver** when hints are off (see "Keeping the
   solver out of pages").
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
| Hints                    | From the service worker or the server, recorded | Off, or on and costing points, as the signed assignment says; when off, the hint lock covers the whole app |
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
sanctioned use where hints are on. The rest depend on how the app is built.
Keeping the solver in the service worker and on the server (see "Hints from
the service worker or the server") closes the third to sixth for our copy.

## Scripts and their guards

| Script              | How it works                                                                                         | Guard                                                                                                                                                                                  | What's left                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Answer reader       | Reads `answer`, `params` or `solution` from component state, the page or storage.                    | `verify` instead of stored answers. Student-facing state holds only the problem; params are discarded after generating; params IDs never go in URLs, the page or storage.              | Nothing to read.                                                                                                |
| Seed replayer       | Reads the seed ID and calls the published `fromId` to recompute the params, and so the answer.       | Students see an encrypted reference, not a seed ID. The saved state is the problem itself, so a reload doesn't need the seed.                                                         | Capturing the seed at the moment of generation, which means hooking a minified bundle that changes every build. |
| Auto-solver         | Reads the problem from the page, solves it, and shows or fills in the answer.                        | The solver lives only in the service worker and on the server, which answer only within the hint rules; no globals to call.                                                       | A script can bundle its own solver and read the accessible MathML. That is Photomath with less friction; accepted. The accessibility tree stays. |
| Auto-filler         | Types the answer with synthetic events, or calls the editor's imperative API.                        | In assessment mode the editor records events whose `isTrusted` is false, programmatic input and pastes in the attempt log, and can ignore them (see the accessibility note below).  | Extensions using `chrome.debugger` can send trusted events, but the browser shows a warning bar while they do.   |
| Reroller            | Changes the seed or reloads until it gets an easy problem.                                           | The seed comes from the assignment, not from the URL or storage. Problems are saved when first generated, so a reload gives the same set; any regeneration is logged.                 | Nothing useful.                                                                                                 |
| Answer sharing      | A posted list of answers for an assignment.                                                          | Each student gets different numbers, with the same variant at each index, so the set stays fair and a shared list doesn't apply.                                                       | Nothing useful.                                                                                                 |
| Cache poisoner      | Replaces a cached chunk or page in Cache Storage, from the PWA or a browser tab, so the app loads modified code from then on. | The service worker checks every cached response against hashes built into its own script before serving it.                                                     | Code changed in memory by an extension with `chrome.debugger`; out of scope.                                    |
| Assignment tamperer | Edits a downloaded assignment in IndexedDB: easier variants, smaller ranges, or the same salt for every student. | Assignments are signed on the server; the app checks the signature before using one.                                                                              | Nothing, while the checking code is protected by the service worker.                                            |
| Hint launderer      | Deletes or replaces hint records in storage, so hints don't cost points.                            | Every record carries the running hint count and the previous record's hash, encrypted, so removing a hint breaks every later record. Records go to the server whenever there's a connection, and an assignment can require a connection for hints. | Rebuilding the whole log, which means reverse engineering one build.                                            |
| Attempt reset       | Needs no script: the student clears the site's data in the browser settings, which removes the whole log, and redoes the attempt. | Clearing site data also removes the assignment, so redoing it needs a new download, and a connection. The server continues the existing attempt across downloads, keeping the records it already has. | Hints taken offline since the last sync. Hints that need a connection, or a check-in with a teacher's device, close this. |
| Practice-mode oracle | Needs no script: the student opens practice mode, or a page that solves typed-in problems, and enters the assessment problem. | The hint lock: while an assessment with hints off is active, the service worker and the server refuse every hint request, from any page.                                     | Other apps and devices; accepted.                                                                               |
| Score forger        | Edits the score or progress in storage.                                                              | Store the attempt log, not a score; the score is computed from it. When the device syncs, the server or the teacher's app re-checks the log with `verify`.                            | With no sync at all, a forged local score. Its stakes are low because nobody else relies on it.                 |

**Accessibility comes first.** Some assistive tools, such as switch access
software and some dictation extensions, enter text with synthetic events or the
editor's API. Assessment mode should therefore record that input in the attempt
log rather than block it, unless a teacher turns blocking on, and an
accommodation setting turns blocking off for a student. The accessible MathML
stays in every mode.

## Keeping the solver out of pages

The solver lives only in the service worker and on the server (see "Hints from
the service worker or the server"), so no page loads it. That also means the
page can't use the solver for grading. Today the page would need it: `@math-blocks/grader` depends on
`@math-blocks/solver`, and `checkStep` solves both steps and compares the
results. Its result even includes the answers (`answer`, or `prevAnswer` and
`nextAnswer`), so `checkStep(problem, problem)` returns the problem's answer.
Four changes remove that need.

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
- **Live step checking in the service worker or on the server.** The page
  sends a step and gets back only "equivalent" or not, and whichever answers
  counts and records each check. This gives live feedback, but each check is a
  small answer oracle, so it suits assessments where that's acceptable.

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

### Enforcing it

- No page imports the solver. The service worker's own bundle includes it.
- A CI test bundles each page entry point (an esbuild metafile is enough) and
  fails if any module from `packages/solver` appears in it.
  `no-restricted-imports` lint rules cover `packages/grader/src/verify/` and the
  generator's runtime files. Without these, one stray import brings the solver
  back into a page.

This doesn't stop a script that brings its own copy of the solver. It means a
script can't use ours outside the hint rules, and it keeps the pages' bundles
small. For simple problems it barely matters, since solving `a(x + b) = c`
takes a few lines; it matters more for factoring, systems and simplifying, and
for keeping worked solutions out of reach.

The same goes for guessing. `verify` runs on the device, and answer domains are
small, so a script could try every answer with its own substitution. Checks made
through the app go through the service worker, which counts attempts and
records them; a script doing its own substitution is the bring-its-own-solver
case.

## Hints from the service worker or the server

The solver, and the generator, live only in the service worker's code and on
the server. Pages ask for hints and submit steps, and whichever answers decides
what to give back. The service worker is, in effect, the offline copy of the
server's API.

### Same URLs, two answerers

The page always sends its requests to the same URLs, such as `POST /api/hints`
and `POST /api/steps`, and doesn't need to know who answers:

- **With the service worker in control,** it intercepts the request and either
  answers on the device or forwards it to the server.
- **Without it** (on a first load, after a hard reload, when it's been turned
  off, or when the site can't store data), the request goes to the server,
  which answers.

Both run the same hint-service module, which works in a service worker and in
Node, so the rules can't drift apart.

### Who answers

|                                       | Online                                                                                         | Offline                                                       |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Service worker in control             | The server, through the service worker, so the hint is witnessed (proposed default); or the service worker itself | The service worker; records reach the server at the next sync |
| No service worker, or no storage      | The server, which records everything itself; the app works like an ordinary online app        | Hints and step checks are unavailable, and assessments can't start |

If the server answers whenever the device is online, the service worker only
ever answers offline, and the window for hiding hints shrinks to time actually
spent offline. This keeps offline use while getting most of what "hints
require a connection" gives.

### The rules

Whichever answers applies the same rules:

- **Assigned problems only.** The service worker generates assigned problems
  itself, and the server issued the assignment and its salts, so both know
  which problems are real. The page asks for "a hint for problem 3", not
  "solve this tree".
- **Generated problems only, in practice.** Practice problems are generated on
  the device, so a request includes the problem's seed ID, which students see
  in practice. The service worker or the server regenerates the problem from
  it to confirm it's real, so the hint service never becomes a general solver.
- **Equivalent steps only.** Hints depend on the student's current step, which
  comes from the page. Whichever answers runs `checkStep` and only gives a hint
  when the step is equivalent to the assigned problem. Otherwise a script could
  pass any equation off as its current step.
- **One step at a time,** and only when the signed assignment allows hints.
- **The record before the hint** (see "Hint records and scoring").
- **The hint lock** (see "When hints aren't allowed").
- Requests that pages make for the solver's own files (`fetch`, `new Worker()`)
  go through the service worker, which refuses them.

A dedicated Web Worker gives none of these guarantees: a page script can start
its own copy from the same URL and talk to it directly.

### The server's side

- **Logins and rate limits.** Every request is tied to a signed-in student, and
  limited in how often it can be made, so the endpoint can't be farmed for
  answers.
- **Signed receipts.** When the server answers and the device has storage, it
  returns a receipt signed with the server's key, holding the hint counts and
  the sequence number. The service worker adds it to the attempt log, so
  records from both answerers form one chain, and the server can match them at
  sync. Records the server saw directly are authoritative.
- **Costs.** The solver runs on the server (CPU and latency), and the rules
  exist in two runtimes. Sharing one module keeps the second cost small.

### Is the fallback a weakness?

No. A script can force the fallback, with a hard reload or by unregistering the
service worker, but that sends everything to the server, the hardest place to
cheat. Forcing it costs the student offline use and gains them nothing. The
rule is that nothing falls back to a weaker mode; the server is a stronger one.
Loading the solver in the page stays ruled out.

### Against each approach

| Approach                | Effect                                                                                                   |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| Bring its own copy      | No change: the solver is public on npm.                                                                   |
| Use the hint UI         | No change: sanctioned use, now with rules a script can't skip by calling the solver directly.            |
| Load our chunk          | Mostly closed: the service worker refuses to serve it to pages. A page that bypasses the service worker can still fetch it from the server. |
| React internals         | Closed for the solver: component state only holds hints that were shown.                                 |
| Bundler registry        | Closed for the solver: it isn't among the page's modules.                                                |
| Patch built-ins         | Only captures hint messages, which the rules already limit.                                              |
| Rewrite the code        | Covered by the code integrity checks.                                                                    |

A script can still send the same messages the app sends; the rules limit what
that gets it to what the hint button would give.

### Limits

- **The code is still public.** A hard reload (Shift+Reload) loads a page
  without the service worker, and its requests then go straight to the server,
  which serves the solver like any other file. Userscript managers can also
  fetch files from other sites, and the solver is on npm.
- **Sometimes there is no service worker:** on the first load, after a hard
  reload, and in some private browsing modes. Online, the server answers
  instead. Offline, hints and step checks are unavailable, and assessment mode
  shows "reload to continue" or "connect to continue". Nothing may fall back
  to loading the solver in the page, or a script could force that fallback.
- **Students can turn it off.** DevTools can bypass or unregister the service
  worker, clearing site data removes it, and browser settings can stop a site
  from storing data at all, which also blocks IndexedDB. The same rule covers
  all of these: online, the server answers and holds the attempt itself;
  offline, the features are unavailable. Before starting an assessment, the app
  checks for the service worker, storage and a connection, and says what to
  change if it can't run.
- **Slower first hints.** The browser stops an idle service worker after about
  30 seconds, and the next hint starts it and loads the solver again.
- **More complexity:** service worker updates and lifecycle, module support in
  service workers (not universal), and harder debugging.

A side benefit: the solver runs off the main thread, so a long simplification
doesn't freeze the editor.

## Hint records and scoring

Hints cost points, so getting a hint without a record is worth a script's
effort.

**The record comes first.** If showing a hint and recording it were separate
steps, a script could call the first and skip the second. The service worker
writes the hint record, then returns the hint. Our solver has no other way out,
so a hint from our code always leaves a record.

**Only a witness makes a record fully trustworthy.** Every storage location the
service worker can use, page scripts can use too. A non-extractable WebCrypto
key stored in IndexedDB can't be exported, but page code can still use it.
Anything the device makes by itself, a script on the device can remake.
Re-checking at sync verifies answers, but on its own it can't prove that a hint
wasn't taken. A record can only be fully trusted if someone the student
doesn't control saw it when it was made.

What helps, from most to least effective:

1. **Send records to the server whenever there's a connection.** Once the
   server has a record, the device can't take it back. School devices are
   often online, which keeps the window for hiding hints small.
2. **Answer from the server whenever the device is online** (see "Who
   answers"). The server records the hint, returns a signed receipt, and only
   then is the hint revealed. The service worker answers only offline.
   Beyond that, a teacher can **require a connection for hints** on an
   assignment, in the signed packet: hints that also work offline with weaker
   guarantees, or hints only online with strong ones.
3. **Track attempts on the server across downloads.** Clearing the site's data
   removes the whole log, but also the downloaded assignment, so redoing the
   attempt needs a new download, which needs a connection. The server doesn't
   start a fresh attempt: it continues the existing one, marked "local data
   lost after download N", and keeps every record it already has.
4. **Optionally, check in with a teacher's device.** For classrooms without a
   connection, each student's screen shows a QR code at the end of a session
   with the current hash of their log and their hint count, and the teacher's
   app scans them. At sync, the server checks that the log continues from that
   hash. QR codes work offline in both directions, so the teacher's device is
   a witness without a network.
5. **Carry the hint count in every record** (see "The attempt log"). This
   doesn't need a witness, but it turns hiding a hint from a short generic
   script into rebuilding the whole log for one build.
6. **Look for signals at sync.** For example, a student enters exactly the
   step a hint would have suggested, right after asking for a hint, with no
   hint recorded. This flags a case for a teacher; it proves nothing.

What remains is hints taken offline, with no check-in, and hidden before the
next sync by clearing the site's data and redoing the attempt. The first,
second and fourth measures are the ones that cover it.

**The hint penalty is computed from the log**, at sync and together with the
records the server already has, like the rest of the score. Because step
records carry per-problem hint counts, the penalty can be per problem, and
teachers can see where in a problem a student needed help.

## When hints aren't allowed

The layers that enforce it:

- The signed assignment says hints are off, and signing stops a script from
  turning them back on.
- The service worker refuses hint requests while that assignment is active.
- The server refuses them too, for every device the student uses: it knows
  which assessments are active, so its lock doesn't depend on any one device.
- Assessment mode only runs with the service worker in control, or online
  through the server.

**The gap that needs no script is practice mode.** If practice mode with hints,
or a page that solves typed-in problems (such as the demo's solver page), works
on the same device during an assessment with hints off, a student can open it
and enter the assessment problem. The fix is the **hint lock**: while such an
assessment is active, the service worker and the server refuse every hint
request, from any page. This only works because the solver lives in the service
worker and on the server; a solver loaded in a page can't be turned off
centrally.

What's left: other apps such as Photomath, other devices, and scripts that
bring their own solver, all of which are out of scope.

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

### What a service worker can't block

A service worker only sees network requests that its pages make. Most ways of
running a script never make one:

| How the script runs                                                  | Does the service worker see it?                                             | Can it stop it?                          |
| -------------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------- |
| Extension content scripts and userscript managers                   | No: the browser injects them, and files they `@require` are fetched by the extension | No                               |
| DevTools console                                                     | No                                                                          | No                                       |
| A bookmarklet with all its code inline                               | No: a `javascript:` URL runs without a fetch                                | No                                       |
| A bookmarklet that loads its code from elsewhere (`<script src>`, or `fetch` and `eval`) | Yes: requests from a page it controls go through it, including ones to other sites | Yes, but a Content Security Policy does this better |
| A script in a browser tab replacing cached files                     | Not the script, but the swapped files when they're served                  | Yes, with the integrity checks           |

### Content Security Policy

A strict CSP on every page blocks loader bookmarklets more reliably than the
service worker can, and helps against cross-site scripting in general:

- `script-src 'self'`, with hashes for any inline scripts, blocks scripts from
  other sites.
- No `'unsafe-eval'`, so code fetched as text can't be run with `eval` or
  `new Function`.
- `connect-src` limited to the app's own servers, so page code can't fetch
  anything else.
- Trusted Types, so injected HTML can't become script.

As far as we know, browsers run a bookmarklet's own code regardless of the CSP,
but the script elements, fetches and `eval` calls it makes are still checked.
That needs confirming in Chrome, Safari and Firefox. Extension scripts and the
DevTools console bypass the CSP.

The service worker's job here is to keep the CSP in place offline. Cached
responses keep the headers they were cached with, and the integrity checks stop
a script from swapping in a page without the header. Any response the service
worker builds itself, such as an offline fallback page, must add the CSP
header, or that page has none.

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
- hint results kept only as long as they're shown: the page holds the steps
  revealed so far, never a whole solution

None of these stop a person with dev tools. They stop a script from being
written once and working for long.

## The attempt log

The record of an attempt is a log, not a score. On the device, only the service
worker writes it, adding the server's signed receipts for requests the server
answered. When the device can't store data, the server holds the whole
attempt. The log holds:

- each problem, as a Semantic tree
- each step and answer the student entered, so `checkStep` and `verify` can
  re-check them at sync
- each hint shown, written before the hint is revealed
- focus changes, time per problem, and dummy records

### What each record holds

Every record, whatever its kind, has the same structure, inside the
encryption:

- the kind of record, the problem index, and its content (a step or answer as
  a Semantic tree, a hint, a focus change)
- a timestamp, and how the entry arrived: typed with trusted events, pasted, or
  set programmatically
- **the hints used so far on this problem, and in the whole attempt**
- a sequence number, and **the hash of the previous record's encrypted bytes**

So the log is one chain, and every step after a hint confirms it.

### Encryption and batches

- Records are encrypted to a server public key (as references are). The device
  can write records but never read them back.
- Records are written in batches on a timer. Each batch is encrypted as one
  block of fixed size, holding several records, and dummy blocks fill quiet
  periods. A script sees identical blocks at regular intervals: not which
  records are hints, not their sizes (hint records are much smaller than most
  steps), and not when a hint was asked for.
- A side benefit: the log holds a student's work, and encryption keeps it
  private from anyone else who uses the same device.

### Why the chain holds

The service worker keeps the running hint count between records in IndexedDB,
which page scripts can edit too. It doesn't need protecting on its own,
because any change to it shows up at sync:

- **Lower the counter and leave the hint record:** the hint record says "hint
  3", and the next step says "0 hints". The server sees the mismatch.
- **Delete the block with the hint record as well:** the previous-record hash
  inside the next block no longer matches. Every later block is encrypted, so
  the script can't fix those hashes without re-creating each record.
- **Re-create everything after the gap:** the script can't decrypt the old
  records, so it would have to rebuild every later step from what it saw the
  student type, in the right format, for that build. That is reverse
  engineering one build, not a script that works for everyone.

This differs from signing the log on the device, which was left out: the chain
lives inside records the device can't read, so a script can't recompute it,
only replace everything after a point.

### Scoring and sync

The score, including the hint penalty, is computed from the log with `verify`
and, at sync, `checkStep`. On sync, the server or the teacher's app runs the
same checks on the same log, which catches forged scores without needing a
server to grade in the moment, and checks the chain for gaps and mismatched
counts. The input and timing details are signals for a teacher to read, not
automatic penalties. The hint penalty is the exception: it is part of the
score. A script that brings its own solver never shows up in the hint log.

### Accidental loss

Browsers can delete a site's storage on their own when the device runs low on
space, which would lose an honest student's offline work. The app calls
`navigator.storage.persist()` to ask the browser not to. Chrome grants it to
installed PWAs; Safari has its own rules, including removing data from sites
that haven't been used for a while. This doesn't stop a student clearing data,
but it makes a lost log more likely to be deliberate.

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
- Serve every page with a strict Content Security Policy (see "Content
  Security Policy").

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
- A hint-service module, `@math-blocks/generator/hint-service`, that runs in a
  service worker and in Node, hosts the solver and generator, and answers hint
  and step requests within the rules: assigned or generated problems only,
  equivalent steps only, one step at a time, hints only when allowed, the
  record before the hint, and the hint lock.
- A service worker entry point, `@math-blocks/generator/service-worker`, that
  intercepts the hint and step URLs, answers with the hint service or forwards
  to the server, and writes the attempt log: chained records in fixed-size
  encrypted blocks, plus the server's receipts.
- A server, where there is one: the same URLs, answered with the hint service;
  logins and rate limits; the server-side hint lock; signed receipts; attempts
  tracked across downloads; records merged as they arrive; and checks of the
  chain at sync.
- Optionally, a check-in QR code on the student's screen, and a scanner in the
  teacher's app.
- Apps and the demo: a service worker plugin that checks cached responses
  against hashes built into the service worker, and a strict CSP.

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

// @math-blocks/generator/hint-service (service worker and Node)
handleHintRequest({ assignment, problemIndex, currentStep }): Promise<Hint | Refusal>;
handleHintRequest({ seedId, currentStep }): Promise<Hint | Refusal>; // practice
handleStepRequest({ assignment, problemIndex, step }): Promise<StepResult>;

// Both answerers serve the same URLs
// POST /api/hints, POST /api/steps
```

## Considered and left out

### WASM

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

### Patching the IndexedDB API

The app could replace `delete`, `clear`, `deleteDatabase` and the cursor
methods, wrap `put` so it can't overwrite records, and freeze the prototypes.
That only changes the app's own copies, and a script can get untouched ones in
a few lines:

- a same-origin `about:blank` iframe, whose `indexedDB` reaches the same
  databases
- a page on the same site that doesn't run the app's code, such as an image or
  a 404 page opened in a tab
- a worker started from a `blob:` URL (a CSP with `worker-src 'self'` blocks
  this one)
- an extension that saves the originals before the app patches them
- DevTools' Application panel, which needs no code

It would also get in the app's way, since migrations and dummy-record cleanup
need to delete. The chain inside the records covers what this was meant to.

### A separate checksum record

A record holding a checksum of the log, or the number of hints, is built from
data the device has, so a script that deletes a hint record rewrites the
checksum too, and clearing site data removes both. Carrying the hint count and
the previous hash inside every encrypted record (see "The attempt log") is the
version that works.

### WebAuthn signature counters

Authenticators keep a signature counter that page code can't reset, which
could witness each hint. But synced passkeys (Apple, Google) usually report the
counter as always 0, and a passkey prompt for every hint would be bad for
students.

## Plan

1. `verify` in `@math-blocks/grader/verify` for each kind of problem the
   generators produce, so grading never needs a stored answer.
2. The generator's runtime and authoring entry points, with the CI test and
   lint rules that keep the solver out of the runtime.
3. The service worker integrity plugin and a strict CSP, used by the demo.
4. The hint-service module, and the two places that run it: the service
   worker entry point (hints and steps within the rules, hint records, the
   hint lock) and the server (the same URLs, logins, rate limits and receipts).
5. Assessment support: salted seeds, `redact`, references, signed assignment
   packets, the chained and encrypted attempt log, sending records to the
   server when online, attempts tracked across downloads, and
   `navigator.storage.persist()`.
6. The editor's assessment mode in `@math-blocks/react`.
7. Deployment docs.
8. Optionally, the check-in with a teacher's device, if classes without a
   connection are common.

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
6. **Should hints that cost points require a connection by default?** It is the
   only way to be sure hint records reach the server, but it means no hints
   offline.
7. **Will math-blocks have a free-form "type any problem" mode** beyond the
   demo's solver page? The hint lock has to cover it.
8. **Is module support in service workers good enough** in the browsers that
   matter, and is the cold start on the first hint acceptable?
9. **How often are classes fully offline?** That decides whether the check-in
   with a teacher's device is worth its routine.
10. **How big are log blocks, and how often are they written?** Bigger and more
    frequent blocks hide more, at the cost of storage and battery.
11. **Should the server answer whenever the device is online,** or only when
    the service worker isn't available? Answering whenever online witnesses
    every hint taken online, at the cost of server load and latency.
