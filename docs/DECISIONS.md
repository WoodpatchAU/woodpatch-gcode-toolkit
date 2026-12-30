<!--
SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
SPDX-License-Identifier: MIT
-->

# Architecture decision records

One entry per decision: context, the decision, and its consequences. Entries are
never deleted. A reversed decision gets a new entry that supersedes the old one, and
the old one is marked as superseded.

Status values: **Proposed** (under review, not yet binding) · **Accepted** ·
**Pending** (proceeding on a stated default, isolated so it can be reversed) ·
**Superseded by ADR-NNNN** · **Amended by ADR-NNNN** (still binding, but part of it is
replaced; the amending ADR says which part).

---

## ADR-0001: Licence: elect the MIT arm of upstream's dual licence

**Status:** Accepted, 2026-09-22.

**Context.** Upstream webgcode is offered by Nicolas Raynaud under **MIT or AGPL-3.0**,
in a single licence file. Under a dual licence the recipient chooses. An earlier draft
of the programme plan assumed AGPL-3.0, with a separate MIT arrangement for internal
use. That split turned out to be unnecessary once the licence file was read directly.

**Decision.** Distribute this project under **MIT**.

- `LICENSE`: the MIT text verbatim, carrying both copyright lines (Nicolas Raynaud
  2016; this project 2026). The election is explained in `NOTICE`, never inside the
  permission notice.
- `LICENSE.txt`: upstream's own dual-licence file, **byte-identical and at its
  original path**. It arrived with the fork's history. A second copy (a planned
  `LICENSE.upstream`) was deliberately not added, because two files would give two
  answers to "which one is upstream's?". CI checks its SHA-256.
- `NOTICE`: upstream, author, fork point, the election, and the built-artefact rule
  (ADR-0009).

**Consequences.** There is no copyleft and no network-use source-offer obligation. A
visible "Based on webgcode by Nicolas Raynaud" credit is courtesy rather than a
requirement, and `@woodpatch/gcode-core` exports it as `ATTRIBUTION` so every surface
uses the same wording. The obligation that does remain is MIT's notice condition,
which ADR-0009 enforces mechanically. No CLA is needed (ADR-0008).

## ADR-0002: Copyright holder

**Status:** Accepted, 2026-09-24.

**Decision.** New work is `Copyright (c) <year> Promotional Notions Pty Ltd trading as
Woodpatch House & Garden`, which is the legal entity followed by its trading name. It
appears in `LICENSE`, `NOTICE` and each file's `SPDX-FileCopyrightText`. Upstream
files keep `Nicolas Raynaud`.

## ADR-0003: Stack

**Status:** Pending (proceeding on the default).

**Default.** pnpm workspace monorepo; TypeScript in strict mode; `core` has zero
runtime dependencies and runs in Node, browsers and workers; viewer on current
three.js; editor on CodeMirror 6; Svelte 5 components for host apps; a small Node HTTP
service for server-side estimates; Vitest; esbuild for package builds; Changesets for
releases.

**Isolation.** Host frameworks sit at the edge. `core`, `viewer` and `editor` are
framework-free, and only `svelte` depends on Svelte, so changing the host framework
replaces one thin package.

## ADR-0004: Repository name and home

**Status:** Accepted, 2026-09-22.

**Decision.** `chrisgrulau/woodpatch-gcode-toolkit`, a GitHub **fork** of
`nraynaud/webgcode`, so that the "forked from" relationship and the full upstream
history carry through. `main` is cut from upstream `gh-pages` HEAD (`d315a359`), tagged
`upstream-2025-09-18`. Upstream's `gh-pages` and `master` are left untouched.
`upstream` is kept as a git remote. History is never force-pushed.

_Moved 2026-09-27:_ the repository now lives at `WoodpatchAU/woodpatch-gcode-toolkit`, a
GitHub organization, after an owner transfer. It is still a fork of `nraynaud/webgcode`,
with its history intact. Old URLs redirect for git, but not for GitHub Pages: the
playground moved with it, to https://woodpatchau.github.io/woodpatch-gcode-toolkit/.

## ADR-0005: Park upstream under `legacy/`; licensing scope for it

**Status:** Accepted, 2026-09-24.

**Context.** Only about 1,000 lines of upstream (the parser, planner and viewer core)
matter to this project, and they are being rewritten rather than ported. The rest is
CAM, USB machine control and STM32 firmware. Upstream also vendors about 218 files of
third-party libraries in `webapp/libs/`, and about 70 of them carry no licence header.

**Decision.**

- The whole upstream tree moves under `legacy/` via `git mv` in one PR with no content
  edits, so `git log --follow` keeps working. `legacy/` keeps its internal layout, so
  the old simulator's relative paths and the Phase 1 harness still work.
- `legacy/` is **never built, linted, bundled, published or served**. It stays for
  one release as a reference and is then deleted. Git history and the
  `upstream-2025-09-18` tag preserve it regardless.
- **Licensing records** (`REUSE.toml`): upstream's own files are annotated
  `MIT OR AGPL-3.0-only`, © 2016 Nicolas Raynaud. The vendored libraries in
  `legacy/webapp/libs/**` are redistributed as received, each under its own licence.
  _Amended 2026-09-25:_ the Phase 0 placeholder `LicenseRef-legacy-vendored` is
  retired. A per-library audit ([`docs/legacy-libraries.md`](legacy-libraries.md): 38
  top-level entries grouped into 34 rows) records each library's real SPDX identifier:
  MIT, BSD-2-Clause, BSD-3-Clause, BSL-1.0, ISC, OFL-1.1, and MIT-or-BSD-3-Clause for
  RequireJS.
  - **Four Ace modes were removed**: `mode-r`, `mode-rdoc`, `mode-rhtml` and `mode-tex`.
    They are RStudio's contributions to Ace, under **AGPL-3.0-only** with no
    permissive alternative. Nothing loads them; the only mode upstream sets is
    `javascript`. This is a deliberate, recorded deviation from "as received". The
    files remain in history and at the upstream tag.
  - Flot's resize plugin is dual MIT/GPL, and **MIT is elected**. That's recorded as an
    election in the table.
  - With those two handled, every file in the tree is under a permissive licence.
  - One file can't be pinned down: `yenc.js`, whose author declared only "BSD" and
    shipped no text (`LicenseRef-yenc-BSD-unspecified`).

  The audit table is the single source (`tools/data/legacy-libs.json`). A generator
  writes both `REUSE.toml` and the doc, and CI fails if either drifts from the table.
  **The same check reads every covered file's header** and fails on a GPL-family
  notice that the table doesn't account for. That is how the four Ace modes should
  have been caught the first time, and it's mutation-tested. Nothing may be copied from
  `libs/` into the toolkit's packages without first checking that library's entry.

- The one planned consumer is `tools/legacy-harness.cjs`. It loads
  `libs/jsparse.js` (Chris Double, BSD-style licence per its header) at test time
  only.

**Alternative rejected.** Deleting `libs/` apart from `jsparse.js` now. That would
make the licensing trivially clean, but it breaks the legacy simulator, which Phase 1
needs to benchmark upstream rendering.

## ADR-0006: CI on GitHub-hosted runners, with no third-party actions

**Status:** Accepted, 2026-09-24.

**Context.** The repository's Actions policy permits only actions defined in the
owner's own repositories, pinned to full commit SHAs, so `actions/checkout` and
`actions/setup-node` are unavailable. The repository is public.

**Decision.**

- **GitHub-hosted runners only.** A self-hosted runner on a public repository would
  execute arbitrary fork-PR code on our own infrastructure.
- **No `uses:` steps.** Checkout is a few lines of `git`. Node and pnpm are downloaded
  by `.github/ci/setup-toolchain.sh` and verified against hashes **pinned in that
  file** (not against checksums fetched from the same server). Bumping a tool
  version means bumping its hash in the same commit.
- `permissions: contents: read`. Event values reach shell through `env`, never
  through `${{ }}` interpolation into script text.
- `reuse` and its dependencies, and what it takes to build it, are pinned by hash in
  `.github/ci/reuse-requirements.txt` and `reuse-build-requirements.txt`. _Until 2026-10-04 it ran as
  `pipx run 'reuse==6.2.0'`, version-pinned only; an external review asked for the
  hash pin (ADR-0039)._
- The jobs (`checks`, `reuse`, `provenance`) are the required status checks on `main`.
  Renaming a job means updating branch protection.

_Policy changed 2026-09-27:_ since the move to the WoodpatchAU organization, the Actions
policy also allows actions created by GitHub (still SHA-pinned, and third-party
actions are still blocked), so `actions/checkout` and `actions/setup-node` would now be
permitted. The decision stands, but **no actions is now a choice, not a constraint**:
plain `git` and hash-pinned downloads keep the trust surface to files we can read and
hashes we pin, and they don't depend on the policy staying as it is. The CodeQL default
setup GitHub runs on this repository is GitHub's own, not part of this CI.

## ADR-0007: Dependency supply-chain safeguards

**Status:** Accepted, 2026-09-24.

**Decision.**

- `minimumReleaseAge: 10080` in `pnpm-workspace.yaml`: no dependency version younger
  than 7 days is resolved. Most malicious npm releases are detected and pulled within
  that window.
- Dependency install scripts are blocked (pnpm's default). Each exception is listed
  in `allowBuilds` with the reason. The only one so far is `esbuild: false`: its
  script only swaps in a native binary for startup speed, and esbuild works without
  it.
- Exact tool versions: pnpm via `packageManager`, and reuse pinned in CI. The
  lockfile is always installed `--frozen-lockfile`.
- TypeScript is pinned to `~6.0` because `typescript-eslint` does not yet support
  TypeScript 7. Revisit when it does.

## ADR-0008: DCO sign-off instead of a CLA

**Status:** Accepted, 2026-09-24.

**Context.** A CLA was planned under the AGPL assumption, so that contributions could
be relicensed for internal use. Under MIT (ADR-0001), inbound and outbound licences
are the same.

**Decision.** Every PR commit carries `Signed-off-by:` matching its author
([DCO](https://developercertificate.org)). `.github/ci/check-dco.sh` enforces it in
the `provenance` job.

## ADR-0009: MIT's notice travels with built artefacts, enforced in CI

**Status:** Accepted, 2026-09-24.

**Context.** MIT's single condition is that its copyright and permission notice be
included in "all copies or substantial portions of the Software". For a browser
toolkit, the realistic way to break that is a bundler or minifier stripping the
header. The GitHub "forked from" badge is attribution, not a notice.

**Decision.**

- `scripts/build-package.mjs` prepends a `/*! … */` legal banner to every package's
  built entry. It is **generated from `LICENSE` itself**, so it cannot drift, and
  carries both copyright lines, the permission notice and the upstream credit.
- Every publishable package declares `"license": "MIT"` and ships `LICENSE` and
  `NOTICE`, copied from the root at build time.
- `scripts/check-package-licences.mjs` (CI, `checks` job) fails unless all of the
  following hold:
  - the manifest is right;
  - the copies are byte-identical to the root;
  - `npm pack` would include them;
  - the built entry starts with the banner;
  - the banner survives a **minified consumer bundle** under both of esbuild's
    legal-comment-preserving modes.
- The check requires the permission-notice text, not only the name "Nicolas
  Raynaud". The name also appears in `ATTRIBUTION`'s data, so a bare name grep would
  pass even with the notice stripped. A negative test confirmed this.

**Consequences for consumers.** Vite's production build drops legal comments by
default. Any app that bundles these packages must opt in (for example esbuild
`legalComments: 'inline'` or `'eof'`) and should grep its own build output the same
way.

## ADR-0010: The workspace root is not an ES-module package

**Status:** Accepted, 2026-09-24.

**Context.** With `"type": "module"` in the root `package.json`, Node loads
upstream's CommonJS/AMD files under `legacy/` as ES modules. `require()` then returns
a frozen module namespace, and the legacy harness fails when jsparse tries to set
`memoize`.

**Decision.** The root `package.json` has no `"type"`. Root-level ESM files use
`.mjs`, and CommonJS tooling uses `.cjs`. Packages under `packages/` declare
`"type": "module"` themselves.

## ADR-0011: The programme plan is not kept in this repository

**Status:** Accepted, 2026-09-24; ratified by the operator, 2026-09-26.

**Context.** The original plan asked for a copy of itself in the repo as
`docs/PLAN.md`. That plan is an internal document: it describes internal
infrastructure, business systems and commercial processes. This repository is public.

**Decision.** The plan stays internal and is **not** kept here. This file (the ADR log)
is the public record of decisions and their reasons, and the README describes status
and layout. The same rule applies to everything else committed here: package
descriptions, comments and docs name no internal hosts, systems or customers, and
refer to consumers only as "consuming applications". Customer G-code never enters
this repository or its history.

## ADR-0012: Characterisation goldens: what they record, and how big they may be

**Status:** Accepted, 2026-09-25 (operator chose "option C").

**Context.** Phase 2 rewrites upstream's parser. To show that every behaviour change is
deliberate, upstream's own output (bugs included) is recorded first, as _goldens_. A full
path for the large upstream samples would be about 46 MB (aztec alone is 34 MB), and
git keeps every version forever.

**Decision.**

- `tools/golden-legacy.cjs` runs upstream's parser and simulator (via
  `tools/legacy-harness.cjs`) over `fixtures/synthetic/` and `fixtures/upstream/`, and
  writes `fixtures/golden/legacy/**.json`. Each golden records:
  - the outcome (ok, or the thrown error's class);
  - upstream's reported errors;
  - its console output;
  - the simulator's bounding box and time;
  - the path, as compact tuples.
- **Size policy (option C).** A path of at most 10,000 segments is stored in full.
  Above that, the golden stores the summary, the first and last 200 segments, and a
  SHA-256 of the full canonical path. Any change to any segment is detected, and
  `--full <file>` prints the whole path locally for diagnosis. Total size is about
  590 KB, against about 46 MB for full paths.
- Numbers are rounded to 6 decimals and `-0` is normalised. NaN and ±Infinity are
  stored as strings, because upstream really produces them (R2).
- The worker `$` (what the live simulator ran) is the primary record. For synthetic
  cases, the jQuery-faithful `$` is also run and recorded only where it differs. Today
  that is R1 with `SIN`, exactly the root cause the plan identified.
- **CI regenerates every golden and fails on any difference**, so goldens change only
  through the reviewed generator. `tools/legacy-reference.test.cjs` checks the goldens
  against independently published reference measurements (error counts, bounding
  boxes, times) for all four upstream samples.

**Consequences.** Where upstream was right, Phase 2 must match these goldens; where it
was wrong, it must differ, and each difference is listed. Deleting or regenerating a
golden to make a test pass defeats the purpose, so the generator is the only writer.

## ADR-0013: Commit identity

**Status:** Accepted, 2026-09-25.

**Decision.** Keep the current commit identity. Squash-merges on `main` are authored by
the automation bot's GitHub no-reply address, and the branch commits' `Signed-off-by:`
lines keep the contributing role's address. Past history is not rewritten.

## ADR-0014: Phase 2 performance target is parse + interpret

**Status:** Accepted, 2026-09-26 (operator).

**Context.** The original target was "the 224k-line aztec sample parses in ≤ 2 s in
Node". Upstream already parses it in 1.4 s (ANALYSIS §9), so parse-only is barely a bar.

**Decision.** The target is **parse + interpret ≤ 2 s** for aztec_calendar.ngc on the
reference machine and pinned Node. After parcel 2a, the lossless tokenizer alone takes
about 0.84 s (872,824 tokens, 0 diagnostics), which leaves about 1.1 s for the
interpreter.

**Enforced in CI** (amended 2026-09-26, reviewer, toolkit #10). Absolute times on a CI
runner can't be compared with a target set on the reference machine, so CI checks a
**ratio**: core parse + interpret of aztec, divided by upstream's own parse of aztec, both
measured on the same runner in the same job (`node tools/bench-core.mjs --ci`). On the
reference machine the target is 2000 / 1379 ms = **1.45×**. After parcel 2c-1 the ratio is
about 1.3×, so the remaining budget is visible, and spending it fails the build.

_Measurement amended 2026-09-26 (toolkit 2c-2)._ The core's own time varies about ±10%
between measurements, because parsing aztec allocates about 2.6 million small objects and
the garbage collector's timing varies. Upstream's time is steady. So the gate:

- times each side in its own block, core first, with a forced collection before every
  run (`node --expose-gc`), keeping the minimum;
- retries a measurement that comes out over budget, up to 3 attempts, and fails only
  if all are over.

A real regression fails every attempt; noise rarely does. Every attempt is printed. The
lasting cure is fewer allocations: the path model (2d) avoids per-segment objects, and a
leaner token representation is the next lever if the budget stays tight.

_Ratcheted 2026-09-26 (reviewer, toolkit #11)._ The fast path never ran in 2c-2's first
cut: the G letter was missing from its table. The fix (203eab0) roughly halved the core's
time. The measurements:

| Where           | Before the fix | After       |
| --------------- | -------------- | ----------- |
| Locally (aztec) | about 1.6 s    | about 0.8 s |
| Locally (ratio) | —              | about 0.65× |
| CI (ratio)      | 1.38×          | 0.74–1.04×  |

The CI range is for near-identical code on different runners: upstream's own parse
alone ranged from 486 to 943 ms. So the ratio is less machine-independent than assumed
above.

The limit is now **1.2×**. That protects most of the gain and catches a slide back
towards the old 1.4×, without failing on runner variation. The cost is that on a
slow-ratio runner, a regression of up to about 15% can still pass.

A pass that needed a retry now prints a `::warning::` annotation, so creep shows on the
PR's checks and not only in a log nobody reads. The 2 s absolute target on the reference
machine is unchanged, and now has about 60% headroom.

## ADR-0015: Primary dialect is Masso G3, firmware v5.13

**Status:** Accepted, 2026-09-26 (operator).

**Decision.** The `masso-g3` dialect profile is built from Masso's published G-code
reference for **firmware v5.13**, the version in use. Every code on that list is either
implemented or produces a diagnostic, and none is silently ignored. A `generic` profile
sits alongside it. Masso differs from the LinuxCNC-style model in ways the core must
handle per dialect, not globally:

- Fanuc-style `M98`/`M99` subprograms rather than O-word `sub`/`call`;
- canned cycles G73 and G81–G83 only;
- G68/G69 coordinate rotation, G38.x probing and G54.1 extended offsets;
- machine-specific M-codes.

## ADR-0016: Cutter compensation is drawn uncompensated, with a warning

**Status:** Accepted, 2026-09-26 (operator).

**Decision.** In Phase 2, G41/G42 are recognised and tracked in the modal state, and
the path is drawn **uncompensated**. A warning on the G41/G42 line says so, and names
the D offset that was not applied. Real offset-path compensation goes on the roadmap.
CAM output rarely relies on controller compensation, and a clearly-labelled
uncompensated path is honest where a half-right offset would not be.

## ADR-0017: The lossless line model

**Status:** Accepted, 2026-09-26.

**Decision.** The syntax layer (`packages/core/src/syntax/`) keeps each line's exact
text and line ending. Tokens hold only spans into that text.

- `write(parse(x)) === x` for **any** input. It is property-tested on arbitrary
  unicode and on every fixture.
- Edits splice text into spans (`editLine`), so every untouched byte survives.
- Spans are UTF-16 code-unit offsets (what JavaScript strings and CodeMirror use).
- Lines are numbered from **1**. Upstream's golden files use 0-based `lineNo`, and the
  parity ledger (parcel 2f) maps between them.
- LF, CRLF and bare CR are all line breaks, and each line records its own. A leading
  BOM is recorded and stripped. The final line always exists, even when it's empty,
  which matches editors.
- The syntax layer is **letter-agnostic**. `A`, `D` and `E` are simply words, and
  whether they mean anything is for the dialect and the interpreter. A bad character
  or an unterminated comment is reported and skipped, and the rest of the line is
  still read. Upstream dropped the whole line (R7).
- Whitespace outside comments is insignificant, including inside a number, per
  RS274/NGC. Upstream did the same. `X1 0` reads as `X10`, with an info diagnostic
  because it's unusual.
- `X1e3` reads as `X1` then an `E3` word, as in RS274, with a warning that
  G-code has no exponent notation (R6).
- Parsing never throws. `editLine` throws only on programming errors (overlapping
  edits, or an inserted line break).

## ADR-0018: Expression rules are per-dialect data; LinuxCNC is the verified default

**Status:** Accepted, 2026-09-26.

**Context.** Controllers disagree about how expressions evaluate, and upstream matched
none of them on several points (ANALYSIS §3, N13–N15).

**Decision.** `packages/core/src/expr/` parses and evaluates expressions under an
`ExpressionRules` object, so each dialect profile (parcel 2e) picks its rules instead of
the core hard-coding them. The rules cover:

- precedence levels;
- equality tolerance;
- angle unit;
- MOD sign;
- ROUND halves;
- undefined named parameters;
- the maximum parameter number;
- the maximum nesting depth.

`LINUXCNC_RULES` is the default. **Each of its values was checked against LinuxCNC's
interpreter source, not recalled:**

| Rule                      | Value                                                         | Source                                                         |
| ------------------------- | ------------------------------------------------------------- | -------------------------------------------------------------- |
| Precedence                | `**` · `* / MOD` · `+ -` · `EQ NE GT GE LT LE` · `AND OR XOR` | LinuxCNC G-code overview, "Operators Precedence"               |
| Equality tolerance        | 1e-6, applied to **EQ, NE, GE and LE only**                   | `TOLERANCE_EQUAL` (`interp_internal.hh:89`); `execute_binary2` |
| GT and LT                 | **plain** `l > r` and `l < r`, with no tolerance              | `interp_execute.cc:156`, `:175`                                |
| Angle unit                | degrees                                                       | `sin(x·π/180)`, `asin(x)·180/π`                                |
| MOD                       | always positive                                               | `interp_execute.cc`: "always calculates a positive answer"     |
| ROUND                     | half away from zero                                           | `(int)(x ± 0.5)`                                               |
| Undefined named parameter | error                                                         | `interp_namedparams.cc:192`                                    |
| Numbered parameters       | 1–5601                                                        | `RS274NGC_MAX_PARAMETERS = 5602` is an array size              |
| Unary +/−                 | before any value                                              | `read_real_value`, `interp_read.cc`                            |
| NaN / ±∞ result           | error                                                         | `read_real_value`                                              |

A consequence worth knowing: for two values within the tolerance of each other but not
equal (say l = r + 5e-7), `EQ`, `GE`, `LE` **and** `GT` are all 1. That looks
inconsistent, but it's what LinuxCNC does. A tidier rule would not be faithful to the
controller, so a test pins the corner (reviewer, toolkit #9).

Evaluation never throws. Division by zero, domain errors, undefined or non-integer
parameters and non-finite results are diagnostics pointing at the responsible
sub-expression. Nesting beyond `maxDepth` (64) is a diagnostic rather than a stack
overflow, which fixes R1: its own example `[SIN[0]+10]` now simply evaluates to 10.

## ADR-0019: The interpreter's contract

**Status:** Accepted, 2026-09-26.

**Decision.** `packages/core/src/interp/` turns a parsed program into an ordered list of
`Step`s: linear moves, arcs, dwells, tool changes, spindle, coolant, pauses and the
program end.

- **Order of execution** within a line follows RS274/NGC as LinuxCNC documents it
  ("Order of Execution"), not the order the words are written. That includes **F
  before G20/G21**: `G20 G1 X1 F10` from G21 feeds at 10 mm/min, as in LinuxCNC
  (`execute_block` runs `convert_feed_rate` before `convert_length_units`). Controllers
  disagree on this line, so it's **dialect data** (`InterpreterRules.feedUnits`:
  `at-feed-step`, the LinuxCNC default, or `end-of-line`), and a line that changes units
  alongside an F word gets a **warning** either way. A redundant G21 in a CAM header
  doesn't warn. A feed set on an earlier line stays physically the same across a unit
  change, as in LinuxCNC. _Amended 2026-09-26 (reviewer, toolkit #10): the first draft
  used end-of-line units as the default, which is the opposite of LinuxCNC. Masso's
  behaviour is not yet known; see ADR-0015._
- **Positions are machine coordinates in millimetres.** Every move also carries the
  total work offset in force (coordinate system + G92/G52), so work coordinates are
  `position − offset`. G53, G10, G92 and coordinate-system changes then compose
  exactly, and a viewer can still draw in work coordinates.
- **Offsets live in LinuxCNC's parameter layout**, verified against its "Numbered
  Parameters" documentation. Programs that read or write them (`#5221` and so on) see
  consistent values:
  - G28 home #5161; G30 home #5181;
  - G92/G52 flag #5210 and offsets #5211;
  - active coordinate system #5220;
  - coordinate system _n_ at #5221 + 20(n−1).

  Values are stored in millimetres.

- **A line that can't be executed is reported, and its motion is skipped**, so the tool
  stays where it was (plan §4.2 item 4). That covers:
  - an unknown or not-yet-interpreted code;
  - two codes from one modal group;
  - a repeated word (N3);
  - a letter the dialect doesn't have (E: R6);
  - a syntax or evaluation error;
  - a feed move with no feed rate (upstream silently used 200 mm/min, N10);
  - axis words claimed by both a group-0 code and an explicit motion code.

  Upstream reported such lines and then moved anyway (N5, N6).

- **Words with no effect** on their line (`G1 X1 R5`) are a _warning_, and the line
  still runs. LinuxCNC treats this as an error. We're deliberately lenient, because the
  line's meaning is unambiguous.
- **G28/G30** rapid to the optional intermediate point, then to the stored position,
  for the named axes or for all of them. A program can't know the machine's real stored
  positions, so when it never set them (G28.1/G30.1) the machine origin is used, with
  an info diagnostic saying so.
- **Arcs are described, not resolved.** Each arc step carries its plane, direction, an
  I/J/K centre (absolute, machine coordinates) or a signed R, and P turns. Resolving
  the R-format centre and rejecting impossible arcs is the geometry layer's job
  (parcel 2d: R2). A centre-format full circle with no axis words is legal and runs,
  fixing R3.
- **Not simulated, and said so:**
  - cutter compensation (a warning; ADR-0016);
  - tool length offsets (info; no tool table);
  - coordinate-system rotation (a warning);
  - machine I/O M-codes (a warning).
- **Program end:** M2, M30 or a second `%` ends the program. Later lines aren't run, and
  one info diagnostic says how many were skipped (R8). The block-delete switch
  defaults to **on**, as on most controllers.
- **Diagnostics:** the interpreter reports its own findings (including expression
  errors). Syntax findings stay on the `Program`.
- **Recognised but deferred**, with an error that names the parcel:
  - canned cycles G73 and G81–G89 (2c-2), so a canned cycle is no longer drawn as a
    rapid plunge (R4);
  - O-words and M98/M99 (2c-3).

  Controller-specific tables are for the dialect profiles (2e).

**Performance.** aztec_calendar (224k lines) parses and interprets in about 1.68 s,
the minimum of 10 runs on the reference machine via `node tools/bench-core.mjs`,
against ADR-0014's 2 s target. The geometry layer (2d) has to fit in the remaining
headroom, so it will build its path model without per-segment objects.

## ADR-0020: Canned cycles follow LinuxCNC's source, with the dialect differences as data

**Status:** Accepted, 2026-09-26.

**Reference version: LinuxCNC 2.9.x** (stable, v2.9.10), per the reviewer on toolkit #11.
All of this ADR holds on the 2.9 branch and on master, except the peck distances below.

**Decision.** G73, G81, G82 and G83 (XY plane) are interpreted as LinuxCNC's
interpreter does them, from `interp_cycles.cc` (`convert_cycle_xy`, `CYCLE_MACRO`,
`convert_cycle_g73/g81/g82/g83`) rather than its prose docs. The docs say G73 ends at R;
the source retracts to the clearance plane.

- **Preliminary motion:** starting below R, Z rises to R once. Each repeat traverses XY
  (at the current height on the first repeat if above R, otherwise at the clearance
  plane), then rapids down to R.
- **Clearance plane:** R under G99. Under G98, the level when the run of cycles began
  (LinuxCNC `cycle_il`), raised to R if it was below. That level resets whenever an
  ordinary motion runs.
- **G90:** R and Z are work Z levels. **G91:** R is relative to that initial level, and
  Z is relative to R; X/Y step from the current position.
- **G81:** feed to Z, then rapid to clear. **G82:** the same, with a dwell. **G83:** feed
  Q, rapid out to R, then rapid down to `clearance` above the last depth, and repeat.
  **G73:** feed Q, then back off by `retract`, and repeat. Depths are counted from R.
- **Sticky values:** Z, R, Q and P carry over while the same cycle stays active. The
  first line of a cycle must have them.
- **Errors** (the line doesn't run): no R, Z, Q or P on a cycle's first line; R below Z;
  Q ≤ 0; zero feed; inverse-time feed; cutter compensation on; a plane other than XY;
  rotary axis words; a repeat count that isn't a positive integer.
- **G84–G89** are recognised and reported as not implemented. LinuxCNC has them; Masso
  doesn't.

- **G20/G21 inside a run of cycles** (amended 2026-12-28). LinuxCNC 2.9 rescales the
  position and the offsets on a units change (`interp_convert.cc`, `convert_length_units`),
  but not what the run keeps: the level where it began (`cycle_il`), Z (`cycle_cc`), R
  (`cycle_r`) and Q (`cycle_q`), which `interp_cycles.cc` then reads in the new units.
  That is from its source, not a run; what Masso does isn't known.
  - The preview draws those heights unchanged, and warns on every such cycle line
    (`SEMANTIC_CYCLE_UNITS_CHANGED`).
  - The units conversion (ADR-0034) refuses the program on every controller: in one unit,
    it would move differently from the original. G80 before the change, and the whole
    cycle again after it, converts.
- **G90/G91 inside a run of cycles** (amended 2026-12-29). The preview reads an R or Z kept
  from the other distance mode in the mode of the line that reuses it, as LinuxCNC does.
  Where the dialect's `cycleRAcrossModes` (ADR-0034) isn't `same-number`, that's a guess,
  so each such cycle line warns (`SEMANTIC_CYCLE_MODE_CHANGED`).

LinuxCNC's two worked G81 examples (absolute, and incremental with L3) are tests,
checked move for move against its documentation.

**Controller differences are `InterpreterRules`** (the dialect profiles in 2e pick them):

| Rule                        | LinuxCNC (default)          | Masso G3 (docs and the 2026-09-26 machine test) |
| --------------------------- | --------------------------- | ----------------------------------------------- |
| `dwellUnits` (G4 and G82 P) | seconds                     | **milliseconds**                                |
| `cycleRepeat`               | `L`, stepping X/Y under G91 | **`K`, at the same position**                   |
| `g73Retract`                | 0.254 mm (0.010 in)         | **1.0 mm**                                      |
| `g83Clearance`              | 0.254 mm                    | not documented; the default applies             |

The machine test confirmed Masso's G83 retracts to R between pecks and ends at the
initial Z under G98, as modelled.

**LinuxCNC 2.10 differs on the peck distances.** In 2.9, `G83_RAPID_DELTA` (0.010 in,
0.254 mm under G21) is used for both G73 and G83. On master (2.10; commits c9759fc1b1
and 6dd181d7be):

- the defaults become 1 mm on a metric machine and 0.050 in on an inch one
  (`rs274ngc_pre.cc`);
- they can be set by INI `G73_PECK_CLEARANCE` / `G83_PECK_CLEARANCE`;
- they can be set per block by a **D word**.

A 2.10 profile must set `g73Retract`/`g83Clearance` itself rather than inherit 0.254.
It also needs D read as the peck distance on G73/G83; today D there is an unused word.

---

## ADR-0021: Subprograms and program flow

**Status:** Accepted, 2026-09-26.

**Reference version: LinuxCNC 2.9.x.** The 2.9 branch was checked against master.

- They agree on everything this ADR relies on: control-flow labels scoped per sub
  (`sub#label` in `read_o`), #1–#30 handling, and named-parameter scoping.
- The call limit is the same 9. 2.9 increments `call_level` and then refuses at 10;
  master checks `call_level + 1 >= 10` before incrementing.
- Master adds checks this doesn't depend on: stricter nested-definition errors inside a
  called file, and no forward-seek in a called file.

**Decision.** LinuxCNC's O-word flow and Masso's M98/M99 subprogram files are both
interpreted. They follow LinuxCNC's `interp_o_word.cc` and `interp_read.cc` where the
source and the docs (`o-code.adoc`) differ. Which one a controller has is dialect data.

**O-words (LinuxCNC).** `sub`/`endsub`/`return`/`call`, `if`/`elseif`/`else`/`endif`,
`while`/`endwhile`, `do`/`while`, `repeat`/`endrepeat`, `break`/`continue`.

- **Structure is matched once, up front** (`buildFlowIndex`), not by seeking through the
  file at run time as LinuxCNC does. The index is built the first time the interpreter
  meets an O-word, so a program without O-words pays nothing.
- **Scope:** subroutine labels are global across all loaded files. Control-flow labels
  are local to the subroutine body, or the main program, they're in. Labels are
  normalised: `o0100` is `o100`, and `<My Sub>` is `<mysub>`.
- **Calls:** up to 30 arguments go into #1–#30, and **the unpassed ones are zeroed**.
  2.9's `read_o` says "zero the remaining params", and `execute_call` copies all 30, so
  `o<sub> if [#3 EQ 0]` reliably detects a missing argument. The caller's #1–#30 are
  restored on return. Parameters above #30 are global. _Corrected in review: the first
  cut kept the caller's values (reviewer, toolkit #12)._
- **Named parameters** are local to a call unless their name starts with `_`. That was
  already true of the main program.
- **Return values:** `endsub [v]` or `return [v]` sets `#<_value>` to v and
  `#<_value_returned>` to 1. With no value, both are set to 0 (2.9 `read_o`). They are
  not cleared at a call. Both are predefined (0 before any call) and read-only.
- **Truth:** a condition is true when non-zero. An `elseif` is evaluated whenever
  it's reached, even after an earlier branch ran: `read_o` skips evaluation only for
  other labels, so `[1/0]` there stops the run. A do loop's closing `while` is still
  evaluated after `break`.
- **A `repeat` count rounds half to even** (`round_to_int` is `nearbyint`), so
  `[2.5]` is 2 passes. 0 or less skips the body.
- **Forward calls:** a sub may be called before its definition in the main program. The
  docs forbid it; the source allows it (`control_back_to` step 3).
- **Definitions are skipped** in normal flow and run only when called. Flow reaching a
  definition already recorded is an error, and the run stops. That covers a definition
  after a forward call to it, or one inside a loop: 2.9's `control_save_offset` gives
  "sub … found in illegal location".
- **Other words on an O-word line are an error,** and the run stops. 2.9's `read_o`
  allows "nothing … except comments": "Unexpected character after O-word".
- **A failed call stops the run,** because 2.9 aborts: a subroutine that can't be
  found, a call nested too deep, more than 30 arguments, or an argument that can't be
  evaluated. Drawing on would show a path the machine won't take. _Corrected in review;
  the first cut skipped the call and carried on._
- **Structure errors stop the run.** Carrying on would run code that should be
  skipped, or skip code that should run. The errors are nested definitions, unmatched
  or reused labels, `else` after `else`, unclosed blocks, and `break`/`continue` outside
  a while or do loop. So does a missing or unevaluable condition, and an M99 ending an
  O-word sub.
- **Where we're stricter than 2.9:** it lets some of these pass, such as `else` after
  `else`, an unclosed `if` whose branch is true, and a `return` with the wrong label. A
  preview that flags them is on the safe side.
- **Not yet interpreted:** `o[expr]` label indirection, which the tokenizer doesn't
  read, and Python O-word subs.

**Subprogram files.** The core never reads files. The caller passes
`resolveProgram({ kind, name })`, which returns the file's text or `undefined`.

- The call is synchronous: an async caller fetches first.
- Each file is asked for once and parsed once.
- LinuxCNC `o<name> call` asks for `o-word:<name>` and runs that file's `o<name> sub`.
- Masso `M98 P<n>` asks for `m98:<n>`: the number with no leading zeros, which is the
  Masso rule for file names.
- A missing file, or a resolver that throws, is reported, and the run stops. That's
  what a failed call does on both controllers; Masso "enters Feed Hold".
- Steps and diagnostics from a file carry `file` (the resolver's name) and that file's
  own line numbers. `file` is absent for the main program, so existing consumers see no
  change.

**M98/M99 (Masso).** `M98 P<n> [L<runs>]` runs file n, L times (default once; `L0`
doesn't run it). #1–#30 are shared with the caller, not saved; named locals start
fresh, as in 2.9. The call runs after the rest of its line. M99 returns. A file that
ends without M99 returns with a warning. `%` is tracked per file, so a `%`-wrapped
subprogram file doesn't end the program.

- In the main program, M99 ends the drawing with a warning. LinuxCNC ends there unless
  configured to loop; Masso is untested.
- Under LinuxCNC rules, `M98 P<n>` means a numbered `O<n>` block in the same file (Fanuc
  style). That's reported as not interpreted yet, and the line is not run.

**Two kinds of limit, reported differently:**

| Limit                      | Whose            | Value                                         | Message                       |
| -------------------------- | ---------------- | --------------------------------------------- | ----------------------------- |
| `subprograms.maxCallDepth` | the controller's | LinuxCNC 9, Masso 5                           | stopped: fails on the machine |
| `limits.maxCallDepth`      | ours (resource)  | 64                                            | stopped: too large to process |
| `limits.maxLoopIterations` | ours             | 1,000,000 (while, do, repeat, M98 L)          | stopped                       |
| `limits.maxBlocks`         | ours             | 20,000,000 (each canned-cycle repeat counts)  | stopped                       |
| `limits.maxSteps`          | ours             | 2,000,000 steps: this is what bounds memory   | stopped                       |
| `limits.maxDiagnostics`    | ours             | 10,000; beyond that they're counted, not kept | a closing note                |
| `limits.maxPecks`          | ours             | 10,000 per G73/G83 hole                       | line refused                  |

- **LinuxCNC's 9:** `INTERP_SUB_ROUTINE_LEVELS` is 10, but it counts the main program.
  `enter_context` refuses when `call_level + 1 >= 10`. A test runs 9 levels and refuses
  a 10th.
- **Masso's 5** is from its manual ("up to 5 levels of sub-program nesting"). It isn't
  tested on the machine yet, so it goes on the next machine test sheet.
- The resource limits are `InterpretOptions.limits`, so a server can tighten them.
- Canned-cycle repeats (`L`/`K`) now count against `maxBlocks` before any motion is
  built, so `G81 … L1000000000` can't exhaust memory.
- **The G73/G83 peck loop could fail to terminate** (reviewer, toolkit #12; the code
  came from #11). With a Q below the float resolution of the depth, `d -= Q` stops
  changing d. The peck count, ceil(depth / Q), is now worked out up front. Over
  `maxPecks` the line is refused, the loop in `cycles.ts` is also bounded by the count,
  and the line's steps are checked against `maxSteps` before any are built.
- `maxSteps` and `maxDiagnostics` close the remaining memory route. A loop body of 19
  lines over a million iterations would otherwise exhaust memory long before
  `maxBlocks` tripped.

**Found on the way: a sign before a parameter, bracket or function.** `X-#1`, `X-[…]`,
`X+SIN[…]` and `X--#1` are values in LinuxCNC (`read_real_value` negates what follows).
The 2a tokenizer rejected them, and subroutine code uses them constantly. The tokenizer
now reads them as an expression whose span includes the sign; the expression parser
already handled a leading sign. The lossless property is unaffected.

**The R8 O-word fixtures** now differ from upstream deliberately.
`r8-o-word-sub.ngc` draws its move to X10 with no diagnostics; upstream gave three
"did not understand line" errors and drew nothing. `r8-program-number.ngc` reads its
`O1000` without complaint. Tests pin both against the legacy goldens.

---

## ADR-0022: Arcs are resolved and validated as LinuxCNC does; the path model

**Status:** Accepted, 2026-09-26.

**Reference version: LinuxCNC 2.9.x.** The logic of `arc_data_ijk`, `arc_data_r` and
`find_turn`, and the tolerance constants, are the same on the 2.9 branch and on master.
Several function signatures moved to enum classes on master; the substance didn't
change.

**Decision: arcs.** Every G2/G3 is resolved to a centre, a start radius, an end
radius and a signed sweep. The code is `interp/arcs.ts`, transcribed from
`interp_arc.cc` (`arc_data_ijk`, `arc_data_r`) and `interp_find.cc` (`find_turn`). An
arc the controller would refuse is reported, and the line doesn't run: the tool stays
where it was.

- **R format.** The centre is on the chord's perpendicular bisector, and a negative R
  takes the major arc.
  - A radius that can't reach the end point is an error (R2: upstream drew nothing and
    said nothing). There's a 0.00005 in (0.00127 mm) allowance, and a near-semicircle is
    snapped.
  - An end point equal to the start is an error.
  - An arc with no in-plane axis word is an error: a full circle can't be given by R.
- **Centre format.** An arc with no axis words is a full circle (R3: upstream dropped
  it). A centre on the start or end point is an error.
- **Radius mismatch** between start and end, as `arc_data_ijk` judges it:
  - over 100× the tolerance is always an error;
  - over 1× the tolerance is an error only if the mismatch also exceeds 0.1% of the
    radius.
  - The tolerance is 0.0283 mm, or 0.00283 in for inch programs. Units are the
    program's, as in LinuxCNC.
  - An accepted mismatch is a spiral: the radius changes evenly with angle, which is
    how LinuxCNC's planner moves.
- **Sweep: the path the machine cuts** (corrected in review, toolkit #14). The first
  cut used the interpreter's `find_turn`. In 2.9 that only feeds arc length and inverse
  time. The motion planner's `pmCircleInit` (`_posemath.c`) decides the path cut, so
  `motionSweep` transcribes it:
  - the angle between the start radius and the end radius, projected and scaled, taken
    the long way round when (rTan × rEnd)·normal < `CART_FUZZ` (1e-8);
  - **a FULL circle when the start and end, projected onto the plane, are within
    1e-8**. That's the case after incremental moves that return to the start with
    rounding noise, where `find_turn` gave a sweep of zero and drew nothing;
  - `CIRCLE_FUZZ`/2 for an angle of exactly zero;
  - 2π for each extra turn.
- **One deliberate numerical difference:** the angle is computed as
  atan2(|cross|, dot), not acos(dot / r²). They're the same angle, but acos rounds to 0
  for a 10 mm chord at radius 1e14, which would make it a 50 km arc. `find_turn` is kept
  and exported; away from the fuzz a test holds the two equal.
- Positive sweep is counter-clockwise from the plane's first axis to its second (XY, ZX,
  YZ). P within 0.001 of a whole number is accepted and rounded (2.9 `interp_check`).
- **Word checks from 2.9's `convert_arc`,** each refusing the line:
  - a centre word for another plane (K in G17);
  - a missing centre word under G90.1 (under G91.1 it's 0);
  - a G2/G3 with no I/J/K/R, even with no axis words.
- **Fail-closed, and finite.** Every tolerance check asks "is it within?", so a NaN
  refuses the line. Non-finite values (e.g. a G20 overflow of x25.4) are refused, for
  arcs (`SEMANTIC_ARC_NOT_FINITE`) and straight moves (`SEMANTIC_NOT_FINITE`).
- **R0,** or any R below the radius tolerance, is refused. 2.9 takes asin(0/0) and
  moves on a NaN arc; that would break the no-silent-NaN rule.

**The step shape changed** (pre-1.0; see the changeset). An arc step now always has
`centre`, and adds `radius`, `endRadius` and `sweep`. The old `centre: null` and signed
R radius are gone. Consumers get resolved geometry and never redo the maths.

**The tolerance is dialect data** (`InterpreterRules.arcTolerance`), because
controllers differ a lot. LinuxCNC refuses a 0.5 mm mismatch on a 10 mm radius, but
Masso accepted exactly that in the 2026-09-26 machine test. Masso's real limit is
unknown and is on the machine-test backlog. Parcel 2e sets it.

**Decision: the path model** (`path/`). The plan's typed arrays turned out to be a
derived view, not a replacement for steps.

- **Why steps stay.** The budget problem was a fast-path bug (the G letter was missing),
  not per-step allocation. With it fixed, parse + interpret of aztec takes about 0.8 s
  locally, and the CI ratio is about 0.65× against the 1.45× limit.
- **`tessellate(steps, { chordTolerance })`** gives the whole path as ONE polyline:
  - Float64 x/y/z per vertex, plus each vertex's step index and kind (rapid, feed or
    arc), ready for a GPU buffer.
  - It's continuous by construction, because a line that can't run doesn't move the
    tool.
  - Chords stay within the tolerance of the true arc (default 1 µm, as upstream),
    including helices and spirals.
  - **Budgets, counted before anything is allocated** (corrected in review: one legal
    line, `G2 I-5 P126000`, allocated 574 MB):
    - `maxChordsPerArc` (100,000) coarsens any single arc over it;
    - `maxVertices` (2,000,000, about 58 MB) coarsens all arcs together to fit;
    - only a program with more MOVES than the budget is truncated.
    - The result reports `coarsened` and `truncated`.
  - **The chord count uses 4 asin(√(tol / 2r)).** It stays accurate at huge radii, where
    the earlier 2 acos(1 − tol/r) rounded to zero, the count became infinite, and
    everything after the arc was dropped.
  - Arrays are sized in one counting pass, then filled. That's 11 ms on aztec (226k
    vertices).
- **`pathBounds(steps)`** gives the exact box for all moves, and separately for feed
  moves and for rapids.
  - It comes from the geometry, not the chords: each arc's end points, plus the first
    and last point where it faces each cardinal direction. Only those two matter,
    because the radius changes evenly.
  - For a spiral the true extreme is a hair off the cardinal angle; the error is under
    1 µm at any tolerance a controller accepts.
  - Also 11 ms on aztec.
- **Positions are machine coordinates.** Showing work coordinates (subtracting each
  step's `offset`) is the viewer's call, in Phase 3.

**Evidence:**

- **Property tests:** every chord of random arcs is within tolerance, across all planes,
  both directions, 1–3 turns, helices, and tolerances of 1 µm to 0.1 mm. The exact box
  contains the tessellation and is within the tolerance of its box.
- **Mutation checks:** halving the chord count, or dropping the relative mismatch test,
  turns a test red.
- **Parity:** the exact bounding box matches upstream's recorded box on all four upstream
  files, to the golden's 4 decimal places. Upstream was right there, so we agree.

---

## ADR-0023: Dialect profiles, and what the Masso G3 profile is made of

**Status:** Accepted, 2026-09-26. Parcel 2e-1; 2e-2 completes the Masso profile.

**Decision.** A `Dialect` gathers everything that differs between controllers:
expression rules plus `InterpreterRules`. You pass `interpret(program, { dialect })`,
and `rules` / `interpreterRules` still override its parts.

- **Three profiles:**
  - `MASSO_G3`: v5.13, Woodpatch's router, the primary one.
  - `LINUXCNC`: 2.9, the verified reference.
  - `GENERIC`: LinuxCNC semantics, accepting every code known here. It's for a program
    whose controller is unknown.
- **The default stays LinuxCNC,** so the core's behaviour doesn't depend on which
  machine Woodpatch owns. Apps choose Masso explicitly.

**New `InterpreterRules`** (each is data, and each has a source):

| Rule           | LinuxCNC 2.9            | Masso G3 v5.13                                                       | Evidence                   |
| -------------- | ----------------------- | -------------------------------------------------------------------- | -------------------------- |
| `codes`        | its own list            | the docs' supported G/M lists; G10/G28/G30 held for 2e-2             | docs; T8                   |
| `parameters`   | yes                     | **no**: `#`, `[ ]` and functions make the line not run               | T10–T14                    |
| `blockDelete`  | the switch decides      | **ignored**: a `/` line runs                                         | T7                         |
| `messages`     | `(MSG, …)` comments     | **`MSG` lines** (MSG, MSG_S, MSG_W, MSG_SW)                          | docs                       |
| `missingFeed`  | error                   | **runs at the machine's rate**; feed `{ mode: 'unspecified' }`       | T1                         |
| `afterG80`     | axis words are an error | **G0**                                                               | docs; T9                   |
| `cycleSwitch`  | allowed                 | **warning**: the docs require G80 first; the consequence is untested | docs                       |
| `arcTolerance` | 0.028 mm, and relative  | **up to 0.5 mm**                                                     | T17; the limit is untested |

These come from parcels 2c-2 and 2c-3 (ADR-0020, ADR-0021):

| Rule          | LinuxCNC 2.9 | Masso G3 v5.13          |
| ------------- | ------------ | ----------------------- |
| `dwellUnits`  | seconds      | **milliseconds**        |
| `cycleRepeat` | L            | **K**, same place       |
| `g73Retract`  | 0.254 mm     | **1 mm**                |
| `subprograms` | O-words      | **M98 files**, 5 levels |

**Why a code outside the list refuses the whole line.** Masso's docs say "the entire
line is ignored", and T8 showed it: `G64 G0 X20` didn't move. That matters for CAM
posts written for other controllers. `G0 G43 Z15 H1` doesn't move on a Masso, and the
Masso profile shows exactly that. A preview that quietly ran the Z move would be wrong
in the dangerous direction.

**MSG lines are syntax, not G-code.** `MSG text` is recognised by the tokenizer at the
start of a line, or after its N word, for every dialect. Read as words, it would be
letter soup: `M`, `S`, `G` and the text as garbage. The Masso profile turns it into a
`message` step. Other profiles warn that it's Masso syntax. LinuxCNC's own
`(MSG, text)` comments become `message` steps too.

**The evidence is replayed as a test.** The machine-test program is stored byte for
byte in `fixtures/machine/`. Under `MASSO_G3`, every stop from T1 to T17 lands where the
DRO read on the machine, to within 0.01 mm (the DRO steps in about 0.005 mm). T18
retracts to R and ends at the initial Z. Mutating the G80 rule or the `/` rule turns
the replay red.

**Held for 2e-2,** because Masso's meanings differ from LinuxCNC's:

- G10 L2.1 and L20: on Masso, L20 sets the extended offsets G54.1 P1–P100.
- G28: machine home, Z first, via an intermediate point in work coordinates.
- G30: the parking table, Z first.
- G54.1 itself, M6.1, and M66 waits.
- The M6 ordering warnings: T before M6, and M5 before M6.
- The spindle-speed advice (operator, 2026-09-26).
- A warning band for the arc limit that's not yet measured.

Until then those codes are reported as not interpreted yet, and the line doesn't run:
a stated gap rather than a guess.

---

## ADR-0024: The Masso profile's positions, waits and advice

**Status:** Accepted, 2026-09-26. Parcel 2e-2 completes the Masso profile (ADR-0023).

**Decision.** Six more `InterpreterRules`, each set for Masso from its docs (v5.13),
and one tolerance option.

| Rule                    | LinuxCNC 2.9                                        | Masso G3 v5.13                                                                                       |
| ----------------------- | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `g10`                   | L2 sets; L20 = current position reads value         | L2 sets; **L2.1 = active offset + value**; **L20/L20.1 = the same for G54.1 P1–P100**                |
| `homing`                | G28/G30 to #5161/#5181, all axes together           | **G28 to machine home, G30 to the parking position; Z first, then the rest**                         |
| `m66`                   | machine I/O, ignored                                | **a `wait` step**: P input, Q timeout (ms), S = lines skipped if met                                 |
| `toolChangeChecks`      | off                                                 | **warn** if T follows M06 on the line, or the spindle is running at M06                              |
| `toolChangeWithoutTool` | **error**: M6 with no T is refused, nothing changes | **warn**, and the change to no tool is modelled (unconfirmed: machine test)                          |
| `spindleSettleAdvice`   | off                                                 | **info**: a speed change while running, then a feed move with no dwell between                       |
| `arcTolerance.beyond`   | `error`                                             | **`warn`**: from the tested 0.5 mm up to 100× it (50 mm), drawn with a warning; beyond that, refused |

**G54.1 P1–P100** (Masso's extended offsets, modal group 12) are coordinate systems
101–200, stored with the others. `ModalState.coordinateSystem` reports them that way.

**Machine positions are the caller's data.** `InterpretOptions.machine.home` and
`.park` hold machine coordinates.

- **Home defaults to the machine origin.** This router's home is all zeros (its setup
  screen, 2026-09-26).
- **An unknown parking position** is reported, and the G30 move isn't drawn. Guessing a
  position would draw a path the machine won't take. These values belong to the Phase 5
  machine profile, which will pass them in.

**G28 with axis words.** It rapids to the named point first: work coordinates under
G90, incremental under G91 (the docs' `G91 G28 Z8`). Then only the named axes go home,
Z first. Moves that don't change anything aren't drawn.

**M66's S is not a spindle speed on Masso.** It's the number of lines to skip. The
preview draws those lines, as if the input condition wasn't met, and warns.

**Two readings of ambiguous docs** are on the machine-test backlog:

- G10 L2.1 reads as "active offset + value".
- The G28 intermediate move is one combined rapid.

---

## ADR-0025: The parity ledger, and Phase 2's acceptance evidence

**Status:** Accepted, 2026-09-26. Parcel 2f.

**Decision.** `tools/parity.mjs` compares the core's path with upstream's on every
fixture, line by line. Every difference must be explained by a rule in
`tools/data/parity-ledger.json`, which names the upstream defect (ANALYSIS R/N) or the
decision behind it. CI runs `--check`, which fails in three cases:

- a difference no rule explains;
- a rule that no longer explains anything;
- `docs/PARITY.md` (generated) out of date.

**How it compares:**

- **Upstream's full path is regenerated** with the golden harness, not read from the
  golden. Large goldens store only a sample. Each regeneration is checked against the
  golden's SHA-256, so the comparison covers all 307,313 upstream segments.
- **The core** runs the LinuxCNC 2.9 dialect.
- **Per line,** each move is compared on:
  - its kind (rapid, feed or arc);
  - its end point, to 0.1 µm;
  - its feed, including the feed mode;
  - for arcs, the centre and the signed sweep, to 1 µrad.
- **Each difference is tagged** from what the two sides said on that line:
  `upstream-threw`, `zero-length`, `core:<diagnostic codes>`, `upstream-error` or
  `other`.
- **Rules match on a file glob and a tag.** They're tried in order, and the first match
  wins.

**Result:**

- **97 of 307,388 lines with motion differ, and all 97 are explained.**
- **The four upstream sample programs** differ ONLY where upstream dropped a
  zero-length move (R9): 59 lines across 307k.
- **Every other difference is in a fixture written to show a defect** (R1–R9, N3, N4,
  N6, N10, N12), and it's exactly the defect that fixture was written for.
- **Every arc upstream drew correctly matches in centre and direction,** as well as end
  point. That includes aztec's 235 arcs.
- **Mutation check:** reversing the core's arc direction leaves 249 differences
  unexplained, and the check fails.

**One deviation from the ANALYSIS fix table (R9: "keep every move; flag degenerate
ones").** Moves are kept, but a zero-length move is not flagged. A move to where the
tool already is, such as `G0 X0 Y0` at the start, is routine in CAM output: 54 of them
in one sample file. A diagnostic on each would bury real ones. The estimator gives
them no length.

**Phase 2 acceptance (plan §5), with the evidence for each:**

| Criterion                                                                          | Evidence                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every §2.2 defect covered by failing-then-passing tests                            | R1–R9: upstream's behaviour is pinned in `tools/legacy-findings.test.cjs` and the goldens; the core's is in its tests; this ledger ties each to the line where it shows. R10–R14 are the estimator (Phase 5), display (Phase 3), tests and stack. |
| `parse(write(parse(x))) == parse(x)` on the whole corpus                           | `syntax/program.test.ts`, on every fixture plus a fast-check property                                                                                                                                                                             |
| aztec parses in ≤ 2 s in Node                                                      | Parse + interpret takes about 0.8 s locally (target 2 s). CI enforces it as a ratio, ≤ 1.2× upstream's parse (ADR-0014).                                                                                                                          |
| 100% of the Masso reference's codes implemented or reported, none silently ignored | A test runs every code in the Masso profile's list: none is refused as unknown, and each code not yet modelled (G68/G69, G38.x, G32, G96/G97, G200) says so                                                                                       |

---

## ADR-0026: The 3D viewer: framework-free, worker-backed, three.js as a peer

**Status:** Accepted, 2026-09-26. Parcel 3a.

**Decision.** `@woodpatch/gcode-viewer` draws a program in 3D with three.js, as a
framework-free class. Svelte wrapping comes later (3e).

- **three.js is a peer dependency** (`>=0.186.0 <0.187.0`). The host provides it, and
  the build keeps every dependency and peer EXTERNAL, so a page never ships two copies
  (plan §4.1). `scripts/build-package.mjs` now takes `woodpatch.entries` and externalises
  `dependencies` and `peerDependencies`.
- **Version and cooldown:** 0.186.0 was chosen under the 7-day release cooldown
  (0.186.1 was a day old). three.js makes breaking changes between 0.x minors, so the peer
  range is a single minor, widened as each new one is tested.
- **The pipeline is one function, `loadProgram(text, { dialect })`:** parse → interpret →
  tessellate → bounds. It returns only typed arrays and cloneable data. Each vertex is
  tied to its source line; vertices from a subprogram FILE get line 0, since they belong
  to another file's lines.
- **Worker:** `@woodpatch/gcode-viewer/worker` runs `loadProgram` and transfers the arrays
  back, without copying. `ProgramLoader` allows one load at a time. A newer load, an
  abort, or the **time budget** (`timeoutMs`, default 30 s, 0 = off) TERMINATES the busy
  worker. That's the only way to stop a parse mid-way (plan §4.8, "time budget with
  cancellation").
  - Each load owns its abort listener and timer. They're removed when it settles, and
    they only cancel their own load. _Corrected in review (toolkit #20): the listener
    outlived its load, cancelling a newer one and piling up on a shared signal._
  - `/worker` is declared in `sideEffects`, so a bundler can't drop a bare
    `import '…/worker'`.
- **Real line widths:** `LineSegments2` and `LineMaterial` in screen pixels. That fixes R12,
  where upstream's `linewidth: 1.5` was ignored and everything drew at 1 px.
- **Precision:** positions go to the GPU as Float32 RELATIVE TO THE PATH'S CENTRE. Every
  path includes the move from home, so a 4 m bed resolves about 0.12 µm, well below what
  can be seen. A test holds every vertex within 0.25 µm.
- **Upstream's colour language is kept, and is configurable (`palette`):** white cuts,
  red rapids, a yellow highlight, an orange grid.
- **Grid and view:** the grid sits on the machine's Z0 plane, sized in 1/2/5 × 10ⁿ mm
  cells. Z is up; the views are iso, top, front and right, fitted to the path.
- **Line ↔ path:** `buildLineIndex` maps each line to its RUNS of segments (a subroutine
  called twice owns two runs) and each segment back to its line. `highlightLine(n)` draws
  them on top. A click that isn't a drag picks the nearest segment within `pickRadius` px
  and reports its line.
- **Rendering on demand:** a frame is drawn after a change, not on a loop, so an idle
  view uses no GPU.
- **Lifecycle:** `dispose()` also calls `forceContextLoss()`, because browsers cap live
  WebGL contexts at about 16, and it frees the grid's material. Calls after dispose are
  ignored, and a cancelled gesture clears the pick state.
- **Implausible coordinates:** a path spanning more than 100 m gets a
  `VIEW_SPAN_IMPLAUSIBLE` warning. Scene coordinates are clamped to ±1e9 mm, so values
  finite in Float64 but beyond Float32 never reach the GPU as Infinity.
- **Diagnostics quote G-code:** the README tells hosts to render them as text, never
  HTML.

**The operator's Phase 3 decisions, as they apply here:**

- WebGL2 only; WebGPU is deferred.
- The 60 fps target is measured on a real machine. CI gates proxies instead.
- The first proxies, on aztec (226k vertices):
  - GPU buffers: about 12 ms;
  - the line index: about 44 ms;
  - one draw call for the whole path (plus the highlight and the grid).
- Loading takes about 1.2 s, in the worker.

**Testing.** The pure parts run in Node:

- `loadProgram`: all five reference files, dialects, diagnostics;
- the geometry: centring, colours, Float32 precision;
- the line index: repeated runs;
- the worker protocol;
- `ProgramLoader`: a superseding load terminates the worker; stale replies, aborts, and a
  worker failure then recovery.

The WebGL class itself is exercised in a real browser by the playground's Playwright
tests (parcels 3c and 3f), on the CI runner's preinstalled Chrome.

---

## ADR-0027: The editor: CodeMirror 6, highlighted by the core's own tokenizer

**Status:** Accepted, 2026-09-26. Parcel 3b.

**Decision.** `@woodpatch/gcode-editor` is a set of CodeMirror 6 extensions (`gcode()`),
not a finished editor. The host brings CodeMirror (a peer dependency) and its own
setup (keys, history, search).

- **Highlighting uses the core's `tokenizeLine`,** not a separate grammar, so the editor
  colours exactly what the interpreter reads. A word's colour says its role: motion (G),
  machine (M), positions, arc centres, feed/speed, tool, line numbers, parameters.
  Comments recede, and expressions are underlined as computed. O-words, assignments,
  Masso `MSG` lines, `/`, `%` and checksums each have their own style.
- **Only the visible lines are decorated** (a view plugin over `visibleRanges`), so a
  224k-line file costs what the screen shows.
  - Each line is styled ONCE, even when CodeMirror splits a long line into several
    visible ranges. Styling it twice added ranges out of order, `RangeSetBuilder`
    threw, and CodeMirror disabled the plugin for the session. _Corrected in review,
    toolkit #21._
  - Only the first 2,000 characters of a line are styled (`MAX_STYLED_CHARS`), and a
    tokenizer failure styles nothing rather than throwing. A pathological line can't
    stall typing, or take out highlighting and folding. The core's own recursion and
    super-linear rescans on such lines are a tracked follow-up (tokenizer hardening).
  - Line 1's byte-order mark is skipped, as the core skips it.
- **Diagnostics:** `showDiagnostics(view, diagnostics)` maps the core's line and span to
  document offsets for the lint gutter:
  - the span when there is one, the whole line otherwise;
  - line 0 (whole-program notes) goes on line 1;
  - offsets are shifted past a byte-order mark on line 1, which the core's line text
    doesn't include;
  - spans are clamped to the line, and a reversed span or a non-finite line is tolerated,
    not thrown on (it's a public function).
    Diagnostics from a subprogram FILE belong to another file's lines. They're counted
    (returned), not shown.
- **Folding:** O-word blocks (`sub`, `if`, `while`, `do` → `while`, `repeat`) fold to the
  line before their closer, so the closer stays visible.
  - Blocks are paired from a ONE-PASS index of the document, cached per document version
    (a `WeakMap` on the immutable `Text`).
  - Pairing uses a stack per label: a `while` closes an open `do` with its label, and
    otherwise opens a while loop. Same-label blocks nest.
  - Labels are normalised by the core's own `normaliseLabel`, now exported, so the two
    can't drift.
  - Only lines that could hold an O-word are tokenized, and only their first 1,000
    characters.
  - _Corrected in review (toolkit #21):_ the first cut scanned up to 20k lines ahead per
    visible line and per update, about 2.8 s with 150 unclosed openers on screen. The
    index answers each line from a map.
- **Line ↔ path** (upstream's UX, kept per plan §2.3):
  - `onCursorLine` reports the cursor's line when it changes.
  - `showPathLine(view, n)` marks the viewer's picked line and scrolls to it WITHOUT
    moving the cursor, so a viewer click can't bounce back as a cursor move. Only whole
    line numbers are marked.
  - The mark follows its line through edits above it.
- **Build:** the same externalising build as the viewer (ADR-0026), so the bundle is
  9.8 KB and imports CodeMirror and the core. The peers were chosen under the 7-day
  cooldown: state 6.7.5, view 6.43.12, language 6.12.4, lint 6.9.7.

**Testing.** 12 tests run on CodeMirror's `EditorState` in Node:

- span classes and never throwing;
- diagnostic offsets (BOM, clamping, line 0, subprogram files), checked against a real
  program;
- folds (every block kind, labels, nesting, no closer, empty body);
- the path-line field (set, move, clear, following edits);
- the cursor line.

Mutation-checked on the BOM shift and the do→while pairing. View-level behaviour
(scrolling, the gutter, hover) gets real-browser tests with the playground (3c/3f).

---

## ADR-0028: The playground: a static site of the viewer and editor, published from `site`

**Status:** Accepted, 2026-09-27. Parcel 3c.

**Decision.** `apps/playground` is the public demo that replaces upstream's simulator
page. It's a private Vite app in plain TypeScript, with no framework.

- **Layout:** the editor and the 3D view side by side, with diagnostics and stats below.
- **Opening programs:** drop a file anywhere, open one, paste or type, or pick one of
  the five reference programs.
- **Re-reading:** edits are re-read 400 ms after typing stops, in the worker. A newer
  read cancels the old one.
- **Controller:** GENERIC by default, with Masso and LinuxCNC one click away
  (operator, Phase 3).
- **Line ↔ path both ways:** the cursor highlights its path; clicking the path marks its
  line; clicking a diagnostic moves the editor to its line.
- **Nothing is uploaded.** Public input is capped at 20 MB (plan §4.8) on every path in:
  opened and dropped files by size, before they're read, and paste, text drops and
  typing by the document's length (an edit that would pass it is refused). A file dropped
  on the editor is caught before CodeMirror's own drop handler, which would read it
  uncapped. Diagnostics and file names reach the page only through `textContent`, never
  as HTML.
- **CSP:** `default-src 'self'`, no inline script and no `eval`. The worker is a
  same-origin file (`worker-src 'self'`, no `blob:`). `style-src` allows inline styles,
  which CodeMirror's style injection needs.
- **The MIT notice in the built site** (ADR-0009):
  - Vite 8 (rolldown) drops legal comments by default. The config keeps them
    (`output.comments.legal`, for the page and the worker).
  - `scripts/check-notice.mjs` fails the build unless EVERY chunk containing toolkit code
    carries the notice in a `/*!` comment. A string that merely mentions the author
    doesn't count.
  - Mutation-checked: turning legal comments off fails the build and names both chunks.
  - The footer credits webgcode and links the licences. The samples ship with a NOTICE
    for upstream's four programs, which are MIT OR AGPL.
- **Worker:** the app's `src/worker.ts` is a bare `import '@woodpatch/gcode-viewer/worker'`.
  That exercises the viewer's `sideEffects` declaration for real.

**Publishing** (operator, Phase 3):

- CI's `deploy-playground` job runs only on pushes to `main`, after `checks`, `reuse` and
  `provenance` pass. It's the only job with `contents: write`.
- It rebuilds and runs `.github/ci/deploy-site.sh`, which commits the built site on top
  of the `site` branch with plain git: never a force-push, and no third-party actions.
  Only visible files are published (no dotfiles, no source maps at any depth; the maps
  are built `hidden`, so no bundle points at one), and `.nojekyll` is added. A failure
  to read `site` from the remote fails the deploy; only a branch that doesn't exist yet
  starts a new one.
- `gh-pages` stays untouched as upstream's fork reference.
- Pages serving `site` is enabled in repository settings, and `site` has a ruleset
  blocking force-pushes and deletion, set up before the first deploy.
- **Accepted risk: the deploy token shares a job with the build.** Install and Build run
  the locked dependencies in the same job as the push, so a compromised dependency
  could reach the token (through the job's environment files, `PATH`, or the workspace
  copy of the script) and publish script on the site's origin. A separate build job
  would need to pass the build as an artifact, which the no-`uses:` policy rules out
  (ADR-0006). The frozen lockfile, blocked install scripts and the 7-day release age make
  it unlikely, and the `site` ruleset limits it to adding commits.
- The script was tested against a
  local bare repository: the first deploy creates the branch, an unchanged build is
  skipped, a change adds a commit, and a missing build fails clearly.

**Testing:** Playwright drives the CI runner's preinstalled Chrome (`channel: 'chrome'`),
with no browser download (operator, Phase 3). There's no Chrome on the development box,
so these run in CI only. The smoke tests cover:

- the default sample loads, the stats appear, and the 3D view draws (its screenshot
  differs clearly from the empty view's);
- the Masso sample's diagnostics appear, and clicking one moves the editor's active line;
- typing a program re-reads it, with the extent checked, arc top included;
- no page errors or console errors (so no CSP violations) in any test.

Visual-regression screenshots, Lighthouse, the size budget and the 60 fps proxy come
with 3f.

**Size:** the page is about 258 KB gzipped (three.js, CodeMirror and the toolkit) and the
worker about 71 KB, inside the plan's 600 KB island budget.

---

## Pending decisions

Each proceeds on its default and is listed in every PR that touches it.

| Decision                                          | Default until decided                                                      |
| ------------------------------------------------- | -------------------------------------------------------------------------- |
| Stack (ADR-0003)                                  | As ADR-0003                                                                |
| Where the estimate service runs                   | Decided: ADR-0040 (a sandboxed service on a Unix socket, no container)     |
| Source of truth for machine/tool/material records | Machines decided: ADR-0041 (stored by the caller, passed per request)      |
| Machine parameter values                          | Decided: ADR-0041 (provenance per value; calibration is an explicit state) |
| Time-estimate accuracy target                     | ±5% after calibration                                                      |

## ADR-0029: The 2D plan view: Canvas 2D, in the viewer package

**Status:** Accepted, 2026-09-27. Parcel 3d.

**Decision.** `GcodeView2D`, in `@woodpatch/gcode-viewer`, draws a program from above
(machine X/Y) on a Canvas 2D. It takes the same `LoadedProgram` as the 3D view, with
the same palette, highlight and pick, so a host can offer both.

- **Canvas 2D, not an orthographic three.js camera.** A plan is 2D: Canvas 2D needs no
  WebGL context (browsers cap them, and some machines lack them), and it has crisp
  lines at any width and text for grid labels. It doesn't import three.js, so a bundler
  drops the 3D view from an app that only uses the plan.
- **In the viewer package, not a new one.** It shares the loaded program, the palette,
  the line index and the pick event. A separate package would duplicate them or depend
  on this one anyway.
- **The maths is pure and tested apart from the canvas** (`plane.ts`): the transform,
  fit, zoom about the pointer, pan, the grid spacing and nearest-segment picking.
  Property tests check that zoom keeps the point under the pointer fixed, and that the
  grid is always 1, 2 or 5 × 10ⁿ mm and at least 40 px apart.
- **Drawing:** one path per colour (rapid, arc, feed), so the whole program is three
  strokes. Rendering happens on demand, after a change. The canvas is sized for the
  device pixel ratio and follows the container with a `ResizeObserver`.
- **Picking** is a linear scan for the nearest segment in plan, only on a click. It
  takes a few milliseconds on the largest fixture. Where segments overlap in plan (a
  pocket's depth passes), the later one wins.
- **Hidden and shown:** a host may keep the view hidden (the playground puts it over the
  3D view and toggles it). A program set while it's hidden is fitted when it first gets
  a size; after that, hiding and showing keeps the user's pan and zoom. In the
  playground, the "2D" button shows it, and a second click re-frames the path.
- **Amended 2026-12-24 (an efficiency review): idle work is skipped.**
  - **Hidden, the plan draws nothing.** Shown again, its resize draws it.
  - **The base layer is cached:** the grid, the ghost and the path are drawn on an
    offscreen canvas of the same size, redrawn only when the program, the ghost, the
    pan, the zoom or the size changes. A highlight change (every cursor move in the
    editor) copies it and draws that line's segments: on the largest sample, one copy
    and a few segments instead of 226,631 segments and the grid. It costs a second
    canvas of the view's pixel size. A test counts the segments drawn.
  - **The 3D view draws nothing while it has no size** (`display: none`); its resize
    draws it when it gets one.
  - **Withdrawn before merge: pausing the covered 3D view.** A `GcodeViewer.setPaused`
    was tried, so that a cursor move while the plan covers the 3D view wouldn't render
    a WebGL frame nobody sees. It made the browser test that picks a cut in the plan and
    then switches to 3D fail intermittently (2 of about 7 CI runs, and 1 of 40 in a
    logged experiment; never on main in 80 runs). In the failing run the page state was
    right: the highlight was there, the view resumed, and it drew one frame with the
    highlight. But that one frame drawn on resuming didn't reach the screen, and with
    nothing else to draw, the cut stayed unhighlighted until the view moved. A person
    would see the same. Without the pause the covered view keeps drawing, as before, so
    its picture is current when it's uncovered. The saving was one cheap frame per change
    while covered, not worth a highlight that can go missing.
- **Not yet:** other planes (XZ, YZ), and a Z colour ramp for depth. Both are small
  additions to `plane.ts` if the playground or the apps want them.
- **Browser tests** (the playground's Playwright suite): the plan draws, a click picks a
  line that the editor then marks, the zoom survives a switch to 3D and back, and a
  second "2D" click re-frames.

## ADR-0030: The Svelte components: source, lazy, floor-tested

**Status:** Accepted, 2026-09-27. Parcel 3e.

**Decision.** `@woodpatch/gcode-svelte` ships three Svelte 5 components as PLAIN SOURCE:
`GcodeWorkbench` (the editor and viewer in sync, reading in a worker), `GcodeViewer` (3D
or 2D plan) and `GcodeEditor`. Svelte is a peer dependency (operator, 2026-09-24). The
consuming applications build with different Vite majors, and a pre-built bundle would
tie them to one toolchain. The review's three conditions are enforced mechanically:

- **The peer floor is what's tested.** The peer range is `^5.56.4`, the lowest Svelte
  any consuming application resolves today (all are on 5.56.x). The package's dev dependency is pinned
  to exactly that version, so svelte-check and every test run on the floor. A test
  fails if the pin and the floor ever disagree, or if the installed Svelte isn't the
  floor. Newer 5.x minors are exercised by the apps themselves, which pin exact versions.
- **No built output, by construction.** No `build`, `prepare` or `prepack` script, no
  `dist`, and every `exports`/`svelte`/`sideEffects` path points into `src`, which may
  hold only `.svelte`, `.js` and hand-written `.d.ts` files. Each is a test. The root
  build skips the package (`--if-present`).
- **The MIT notice in each file.** A source package has no build to prepend the banner,
  so every source file (`.svelte` and `.js`) carries it, generated from LICENSE (`scripts/licence-banner.mjs`,
  now shared with the build; `scripts/stamp-source-banners.mjs` writes it).
  - **Where it sits in a `.svelte` file was found by testing, not assumed.**
    - Svelte 5.56 drops comments in `<script module>`.
    - A bundler keeps a comment only with the statement that follows it. At the top of
      the instance script, the banner came before a declaration that Vite 6's Rollup
      tree-shook, and the notice went with it.
    - So the banner sits directly on each component's `onMount(…)` call, which no
      bundler removes. A test checks that placement in the compiled output.
  - The package's tests compile every component for both client and server; the CI
    licence check compiles for the client (what browsers get). Both then minify it
    (esbuild `inline` and `eof`) and require the notice to survive.
  - **Checked by hand on the real components:**
    - A Vite 6.4.3 build with its default settings keeps all three banners.
    - Vite 8.3.0 keeps them with `output.comments.legal` and drops them without. That's
      the same rule as the other packages, so a consuming application on Vite 8 must
      set it.
    - Consuming applications should grep their chunks in CI (README).
  - `worker.js` carries the banner too, but a bundler may drop it: the file is a bare
    import with no statement of its own to keep the comment. No notice is lost. The
    worker it imports is the viewer package's built entry, whose own banner survives
    (the viewer's licence check).
  - The package's LICENSE and NOTICE copies are committed, since there's no build to copy
    them. The licence check fails if they differ from the root's.

**Loading.** three.js, CodeMirror and the toolkit's packages are imported DYNAMICALLY,
on mount (plan §4.9). Importing the package loads none of them, server rendering never
runs them, and a prerendered page pays for the island only when it hydrates. A test
compiles each component and fails on any static import other than `svelte` and sibling
components, and another counts the viewer package's imports around a mount.

**The worker is the host's.** A package can't make its bundler build a worker, so
`GcodeWorkbench` takes `createWorker`, and the package exports a `./worker` entry. The
host's worker file is `import '@woodpatch/gcode-svelte/worker'` (declared in
`sideEffects`, so bundlers keep it).

**Behaviour**, each tested in jsdom (fakes stand in for WebGL and Canvas 2D; CodeMirror
is real):

- Each view is created the first time its mode is shown. Each gets the program
  separately, so showing the 2D plan doesn't reset the 3D camera. Both get highlights.
- **Text goes in through `value` and comes out through `getText()`** (amended
  2026-12-24, from an efficiency review; it replaced a bindable `value`). Setting
  `value` replaces the document; edits don't flow back into it. `getText()` copies the
  document when the host asks (to save, download, check or send), cached per document,
  so a read can never be stale whatever triggered it: a click, a key in the editor,
  `element.click()` or a timer. `onchange({ version, length })` says that it changed,
  with no text. Before, every keystroke copied the whole document into `value`: on a
  25 MB, 908k-line program one copy takes 119 to 501 ms. Flushing a deferred copy at
  known moments was considered and refused, since any trigger it didn't know (Ctrl+S
  inside the editor, a screen reader's click, a host timer) would read the old program
  without a word (reviewer). `setText(text)` reloads text equal to the last `value`.
  The workbench does the same, and re-reads the program on `onchange`.
- **The size cap** (`maxLength`, 20 Mi characters: UTF-16 code units, not bytes) holds on
  every path:
  - an edit past it (paste, drop, typing) is refused;
  - a longer `value` or `setText` from the host is refused too, and the editor keeps
    its text;
  - an over-long first value starts the editor empty;
  - each refusal calls `ontoolarge`.
    The host's own replacements bypass the edit filter (`filter: false`) and are checked
    explicitly. Before review, the filter silently ate an oversized host value.
- `readonly` and `dark` follow their props after mount (CodeMirror compartments).
  `extensions` and the view options are read once, as documented.
- **Load failures:** a lazy import that fails (a chunk error, a CSP block) goes to
  `onerror` on each component, and the workbench forwards its children's. No unhandled
  rejection, and no silently blank box.
- **Unmounting before the imports settle** creates nothing. Tests unmount while each
  component's import is in flight: no editor (counted by a plugin, since a late one
  would leave no trace in the DOM yet never be destroyed), no loader, no views.
- The workbench re-reads `delay` ms after the last edit or dialect change. A superseded
  read is quiet; a real failure goes to `onerror`. It disposes its worker on unmount. It
  passes `readonly`, `dark`, `maxLength` and `ontoolarge` through to its editor.
- A loaded program is large (typed arrays): hosts should bind it to `$state.raw`, not
  `$state`, which would deep-proxy it (README).

**Not yet.** Prettier doesn't check `.svelte` files (that needs `prettier-plugin-svelte`,
one more dependency). Browser tests of the components come with their first real host
app, not a fixture app here.

## ADR-0031: Phase 3 acceptance gates

**Status:** Accepted, 2026-09-27. Parcel 3f. Operator decisions of 2026-09-27.

Phase 3's acceptance: the playground renders all five reference files with editor sync,
the 224k-line file orbits at 60 fps, Lighthouse performance is at least 90, and the
bundle budget is met. Each is now a gate or a recorded measurement:

- **Bundle budget, in the playground build:** page at most 300 kB and worker at most
  40 kB, gzipped (`scripts/check-budget.mjs`; 257.8 + 24.0 kB at the time). Real growth
  has to be a deliberate budget change in the same PR.
- **Visual checks are structural, not pixel baselines.** A pixel baseline breaks when
  the runner's GPU, driver or browser changes, with nothing wrong. So for each of the
  five samples, in 3D and in the 2D plan, the test decodes a screenshot in the page and
  checks:
  - the path is framed: its pixels' box is centred (within 20%) and fills enough of the
    view (at least 0.3 in 3D, 0.6 in 2D; measured 0.36 to 0.68 and 0.89 to 0.90);
  - feed (white) and rapid (red) colours are present. A plan shows no red for Tux, whose
    only rapids are vertical;
  - editor and path are in sync. Moving the cursor to an early X/Y cut highlights it
    (yellow) in both views. For the largest file, a click on a drawn cut marks its line
    in the editor instead: 149 cursor moves, each re-rendering 226k segments in the
    runner's software GL, took minutes.
- **The checks found a real bug on their first run.** The 2D plan drew rapids first and
  feeds over them, so every traverse across the cut area vanished: test_pycam's
  8,430 mm of rapids showed no red at all. From above, rapids (at a safe height) are on
  top, so the plan now draws them last.
- **Performance proxies, on `aztec_calendar.ngc`** (223,857 lines, 226,632 vertices).
  The runner's figures on 2026-09-27: worker read 474 to 551 ms, 3D geometry build 61
  to 68 ms, 2 draw calls. The gates are about 10x those (read under 5 s, build under
  1 s, at most 4 draw calls), plus "the view draws while orbiting". They catch a
  regression of kind (a quadratic step, a draw call per segment), not noise.
- **60 fps is measured by a person.** The CI runner renders in software, so its frame
  rate says nothing about a real GPU. The playground's `?stats` overlay shows the
  frames drawn in the last second while orbiting, the render call's CPU time, the draw
  calls, and the read and build times. It's built on the viewer's new `onRender` hook.
  The operator orbited the Aztec sample on their own machine: 99 to 109 fps (below).
- **Lighthouse performance of at least 90 (parcel 3f-2).** CI runs the `lighthouse`
  package (13.5.0, exact-pinned; about 105 packages of dev dependencies, none with
  install scripts):
  - against the built playground, served by `vite preview` as it will be deployed;
  - on the runner's preinstalled Chrome;
  - three times, gating the median. One run is noisy.
    Lighthouse's defaults are used (mobile emulation, simulated throttling), which is what
    PageSpeed Insights reports. Accessibility and best practices are printed, not gated.
    The keyless PageSpeed API was ruled out: its shared quota was already exhausted.
  - **First run: 87, three times.** The page shifted as late content arrived
    (cumulative layout shift 0.149): the status, the stats line, the info panel, and
    the controller list (filled by script, so its select grew and re-wrapped the
    header on a phone-width screen). They now have reserved sizes, and the gate prints
    the elements that shifted.
  - **Now: 94, three times** (2026-09-27, layout shift 0.009, total blocking time
    about 300 ms). Accessibility 97, best practices 100.
  - What's left is the blocking time from evaluating the one page bundle at load. If
    the score slips, the lever is loading the 3D viewer (three.js) lazily, after the
    editor.

**60 fps measurement:** the operator measured **99 to 109 fps** orbiting the Aztec sample
(223,857 lines, 226,631 segments) on the deployed playground with `?stats`,
2026-09-27. The target was 60. Met.

## ADR-0032: The program summary

**Status:** Accepted, 2026-09-27. Operator request, taken ahead of Phase 4a.

**Decision.** `summarise(steps)` in the core reports a program at a glance, from the
interpreter's steps:

- min/max per axis, for cutting and rapid moves separately (exact for arcs);
- cutting and plunge feeds, and the distance fed at each feed;
- spindle speeds and directions, and the distance cut at each speed;
- **cutting with the spindle off** (with its first line);
- tools, and the distance cut with each;
- cut, plunge and rapid distances, move counts, the Z levels cut at, dwells, stops and
  coolant.

The viewer computes it in the worker (`LoadedProgram.summary`), and the playground
shows it in a box above the code, always in view (operator request, 2026-09-28; it started
as a tab beside the diagnostics). The box has a fixed height and scrolls inside, so filling it
in after load can't shift the layout.

- **Work coordinates and millimetres, always.** The interpreter keeps machine
  coordinates and the work offset in force (ADR-0019). The summary reports what the
  program says, in the frame each move was commanded in. Feeds are in mm/min,
  whatever units the program uses.
- **Extents separate rapids from cuts honestly** (corrected in review):
  - Z counts only where moves END, plus an arc's extremes. Counting starts made every
    rapid reach the cut depth (a retract starts there) and every cut reach clearance
    (a plunge starts there). That hid exactly the case a summary should show, a rapid
    at depth: Aztec's rapids appeared to reach −12.885 mm, but they never go below
    5.08.
  - Cuts count X/Y over their whole path, so a ramp's start counts. Rapids count end
    points only.
  - The interpreter's assumed start, before the first move, is never counted. The
    program never commanded it, and under a work offset it showed as a phantom point.
- **The spindle:** S0 counts as off. M3 with no S is "on, speed not programmed" (a router
  set by hand), not "never on". Cutting and plunge feeds are tallied separately, so the
  most-used cutting feed is never a plunge feed.
- **A plunge** is a feed move straight down (no X/Y travel). Its feed is reported apart
  from cutting feeds, because it's usually deliberately slower. **A Z level** is the
  height of a level cutting move (horizontal, or an XY-plane arc without a helix). The
  50 highest are listed and the rest counted.
- **Speed.** A summary of the 224k-line sample takes about 50 ms warm (130 ms cold) in
  the worker. That's after caching each total's current entry (the key rarely changes
  between moves) and plain square roots instead of `Math.hypot`, which is several
  times slower in V8. It started at 200 to 330 ms.
- **Not here:** time estimates (Phase 5), and concern checks beyond the spindle-off one
  (plan §4.5).

## ADR-0033: Transforms: translate, rotate, mirror, scale

**Status:** Accepted, 2026-09-28. Parcel 4a. Operator decisions of 2026-09-27.

**Decision.** `transform(program, ops)` in the core applies a recipe of operations, in
order, by editing the program's words in place (`editLine` span edits, ADR-0017):

- `translate {x, y, z}`
- `rotate {degrees, about}`: counter-clockwise, about any point
- `mirror {axis: 'x' | 'y', about}`
- `scale {x, y, z, about}`: y defaults to x; z defaults to 1, so depths are kept

Lengths in ops are millimetres, converted to each line's units. Every line the
transform doesn't change stays byte-for-byte, and so does every part of a changed line
it doesn't touch. A transform that can't be done faithfully is **refused**: the result
is the original program, with an error naming each line that stopped it. It's never an
approximation.

- **Each op is an affine map** of XY (x' = a·x + b·y + tx, y' = c·x + d·y + ty) and Z.
  - Translations, mirrors, scales and rotations by multiples of 90° are **axis-aligned**:
    each output axis takes exactly one input axis, so each word maps to one word with
    no position needed.
  - On a quarter turn, a line with both X and Y keeps each letter where it is and swaps
    the values (`X-8 Y98`, not `Y98 X-8`); a line with one of them renames it.
  - Rotations by multiples of 90° use exact 0/±1 entries. So rotating four times gives
    the file back byte-for-byte, and so does mirroring twice about an axis through the
    origin. Both are tested on every fixture.
- **Other angles** need both X and Y on every line. The transform tracks the commanded
  position and inserts the missing word after its partner. An absent component of an
  incremental move is 0, never the absolute position (corrected in review).
- **Incremental words carry their rounding.** Each is written as the exact transformed
  total so far minus what the earlier incremental words on that output axis have
  already written. 10,000 steps of 0.1 mm rotated 10° end within a micrometre, not 6 mm
  off (review of #33). An absolute word resets the carry. A canned cycle repeated in
  G91 multiplies its step only where the controller does (LinuxCNC L; Masso's K repeats
  in place).
- **Only modelled codes.** An allowlist of G codes whose words the transform
  understands; any other G code refuses the op. Refused as a result: G5.x, G7/8,
  G15/16, G33, G38.x, G43.1, G50/51, G68/69, G76, G87/88. G52 and G92.x refuse as
  offsets. G10 L20 refuses except on Masso, where L20 means something else.
- **Control flow refuses every op:** O-word subs, calls and loops, M98 and M99. A line
  may run many times, out of order, or from another file, so transforming text in order
  is wrong (review of #33). A bare O-number program line is fine.
- **G53, G28 and G30 lines are left as written.** The machine's home can't move, and a
  quarter turn must not rename the axis being homed. Each axis they move becomes
  _untransformed_: a later move while an axis the op changes is still untransformed
  (not yet given again in G90) is refused. A Z-only retract taints only Z, so the usual
  tool-change retract doesn't stop an XY transform. After a Z-only retract, **rapids with no Z word are allowed**: they travel at the
  retract height in both programs, which is what's intended (review of #33; strict
  refusal made Z translation unusable, since every real job retracts for tool changes).
  A feed move, a canned cycle (whose Z is the hole bottom, not a new height) or any Z
  word before Z is given again absolutely is still refused.
  - It's refused where the position is unknown (before the first X/Y, or after a G53 or
    G28 move).
- **Which words are coordinates** follows each line's modal state:
  - X/Y/Z are points under G90 and vectors under G91 (translation doesn't apply to
    vectors). Not on G10, G53, G28 or G30 lines, which are left as written.
  - I/J/K are arc centres only under G2/G3, including a full circle with no axis words.
    They're vectors under G91.1 and points under G90.1. Masso's K is a canned-cycle
    repeat count, so it's left alone.
  - R is the arc radius (scaled with the plane) under G2/G3, and the retract height (a
    Z) in canned cycles. Q is the peck depth.
- **Arcs:**
  - G2/G3 flip wherever the arc's plane is mirrored (XY if the map reverses
    orientation; ZX if X is negated; YZ if Y is).
  - An arc that inherits its G2/G3 from another plane needing different handling is
    refused.
  - XZ/YZ arcs are refused under any rotation but 0° or 180° (a quarter turn would move
    them into another plane).
  - Uneven scaling of an arc's plane is refused: it would make an ellipse.
  - G41 and G42 swap in a mirror image.
- **Also refused:** an expression or parameter in a word the op would change (operator
  decision: rewritten expressions can't be trusted); a line that repeats a coordinate
  word, which the controller rejects anyway; an op with a missing, misspelt or extra
  field (it's never read as zero).
- **Left alone, with a warning:**
  - G53, G10, G28 and G30 lines (machine terms and homes);
  - rotary axes;
  - a program that moves incrementally before any absolute X/Y: that part is placed by
    where the machine starts, so it transforms about that point, and translation can't
    move it.
  - **A mirror always warns** that climb milling becomes conventional and vice versa.
    Reversing contours to keep the cut direction comes later, with §4.4's contour
    detection.
- **Numbers** keep their source decimals when the result is exact at them, and
  otherwise get at least 3 (mm) or 4 (inch). No negative zero. An unchanged word is left
  exactly as written.

**Evidence.**

- A corpus property: for every fixture and eight ops, the transform is either refused
  with the file untouched, or every step of the result lands where the map sends the
  original's (endpoints, arc centres, and arc direction flipped exactly when it should
  be). Axes whose position the program never commanded are excluded, since no transform
  can move them. The large fixtures run in separate test files, in parallel.
- **The operator's four BB variants** (private fixtures) are reproduced **exactly** from
  `bb-horizontal.nc`: geometrically, and byte-for-byte apart from one file's final
  newline. The two "swapped" variants are a quarter turn followed by a mirror, and carry
  the cut-direction warning. The fixtures repo's CI will pin this check once it's merged.
- **The first review found six ways a transform came back ok with a wrong toolpath**
  (the fixes above), by interpreting both programs and comparing positions. Each is now
  a unit test. Accepted fixtures in `packages/core/test/fixtures/transform/` exercise
  them in the corpus property: absolute then incremental with arcs, tool-change
  retracts, and a Masso job with cycles and K repeats. Lines left as written are checked
  against the original's machine positions (the axes they name).
- The corpus found three bugs before the first review:
  - a full-circle arc (`G2 I5`) had its centre left untransformed;
  - an unchanged `Z-0.0000` was rewritten as `Z0.0000`;
  - a repeated word was guessed at instead of refused.

**Performance.** 2.2 s for a quarter turn of the 224k-line sample, mostly re-tokenizing
217k changed lines. It's acceptable in a worker for now; a later parcel can avoid the
re-tokenizing.

**Corrected after review (out-of-range results).** `invalidOp` checked that each
number was finite but not its size. So a scale of 1e308 wrote `X1e+308 YInfinity`,
and a scale of 1e20 wrote 21-digit numbers, both with ok=true. Now:

- any result that is non-finite, or beyond ±1,000,000 (`MAX_WRITTEN`: 1 km in mm, far
  past any machine) is refused as `TRANSFORM_OUT_OF_RANGE`, naming the line;
- the formatter throws rather than write an exponent or "Infinity", as a backstop.

A fast-check property over huge scales, moves and rotation centres checks that every
result either refuses or writes only plain numbers in range.

**Amended 2026-12-26 (a second review): lines that may not run, offset changes, and a
check of every result.** The walk above reads the text in order. Three things it didn't
model, so a transform could come back ok with a wrong program:

- **Lines that may not run.** A mode set on a `/` line (where block delete is a switch)
  or in the lines a Masso `M66 … S<n>` skips is in force afterwards only if that line
  ran. One module (`transform/skips.ts`) names those lines for every transform. A mode
  word in a Masso M66 skip range is refused.
- **Work offset and tool length changes.** After G54–G59.3, or G43/G49 for Z, an axis a
  move doesn't name keeps its machine position, so its coordinate in the new offset
  isn't known. Where the op reshapes that axis (rotate, mirror, scale), the first move
  after the change must name it in G90, or the transform is refused, naming the code,
  its line and the axes. A translation isn't affected: it moves every offset alike.
- **Every result is run** (`transform/check.ts`). The original and the result go
  through the interpreter, with block delete off and, where `/` is a switch, on, and
  every move of the result must land where the original's, mapped, lands. Every move,
  not only the last point, since two errors can cancel by the end. Otherwise the
  transform is refused. It's a belt, not the rule: the walk refuses what it knows to be
  wrong, with reasons a machinist can act on, and this catches what the walk missed.
  It can't see an M66 skip or the work offsets' values (the preview runs with them
  zero), which is why the two points above are refusals in the walk.

The other transforms carry the same rules where they track modes: arcs-to-lines
(ADR-0037) and the overrides.

## ADR-0034: Units conversion, and the units preference

**Status:** Accepted, 2026-09-28. Parcel 4b. Operator decisions of 2026-09-28.

**Decision.** A `units` op in the transform recipe, `{ op: 'units', to, assume }`,
converts a program between millimetres and inches. Nothing moves: interpreting the
result gives the same toolpath.

- **What converts.** Every length the program writes: X/Y/Z, arc centres (I/J/K) and
  radii (R), canned-cycle retract heights and peck depths (R, Q), and G64's
  tolerances. Also feeds in per-minute and per-revolution modes.
  - Offsets (G10, G52, G92), machine positions (G53) and homes (G28/G30) convert too.
    Unlike a geometric transform, which leaves them alone, a unit conversion must
    convert them: the controller reads them in the program's units.
  - Not converted: dwell times (G4 P), turns (G2 P), spindle speeds, tool numbers,
    Masso's canned-cycle repeat count (K), and inverse-time feeds (a rate).
- **Line by line, from its own units.** A program that switches units part way comes
  out in one. Every G20/G21 word is rewritten to the target. F on a line that also
  changes units converts from the units the dialect reads it in.
- **Precision** (operator decision): values are rounded to 5 decimals in inches
  (0.00001 in, about 0.25 µm) or 3 in millimetres, then trailing zeros are dropped.
  25.4 mm is written 1.0 in; 10 mm is 0.3937 in; 254 mm/min is 10 in/min.
  - The source's own decimal places aren't kept (unlike a geometric transform): they
    mean nothing across units.
  - mm → inch → mm lands within 1 µm on every fixture (the plan's acceptance).
    Transforms keep their 4 inch decimals.
- **The units preference** (operator decision). The user sets a units preference,
  default mm, stored persistently: a secure cookie or equivalent in the playground, and per user in a
  consuming application.
  - A program that moves before stating its units is READ in the preference: the
    interpreter takes a `units` option, and warns (SEMANTIC_UNITS_ASSUMED) when it's
    given and relied on.
  - It's CONVERTED from the preference (`assume`): the conversion inserts an explicit
    G20/G21 at the first line of G-code, and warns (TRANSFORM_UNITS_ASSUMED).
  - "Convert units" converts TO the preference, with an info note saying what was
    converted. The UI for both comes in parcel 4e.
- **Refused:**
  - an expression or parameter in a length word;
  - a G code whose words aren't all lengths or aren't modelled (G68's R is an angle);
  - M98 calling another file, which would stay in the old units;
  - O-word subroutines or loops in a program that switches units, since a subroutine
    runs in its caller's units.

  O-word control flow in a single-unit program is fine: each word converts the same
  wherever it runs.

**Corrected in review (toolkit #37). The rule is now: the only safe failure is a
refusal.** The first cut returned wrong G-code as success in several ways. Now:

- **The units go on a line of their own,** before the first line the main program runs
  (outside any O-word subroutine; after %, the program number and leading comments).
  The first line keeps its own units word only if it's a clean statement: a G20/G21,
  no F, and not block-deletable.
  - On the same line, an F was read by at-feed-step controllers in the units BEFORE the
    line, the controller's default, 25.4× off.
  - The old placement also put the units inside a subroutine, onto a block-delete line,
    or ahead of the N-number.
- **Every word must be KNOWN to be a length, a feed or not a length, in its context;
  anything else refuses.**
  - X/Y/Z always.
  - I/J/K only on arc lines. Masso's cycle K is a repeat count.
  - R only as an arc radius or on a line that runs a canned cycle.
  - Q only on a line that runs a cycle, or with G64 (M66's Q is a timeout).
  - P only with G64. F unless inverse time.
  - G10 only as a work offset (L2/L20, and Masso's L2.1/L20.1), and never with R (a
    rotation).
  - Refused: G41.1/G42.1 (D is a diameter), G43.1 and G38.3–5 (not modelled), G96
    (surface speed), and U/V/W/E words.
- **G91 drift.** Each incremental X/Y/Z absorbs the rounding carried along its axis, so
  a long incremental program ends where the exact conversion would, within one rounding
  step. Where an increment would repeat (a loop, a subroutine, a stepping L-repeat),
  a carry can't work, so an inexact increment there refuses.
- **Parameters and expressions refuse anywhere,** loop conditions included: a condition
  like `[#5422 GT -10]` compares a position with a number in the old units.
- **M98/M99 count as control flow,** alongside O-words.
- **The units-assumed warning is exact.** The interpreter records when a G20/G21 first
  RUNS, so a G21 in a subroutine called before the first move counts, and one in a
  skipped branch or on a block-deleted line doesn't. The conversion uses the same rule
  for its own warning.

**Corrected in the second review.** The conversion reads each line's modes (units,
distance mode, feed mode, motion) from the text above it. Two cases ran a line in other
modes, and it came out converted for the wrong ones:

- **A block-deleted line that changes a mode** (`/G20`, `/G93`, `/G91`). On LinuxCNC
  and generic, `/` is a switch, so whether the line runs is the operator's choice. Masso
  runs it, so it's fine there.
- **A subroutine body runs in its CALLER's modes**, not those of the text above it:
  feed mode, distance mode and the modal motion a body line relies on.

The general guard: the interpreter's new `onBlock` hook reports the modal state each
executed block RUNS under. The conversion runs the program with block delete off (every
line runs, so a difference is control flow) and on (a new difference comes from a
skipped `/` line), and refuses any line of this file whose run-time units, distance
mode, feed mode or relied-on motion differ from the text's. The message names the
cause. A sub called in the modes its text says still converts.

**Corrected in the third review.** The run-time guard sees only lines the interpreter
RUNS, and compares only what it models. So:

- **Relied-on motion the text doesn't know counts as different:** none yet, G80, or a
  motion the interpreter doesn't model. A body line `X1 Y1 Q0.2`, read with no motion
  but run under the caller's G83, had its Q (a peck depth) left unconverted.
- **Subprograms the preview doesn't run are refused:** in-file (Fanuc-style) M98/M99 on
  LinuxCNC, and a call to a subroutine not defined in this file, which stays in the old
  units.
- **A run that stops before the end is refused.** The lines after the stop were never
  checked.
- **Only the modes a line reads are compared:**
  - units, for a length or a feed;
  - distance mode, for X/Y/Z/R;
  - feed mode, for F;
  - motion, where the line relies on it.

  A code that takes some of the line's words for itself leaves only those out of the
  motion check: G4 takes P, G64 P and Q, and G10/G28/G30/G52/G92 their axes. So a body of
  `M9` and `G4 P1`, called under G91 or G93, converts. (Round 3 had G4 take the whole
  line, which let `G4 P0.1 X1 Y1 Q0.2` under a caller's G83 through with its peck Q
  unconverted. The fourth review caught it.)

- **Block-deletable incremental lines carry their rounding in a chain of their own.**
  The lines that always run sum exactly whether the `/` lines run or not, and so do the
  `/` lines. With 1,000 of each, the end is within about one output quantum either way (0.25 µm in
  inches; 0.02–0.05 µm measured, depending on the values). One shared chain
  was 0.23 µm off with block delete on. Isolating the `/` lines instead would have been
  94 µm off with it off.
- **One cause names its first 20 lines, then counts the rest.**
- **Not changed:** a file with its subroutines at the top, stating G21 when the
  preference is inch, is still refused. Its body text reads in the preference, but runs
  after the G21. Converting each line under its run-time state would accept it. That's a
  bigger change, which the text-order refusal keeps safe for now.

**Corrected in the fourth review.**

- The G4 regression above.
- **O-words on a controller without them (Masso) are refused.** The controller skips
  those lines and runs a `sub` body in place, before the units line the conversion adds.
- **Subprogram files are refused:**
  - a Masso file with M99, which runs in its caller's units, where an added units line
    would carry back into the caller;
  - a LinuxCNC library (an `o<name> sub` never called in the file), whose body runs in
    other programs' modes.
- **A nonzero F, Q, or G64 P that would round to zero is refused.** Zero means
  something else: no feed, an endless peck, no blending.
- Per-line subroutine refusals are capped like the mode ones (20 named, then counted).

**Corrected in the fifth review.**

- **A P shared by G64 and a dwell is refused.** On `G4 G64 P1`, or `G64 G82 … P1`
  (explicit or modal G82/G86/G89), LinuxCNC reads the one P as both the blending
  tolerance (a length) and the dwell (seconds), so no conversion of it is right. The
  corpus check now also asserts every dwell's seconds are unchanged, so this class is
  caught generally, not only for moves.
- **A Q on a G10/G28/G30/G52/G92 line is refused.** Those codes take the axes and
  suspend the motion, so nothing reads the Q.
- **A Masso program-number header** (a lone `O1234` on the first line of code) is
  allowed. Every other O-word on Masso is still refused.

**Corrected in the sixth review.**

- **G64's P and Q are converted only where G64 is their only reader on the line.**
  That's an allow-list. Beside G0/G1, the plane, units, distance, feed-mode, offset and
  path-control codes, it converts. Beside anything else it's refused: an arc (its P is
  turns, explicit or modal), a cycle, G10 (its P), or any M code (M64's output number,
  M66's input and timeout, user M-codes). The previous round's list of dwell readers
  missed those.
- **A final check: the result must run as the original did, line for line.** The same
  steps, arcs with the same turns, and dwells of the same length. This catches what no
  word rule can see. For example, `Q0.0123` in → `Q0.312` mm turns 10 pecks into 11.
- **Converted values beyond ±1,000,000 are refused** (`TRANSFORM_OUT_OF_RANGE`), as
  for the other transforms (ADR-0033). `formatConverted` throws rather than write an
  exponent.
- **The Masso header must be alone on its line** (comments aside). With anything else
  on the line, the preview drops the whole line, units word and all.
- The corpus check compares arcs' turns too.

**Corrected in the seventh review.**

- **The final check compares what each line DOES, both ways round.** It covers every
  line either run has (an off-radius arc that runs only in the looser inch tolerance is
  caught). For each line it compares:
  - the same steps in order, ending within 2 µm;
  - arcs with the same turns, sweep within 1 mrad, and centre and radius within 2 µm;
  - dwells and waits unchanged.

  It caught two classes:
  - a sliver of arc whose rounded end lands on its start becomes a full circle;
  - an R-format arc near a half circle whose centre jumps when its end is rounded. It
    is inherently ill-conditioned: 25 µm for a 2.5 mm half circle in inches, 0.8 mm for
    a 2.5 m one. One test fixture has one (`abs-then-inc.ngc` line 14), and is now
    refused when converted to inches. The message suggests giving the centre with I/J.

  The original's side reuses the mode check's run (block delete off).

- **A letter an M code also reads is refused**, on any line it would be converted on:
  M66's P/L/Q, M19's R (an angle), user M-codes. M codes that read nothing (M0–M9,
  M30, M48/M49, M60) don't count.
- A modal motion reads a line's words only when the line moves (axis words, or an arc's
  centre). So `M66 P0 L3 Q5` alone converts, as M66's.
- A feed per revolution keeps two more places: 0.1 mm/rev was 0.08% off at 5 inch
  decimals.

**Corrected in the eighth review.**

- **Masso's `M66 … S<n>` skip ranges are treated like block-deletable lines.** When the
  input condition is met, the next n lines are skipped, a path the preview never takes.
  So a mode word (G20/G21, G90/G91, G93–G95) inside the range is refused, and the
  range's G91 rounding has its own carry chain. The range is counted generously: up to
  the n-th line of code after the M66.
- **The final check compares WHERE an arc goes:** its midpoint, centre and radius,
  within 2 µm, plus a coarse sweep check (0.1 rad) so a sliver can never become a full
  circle. A 1 mrad absolute sweep tolerance had refused most small arcs (up to 152 of
  200 random 90° arcs at 0.1 mm radius); now none.
- **It also compares feeds** (mode, and the rate within 0.01 mm/min or 0.01%) and
  spindle speeds, as the corpus check does.
- **A G91 canned cycle's Z isn't a net move** (G98 returns to the initial Z), so it takes
  no part in the rounding carry. Under G99 the cycle ends at R, so R carries on Z. 120
  G91 drill cycles now convert, where they were refused before. Before that, they
  drifted 3 µm.

**Corrected in the ninth review.**

- **The retract mode (G98/G99) is a mode word**, since last round's carry depends on it.
  A change in a `/` line or an M66 skip range is refused, and the run-time comparison
  includes it on cycle lines.
- **The final check runs with block delete on as well as off.** It's a backstop for the
  whole class; every case found so far is caught earlier, by a specific rule.
- **Several M66 skip ranges are each met on their own,** so one carry chain can't serve
  them. An inexact G91 increment inside one is refused when the file has more than one.
- **G98 with R above the start:** the cycle returns to the higher level, so R is then a
  net move and carries.
- **A feed keeps five significant digits,** and the final check compares feeds
  relatively (0.01%). A slow feed can then neither round to zero nor hide behind an
  absolute allowance.
- An M66 range counts lines of code, not a line holding only an N number (generous).

**Corrected in the tenth review.**

- **A motion code (G80, G0–G3, G38.x, a cycle) inside an M66 skip range is refused when
  the file has G91 canned cycles.** A G91 cycle's R is measured from where its series
  began, and the motion code ends a series only on the path that runs it. Skipped, two
  series merge, and the carried R is no longer a net move.
- **Only a skip range that moves counts toward "several ranges"**, since a dwell alone
  can't disturb a carry.
- **The block-delete-on passes run only when there's a `/` to skip,** on a dialect where
  it's a switch.
- **Not changed, and noted:**
  - A restated R within one G91 cycle series is carried as if it began the series. On
    the checked path, the final check refuses where that matters, or the result stays
    within tolerance. That check never runs the met path of an M66 range, so (eleventh
    review) an R inside a range is refused whenever the file has G91 cycles, like a
    motion code. Modelling the series start properly would remove the remaining false
    refusals outside ranges; it's a possible follow-up.
  - The 2 µm contract is on end points, arc midpoints and centres. Sampling the full
    path of a P2 helix reaches 2.5 µm between those points.
  - A feed keeps five significant digits with no lower limit on decimals. What Masso
    reads below that is unconfirmed (machine tests).

**Corrected in the twelfth review.**

- **A motion code inside an M66 skip range is refused when a later line relies on it,**
  with or without G91 cycles. "Relies" means a line outside the range carries a word the
  modal motion reads (X/Y/Z/I/J/K/R, or a Q no M code reads) before the next motion
  code that always runs. On the met path that line runs under the motion before the
  range. Unrefused, a G2 in a range turned a 0.0001 mm sliver of G3 into a full circle,
  and a G0 in a range left the next line's G83 peck in inches.
- **Plane and cutter-compensation codes (G17–G19, G40–G42) inside a range are refused**
  like mode codes. On the met path they decide whether the cycle lines after them run at
  all.
- **Not changed, and noted:** an R inside a range is still refused whenever the file has
  G91 canned cycles, an arc's R and a G90 cycle's R included. That's conservative, and
  the message now says why.

**Corrected in the thirteenth review.**

- **A follower is exempt only if it is SURELY skipped whenever the motion word is.**
  It must lie within the first n physical lines after the M66 of every range that
  may hold the motion word. Masso's S count is unconfirmed: if it counts comments,
  blanks and N-only lines, a follower after one of them is outside the range, under
  the old motion. The generous count stays for refusing.
- **A follower leaks only if a met path leaves another motion in force than its text
  says.** The motion before the range is compared with the text's motion at the
  follower, and the scan goes on to the next always-run motion word. CAM that
  restates the modal G1 in a range is no longer refused.
- **A program end (M2, M30, `%`) inside a range is refused when code follows it.**
  Met, the program runs on past it, but every check runs the path that stops there.
  A conditional end ("M66 … S1", then M30) with code after it is refused. An extra
  checked pass would accept it, which is a possible follow-up.

**Corrected in the fourteenth review.**

- **An M66 whose S isn't a single whole number is refused.** S1.5 skips one line or
  two, depending on whether Masso rounds or truncates, and "S2 S1" depends on which S
  it reads. S1.0 is still S1.
- **The reliance scan no longer goes quadratic on one big range.** It starts at the
  nearest physical end of the motion word's ranges, and the scan is shared by every
  motion word with the same ranges. A 40,000-line range had taken 89 s; it now takes
  under a second. It was not linear in general, though: a long range with comments
  interleaved, a short range before every line, and a range to the end of the file
  before every line stayed quadratic or worse (5,000 lines: up to 26 s).
  _Since fixed:_ the range checks are one sweep over the lines plus indexes built
  backwards, so they are near-linear on every shape (20,000 lines: about a second), with
  a timing test for each. The S value is also read from its text, since
  S1.9999999999999999 parses as 2, and a bare S is refused.
- **Not changed, and noted:**
  - The physical-line rule assumes the parser's lines are Masso's lines. A lone CR
    counts as a line break here; whether Masso agrees is unconfirmed.
  - It still over-refuses when a motion word always runs before the follower
    whenever the follower runs. That's conservative.
  - It compares the motion before EVERY range that may hold the motion word. Comparing
    only the latest-starting range would be enough, and would refuse less. Any met range
    that skips this motion word must start after the last motion word that ran. So
    this is a known over-refusal, kept for simplicity (reviewer's oracle: 250k programs,
    0 leaks either way). Example, refused here though it can't leak: `G0 X0 Z5`,
    `M66 … S4`, `G1 X2 F100`, `M66 … S1`, `G1 X3`, `X4`.

**Evidence.** On every fixture, converting to inches and to mm, with both unit
assumptions, moves nothing: every step lands where it did (within 2 µm) at the same feed
(within 0.01 mm/min), with arc directions unchanged. A fast-check property converts long
random G91 programs without drift, and each of the review's probes is a unit test. mm → inch → mm is
within 1 µm. 39 of the 47 fixtures convert (38 to inches: see the seventh review). The rest are refused: for expressions,
for G87/G88, or for an exponent's E word. The run-time mode guard refuses none of them.

**Amended 2026-12-26: where a G91 run of canned cycles began.** The follow-up noted in the
tenth review.

- **The interpreter reports whether a run of canned cycles is open** (`ModalState`
  `cycleSeriesOpen`, through `onBlock` as each line starts). A cycle line opens one; only a
  line that runs another motion (G0–G3, G80, G38.x) ends it. A comment, a blank line, a
  line with only F or S, a dwell and G10/G28/G30/G52/G92 don't (LinuxCNC 2.9
  `convert_motion` and `enhance_block`).
- **The conversion tracks the open run in the text, and the run decides:** on a G91 cycle
  line, a text that disagrees with the run refuses the line, like units, distance mode
  and the retract mode.
- **A G91 cycle's R takes the carry as it stood where the run began,** since R is measured
  from there, not from where the line starts. A line ends at the R level (G99, or G98 with
  R above the start) with the carry R left; one that returns to where the run began, with
  the carry from there. A repeat count steps X and Y each time, but R counts once.
- **Refused:** a G91 cycle whose run includes a cycle line that may not run (block delete
  where it's a switch, or an M66 range), where the start's carry matters; a G91 cycle
  outside the XY plane (not modelled: LinuxCNC measures it along another axis); a G91
  cycle reusing an R given under G90; and a G91 cycle line that may not run whose end
  level was rounded differently from its own chain (the level was rounded on the chain
  that opened the run, so writing it there would count it twice).
- **A cycle line already in the target's units** is written as it is: its R is still the
  run's last, ending exactly R from where the run began.
- **The M66 gate is scoped to the run:** a motion code inside a range is refused when a
  run is open or the line opens one, and a cycle's R when it restates one, while a G91
  cycle follows. An arc's R, a G90 cycle's R with no G91 cycle after it, and a motion code
  before any run now convert. With subprograms or loops the text can't tell which run is
  open, so the file-wide rule stays there.
- **Measured:** 200 programs with a restated G91 R inside each run (random R, K=100, both
  directions, G98 and G99): 61 were refused before, and the worst accepted was 1.94 µm;
  now none are refused, and the worst is 1.0 µm.

**Amended 2026-12-28: a G91 cycle that reuses an R given under G90.** Refused until now.

- **LinuxCNC keeps the number** (`interp_cycles.cc`: `convert_cycle` takes `cycle_r`, and
  `convert_cycle_xy` adds it to `old_cc` under G91), so the R given as a height is reused
  as a distance from where the run began. It converts, and its rounding is carried as a
  G91 R's is.
- **Whether a controller does that is a dialect rule,** `cycleRAcrossModes`. Only
  `same-number` converts; anything else, a rules object without the rule included, is
  refused. Masso's docs don't say and it hasn't been tested there, so it's `untested`.
- **Still refused everywhere:** when the units changed after that R was given; when a cycle
  line of the run may not run; and with subroutines or loops, where the text can't say
  which R ran last.
- **Measured:** 120 programs of G90 and G91 cycles mixed, both directions, for each of 3,
  30 and 100 runs of cycles: 102, 8 and 0 converted before; 120, 120 and 118 do now, and
  the worst is 1.92 µm. The final check refused the other 2, until the next amendment.

**Amended 2026-12-29: a G90 cycle under G98 keeps the rounding of the level it goes back
to.** Its Z word is the hole's bottom, not where the line ends, so it no longer clears the
carry: the carry is what it was where the run of cycles began.

- **Not where a cycle line of the run may not run** (block delete or an M66 range), nor in
  G18/G19, where Z is a position: there it's cleared, as before.
- **With R above the start** the line ends at R instead, which the text can't tell. The
  carry is then off by less than one written step, once: the next absolute Z clears it, and
  the final check still measures the result.
- **Measured:** 120 programs each, both directions, 3, 30 and 100 runs of cycles. G90 and
  G91 mixed (LinuxCNC): the last 2 convert, and the worst is 1.86 µm. The same with R above
  the start: 115 → 120 at 100 runs, worst 1.79 µm. G90 cycles only (LinuxCNC and Masso): 118
  → 120 at 30 runs and 115 → 120 at 100, worst 1.44 µm.

## ADR-0035: Whole-job checks

**Status:** Accepted, 2026-09-28. Operator request.

**Decision.** `programChecks(program, result, dialect)` in the core reports what a
controller needs to run a job start to finish, as warnings:

- `PROGRAM_END`: the job doesn't end the way the controller needs.
  - **Masso finishes a job only on M30.** Without it, the job never finishes (the
    operator, on the machine), and M2 is warned about too.
  - LinuxCNC and generic accept M2 or M30.
- `PROGRAM_SPINDLE_ON_AT_END`: the spindle is still on when the job ends. Masso expects
  M5 before M30.
- `PROGRAM_SPINDLE_NO_SPEED`: M3/M4 with no S programmed yet, or at S0. All controllers.
  The message notes that a router whose speed is set by hand will expect this.
- `PROGRAM_CUT_SPINDLE_OFF`: the job cuts (a feed move or arc) with the spindle never
  started, or stopped. All controllers. Rapids don't count. The message allows that an
  air cut or test may intend it.

The checks are **dialect data** (`InterpreterRules.programChecks`: which end code,
whether M5 must come first, whether a tool change stops the spindle, whether to check
speeds and the spindle while cutting). So they vary by controller, and a
custom controller (roadmap) will set them.

- **Separate from `interpret`.** The interpreter reports what each line does; these
  judge a whole job. So the viewer's `loadProgram`, which loads jobs, runs them, and
  the playground shows them with the other diagnostics. A snippet (a test, a transform,
  a parity check) isn't told it lacks an M30.
- **On real jobs:** the operator's BB and MillMage programs (ending `M5`, then `M30`)
  raise nothing. The Masso machine-test air cut and upstream's Tux, neither of which
  starts the spindle, are flagged.
- **Still to confirm on the machine:** what Masso does with M2, and with no end code,
  and whether it stops the spindle itself at M30. Masso's documentation describes M30
  as "end the program and rewind" (with L repeats) and M02 as "program end", and says
  nothing more.

**Corrected in review.** The first version missed the two ways a job actually cuts
with the spindle stopped, and gave a false end warning. Fixed:

- **A tool change stops the spindle.** LinuxCNC's M6: "When the tool change is
  complete: The spindle will be stopped." That's `toolChangeStopsSpindle`: true for
  LinuxCNC, and for Masso too. Masso's docs ask for M5 before M6, and what it does
  without one is unconfirmed, so it's assumed to stop (the safe way round). This is on
  the machine-test list.
- **The checks follow the run into subprogram files.** A Masso M98 is always a file, so
  skipping them skipped Masso's subprograms entirely. A warning raised in a file names
  it.
- **A run cut short skips the end checks.** When the interpreter stopped early (a
  subprogram the host didn't supply, a safety limit), it never reached the end. So
  `InterpretResult.completed` is new, and the end checks run only when it's true. The
  error that stopped the run already says why.
- **The cut warning re-arms** on every M3/M4, M5 and tool change. So a harmless early
  move can't use it up and hide a plunge after the next tool change. The speed warning
  is still once per job.
- **Fewer false alarms.** A feed move that only raises Z isn't a cut, and neither is a
  G53 move in the main program (machine positioning). A file ending at a closing `%` on
  LinuxCNC gets its own message: that ends the run, but doesn't reset the machine. An
  M99 ending gets its own message too. An empty file raises nothing.
- A dialect without `programChecks` (built before it existed) gets LinuxCNC's.
- **Known limit:** a plasma or laser on Masso runs M3 without S. It gets
  `PROGRAM_SPINDLE_NO_SPEED`, and the message says that's expected there. A custom
  controller (roadmap) can turn the check off.

**The interpreter now stops the spindle at a tool change too** (follow-up). The checks
modelled it first; the interpreter kept the spindle running across M6, so the summary
missed a cut after a tool change with no new M3. On a dialect whose tool change stops
the spindle (`toolChangeStopsSpindle`, true for LinuxCNC and, the safe way round,
Masso), M6 now leaves it off. That's a spindle step with `by: 'tool-change'`. It comes
after the tool change and before any M3/M4 on the same line, in RS274's order, so
`M6 M3` ends with it running. The summary doesn't count it as a spindle command.

## ADR-0036: Feed and spindle overrides

**Status:** Accepted, 2026-09-28. Parcel 4c.

**Decision.** Two ops in the transform recipe write an override into the program, as a
controller's override knob would at run time:

- `{ op: 'feed', percent, only?: 'cut' | 'plunge', lines?: { from, to } }` scales F.
- `{ op: 'spindle', percent, lines? }` scales S. Masso's M66, where S is a line-skip
  count, is left alone.

Rapids have no F, so they're out of reach. Inverse-time and per-revolution feeds scale
too; the factor means the same thing.

- **Move types.** A line is a _plunge_ when all its feed moves are vertical (Z only,
  either way: a boring cycle feeds back out), and a _cut_ otherwise, ramps included.
  Canned-cycle feeds are plunges. The types come from the interpreter's steps.
- **F is modal.** A program often sets one F for plunges and cuts alike, so overriding
  only one kind (or only a range of lines) means giving those lines their own F, and
  restoring the original on the next line of the other kind. The walker tracks the F the
  controller actually has after the edits, and writes or inserts an F only where it
  would otherwise be wrong. An F on a line with no feed move keeps the original value,
  and the next feed move gets what it needs. Every other line stays byte-for-byte.
- **Precision:** F to at least 1 decimal (mm) or 2 (inch); S to whole revolutions,
  unless the source had decimals.
- **Refused:** an expression in F or S. Also, for an override limited to a move type or
  a line range, any control flow: which lines run as what can't be known then. A plain
  override of every feed is fine with control flow, since every F scales the same
  wherever it runs.
- **Warned:** moves before any F (the machine's rate), which an override in the program
  can't reach.
- **Refused, too:** a selective override on a controller where `/` is a switch
  (LinuxCNC, generic), when a block-deletable line feeds, sets F or changes the feed
  mode. Whether that line runs is the operator's choice, and the F in force after it
  depends on it (the class the second review of the units conversion found). Masso runs
  `/` lines, so it's unaffected.

**Evidence.** A corpus property over every fixture, for all, plunges only, and cuts
only. The geometry is identical, and every move's actual feed (as the interpreter reads
the result) is exactly the original times the override where it applies, and exactly the
original where it doesn't. A mutation that skips the restore after an overridden plunge
fails both it and a unit test.

## ADR-0037: Arc to line conversion

**Status:** Accepted, 2026-09-28. Operator decisions on the plan's Phase 4 issue.

**Decision.** `{ op: 'arcs' }` turns G2/G3 arcs into runs of G1 chords, for
controllers or tools that handle arcs badly. The operator's decisions:

- The default tolerance is **0.01 mm**: the most any chord may stray from the true arc.
  A user can set their own.
- **Every arc** is converted by default. Optional filters narrow it: a line range,
  and/or a radius band (for example, only the tiny arcs a controller chokes on).
- **G91 arcs carry rounding** from chord to chord, as the units conversion does
  (ADR-0034). So the arc ends exactly where it did.

How it works:

- **The geometry is the interpreter's**: the same centre, sweep, helix and spiral
  that the viewer draws, sampled by the viewer's own arc function. Chords are evenly
  spaced in angle. There are enough of them that the chord's sagitta **plus** the
  rounding of the written numbers stays within the tolerance. Numbers get at least
  3 decimals in mm and 4 in inches, and more when the tolerance needs them. The
  tolerance is always in mm, converted for inch lines.
- **What happens to the arc's line.** The first chord keeps everything else on the
  line: its N number, F, S, M codes and comments. G2/G3 becomes G1, or G1 is added if
  the arc motion was modal. The first chord's end replaces the arc's words (X/Y/Z,
  I/J/K, R, P). Later chords carry only the moving axes: the plane's two, plus the
  normal axis on a helix. They follow the source's letter case and spacing.
- **The end is exact.** In G90 the last chord uses the line's own end words,
  verbatim. An axis the line doesn't name (a full circle's start) is written at the
  precision that makes it exact. In G91 the carried rounding makes the increments sum
  exactly.
- **Modal motion.** After the chords, G1 is in force, not G2/G3. So an arc that is
  left out by a filter, and relied on the modal G2/G3, gets G2/G3 written on it again.
  Under control flow, where the text order isn't the run order, that happens whenever
  anything was converted.
- **Block delete.** Every chord of a block-deleted arc is block-deleted too. The
  program is interpreted with the switch on and off.
- **Every run must agree.** A line that runs more than once (a subroutine, a loop, or
  with block delete on and off) must convert the same way every time, or it's refused.
  A G91 arc in a loop is fine: its chords are relative, and so identical each time. An
  arc in a G90 subroutine called from two places isn't.
- **Modes come from the run, not the text.** An arc's units, distance mode and cutter
  compensation are the ones it RUNS in. The interpreter's `onBlock` hook reports them
  (the units review found that a subroutine runs in its caller's modes, and a
  block-deleted mode word may not run). A subroutine body whose text says G90, called
  under G91, is converted as incremental. One called under two different modes, or an
  arc after a block-deleted mode change, is refused, and the message names the modes.
- **Refused:**
  - expressions or parameters on an arc's line;
  - other axes (A/B/C/U/V/W) on the line;
  - M codes that act after the move (M0, M1, M2, M30, M60, M98, M99), which would end
    up after the first chord;
  - inverse-time feed (G93), where each chord would need its own F;
  - cutter compensation in force: the controller would offset the chords, not the arc,
    and short chords can stop it on an inside corner;
  - more than 100,000 chords for one arc, or 2,000,000 lines in all;
- **Not refused: coordinate rotation** (G68, G10 R). The interpreter doesn't simulate
  it, so its coordinates are the programmed ones. A rotation maps the chords of an arc
  onto the chords of the rotated arc, so the conversion is right either way.
- **An arc that never runs** (a branch not taken, after the end, or rejected by the
  interpreter) is left as it is, with a warning.
- **A Masso subprogram file (M99) is refused.** It starts where its caller left the tool,
  but the preview runs it from the origin, so its chords would start in the wrong place.
  A LinuxCNC library sub, never called here, never runs, so its arcs are left alone.
- **A run that stops before the end is refused.** The arcs after the stop were never
  seen, and an arc seen before it might run again after it, in other modes. An arc the
  run executed always has its modes. The conversion never falls back to a default.
  Fanuc-style in-file M98 bodies, which LinuxCNC's preview doesn't run, keep their arcs
  as arcs, with the warning (review of #37 and #40).

**Verified.**

- A fast-check property over random arcs: any plane, clockwise or not, helical or not,
  G90 or G91, mm or inch, at tolerances from 0.001 to 0.2 mm. Every chord is compared
  at five points with the arc at the same fraction of its sweep, which bounds the
  distance from above. The last chord ends on the arc's end (within 1 nm), and the move
  after it lands where it did.
- The transform corpus runs the same check on every fixture. Twelve convert, including
  Aztec's 240 arcs (1,153 chords), and none are refused.
- 10,000 small G91 arcs end within 1 µm.
- Removing any guard (the carry, the rounding allowance, block-delete prefixes, modal
  re-statement, the every-run check, the verbatim end, the compensation refusal) fails
  a test.

**Out-of-range results** (after the fix to the other transforms, ADR-0033): an override
whose scaled F or S would be beyond ±1,000,000 is refused (`TRANSFORM_OUT_OF_RANGE`)
before anything is written.

**Out-of-range chords** (after the fix to the other transforms, ADR-0033): a chord can
bulge past the arc's end points. One beyond ±1,000,000 refuses the arc
(`TRANSFORM_OUT_OF_RANGE`) rather than reaching the formatter.

**The worker budget is raised to 50 kB** (operator decision, 2026-09-28; ADR-0031 set
40 kB when the worker only read programs). Since the transform panel (ADR-0038), the
playground's worker also runs the transforms. So each transform parcel grows it: 31.7 kB
on main, then 36.0 with units, 37.5 with overrides, and 40.2 with arc to line. The page
budget stays 300 kB.

**Raised again, to 55 kB** (decided 2026-12-26). The worker was 49.2 kB on main. The
transforms' refusals for lines that may not run, work offset changes and modal spindle
speed took it to 50.2. Most of that is the text of the refusals, which say what's wrong
and what to do instead. A budget that gets shorter messages out of safety checks works
against them, so the budget moves and the messages stay. 55 kB leaves about 5 kB, and a
whole feature can't slip in unnoticed. **At 55 kB, the transforms move to a worker chunk
of their own**, loaded when the transform panel is first used and with its own budget.
The budget isn't raised again.

**Done, 2026-12-29**, at 52.2 kB: the transforms have a worker script of their own
(ADR-0038's amendment of that date). The budgets are now 35 kB for the reader and 55 kB
for the transforms.

## ADR-0038: The playground's transform panel

**Status:** Accepted, 2026-09-28. Parcel 4e-1.

**Decision.** The playground gets a Transform panel for the 4a operations: move,
rotate, mirror and scale. Each transform applied goes on a history, with undo and redo,
a recipe that can be saved and applied to another file, and the original drawn faintly
behind the result. The units preference, the convert-units action, and the override
and arc-to-line controls follow when their core parcels merge (4e-2).

- **Transforms run in a worker**, so a big file doesn't freeze the page. There's one
  worker script, which answers both the viewer's load requests and transform requests.
  So the core is bundled once, and the budget grows by the transform code only (worker
  26.6 → 31.7 kB, page 259.1 → 262.4 kB gzipped, of 40 and 300). The page runs three
  instances: the loader, the transforms, and the original's loader. A long transform
  never holds up reading the program. It is stopped after two minutes.
  **Amended 2026-12-29: two worker scripts.** One reads programs; the other transforms,
  and is fetched when the first transform runs. The one script had grown from 31.7 to
  52.2 kB, all of it downloaded to show a program. Now that takes 30.9 kB, and a first
  transform fetches 47.2 kB more, with its own copy of the core. A chunk loaded by the
  one script would avoid the copy only if the core were built in pieces: it ships as one
  module, which a bundler can't split between chunks. If the script can't be fetched, the
  panel says that the transform failed, nothing changes, and the next try fetches it
  again.
- **The history means "these ops, applied to the original, give the text on
  screen".** That's the recipe, and a test checks it against the core. An edit by
  hand therefore starts the history again, with the edited text as the new original:
  a recipe that no longer reproduced the screen would be worse than none. The page
  says so when it happens. Opening a file starts again too.
- **A refused transform changes nothing.** Its reasons are listed with their lines, as
  diagnostics are. A result for text that was typed into while the transform ran is
  discarded, not applied.
- **The panel has its own status line.** Each transform is followed by a re-read,
  which writes the page's status ("Read in … ms"). So an outcome posted there flashed
  past unseen (found by the browser tests).
- **Changing the controller starts the history again**, as an edit by hand does: the
  steps were worked out for the old one, and a recipe saved afterwards would claim the
  new one.
- **Recipes** are a small JSON file (`woodpatch-gcode-recipe`, version 1: the ops and
  the controller they were made for). On the way in, every op is checked as the core
  checks it, so a misspelt field is refused, naming the step, never read as zero. The
  ops are applied one at a time, so each can be undone, stopping at the first refusal.
  A recipe made for another controller applies to the current one, and says so. A recipe has at most 256 steps: each is a transform, a re-read and a copy of the
  text, so a shared file of tens of thousands could hang the tab.
  **Amended 2026-12-24 (an efficiency review): a recipe is one worker request.** The
  worker applies each op to the last one's result and posts each step as it's done, so
  the history still gets one entry a step, and a refusal still stops it with the steps
  before it kept. Each step restarts the 120 s limit, as each request did, and the
  panel says which step it's on. A result is refused if the controller changed while
  it ran, as well as the text: its steps were worked out for the old controller (one
  transform had the same gap). The editor takes the result once, and the program is read once. It
  used to take each step's result, and on a 25 MB program the editor's side of a step
  alone (copying the text out and replacing it) took 533 to 984 ms, before the re-read
  that each step started and the next one cancelled. Two differences, both on failure:
  if the worker fails or the text is edited while it runs, nothing is applied (it used
  to keep the steps before), and the panel stays busy for the whole recipe, so undo
  can't run between steps.
- **The original is drawn faintly, not diffed.** The viewer gained `setGhost` on both
  views: one muted colour under the path, never pickable. Framing takes both in, so a
  move of 100 mm keeps both in view. It can be hidden. Since 2026-12-24 (the efficiency
  review), the 3D ghost has no colour buffer (its one colour is the material's: 24
  bytes a segment, 21.8 MB on 908k segments, and a quarter of the build time), and a
  new result over the same original moves the ghost instead of building it again. The
  panel compares the original by its string, not by a key that joined it to the dialect
  and so copied the whole original on every refresh.
- **Saving** is a download of the editor's text (`name-transformed.ext` when
  transforms are in effect) or of the recipe (`name.recipe.json`). Nothing is uploaded.
- **Layout:** the panel is a closed `<details>` above the code, one line tall, so it
  can't shift the page on load (the Lighthouse gate, ADR-0031). Opened, it scrolls
  within 40% of the height.

**Tests.** Unit tests for the history and recipes (the playground's first; vitest,
`src/` only), viewer tests for the combined framing, and browser tests:

- apply, undo and redo;
- the original drawn and hidden;
- a refusal listed with nothing changed;
- an edit by hand resetting the history;
- the recipe and G-code downloads, and a saved recipe applied to another file;
- a misspelt recipe refused.

## ADR-0039: Security policy, Dependabot, and reuse pinned by hash

**Status:** Accepted, 2026-10-04; amended 2026-10-05 (the DCO exemption) after review.
Operator decisions on an external review's findings.

**Decision.**

- **Vulnerabilities are reported through GitHub's private vulnerability reporting**
  (`SECURITY.md`), so no address has to be published.
- **Dependabot watches the pnpm workspace**, weekly, with a **7-day cooldown** to match
  `minimumReleaseAge`. Minor and patch bumps are grouped into one PR. It also watches
  the reuse pins in `.github/ci` (pip, same cooldown). There are no GitHub Actions to
  watch (ADR-0006). Node and pnpm, pinned by hash in `setup-toolchain.sh`, are bumped
  by hand: Dependabot can't read that file.
- **`reuse` is pinned by hash, its build included.** Its one wheel is tagged for a newer
  glibc than the CI runner's, so pip builds it from the sdist, and `--require-hashes`
  doesn't cover build dependencies (pip fetches the newest build backend, unpinned).
  So the build backend (poetry-core) is pinned in `reuse-build-requirements.txt` and
  installed first, and reuse is built with `--no-build-isolation`, everything else
  binary-only. pip fetches nothing that isn't in those two files.
- **The DCO certifies human contributions; for a bot's dependency bump, the approving
  reviewer is the gate** (operator ruling, 2026-10-05). `check-dco.sh` exempts a commit
  only if all of these hold: the PR was opened by `dependabot[bot]` (from the event
  payload, read as data); the commit's author is Dependabot's noreply address; and the
  commit was **signed by GitHub on Dependabot's behalf**: its signature is verified with
  reason `valid`, and its committer is GitHub's `web-flow` (the API, read-only token).
  "Verified" alone isn't enough: GitHub checks a signature against the committer, and
  the author field is free text. Any other commit on such a PR still needs a sign-off.
  The check fails closed: a failed lookup or an odd answer is "no".
  `check-dco.test.sh` shows each condition is needed.
- **CI runs `check-dco.sh` from the base branch**, so an edit to it can't judge its own
  PR. But on `pull_request` the workflow itself comes from the PR's merge commit, so a
  PR that edits `ci.yml` could still run its own script. The real protection is
  **CODEOWNERS on `.github/` plus required code-owner review and last-push approval** on
  `main`, both on since 2026-10-12. Don't relax them without replacing that.
  (GitHub's "sign off web-based commits" setting doesn't help: Dependabot's sign-off
  line doesn't match its author address.)

**Consequences.**

- pnpm's `minimumReleaseAge` still applies when Dependabot regenerates the lockfile.
  So a security fix younger than 7 days may fail to resolve. If it does, list the
  package in `minimumReleaseAgeExclude` for that update, and record why.
- **Found on the first run (2026-10-21): Dependabot runs here, but can't update a
  pnpm 12 lockfile.** Its first PR, a security update for vite, changed
  `package.json` only, so CI's frozen-lockfile install refused it. Until Dependabot
  handles pnpm 12, its PRs are alerts, not merges: the maintainer opens a replacement
  PR with the same bump and a regenerated lockfile (`pnpm install`, which applies the
  7-day release-age gate), and closes Dependabot's PR, pointing to it. Version updates
  are handled the same way. Security updates are acted on within days.
  The first such pair: Dependabot's #67 (vite 8.3.3) is closed in favour of #70.
  **Dependabot's PRs are never merged here.** If that ever changes, the sign-off
  exemption first gets the check on who sent the event.
- **Transitive security floors** go in `overrides` in `pnpm-workspace.yaml`, each with
  the advisory it answers, and come out once nothing resolves below them. The first:
  launch-editor ^2.14.2 (reached through @changesets/cli), alongside the vite update.
- That first PR also tripped the private-references check: Dependabot's release notes
  link upstream issues as `<a href="https://redirect.github.com/o/r/issues/N">#N</a>`.
  The check now reads the whole URL (any path depth, and the redirect host), and lets
  a number through when it is the text of another owner's link to that same number.

## ADR-0040: The estimate server's security boundary

**Status:** Accepted, 2026-10-12. Amended in place 2026-10-22, before any server code:
the caller check moved from `SO_PEERCRED` to the socket's permissions (see "Amended
before any server code" below). **Amended by ADR-0041** (machine records come with each
request, and the cache key holds their content hash). Operator sign-off after review,
before any server code (an external review asked that this be settled first). Binds
`@woodpatch/gcode-server`.

**Context.** The server estimates machining time for G-code that customers upload, and
the estimate feeds quotes. So its input is untrusted, it runs beside an application
that holds secrets, and a wrong or stale answer costs money. Small files can expand into
a great deal of work.

**Decision.**

- **Not on any network.** The server listens only on a Unix socket on the calling
  application's host, never on TCP (any local process can reach localhost). The socket's
  permissions (0660, owned by root and a dedicated group that holds only the caller)
  limit who can connect, as the next point sets out.
  Customers never reach it directly: their requests go through the calling application.
- **Caller identity from the socket's permissions, which the kernel enforces.** Only a
  process that can search the socket's directory and write the socket can `connect()`,
  so the socket's group IS the identity check:
  - **The directory:** `/run/wp-gcode/`, owned `root:<group>`, mode 0750, made by
    `tmpfiles.d` (`d /run/wp-gcode 0750 root <group> -`, which also corrects an existing
    directory). Not `RuntimeDirectory=`: that directory belongs to the service's user,
    so the server could swap the socket, and it's deleted when the service stops while
    the socket unit still listens.
  - **The socket:** `/run/wp-gcode/gcode.sock`, created by systemd's socket unit
    (`ListenStream=`, `SocketUser=root`, `SocketGroup=<group>`, `SocketMode=0660`,
    `RemoveOnStop=yes`). Nobody but root can replace it or change its mode.
  - **The server** never creates or changes the socket: it receives it from systemd.
  - **The group** is a local system group with a reserved gid outside the directory
    service's range (the kernel checks the gid NUMBER). It holds ONLY the calling
    application's user, and changing that is a reviewed change: **the review is the
    real control**.
  - **Directory-sourced identities.** Users and groups also come from the directory
    service (LDAP via sssd), which `/etc/group` and `/etc/passwd` don't show. For those,
    the control is the reserved gid: it lies outside every ID range the directory
    service maps, so no directory user or group can carry it. The tripwire checks that
    the sssd ID-range configuration excludes the gid.
  - **A tripwire at start.** The check runs with full privileges, outside the sandbox
    (`ExecStartPre=+…`, with no `-`, so a failure fails the start). It must: the
    service's own user is a dynamic user outside `<group>`, so it can't enter the
    directory or read `/etc/gshadow`. Adding that user to the group would break
    "exactly the caller". The check refuses to start when:
    - the group's members aren't exactly the caller's user, in `/etc/group` and in
      `/etc/gshadow` alike;
    - the group's password field in `/etc/gshadow` doesn't start with `!` or `*`, or
      has any group administrators (either would let `newgrp` or `gpasswd` get round
      the membership rule);
    - any user other than the caller's has the gid as its PRIMARY group. `getent`
      lists only supplementary members, so the check reads `/etc/passwd` directly;
    - another group has the same gid, or `getent group <gid>` doesn't resolve to that
      name;
    - the sssd ID ranges include the gid;
    - the directory isn't `root:<group>` 0750.
  - **The socket's own check runs after it is bound.** A socket unit's `ExecStartPre=`
    runs before the socket exists (and with `RemoveOnStop=yes` it never exists then).
    So the socket unit runs the group, directory and identity checks above in
    `ExecStartPre=`, and checks the socket itself (`root:<group>` 0660) in
    `ExecStartPost=`. A failure there fails the socket unit, which stops listening.
  - **How it fails closed.** A single failed check doesn't trip anything by itself:
    the server just doesn't run while the check fails. Repeated socket-triggered
    starts then hit the service's start limit, and the socket unit fails with
    `service-start-limit-hit` and stops listening. If the service's start limit is
    ever disabled (`StartLimitIntervalSec=0`), the socket's own trigger limit does the
    same job, and the socket unit fails with `trigger-limit-hit`. Either way, nothing
    then answers on the socket until an operator fixes the cause and restarts the
    units.
  - **The directory exists before the socket.** tmpfiles makes it (socket units order
    after `systemd-tmpfiles-setup` by default), and installing runs
    `systemd-tmpfiles --create` before the first start. If it's missing or wrong, the
    socket unit's `ExecStartPre=` check refuses before systemd would create it, so no
    `DirectoryMode=` is needed.
  - **What's left: the caller can hand its access on.** Any member of the group can
    pass access to someone else, for instance with a setgid-`<group>` executable, by
    passing on a connected socket, or by relaying requests. That is the caller acting
    for them, and no permission check can stop it. The caller is trusted to this extent;
    the check makes sure it's the ONLY one so trusted.
  - **The unit files** (socket, service, tmpfiles and the check) ship with the server's
    PR, and are reviewed against this list.
  - **A token is optional defence in depth, not the control:** on one host, whatever
    can read the caller's config can read a token. If used, it reaches the service as a
    credential (`LoadCredential=`), never through the environment. The server logs
    whether it runs with one, and never logs the token or a hash of it.
  - **Off the host, this is reopened.** mTLS adds nothing on a local socket. If the
    server ever moves off the host, this decision is reopened (mTLS, or a token over TLS
    plus network restriction).
  - **Amended before any server code.** This first said the server would read each
    connection's peer credentials (`SO_PEERCRED`). Node doesn't expose them on a Unix
    socket, and reading them would need a native addon, which this ADR rules out (it
    would call for a container or VM). systemd's per-connection instances (`Accept=yes`)
    WOULD expose the peer (systemd names each instance with the peer's pid and uid).
    They were rejected for other reasons:
    - one Node process per connection defeats the bounded pool, the fair share and the
      cache;
    - it adds Node's start-up time to every request;
    - it lets any member of the group spawn processes.
- **A sandbox that leaves a compromised parser with nothing.** It runs as a systemd
  service with:
  - its own unprivileged user (`DynamicUser=yes` or a dedicated no-login user);
  - `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes`, `NoNewPrivileges=yes`;
  - `InaccessiblePaths=` covering the calling application's code, config and data;
  - `PrivateNetwork=yes` and `RestrictAddressFamilies=AF_UNIX`: no network at all (the
    Unix socket is a file, so it still works);
  - `SystemCallFilter=@system-service` and `SystemCallArchitectures=native`;
  - an empty `CapabilityBoundingSet=`, `PrivateDevices=yes`, `ProtectKernelTunables=yes`,
    `ProtectKernelModules=yes`, `ProtectKernelLogs=yes`, `ProtectControlGroups=yes`,
    `RestrictNamespaces=yes`, `LockPersonality=yes`, `RestrictSUIDSGID=yes`,
    `ProtectClock=yes`, `ProtectHostname=yes`, `ProtectProc=invisible` and `UMask=0077`;
  - `MemoryMax=`, `CPUQuota=` and `TasksMax=`;
  - the socket created by **socket activation**, as above (the dynamic user doesn't
    exist yet when the socket is made, so it isn't the owner; the service receives the
    listening socket from systemd and needs no permission on the file). With
    `DynamicUser` and `ProtectSystem=strict` the service can't create the socket
    itself, and the sandbox must not be loosened to let it;
  - NOT `MemoryDenyWriteExecute`, deliberately: V8's JIT needs writable executable
    memory.
- **No container or VM, unless needed.** One becomes necessary only if the server ever
  needs a network listener or native addons.
- **Synchronous, inside nested time limits.** The server answers one request at a time
  per worker, within its own wall-clock budget. Large files are the caller's concern: it
  calls from a queued job. The budgets nest so the innermost layer always gives up first,
  and nothing is killed mid-write by an outer one: server budget < the caller's HTTP
  timeout < the job's timeout < the worker's timeout < the queue's retry-after. A
  timeout or "busy" answer fails the job with a clear status on the quote. Retries are
  none, or bounded with backoff: never a retry storm.
- **Every pass is near-linear.** The tokenizer, the interpreter, the transforms and the
  checks must each run in time near-linear in the input. A transform that scans the text
  statically emits no interpreter steps, so a step cap never sees it: a few hundred KB
  that is quadratic there would hold a worker for its whole budget. Each known
  superlinear shape becomes a named hostile case in the Phase 5 suite, and is fixed
  before the server exposes that pass. The wall-clock budget is the backstop, not the
  control.
- **Limits count expanded work, not input size.** Each request is limited on:
  - **bytes:** the body is read with a hard byte limit at the socket, and a declared
    length over 20 MB is refused before any parsing;
  - **lines:** at most 2 million, and a single huge line is bounded by the tokenizer's
    per-line caps;
  - **calls:** subroutine and subprogram calls are capped in depth AND in total, since
    depth alone allows a wide fan-out;
  - **loops:** iterations are capped across the whole program, not per loop;
  - **expansions:** steps are counted after expansion, so every canned-cycle peck and
    repeat, and every arc segment, counts; arcs also have a per-arc and a total segment
    cap;
  - **expressions:** nesting is capped (already `EXPR_TOO_DEEP`), the worker has a
    stack-size limit, and non-finite values are diagnostics, never crashes;
  - **output:** the toolpath and the diagnostics in a response are capped (the per-line
    and per-run caps are the pattern), so a huge but legal program can't produce a huge
    response;
  - **time and memory:** each job runs in a `worker_thread` with `resourceLimits` (heap
    and stack), and is terminated at its wall-clock budget.
- **A bounded, fair pool.** A fixed pool of workers serves a bounded queue; past it the
  server answers "busy" (429/503) instead of queueing without limit. Each customer or
  account gets a fair share (a per-scope concurrency limit), so one can't take the pool.
- **No inputs that reach elsewhere.** Requests carry G-code text, the machine record
  (amended by ADR-0041: the caller passes it with each request, and it's validated as
  untrusted input) and IDs only: no file paths, and no URLs for the server to fetch.
  Tool and material are IDs checked against known ones.
- **Customer geometry stays private.** G-code is never logged or echoed. Logs hold its
  size, timings and an HMAC of it keyed per scope (a plain hash would let anyone who can
  read the logs confirm a guessed file). Each scope's key is derived from one secret
  (HKDF, with the scope as its info), which systemd hands the service as a credential
  (`LoadCredential=`, from a root-only file outside the sandbox's view). It's rotated by
  replacing that file, on a schedule and whenever it may have leaked; log lines from
  before a rotation can then no longer be matched to new ones, which is acceptable for
  logs. Errors are a code and a message, never a stack
  trace. Diagnostics can quote the input (a message comment, an unexpected character, a
  word's value), so they go back to the caller only, and are never logged.
- **A cache that answers no one else's question.** Results are deterministic, so they
  can be cached, but a cache keyed on the file's hash alone would tell anyone who can
  time a response whether that exact file was submitted before. So the key includes the
  caller and the customer or account scope, and covers EVERY input that can change the
  result, and the code that computes it: the file's hash, the machine, tool and
  material, the dialect and options, the machine record's content hash (ADR-0041; it
  replaces the "profile version" this first said), and the server and core build
  version (a deployed estimator fix must not keep serving old answers). It's bounded
  (LRU), and any edit to a record changes its hash, so a recalibrated machine never
  gets an old answer.
- **An uncalibrated estimate says so, and that binds.** Every result carries
  `calibrated: true | false`. A quote must never be priced automatically from an
  uncalibrated estimate: it needs manual review, or a flag the customer and staff can
  see. That rule is the calling application's to enforce, and its contract with this
  server states it.
- **Supply chain.** Node is pinned to an exact LTS version, verified by hash. The server
  has as few runtime dependencies as possible, each pinned with an integrity hash, under
  the same Dependabot cooldown and DCO rules as the rest of this repository (ADR-0039).

**Consequences.** The server can't be reached by anything but its caller on the same
host, and even a full compromise of its parser gets no network, no secrets and no
application files. Moving it to another host reopens the transport and identity choices
above. The limits are a test target in their own right: Phase 5 adds a hostile-input
suite (expansion bombs, huge lines, deep nesting, superlinear shapes in every pass,
oversized output) that must stay within the budgets.

## ADR-0041: The machine record, version 1

**Status:** Accepted, 2026-10-22: frozen, with the reviewer's and the storing
application's sign-off. Proposed 2026-10-18, re-cut after three reviews (parcel 5a). Binds
`@woodpatch/gcode-db`, the estimator and the estimate server. **Amends ADR-0040** (see
"Where the record comes from").

**Context.** The time estimate feeds quotes, so the machine it's computed for must be
explicit data with honest provenance. The toolkit defines the record's format; the
calling application stores the records. The same record drives the travel check (does a
program stay inside the machine's envelope?) and the estimator (Phase 5b). A
user-defined controller (custom dialects) comes later, as an additive field.

**Decision.**

- **Where the record comes from (amends ADR-0040).** ADR-0040 said machine profiles are
  "loaded at startup from versioned data, never from a request". The operator ruled on
  2026-10-18 that the calling application stores machine records and passes one in with
  each request; the toolkit never reads any store. That bullet of ADR-0040 is replaced
  by this one. What it protected is kept by other means:
  - **The cache key** holds a content hash of the WHOLE record. The record's id and
    revision aren't enough: a recalibrated machine keeps both, and must not get a
    stale answer.
  - **The hash** is SHA-256 of the record's canonical form, the JSON Canonicalization
    Scheme (RFC 8785, JCS), computed on the record AS RECEIVED, before any default is
    applied:
    - keys sorted by their UTF-16 code units, no insignificant whitespace;
    - numbers in ECMAScript's shortest round-trip form (`-0` becomes `0`, `2.0`
      becomes `2`, `1e21` becomes `1e+21`);
    - strings escaped as JCS says: only `"`, `\` and the controls U+0000 to U+001F,
      with the short forms where they exist, and everything else as literal UTF-8;
    - a string holding a lone surrogate is refused, since it has no UTF-8 form.
  - **Only the toolkit computes the hash.** The storing application keeps the hash
    the server echoes and never recomputes it: PHP's `json_encode` isn't JCS (it
    escapes slashes and non-ASCII, and writes `2.0` where JCS writes `2`), so a second
    implementation would disagree silently.
  - **Requests carry no hash.** The server hashes the record it parsed, and refuses a
    request that supplies a hash of its own, so no caller can choose a cache key.
  - **The wire form.** The request is a JSON envelope, and the record travels inside
    it as a JSON STRING holding the record's own text, not as a nested object. So
    "as received" has a meaning: the record's text is that string's value, once the
    envelope is decoded.
  - **The record is untrusted input,** like the G-code. It's refused, and so is the
    whole request, if its text is over 16,384 bytes of UTF-8 (checked before the
    record is parsed), or if any rule below fails. The envelope has its own overall
    size limit (ADR-0040's input limits).
  - **Duplicate keys are refused,** in the envelope (two `machine` keys) and in the
    record alike. `JSON.parse` silently keeps the last of two equal keys, so the
    storing application and the toolkit could read different records from one text.
    The server's parser refuses any object with a repeated key, comparing keys after
    their escapes are decoded (`"a"` and `"\u0061"` are the same key). And the echoed
    hash, of the record the toolkit actually used, is the authoritative identity of
    what was estimated.
  - **No prototype tricks.** The parser builds null-prototype objects, so a
    `"__proto__"` key is an ordinary own key (which validation then refuses as
    unknown), never the object's prototype. Every field is read with `Object.hasOwn`,
    so nothing is inherited: what is validated and hashed is exactly what is
    estimated.
- **One JSON document per machine,** in millimetres, seconds and rpm throughout:

  ```json
  {
    "format": "woodpatch-gcode-machine",
    "version": 1,
    "revision": 1,
    "id": "17",
    "name": "Example router",
    "dialect": "masso-g3-5.13",
    "axes": {
      "X": { "min": P, "max": P, "maxVelocity": P, "acceleration": P },
      "Y": { "min": P, "max": P, "maxVelocity": P, "acceleration": P },
      "Z": { "min": P, "max": P, "maxVelocity": P, "acceleration": P }
    },
    "rapidRate": P,
    "planner": { "junctionDeviation": P, "blockRate": P, "lookahead": P },
    "spindle": { "minRpm": P, "maxRpm": P, "spinUpSeconds": P, "spinDownSeconds": P },
    "overheads": { "toolChangeSeconds": P, "programStartSeconds": P, "pauseSeconds": P },
    "calibration": { "status": "uncalibrated" }
  }
  ```

- **Fields, required (R) or optional (O):**
  - `format` R: exactly `"woodpatch-gcode-machine"`. `version` R and `revision` R:
    each an integer of at least 1 (`Number.isSafeInteger`; see "Versioning").
  - `id` R: the storing application's id, opaque to the toolkit: a string of 1–64
    characters from `A–Z a–z 0–9 . _ : -` (a JSON number is refused).
  - `name` R: 1–200 Unicode code points, none of them a control or format
    character: no `\p{Cc}`, `\p{Cf}` (which includes the bidi overrides), `\p{Zl}` or
    `\p{Zp}`. Both id and name are echoed and logged, so neither can hide text, break
    a log line or override text direction. A right-to-left name may still display
    reordered in a log viewer, as any right-to-left text does; that's cosmetic.
  - `dialect` R: the id of a built-in dialect profile, which names the controller's
    firmware line (today `generic`, `linuxcnc-2.9`, `masso-g3-5.13`; ADR-0024 pins the
    Masso profile to 5.13). A new firmware line is a NEW profile id, never a
    redefinition of an existing one, so an old record keeps its meaning and its hash.
    The test "takes only the built-in dialects, which are exactly core's profiles" in
    `packages/db-schema/src/machine.test.ts` keeps the validator's list equal to core's
    profile ids. (Corrected 2026-10-22, after acceptance: the first text gave
    unversioned names, which core never used.)
  - `axes` R: X, Y and Z R, each with `maxVelocity` R (mm/min), `acceleration` R
    (mm/s²), and `min` R and `max` R (travel, MACHINE coordinates, mm). A, B and C O:
    rotary, in degrees, degrees/min and degrees/s². On a rotary axis `min` and `max`
    are both present or both absent (absent: continuous rotation). `jerk` O (mm/s³) is reserved for an S-curve
    planner.
  - `rapidRate` O (mm/min): LINEAR axes only. Absent: rapids run at each axis's
    `maxVelocity`.
  - `planner` R: `junctionDeviation` R (mm, GRBL's cornering model); `blockRate` O
    (blocks/s the controller can process; dense tiny segments slow to it); `lookahead`
    O (blocks, an integer: `Number.isSafeInteger`). Revision 2 adds `rapidModel` O
    (ADR-0048).
  - `spindle` R: `maxRpm` R, `minRpm` O (default 0), `spinUpSeconds` R,
    `spinDownSeconds` R. These are the controller's own delays: Masso waits that long
    on M3/M4 and on M5.
  - `overheads` O, each field O, default 0: `toolChangeSeconds` (per tool change),
    `programStartSeconds` (once per program), `pauseSeconds` (per M0/M1: an assumed
    operator response). (Amended by ADR-0056: one left out is reported as unset, and
    never priced automatically.)
  - `positions` O, revision 3 (ADR-0056): `home`, `park` and `assumedWorkOffset`, each
    O, each a point with `X`, `Y` and `Z` O (machine coordinates, mm).
  - `calibration` R, below.
- **Every physical value carries its provenance.** `P` is an object with exactly two
  fields: `value`, a number, and `source`, one of `"seed"`, `"manual"`, `"measured"`
  or `"fitted"`:
  - **seed:** a starting point, nobody has checked it;
  - **manual:** entered from a datasheet or the controller's settings;
  - **measured:** timed or measured on the machine;
  - **fitted:** set by calibration.
- **Numbers.** Every number is finite (`Number.isFinite`). Then:
  - velocities, accelerations, `junctionDeviation`, `blockRate` and `rapidRate` are
    greater than 0; `lookahead` is a positive integer;
  - spin times and overheads are >= 0; 0 <= `minRpm` <= `maxRpm`;
  - travel: `min` < `max` (negatives allowed).

  Plausibility upper bounds catch a slipped decimal point, and a factor that would make
  a quote near-free:

  | value                             | at most                |
  | --------------------------------- | ---------------------- |
  | linear `maxVelocity`, `rapidRate` | 200,000 mm/min         |
  | rotary `maxVelocity`              | 1,000,000 °/min        |
  | `acceleration`                    | 50,000 mm/s² (or °/s²) |
  | travel `min`/`max`                | ±100,000 mm (or °)     |
  | `junctionDeviation`               | 10 mm                  |
  | `blockRate`                       | 100,000 blocks/s       |
  | `lookahead`                       | 10,000 blocks          |
  | `maxRpm`                          | 100,000 rpm            |
  | spin times                        | 600 s                  |
  | overheads                         | 86,400 s               |
  | `timeFactor`                      | 0.5 to 2.0             |
  | `accelFactor`                     | 0.25 to 4.0            |

- **Calibration is a state, never a default.** One of:
  - `{ "status": "uncalibrated" }`;
  - `{ "status": "calibrated", ... }`, with `fittedOn` (a valid ISO date, YYYY-MM-DD),
    `timeFactor`, `accelFactor`, and `residuals`: `jobs` (an integer of at least 1,
    `Number.isSafeInteger`), `meanAbsPercent` and `maxAbsPercent` (0 <= mean <= max
    <= 100; an estimate off by more than its own size isn't a calibration).

  A calibrated record may hold no `seed` value: calibration means the numbers were
  confirmed. Only the storing application's calibration flow sets the status. It
  refuses to price automatically from an uncalibrated estimate, reading the status from
  its own stored record, not from the server's echo. The toolkit trusts what it's given,
  and reports it.

- **Validation: the code is authoritative.** `validateMachine(record)` returns a list of
  problems and never throws: a missing or misspelt field (refused, never read as zero),
  a bad type, a rule above. A JSON Schema file describes the same shape for other
  languages, written to JSON Schema draft 2020-12. Every object has
  `additionalProperties: false`, including `P`. `calibration` is a `oneOf` of two
  CLOSED objects, one per status, each listing all its own fields; no shared parent
  object carries `additionalProperties: false`, since that would refuse the
  calibrated branch's fields. Each field's description names its unit, so other
  languages' messages can too. The schema can't express everything (min below max,
  the rule that a calibrated record has no seed), so it is a subset of the code, never
  the other way round. A record with any problem refuses the whole request. No validation
  library: core stays dependency-free.
- **Versioning.**
  - **revision:** within a version, a revision only ADDS optional fields. A record
    states the revision it was written for, and is validated STRICTLY against that
    revision: unknown fields refused, so a misspelling is caught. The toolkit accepts
    an older revision, never a newer one. So the toolkit is deployed BEFORE the storing
    application writes a newer revision.
  - **version:** a breaking change is a new version, with a documented migration from
    the last. An unknown version is refused.
  - Version 1 starts at revision 1.
- **What every estimate echoes, and how it states time.** Every `/estimate` response
  (Phase 5b/5d) echoes the record's `id`, `version`, `revision`,
  `calibration.status` and content hash. The storing application keeps the hash with
  each estimate it stores, and an immutable snapshot of the record for each hash it
  has been echoed: since it never recomputes the hash, the snapshot is what makes a
  stored quote trace to the exact record that produced it. Times in the response are INTEGER milliseconds, never floats: the caller's
  cost path is float-free. The estimator works in floating point and rounds once, at
  the response: each time is rounded to the nearest millisecond, halves rounding up.
  A total is rounded from the unrounded sum, so a breakdown's parts may differ from
  the total by a few milliseconds; the total is the figure to price from.
- **The travel check uses what is knowable.** A preview doesn't know the work offsets
  the operator will set, so:
  - **certain:** a program whose extent along an axis exceeds that axis's travel can
    never fit. That's a warning, whatever the offsets;
  - **certain:** moves in machine coordinates (G53, G28/G30 targets) are checked against
    the limits directly;
  - **when the user gives a work origin** (optionally, per job), every move is checked
    against the limits.
- **The real machine's record lives where machine records live,** with the storing
  application, entered from the controller's settings (`source: "manual"`) and
  uncalibrated until 5c's fit. This repository is public: it ships only a clearly
  fictional example record, and test fixtures.

**Consequences.** The estimator reads only this record, and its numbers can always be
traced to a source. The format is frozen once signed off; anything needed later arrives
as an optional field in a new revision, or as version 2.

## ADR-0042: The travel check: certain or silent

**Status:** Accepted, 2026-10-22. The reviewer's GO on the outline, with its three
decisions and five additions. Revised after three rounds of review (2026-10-22 to
10-24): thirteen classes of program got a false "certain" result, and each is now a
regression test. The operator chose the rotation contract on 2026-10-24 (below).
Implements ADR-0041's "the travel check uses what is knowable".

**Context.** A preview doesn't know the operator's work offsets (G54 and the rest), any
G92 offset left on the controller by an earlier program, a tool length offset left
active, the stored G28/G30 positions, tool lengths or cutter radii. The interpreter
computes positions with all of those as 0. So a computed position is the real one plus
an unknown shift per axis, except where the program put an axis somewhere known in
machine terms.

**Decision.**

- **Two additive fields.** Linear and arc steps carry `frame` (`TravelFrame`). Absent
  means unknown. A second pass re-deriving this from the source was rejected
  (decision a): it would drift from the interpreter's modal state.
  - `pinned`: the axes whose end is a known machine position. G53 pins the axes it
    names. A Masso G28/G30 pins an axis only where the caller supplied that position;
    a LinuxCNC G28/G30 never does, since the stored position lives on the controller.
    An absolute work move pins an axis only if the offset in force on it is known. An
    incremental move keeps what was known.
  - `ids`: per axis, which unknown shift the end carries. An absolute work move takes
    the shift of the offsets in force. An incremental move keeps its start's. The
    start position has its own (id 0), and so does a move to somewhere unknown (a home
    the program didn't set, a Masso G30 with no park position).
  - The offsets' shift gets a new id on anything that may change it by an unknown
    amount: a coordinate system change (Masso's extended ones included), a G10 to the
    active system, G92 always (decision c), G52, G92.1/G92.2/G92.3, G43/G49 and any
    tool change (Z only). Every offset write goes through one method, which starts the
    new id.
- **What counts as known.** An offset write is unknown unless it's an absolute value:
  - known: G10 L2 (Masso L2 and L20 too), G52, G92.1's zeros, and the caller's
    `workOffsets` (per coordinate system and axis; only systems 1-9 and 101-200);
  - unknown: anything derived from a position or another offset (G10 L20, Masso L2.1
    and L20.1, G92, a parameter assignment such as `#5221=[#5221+10]`), unless what
    it's derived from is known. G92 from a pinned position under a known offset is
    known, except on Z while a tool length offset may be in force (LinuxCNC's G92
    includes it).
  - **G92** is unknown at the start: a controller may keep it from an earlier program
    (LinuxCNC does). It's known off after G92.1 or G92.2. Supplying `workOffsets`, even
    `{}`, states that it's off at the start. That's the 5d contract, in the option's
    documentation, but the stored values stay unknown, since G92.3 restores them.
  - **A tool length offset** may be in force at the start (MDI, or one a controller
    applies on a tool change), so Z under any offset is unknown until G49, or unless the
    caller passes `toolLengthOffsetAtStart: 'off'`. A tool change makes it unknown
    again.
  - **Rotation** (G10 L2 ... R) isn't simulated. Once a system is rotated it stays so:
    LinuxCNC keeps the rotation when a later G10 omits R. A write to the system's rotation
    parameter (#5230 for G54, #5250 for G55: each block's tenth) rotates it too, whatever
    the value. Under it, any X or Y move other than G53 (absolute, incremental, a cycle,
    an arc) leaves both axes somewhere unknown; each step of a rotated canned cycle gets
    X and Y frames of its own, since its holes walk along the rotated axes,
    with no pin and no shared frame. A later G10 can't make its X/Y offsets known again,
    and nor can a G92 taken under it.
  - **A rotation already in force at the start** is the same class of unknown as a
    leftover G92. **By contract it's assumed absent** (`coordinateRotationAtStart`,
    default `'none'`). The caller passes `'unknown'` when it can't say, and then no X/Y
    claim is made. The alternative, X/Y claims that hold under any rotation (comparing
    XY distance with the travel's diagonal), was weighed and would find far less.
    **The operator ruled for the contract on 2026-10-24:** the shop treats "no coordinate
    rotation left on at program start" as a rule.
  - **A refused line** (any error) may still run on a controller, an unsupported code
    for instance. Everything known before it is forgotten.
  - **A modal code in a refused line may stay in force on the controller,** so
    forgetting once isn't enough (review of #71, round four: a refused G68 rotated the
    machine, and X/Y claims resumed on the next line). The groups that move where the
    tool goes count: motion (1), plane (2), distance (3), arc distance (4), units (6),
    cutter compensation (7), tool length offset (8), cycle return (10), coordinate
    system (12) and rotation (16). Feed mode, path control and spindle speed mode don't.
    - While such a group is unknown, every motion step gets a frame of its own, canned
      cycle levels included: no pin and no extent.
    - An accepted line that sets the group makes it known again, and everything reached
      meanwhile is forgotten (a G53 pin in the wrong units, say).
    - G68 and G69 aren't interpreted, so any line with them is refused, and rotation
      stays unknown for the rest of the run. So does a G code not known here, or one
      whose value can't be evaluated: it may be in any group.
    - A refused call may have set anything, so it's ANY_MODE, for the rest of the run:
      M98, M99, an M code not known here (it may be a macro) and an O-word line (which
      stops the run today). Other refused M codes are forgotten once only: none of the
      known ones is a position mode.
    - An accepted G word whose code is only known when it runs (`G[0]`, `G#1`) can't
      make ANY_MODE known again: its group isn't known here.
  - A supplied system is never mixed with one that wasn't: moves under an unsupplied
    system fall back to the unknown rules.
- **`checkTravel(steps, travel)`** warns (decision b: the controller's soft limits are
  the stop) in two cases:
  - **TRAVEL_OUTSIDE_LIMITS:** a pinned end outside an axis's limits. Once per axis, at
    its first line, with a count of the rest.
  - **TRAVEL_EXTENT:** ends sharing one shift that span more than an axis's travel. The
    program can't fit, wherever the shift is. Once per axis and shift.
  - The points it counts: the start position (wherever the machine is, it's a real
    place), each move's end, and an arc's extremes on its plane axes, only when every
    plane axis is known alike at both ends (an arc's centre depends on both). A helix's
    own axis runs straight between its ends, so its interior adds nothing there. An
    absolute centre (G90.1) is in the offsets' frame, so the interior also needs both
    ends in that frame (`TravelFrame.centreApart` says when they aren't).
  - Comparisons are in machine millimetres after G20/G21. Messages give the axis,
    numbers and a line, never program text.
  - Canned cycles are stamped per Z level, each known as the level it is:
    - the initial level, as it was when set;
    - the level the tool is at when the cycle starts, as it is then (a previous cycle may
      have left it in another frame);
    - under G90, the R plane, the hole and the pecks as work levels (under G91, relative
      to the initial level).

    Where one value is two levels known differently, each such step gets a frame of its
    own.
- **Cutter compensation (G41/G42):** the real path is offset by an unknown radius,
  either way, in the plane. Those moves' plane axes aren't checked, and an info
  diagnostic, TRAVEL_COMPENSATION_SKIPPED, says so (with the subprogram file, if any).
- **No consumer may ever show "within travel"** or any equivalent for a run with no
  warnings. Silence means only that nothing certain was found.
- **Proof.**
  - **A property test, with an every-truth oracle** (the reviewer's, round two). A random
    program in either dialect is run as the check sees it. Then, for each of 40 sampled
    truths, it's run again: random supplied offsets, a random start inside the travel,
    sometimes a G92 left on the controller, random stored G28/G30 positions and a Masso
    park position. Every warning must hold in EVERY truth, up to the first line where
    that truth's errors differ from the seen run's.
    - Values are sized per axis, a little past the travel, so many truths fit.
    - Fragments aim at the classes review found: a helix, an absolute-centre arc or a
      canned cycle just after something that moves a frame. Some programs are only those
      fragments, where a fitting truth is likely.
    - On its first run it found a twelfth class (a cycle starting where another cycle
      left the tool, in another frame), now fixed and a unit test.
  - **What the oracle does NOT cover:**
    - Its truths run through the same interpreter, which doesn't simulate tool lengths,
      cutter radii or rotation, so it can't see any rule about them.
    - It's weak on geometry-specific classes. Run against the round-two code, it caught
      the helix, G90.1 and cycle-start bugs on one seed of four at CI size.
    - Those rules rest on unit tests, one per class, each failing on the code before its
      fix.
  - **Runs.** CI runs 300 programs x 40 truths with a fixed seed (`TRAVEL_SEED`, default
    20261024), so a run is reproducible and a real bug can't surface as a red run on an
    unrelated PR. `TRAVEL_SEED=random` and `TRAVEL_RUNS` are for wider runs. The test
    asserts it isn't vacuous: warnings to test, each against many truths.
  - **Mutants.** All twenty-six frame-rule mutants fail the whole suite at CI size.
    - The oracle alone, at CI size and the fixed seed, catches six: no new offset frames,
      G92 assumed off at the start, cycle levels always the cycle's own, G92 always known,
      the initial level not its own, and rotation not losing X/Y.
    - Unit tests catch the rest: arc interiors whatever the plane axes, G10 L20 always
      known, the tool length assumed off, Masso G30 keeping its axes, refused lines
      forgetting nothing, a stale stamp under compensation, a helix's axis given
      interior points, an absolute centre ignored, rotation not sticky, the rotation
      parameter ignored, a rotated cycle sharing X/Y, and nine on refused modes (not
      sticky, cycle levels shared, G68 not counted, an unknown code not counted, a plain
      G0 not making motion known, positions not forgotten when a mode is known again,
      an accepted `G[0]` clearing ANY_MODE, refused calls not counted, and M codes not
      known here not counted).

      The oracle can't see refused modes: its truths run through the same interpreter.

**Consequences.** Silence never means "fits". The check finds less than a check that
assumed zero offsets would, and everything it finds is true. With the operator's offsets
supplied (and no tool length offset at the start), every move under them is checked
exactly. `@woodpatch/gcode-db`'s machine record maps onto `TravelLimits` in the server
(5d); core stays independent of it.

## ADR-0043: The machining-time estimator

**Status:** Accepted, 2026-10-23; **amended by ADR-0052** (how arcs are planned: (c)
below). The reviewer's GO on the outline (decisions a-f, with
conditions), and the storing application owner's view on (f). Parcel 5b. Its inputs are ADR-0041's
machine record and its output follows ADR-0041's contract.

**Context.** The estimate feeds quotes (plan §4.3). Wrongness is expensive: a quietly low
estimate prices every job at a loss. So the estimator is explicit about its model,
says what it doesn't know, and is tuned by calibration (5c), not by hand.

**Decision.**

- **Where (a).** `estimateTime(result, machine, options)` in core, beside `checkTravel`,
  dependency-free. `machine` is plain numbers (`EstimateMachine`); the server (5d) maps
  the validated record onto it, with a test there that every field the estimator needs
  has exactly one mapping. Pass the whole interpreter result: each line it refused is
  listed as an unknown (`LINE_REFUSED`).
- **The motion model: trapezoidal** (constant acceleration; Masso 5.13 has no S-curve,
  so the record's `jerk` is unused).
  - A move's top speed is its feed, capped by each axis's maximum velocity projected onto
    it. Its acceleration is each axis's limit projected onto it, the tightest, times the
    calibration's accelFactor.
  - _Superseded by ADR-0052: arcs are planned in pieces._ **Arcs are one segment each
    (c)**, at their true length, with the centripetal limit
    sqrt(a * r) and their tangents at each end for the junctions. Controllers tessellate
    arcs and slow at the chord junctions, so this is **optimistic on arc-dense programs**.
    The calibration's timeFactor absorbs it, and 5c's residual report splits arc-heavy
    from linear jobs, so a drift shows as evidence rather than as tuning.
  - **Corners:** GRBL's junction deviation, `v = sqrt(a * delta * s / (1 - s))` with
    `s = sin(theta/2) = sqrt((1 - cos)/2)` and `cos = -u1.u2` clamped to [-1, 1].
    Straight on (s -> 1) is uncapped, tested before the division; a reversal is 0. Only
    square roots, so it's bit-identical everywhere.
  - **Planning:** a backward pass (each junction can still slow to the next), then a
    forward pass (each is reachable from the last); each segment's time is closed-form
    (trapezoid or triangle).
  - **Look-ahead (b):** the machine must be able to stop by the end of the next L
    segments, honouring every junction cap among them, as GRBL's planner does with a full
    buffer. Unrolled, that limit is `v_j^2 <= min(P_end, min over k in the window of
(cap_k^2 + P_k)) - P_j`, with P the prefix sums of 2 * a * length. The global backward
    pass already supplies the minimum over all later junctions, and one beyond the window
    can't beat `P_end`. So the window adds a single bound, `v_j^2 <= P_end - P_j`, and the
    plan is **exact, in O(n)**, not an approximation.
    - A differential test checks it against an O(n * L) backward pass per junction (L 1 to
      32). It uses dense, nearly straight chains of 0.1-3 mm pieces at F60000, the only
      shape where a window binds, and asserts that a fair share of runs are slowed by it,
      so the test can't go vacuous. Switching look-ahead off, or moving the window's end
      either way, fails it.
  - **Block rate:** no segment takes less than 1/blockRate s (feed starvation on dense
    files).
  - **Stops (v = 0):** program start and end, a dwell, a pause, a wait, a tool change, a
    spindle or coolant change, a feed the planner can't plan (below), and an unknown.
- **Rapids (d):** coordinated at rapidRate (like a G1, blended with its neighbours) or
  per-axis (each axis at its own speed, rest to rest). A machine field
  (`rapidModel`), not an assumption. Until it's measured the estimate notes it as
  unconfirmed. The record gains it in ADR-0041 revision 2, an additive optional field,
  with 5d.
- **Feeds it can't turn into a speed:** inverse time (G93) takes exactly 60/F s per move.
  Per revolution (G95) needs the spindle speed, so an unknown or 0 rpm is unknown. A
  Masso move before any F is unknown, as is a wait for an input (M66). Unknown time
  is never guessed and never Infinity. A per-rev feed after the spindle stopped (M5) is
  unknown too. A zero-length move takes 0 s even under G93, which is optimistic: a
  controller may still spend 60/F s on it.
- **Guards.** `EstimateMachine` is a public export, so the estimator refuses (with a
  RangeError) numbers that would make the estimate meaningless:
  - a non-positive or non-finite velocity, acceleration, rapid rate, block rate or
    calibration factor;
  - a negative junction deviation or event time;
  - a look-ahead that isn't a whole number of blocks, 1 or more (absent means unlimited,
    so 0 is refused rather than read as unlimited).

  It never reports a non-finite time as known.

- **Events:** spin-up on each start, spin-down on each stop, toolChangeSeconds per change,
  programStartSeconds once, pauseSeconds per M0, dwells as written.
- **(e):** M1 (optional stop) counts 0 s and a spindle-speed change while running 0 s by
  default, both overridable. Each assumption is listed in the result's `notes`, so a
  quote shows what was assumed.
- **(f) Incomplete estimates.** Unknown time is listed (`unknowns`, line and reason),
  `complete` is false, and the totals cover the known part only. **An incomplete
  estimate is never priced automatically:** the storing application keeps it as
  "partial" with its unknown lines, and a person supplies the rest (its owner,
  2026-10-22). This binds 5d's
  contract, as `calibrated: false` does.
- **Output and determinism.** Integer milliseconds, rounded once (halves up), the total
  from the unrounded sum, with timeFactor applied before rounding. **`totalMs` is null
  when the estimate is incomplete**: the type enforces "never priced automatically".
  `knownMs` always holds the known part. A pure function that
  sums in program order (the moves between two stops are planned at the stop, so
  per-tool time follows the program too). A golden value pins the numbers: changing it must be
  deliberate.
- **Proof:**
  - closed-form tests: a trapezoid, a triangle, a right-angle corner, a reversal, a
    circle at its centripetal limit, the block-rate floor, each event, each unknown;
  - property tests (plan §6): more feed, acceleration, junction deviation, look-ahead or
    block rate never makes it slower; collinear pieces take as long as one move;
  - the look-ahead differential test, a golden value, and a linear-time test. The input
    is bounded by `interpret`'s limits.

**Consequences.** The estimator is a model, not a measurement. Its error before
calibration is unknown, and 5c fits it on the router. The plan's target is ±5% on at
least five real jobs. Upstream's R10 file (a customer job, in the private fixtures
repository) is used there, not here.

## ADR-0044: The `/estimate` wire contract, version 1

**Status:** Proposed, 2026-10-24 (parcel 5d-1). The reviewer's GO on the outline, with
conditions, which this records. The calling application's owner agreed the shape and
builds its client only against this ADR once merged. Binds `@woodpatch/gcode-server` and
that client. It builds on ADR-0040 (the server's security boundary), ADR-0041 (the
machine record), ADR-0042 (the travel check) and ADR-0043 (the estimator).

**Context.** The estimate feeds quotes. The client branches on what the server says,
automatically, so every part of the answer it acts on has to be exact: a code, not a
message; an integer, not a float; "unknown", not a partial figure that looks whole.

**Decision.**

- **Transport** (ADR-0040; built in 5d-2): `POST /estimate` with a JSON body
  (`Content-Type: application/json`), over the server's Unix socket. The socket's
  owner, group and mode ARE the access control: it's `0660`, in a directory only root
  and the caller's group can reach (ADR-0040's `/run/wp-gcode/`), never a
  world-writable one such as `/tmp`.
  Nothing else on the host can connect. The socket's path is the caller's deployment
  configuration, not part of this contract.
- **The request, version 1:** a JSON object with exactly four fields, all required:
  - `v`: `1`;
  - `scope`: an opaque token chosen by the caller, `^[A-Za-z0-9:_-]{1,64}$` (for example
    one per customer or staff account). The server never parses it and never logs it raw
    (ADR-0040's per-scope HMAC). It keys the fair share and the cache. A client that
    checks the pattern with PCRE (PHP's `preg_match`) must use `\z` or the `D` modifier:
    there, `$` also matches before a final newline;
  - `gcode`: the program's text;
  - `machine`: the machine record's JSON text, as a string (ADR-0041's wire form).
- **Every check, in a fixed order,** so one request always gets the same code:
  1. the body is at most 25,000,000 bytes. A declared length over that is refused before
     anything is read, and a body that grows past it is refused without buffering more
     (5d-2, at the socket);
  2. it's UTF-8 (a fatal decoder), and one strict JSON value (ADR-0041's parser: a
     repeated key, a lone surrogate or too deep a nesting is refused);
  3. it's an object with `v`, and `v` is 1. The version comes before every other check,
     so a later version's request is judged by that version's rules. (`1.0` and `1e0`
     are JSON's number 1, so they're version 1 too);
  4. no field but the four. `toolId` and `materialId` are reserved, and refused until a
     later version adds them. So is any hash: the server hashes the record itself;
  5. `scope` matches its pattern; `gcode` and `machine` are strings;
  6. the G-code is at most 20,000,000 bytes of UTF-8 and 2,000,000 lines, counted as
     core's parser counts them (one more than the CR LF, CR and LF breaks);
  7. the record passes `readMachine` (ADR-0041: 16,384 bytes, then every rule).
- **No options in version 1.** The dialect is the record's. No work offsets are supplied,
  so the travel check makes only certain claims, under ADR-0042's defaults for rotation
  and tool length offsets at the start. A request is one file: a call to another file is
  refused, and the estimate is incomplete. Any new field is a new version of the request.
- **The response (200), version 1:**
  - `v: 1`;
  - `build`: the deployed server and core build that computed it: 1-128 printable ASCII
    characters, no spaces. It's opaque, and changes whenever the deployed code does
    (the deployment sets it: ADR-0045). The caller stores it
    with the estimate, so a re-estimate after a deployment can be told apart;
  - `record`: ADR-0041's echo. That's `id`, `version`, `revision`, `calibration`
    (`"calibrated"` or `"uncalibrated"`) and `hash`. The hash is SHA-256 of the record's
    RFC 8785 canonical form, as received, in lowercase hex. The caller stores it with an
    immutable snapshot of the record, and never recomputes it;
  - `estimate`:
    - `totalMs`: integer milliseconds, or null unless `complete`;
    - `knownMs`, `cutMs`, `rapidMs`, `eventMs` and `dwellMs`: integer milliseconds;
    - `complete` and `calibrated`;
    - `perTool`, `unknowns` and `notes` (the assumptions a quote should show), as lists.

    The times are ADR-0043's, rounded once;

  - `travel`: the travel check's warnings, each one certain (ADR-0042). None means only
    that nothing certain was found, never "fits";
  - `diagnostics`: the parser's and the interpreter's findings, in line order.
  - **Every list is `{ count, items }`,** with at most 100 items and `count` saying how
    many there were. **Every text is at most 500 code points:** a finding's message and
    file, a note, an error's message, a problem's path and message. A longer one is cut,
    by code point (never splitting a surrogate pair), and ends `...`. Together these
    bound the response for any input. A finding carries `severity`, `code`, `message`,
    `line` and `file` (for a subprogram), but no character span.
  - **Two biconditionals hold in every response:**
    - `estimate.complete` is true exactly when `estimate.totalMs` is an integer;
    - `record.calibration` is `"calibrated"` exactly when `estimate.calibrated` is true.

    The server checks both before it answers (a breach is INTERNAL), and the response
    schema states both (`if`/`then`/`else`). The caller treats a response breaking either
    as a contract breach, and fails the job.

  - **A finding's message may quote the G-code.** It goes back to the caller only, and is
    never logged (ADR-0040).
- **What binds the caller** (restating ADR-0041 and ADR-0043):
  - **price only from `totalMs`,** and automatically only when `complete` is true,
    `totalMs` isn't null, and `calibrated` is true. The caller reads the calibration
    status from its own stored record, too;
  - **never price from `knownMs`.** It's an "at least", for a person who supplies the
    rest;
  - **an uncalibrated estimate needs a person,** whatever its completeness.
- **Errors:** the body is `{ v: 1, error: { code, message, problems? } }`. `problems`
  (MACHINE_INVALID only) holds the first 100 of the record's problems. The caller
  branches on `code`, never on the message, whose text isn't part of the contract. Messages
  never quote the request's content. The one exception is an unknown field's name,
  escaped to printable ASCII and cut at 64 characters. **The codes are a closed list.** A
  new code is a new version:

  | code                     | status | retriable | when                                                 |
  | ------------------------ | ------ | --------- | ---------------------------------------------------- |
  | REQUEST_TOO_LARGE        | 413    | no        | the body, or its declared length, is over the cap    |
  | REQUEST_MALFORMED        | 400    | no        | not UTF-8, or not one strict JSON value              |
  | REQUEST_INVALID          | 400    | no        | a missing, unknown or reserved field; a bad scope    |
  | REQUEST_VERSION          | 400    | no        | `v` isn't a version this server reads                |
  | MACHINE_INVALID          | 422    | no        | the record was refused; `problems` says why          |
  | PROGRAM_TOO_LARGE        | 413    | no        | the G-code is over its byte or line cap              |
  | ESTIMATE_BUDGET_EXCEEDED | 422    | no        | the work ran out of time or memory, and would again  |
  | SERVER_BUSY              | 503    | yes       | every worker is busy and the queue is full           |
  | SCOPE_BUSY               | 429    | yes       | this scope already has its share of the workers      |
  | METHOD_NOT_ALLOWED       | 405    | no        | not POST                                             |
  | NOT_FOUND                | 404    | no        | not `/estimate`                                      |
  | UNSUPPORTED_MEDIA_TYPE   | 415    | no        | not `application/json`                               |
  | INTERNAL                 | 500    | no        | a bug: deterministic, so a retry would meet it again |

  The two retriable answers carry `Retry-After` (seconds). The caller retries them
  boundedly, with backoff (ADR-0040: never a retry storm). Anything else fails the job,
  with the code on the quote. A test holds `ERRORS` equal to a literal copy of this table,
  and to the table as it stands in this file.

- **Any throw is INTERNAL** (an acceptance check on 5d-2). `handleEstimate` can throw: on
  a broken invariant, from the mapping, or from core (a RangeError). The HTTP layer
  answers any throw with INTERNAL and a fixed message. It never returns or logs the
  error's message or its stack, which could quote the input.

- **The record's mapping** (`mapRecord`, in the server, so that core and the record's
  package stay independent of each other):
  - the axes' `maxVelocity` and `acceleration` go to the estimator; `min` and `max` go to
    the travel check (a rotary axis without them isn't checked);
  - `rapidRate` and the planner's fields go to the estimator, absent where absent;
  - the spindle's spin times and the overheads go to the estimator (an absent overhead
    is 0). The record's `pauseSeconds` is per M0; M1 stays ADR-0043's 0 s, noted;
  - the calibration factors go to the estimator; an uncalibrated record has none;
  - the dialect is core's profile of that id.

  **Deliberately unused, each for a stated reason:**
  - `name`: display only;
  - every `source`: provenance is the caller's, and `calibrated: false` covers
    unconfirmed values;
  - `jerk`: reserved for an S-curve planner;
  - `minRpm` and `maxRpm`: no time in the model depends on them yet;
  - `fittedOn` and `residuals`: the caller's pricing rules read them.

  **The every-field-once test** changes each field of a full record alone, keeping it
  valid. It requires the mapping to change, unless the field is on that list. A listed
  field must leave the mapping unchanged, and every entry must match a field, so the
  list can neither grow silently nor go stale.

- **The rapid model** (amended by ADR-0048: revision 2 has the field, and only a measured
  model is confirmed). Record version 1 revision 1 has no field for how rapids move, so
  the mapping assumes `coordinated`, unconfirmed, and every estimate says so in its
  notes. The operator has confirmed coordinated rapids on their router: the axes move
  together and finish together. Revision 2 (an optional field, under ADR-0041's
  versioning) adds it with the calibration in 5c, where it is measured, along with
  whether rapids blend at their corners.
- **JSON Schemas** (`packages/server/schema/`): the request, the response and the error
  body, draft 2020-12, every object closed. Times are `integer`. Each is a SUBSET of the
  code, which is authoritative: the byte and line caps, repeated keys and the record's
  own rules can't be expressed in a schema. A test validates real requests, responses and
  error bodies against them, with a small validator that fails on any keyword it doesn't
  implement. It also checks that the lists of fields, the scope pattern and the error
  codes are exactly the code's.

**Consequences.** The client can be built and tested against the schemas and this table
before the HTTP layer exists. Changing any field, code or rule above is a new version of
the request or the response, which the client must be able to tell. 5d-2 adds the HTTP
layer, the workers and the budgets; 5d-3 adds the deployment files.

## ADR-0045: The estimate server's runtime

**Status:** Proposed, 2026-10-24 (parcel 5d-2). It implements ADR-0040's boundary and
ADR-0044's contract, under the reviewer's 5d-2 conditions on the outline. Binds
`@woodpatch/gcode-server`, and states the timeouts the caller must configure.

**Context.** ADR-0040 settled what the server may and may not do; ADR-0044 what it says.
This records how it runs: how it starts, takes requests, shares its workers, and gives
up, with the numbers.

**Decision.**

- **Started by systemd only.** `dist/main.js` refuses to start unless systemd passed it
  exactly one socket meant for this process (`LISTEN_FDS=1`, and `LISTEN_PID` equal to
  its pid). It listens on fd 3 and never creates a socket or binds a port, so there's no
  fallback to fall into. It also refuses to start without these:
  - `WP_GCODE_BUILD`: ADR-0044's `build` (1-128 printable ASCII). The deployment sets
    it (5d-3);
  - the `log-key` credential (`LoadCredential=`), at least 32 bytes;
  - a valid `WP_GCODE_WORKERS`, if given (1 to 16).

  It unsets the `LISTEN_*` variables, and listens only once its workers have loaded:
  until then systemd holds connections on the socket. Once listening, it exits unless the
  socket is a Unix one (review of #76). Node listens as happily on TCP, and
  `PrivateNetwork=` doesn't restrict a socket systemd passes in. Each refusal is one
  fixed line on stderr (or the event `not-a-unix-socket`).

- **The HTTP layer** answers only `POST /estimate` with `application/json` (no charset,
  or UTF-8).
  - A declared length over 25,000,000 bytes is refused before reading. A body that
    grows past it is refused as soon as it does, and the connection is closed.
  - The body is decoded with a fatal UTF-8 decoder: a stray byte is REQUEST_MALFORMED,
    never a U+FFFD in someone's program.
  - Node's header timeout is 10 s, and the whole request must arrive within 10 s. Node
    checks both every second (`connectionsCheckingInterval`); its default of 30 s would
    let a slow sender hold a request for 40 s and break the chain below (review of #76).
  - **Requests in flight are capped before any body is read,** at workers + queue (10).
    Past it, the answer is SERVER_BUSY and the connection closes, unread. Without the
    cap, many 25 MB uploads at once would all be buffered and parsed on the main thread,
    which has no heap limit of its own, and its timers (the job budgets) would run late.
    `maxConnections` is the backstop, four above the cap, since idle keep-alive
    connections count too.
  - **A slot is released exactly once,** at the first of the response closing or its
    socket closing (review of #76, round two). A response queued behind a pipelined
    request has no socket of its own, so if the client goes it never closes: a slot
    freed only there leaked, for good. The same moment drops the request's job if it's
    still waiting.
  - **At most two large bodies** (over 1 MB) are between arriving and the end of their
    parse at once. A third is SERVER_BUSY, closed unread: before its body when declared,
    or as it grows past 1 MB when chunked. So a request never waits behind more than one
    other large parse.
  - A client that goes mid-request is logged as the event `client-gone`, not as an
    error.
  - Every answer carries `Cache-Control: no-store` and `X-Content-Type-Options: nosniff`.
- **The request is parsed on the main thread,** so the fair share is applied before any
  worker is taken. It's linear and capped by the body. Measured on the development host
  on 2026-10-24, it takes about 0.8 s for a 20 MB program and 2.1 s for a body that is
  nearly all JSON escapes. The budget allows 5 s, and a test holds both cases under it.
  The cost is that parses run one at a time, so a large one delays the requests behind
  it. The reviewer accepted the main-thread parse for 5d-2 provided the in-flight cap
  landed, the 41 s below was stated as a per-request bound, and a trigger for moving
  the parse was stated (below). The large-body limit above bounds the contention. Each
  request's `parseMs` is logged.
  - The alternative was to parse in a worker, with a second round trip so the main
    thread could then judge the scope. It frees the main thread, but takes a worker
    before the fair share can be applied. **Move to it** when the logged p99 `parseMs`
    passes 1 s, or when a second caller is added.
- **A fixed pool of worker threads,** each with Node's `resourceLimits`, an empty
  environment, and its stdout and stderr discarded:
  - a job's budget starts when its worker reports that it has loaded, so start-up time
    never counts against a job;
  - past `jobMs` the worker is TERMINATED, thread and heap, and the job answers
    ESTIMATE_BUDGET_EXCEEDED. So does a worker that runs out of heap;
  - a worker that throws, crashes, exits unasked, or sends a reply that can't be
    deserialised answers INTERNAL. It's replaced either way;
  - after three workers in a row die before loading (a broken build), the pool stops
    respawning. Everything queued or running answers INTERNAL. The entry point stops
    accepting, lets those answers go out (at most 2 s), then exits, and systemd's start
    limits take over;
  - a job still waiting for a worker when its client goes is dropped, rather than hold
    a worker for an answer nobody reads. A running job finishes;
  - on SIGTERM the server stops accepting, and what's in flight finishes. Anything
    queued or still running when the workers end answers SERVER_BUSY, so no request goes
    unanswered.
- **Admission is decided at once,** and nothing queues without limit:
  - a scope already holding `perScope` requests, running and waiting together, gets
    SCOPE_BUSY;
  - a full queue gets SERVER_BUSY;
  - a request that waits past `queueMs` gets SERVER_BUSY;
  - both busy answers carry Retry-After.
- **The cache** (ADR-0040) is in memory, and LRU by entries and by bytes. No one
  response may take more than a quarter of it.
  - Its key holds the scope, the G-code's SHA-256, the record's hash and the build, each
    length-prefixed so no two inputs run together. (Amended by ADR-0048: and the UTC
    day, which the calibration age notes depend on.)
  - The key is an HMAC under a key made fresh for each process, so memory holds nothing
    to match a guessed file against.
  - A scope never sees another's entry, and a deployment (a new build) or a changed
    record never gets an old answer.
  - (Amended 2026-12-24, an efficiency review:) identical requests IN FLIGHT at once share one
    worker run, under the same key, so they never join across scopes. The run is
    dropped while still queued only when every caller waiting on it has gone, and its
    entry goes the moment it settles, so a failure is never handed to a later request.
    At most one entry per request in flight. Identical requests from one scope then
    take one worker, not one each against the scope's share.
- **The log** is one JSON object per line on stdout (journald). Its fields are fixed:
  - the event, time, status, code and bytes;
  - the scope's pseudonym: an HMAC under a key derived (HKDF) with the info `scope-id`;
  - the G-code's HMAC under a key derived with the info `gcode:<scope>`, and its size;
  - the parse, queue and run times, whether it was cached, and whether it joined an
    identical request's run (`joined`).

  It never holds the G-code, a diagnostic, an error's message, or a scope as sent.
  Every per-scope info starts with the fixed `gcode:`, and the pseudonyms' info is
  exactly `scope-id`, which doesn't, so no scope's key can be the pseudonyms' key. (A
  scope may itself contain `:`, as in `staff:1`.) The secret is rotated by replacing
  the credential file and restarting.

- **Any throw is INTERNAL,** with a fixed message, in a worker or in the HTTP layer
  (ADR-0044's acceptance check). An uncaught error anywhere logs the event `fatal`,
  with no message, and exits, and systemd restarts the server.
- **The budgets,** in `budgets.ts`:

  | budget                                | value                           |
  | ------------------------------------- | ------------------------------- |
  | workers                               | 2 (`WP_GCODE_WORKERS`, 1-16)    |
  | queue / per scope                     | 8 / 2                           |
  | queue wait (`queueMs`)                | 5 s                             |
  | job (`jobMs`)                         | 20 s                            |
  | worker heap / young / stack           | 1,536 / 64 / 4 MB               |
  | Retry-After: SERVER_BUSY / SCOPE_BUSY | 5 s / 10 s                      |
  | headers / whole request               | 10 s / 10 s                     |
  | timeout check interval                | 1 s                             |
  | requests in flight / connections      | workers + queue (10) / that + 4 |
  | large bodies (over 1 MB) at once      | 2                               |
  | parse allowance                       | 5 s                             |
  | cache                                 | 1,000 responses, 64 MB          |

  **The chain nests** (ADR-0040).
  - **Alone,** the server answers a request within 41 s: the request (10 s), one
    timeout check (1 s), the parse allowance (5 s), the queue (5 s) and the job (20 s).
  - **Contended,** within 48 s. Parses run one at a time on the main thread, so those
    received first come ahead: at most one other large parse (5 s), and the in-flight
    cap's other eight small ones (0.25 s each, since a parse is linear and a small body
    is at most 1 MB). Without the large-body limit it would be up to nine large parses,
    86 s at the allowance, past both of the caller's first two timeouts.
  - The contended 48 s is less than the caller's HTTP timeout of 55 s. That's less than
    its queued job's timeout (60 s), which is less than its queue worker's timeout
    (90 s), which is less than its queue's retry-after (120 s).
  - The server can't set the caller's four timeouts. It states them, `CALLER_BUDGETS`
    records them, and a test checks the whole chain.
  - A slower worker host can lower `WP_GCODE_WORKERS`. It must never raise a budget
    past the chain.

- **Hostile input** (ADR-0040's suite). Each case must answer within its budgets, with a
  bounded body, and leave the server serving:
  - a loop to the iteration cap, and nested loops;
  - a canned cycle repeated a million times, and a peck bomb;
  - a subroutine fan-out, and 20,000 nested brackets;
  - a 15 MB line, and a million refused lines;
  - a thousand arcs of a million turns each, and 200,000 tool changes.

  The proofs of the rest are tests too:
  - the out-of-heap and over-budget workers;
  - both busy answers, and a wait past the queue's limit;
  - INTERNAL's fixed message;
  - a log free of the G-code, its diagnostics and the scope;
  - startup refusals, and a real socket-activated run (`systemd-socket-activate`);
  - for intake (review of #76): a stalled body cut off at the request timeout, the
    in-flight cap answering before the body is read, the connection backstop, a queued
    job dropped when its client goes, and a passed TCP socket, regular file or pipe
    refused;
  - fourteen mutants of the guards, each red.

- **For 5d-3:**
  - `MemoryMax=` must allow (workers + 1) × (heap + young), plus the main thread. A
    replaced worker briefly overlaps its successor, and typed arrays sit outside V8's
    heap limit.
  - `TimeoutStopSec=` must exceed the stop's own bound, the server's worst answer plus
    5 s.
- **Not here:** the unit files and the tripwire (5d-3), and the form of `build`, which
  the deployment's build sets (5d-3). The optional token (ADR-0040) isn't implemented.
  The socket's permissions are the control.

**Consequences.** The server can be run and tested end to end on any host with systemd's
tools. The caller must configure its four timeouts as stated, or the chain breaks.
Changing a budget means rechecking the chain test and this table.

## ADR-0046: Deploying the estimate server

**Status:** Proposed, 2026-10-25 (parcel 5d-3). The reviewer's GO on the outline, with
seven conditions, all met here. Whoever runs the host owns the values and the install.
Shellcheck in CI was approved by the operator on 2026-10-25. It completes ADR-0040's "the
unit files ship with the server's PR".

**Context.** ADR-0040 set out what the units, the socket and the start-time check must
enforce. The values those need are a host's: the caller's user, a group and its reserved
gid, and paths. This repository is public, and must not hold them.

**Decision.**

- **Templates, not values.** `packages/server/deploy/systemd/` holds the socket, the
  service and the tmpfiles entry, with `@PLACEHOLDERS@`.
  - `render.mjs` fills them from a host's values file, which is kept privately by
    whoever runs the host. It refuses:
    - an unknown, missing or ill-formed field. Names are plain lower-case, the gid is an
      integer outside systemd's ranges and not nobody's (65534) or an overflow id, paths
      are absolute and normalised with no `..`, no trailing slash and no character a unit
      file would read specially, and workers run 1-16;
    - a tripwire path inside the prefix (it must never run from the bundle);
    - `prefix` or `node` where the sandbox hides them (under `/var/lib`, `/home`,
      `/root`, `/run/user` or an `inaccessible` path), and `credFile` or `tripwire`
      there too, though systemd reads and runs those outside the sandbox;
    - an inaccessible path at or under `/var/lib`: the service's `/var/lib` is an empty
      tmpfs, where it wouldn't exist, so the start would fail;
    - a placeholder left unfilled or not known;
    - a write outside `--out`, through a symlink (even with `--force`), or over a file
      without `--force`. It checks with `lstat` and creates each file exclusively.
  - It writes 0644; the install owns the files to root. `values.example.json` is
    fictional.
- **The units,** each line checked against ADR-0040's list, and a test holds every
  sandbox line in the rendered service:
  - the socket is `ListenStream=/run/wp-gcode/gcode.sock` (one path, nothing else),
    `Accept=no`, `root:<group>` `0660`, `RemoveOnStop=yes`. The tripwire runs before the
    socket is made and once it's bound;
  - every unit runs the tripwire from `/usr/local/libexec/wp-gcode-tripwire` (the
    `tripwire` value), installed root-only apart from the bundle. It runs as root: run
    from the bundle, whoever could write the bundle could replace it and get root at the
    next start (review of #77);
  - the service has `DynamicUser=yes` and the whole sandbox, with no
    `MemoryDenyWriteExecute=` (V8's JIT).
    - `LoadCredential=` holds the log key, and `WP_GCODE_BUILD` the bundle's build.
    - `MemoryMax=` = (workers + 1) × (heap + young) + main, from the values (a replaced
      worker briefly overlaps its successor). The service is given the same heap
      numbers (`WP_GCODE_HEAP_MB`, `WP_GCODE_YOUNG_MB`), so they can't disagree.
    - `TimeoutStopSec=60` exceeds the stop's own bound: ADR-0045's contended worst plus
      5 s, 48 + 5 = 53 s (56.5 s at 16 workers). Once stopping, every answer closes its
      connection, so keep-alive sockets don't hold the stop open.
    - `StartLimitBurst=5` in 60 s, so repeated failures fail the start for good.
  - `systemd-analyze verify` runs on units rendered from fictional values in the
    server's tests, with ANY output a failure: it only warns, and exits 0, on a misspelt
    key.
- **The tripwire** (`tripwire.sh`) is POSIX sh, run as root outside the sandbox, with
  its own PATH (the base system's directories: systemd's default puts `/usr/local/bin`
  first). It refuses unless:
  - **The group:** its members are exactly the caller in `/etc/group`, `/etc/gshadow`
    AND NSS. A directory group may add members, or shadow the name, and that's refused
    too. Its gshadow password starts with `!` or `*`, and it has no administrators.
  - **The gid:** no other user has it as its primary group, in the files and in NSS as
    far as NSS enumerates (under sssd with enumerate off, only the files are seen). It's
    the group's alone, and NSS resolves it to that name. It's outside every sssd domain's
    range (a domain without both `min_id` and `max_id` counts as unbounded), and outside
    systemd's DynamicUser (61184-65519) and homed (60001-60513) ranges, and isn't root's,
    nobody's or an overflow id. A range that isn't plain digits (`0x1`, a trailing
    comment) counts as overlapping, and every range test is stated so that one that
    can't be made refuses. NSS answers a gid with only its first group, so the range
    check, not that lookup, is the real guard against a directory group sharing it.
  - **The directory** is `root:<group>` `0750`, and the socket `root:<group>` `0660`.
    Neither has an extended ACL: owner and mode checks read an ACL mask as the group's
    bits, and this estate sets default ACLs.
  - **The socket unit** listens on exactly that one path.
  - **The log key** is a regular file (not a link), `root:root` `0600`, at least 32
    bytes.
  - **The bundle and Node** are root-owned with no group or other write, and no setuid
    or setgid bit, file by file; the bundle holds only regular files and directories.
    The service is a DynamicUser, so nothing it runs as may write its own code. The
    bundle's `BUILD` is the build the units were rendered with.
  - **Every directory above** the tripwire itself, the socket's directory, the log key,
    the bundle and Node, up to `/`, is root-owned and writable by root alone, and each is
    named by its real path. A writable parent would let its owner rename what's below
    and put their own in its place between the check and its use.

  Modes are tested as numbers, never as text: `stat`'s `%a` prints `0002` as `2`, which
  the first version's text slicing read as no bits at all (review of #77).

  Its tests run it against fixture `/etc` trees, with shims for `stat`, `getfacl`,
  `getent`, `realpath` and `systemctl` (a test can't make files root-owned): one case per rule, each
  refused with one line naming the rule. Shellcheck (0.11.0, pinned by hash in
  `setup-toolchain.sh`) runs on it in CI.

- **The bundle** (`build.mjs`) is one directory, needing only the pinned Node:
  - `main.js` and `worker.js`, with core and the record package inlined, each with the
    MIT banner;
  - the tripwire, `BUILD` (`gcode-server-<version>+<commit>`), and LICENSE and NOTICE;
  - `SHA256SUMS`.

  It refuses an uncommitted tree unless `--dev`, which marks the build `-dev`, and names
  the paths that make it dirty. CI builds one on every run, straight after the build
  step, and checks its sums and banners.

- **Provenance:** only `release-server.yml` builds a bundle that's installed, on a tag
  `server-vX.Y.Z` whose commit is on `main`'s first-parent line: a merge result, never a
  commit from inside a branch that `main` merely contains. Only an admin can create,
  move or delete such a tag (the repository's tag ruleset, applied by the operator on
  2026-10-25), so the operator cuts each release. Two jobs:
  - **build,** read-only: it builds the bundle from a clean tree, checks it names the
    tagged commit, tests the server, and packs a reproducible tarball (sorted, root
    owned, no group or other write whatever the umask, the commit's time). The tarball
    goes to the next job as job outputs, base64 in parts: there is no artifact action
    without `uses:`.
  - **release,** the only one with write access: on a fresh runner, it runs no code from
    the repository or its dependencies, only base-system tools by absolute path. It
    checks the tag's first-parent line again, decodes the tarball, and checks its
    SHA-256. Before extracting anything, it checks that the tarball's entries are
    exactly the bundle's directory, the plain file names `SHA256SUMS` lists, and
    `SHA256SUMS` itself. `sha256sum -c` checks only what it lists, and GNU tar strips up
    to the last `../` from a name, so an extra entry or `a/../../x` would otherwise pass
    and land elsewhere (review of #77 r2). Then `SHA256SUMS`, and `BUILD` as a whole
    string (this tag's version and commit). Only then does it attach the tarball and its
    SHA-256 to the tag's release. DEPLOY.md's install runs the same entry check. A
    dependency compromised in the build job can't reach the write token. The entry
    check lists owners as numbers (a raw owner name could split a line), refuses any
    name twice and any setuid, setgid or sticky bit, and BUILD must be one ended line.

  `DEPLOY.md`'s checklist checks the tarball, `SHA256SUMS` and `BUILD` again before
  installing. Nothing is built on the target host.
  - **Not a Sigstore attestation:** that needs GitHub's `attest-build-provenance`
    action, which ADR-0006's no-`uses:` policy rules out. The tag on main, the
    workflow's log and the checksums stand in for it. Adding one is the operator's call:
    an exception to ADR-0006, SHA-pinned.

- **The split of work:**
  - this repository holds the templates, the tripwire, the build and the checklist;
  - whoever runs the host holds the values file (privately), reserves the gid per host,
    stages the log key from its credential store, and installs and proves it by the
    checklist;
  - the caller configures its socket path and ADR-0045's four timeouts.
- **The host: the calling application's own** (the operator, 2026-10-25), beside its
  caller. That keeps ADR-0040's transport a Unix socket; a separate host would reopen it.
  It's a production host, so the units let its own services always win, with the
  operator's limits:
  - `MemoryMax=` from the same heap numbers the server is given, `MemoryHigh=` at 90%,
    no swap;
  - `OOMScoreAdjust=900` and `OOMPolicy=stop`, so under pressure the kernel kills the
    estimator, never the database or the web tier;
  - `CPUQuota=`, `CPUWeight=20`, `IOWeight=20`, `Nice=10`, a small `TasksMax=`, no core
    dumps;
  - an empty `/var/lib` (`TemporaryFileSystem=`);
  - the host's values starting with one worker, raised only on measured queue waits and
    a fresh look at headroom.

  `inaccessible` must list every Unix socket directory on the host, since `AF_UNIX` is
  the sandbox's one address family. The tripwire and the sandbox-line test are what make
  a production host acceptable, so both are hard gates at go-live. Monitoring the unit's
  state, memory and CPU against these caps, and alarming on a repeated OOM kill, belongs
  to the host's monitoring, not this repository.

**Consequences.** Installing is a checklist with no step taken on trust: the bundle's
origin, its contents, the group, the key and the units are each checked, and the
tripwire checks the host side again at every start. A host's values never enter this
repository. A misconfiguration fails the start, loudly, rather than serving.

## ADR-0047: Calibrating the estimator: the reference programs

**Status:** Proposed, 2026-10-25 (parcel 5c-1a). The reviewer's GO on the 5c outline,
with five conditions; the first (router safety) and third (the private boundary) are
met here. The fit tool, record revision 2 (`planner.rapidModel`) and a computed
staleness come in 5c-1b. The fit is ADR-0049.

**Context.** ADR-0043's estimator is tuned by calibration, not by hand: the record's
`accelFactor` and `timeFactor`, and the junction deviation, which some controllers
don't publish, are fitted from timed runs. The
runs happen on a real machine with the operator at it, so the programs must be safe by
construction. And they're generated from a machine's own record, which is private.

**Decision.**

- **A generator, not a set of files:** `tools/calibration/programs.mjs` writes six
  programs from a record and an XY envelope: rapids, feeds at three feeds, corners
  (squares, and zigzags turning 30-150°), full circles, dense polylines (1 mm and
  0.25 mm), and Z plunges. A seventh, spindle start/stop and dwells, is written only
  with `--events`. Each is sized to about `--target` seconds (240 by default), so the
  controller's 1 s timer is under 0.5% of it.
- **Safe by construction, checked on what's written.** The generator reads every
  program back through the interpreter and writes nothing unless all pass:
  - every Z move is in machine coordinates (G53), at a clearance below the top of Z
    travel, so Z never depends on the work offset; only the plunge program moves Z, and
    only within `--plunge` of that height;
  - every word is on an allow-list of what these programs use, as plain numbers (G0-4,
    G17, G21, G53, G54, G90, G94; M5, M30, and M3 and S only in the events program;
    X Y I J F; P only with G4), Z only on a G53 line, and no X, Y, I or J on one. The
    interpreter assumes a zero work offset, so a work-coordinate Z move that happens to
    match looks like none, and it models some codes loosely (`G030`, a G18 arc); the
    allow-list closes both (review of #78). Nothing may follow M30. The work offset is
    selected explicitly (G54);
  - the first move is that retract; X and Y move only at the safe height, inside the
    envelope (arcs included, full circles too), and the travel check (ADR-0042) finds
    nothing;
  - no feed above the record's maximum velocity for the axes it moves;
  - the spindle stays off and no tool changes, except in the opt-in events program;
  - the dialect's own job checks pass (M5 then M30), bar "cuts with the spindle off".

  Each program states the rules in its header: an air cut, the tool removed, the bed
  clear, the spindle off, a hand on the E-stop, a first run at reduced override, the
  timed run at 100% (or the overrides recorded), and that none of it replaces the
  operator's judgement. `docs/CALIBRATION.md` has the before-you-press-start checklist.

- **Private by construction.** The generator is public; its input and output aren't.
  It refuses an `--out` inside this repository. A CI guard
  (`.github/ci/calibration-private.mjs`) fails on a runs file or a generated program by
  name (any case or extension), and, by content, which survives a rename, on the air-cut
  header, a measured time or a machine record anywhere but the code that defines them.
  The one allowed record, the example, must keep its id, a name saying it's fictional,
  only seed values, and no calibration.
- **The runs file** (`calibration-runs.json`) is written beside the programs: each
  program's SHA-256 and estimate, with blanks for the measured time, the method
  (controller timer or stopwatch), the overrides and the date.
- **Publishing:** only the aggregate acceptance result (the number of production jobs,
  the mean and largest error, pass or fail against ±5%). Per-job and per-program
  residuals, and the fitted factors, stay private (the reviewer, 2026-10-25).

**Consequences.** A calibration session is a checklist and a set of programs whose
safety is tested, not trusted: each rule has a hand-written program that breaks it, and
the checker must refuse it. Removing a rule fails a test. A machine's numbers never
reach this repository.

**Amended 2026-12-26 (generator v3): the work zero is G54's, and the program says so
first.** Every program's first line is `(WORK ZERO IS G54: check that the screen says
G54 BEFORE you set the zero)`: a zero set while another offset is on the screen lands in
that one, and the programs then run under G54 somewhere else. The code opens with
`G21 G90 G17 G94` and `G54 G40 G80`, so G54 is selected before anything moves, and no
cutter compensation or canned cycle an earlier job left behind is in force. Not G49:
the Masso G3 documents none. The checkers that read a program back hold all of it: the
first line, G54 on that opening line and nowhere else (the planes set's epilogue
excepted, which goes back to G54), no motion before it, and no other work offset at
all (G54.1 outside the planes set's own P100, G55–G59.x, G92, G10). Each rule has a
program that breaks it, which the checker must refuse.

## ADR-0048: The machine record, revision 2: the rapid model

**Status:** Proposed, 2026-10-26 (parcel 5c-1b). Adds an optional field to ADR-0041's
version 1 under its own versioning rule, and notes a calibration's age. **Amends
ADR-0044** (the rapid model) and **ADR-0045** (the cache key).

**Context.** The estimator models rapids two ways (ADR-0043): `coordinated`, like a G1 at
the rapid rate, blended with its neighbours, or `per-axis`, each axis at its own speed,
stopping at both ends. Revision 1 has no field for it, so the mapping assumes
`coordinated`, unconfirmed, and every estimate says so (ADR-0044). The calibration runs
(ADR-0047) can measure it: the rapids program's time under each model.

**Decision.**

- **Revision 2 adds one optional field,** `planner.rapidModel`: an object with exactly
  `value`, `"coordinated"` or `"per-axis"`, and `source`, `"seed"`, `"manual"` or
  `"measured"`. It isn't a `P` (its value isn't a number), and it's never `"fitted"`:
  the fit tool reports the two models' residuals, and a person sets the field.
- **A revision 1 record can't hold it.** ADR-0041 validates a record strictly against
  the revision it states, so the field is an unknown field there
  (`MACHINE_UNKNOWN_FIELD`, at `planner`). `SINCE_REVISION` in
  `@woodpatch/gcode-db` lists each later field with its revision; the JSON Schema says
  the same in an `allOf` condition, and a test keeps the two equal. A revision above 2
  is still refused, so the toolkit is deployed before the storing application writes
  revision 2.
- **The mapping:** the model is the field's value, confirmed only when its source is
  `"measured"`. An entered model is an assertion, not a measurement, so the estimate
  still notes it. Left out (revision 1, or not given): `coordinated`, unconfirmed, as
  before.
- **A seeded model counts against calibration:** like every `P`, a calibrated record
  can't hold a `"seed"` rapid model.
- **Not added:** a field for whether coordinated rapids blend at their corners. The
  estimator's coordinated model blends. If the rapids program's residual says the
  controller doesn't, that's a later revision, with the measurement behind it.

- **A calibration's age is noted, not gated.** A calibration is stale 90 days after its
  `fittedOn` (CALIBRATION.md §5). When it is, the estimate's notes say so ("calibrated
  on 2026-01-02, 91 days ago: past the 90-day limit, recalibrate"). A `fittedOn` after
  the request's day gets a note of its own. Nothing else changes: `calibrated` stays
  the record's status, so ADR-0044's biconditional holds, and the caller still gates
  on its own stored `fittedOn` (ADR-0044: the pricing rules read it). Making staleness
  machine-readable in the response would be a new response version, and the caller's
  call.
- **The day is an input, so the cache keys on it.** The server reads its clock once per
  request, as a UTC day (`YYYY-MM-DD`), and the same day goes to the cache key and to
  the worker. A cached answer never outlives its day, and the key and the notes can't
  disagree across midnight. The handler takes the day as an argument and refuses one
  that isn't a real date, so it stays pure.

**Consequences.** Every revision 1 record keeps its meaning and its hash. The
every-field-once mapping test covers the new field: its value and a `"measured"` source
both change the mapping. A response is now a function of the request, the build and
the UTC day. A cached answer is computed again at most once a day. The gate moves to
the consumer: when the storing application prices from estimates, it must refuse or
flag a price built on a calibration past 90 days, from its own stored `fittedOn`, never
by parsing this note (reviewer, 2026-10-26).

## ADR-0049: Calibrating the estimator: the fit

**Status:** Proposed, 2026-10-27 (parcel 5c-1c). The reviewer's GO on the design, with
six conditions and five refinements, all met here. Follows ADR-0047 (the programs) and
ADR-0048 (the record's revision 2). The acceptance check is ADR-0050.

**Context.** The calibration programs (ADR-0047) are timed on the machine. Three of the
record's values are fitted from those times: `timeFactor` and `accelFactor` (ADR-0041),
and the planner's `junctionDeviation`, which some controllers don't publish. A fit that
looks converged can still be wrong: two factors that trade off, a second valley, a
factor resting on one run, or a residual below the timer's noise sold as accuracy. The
fit has to refuse those, and say why.

**Decision.**

- **The tool:** `tools/calibration/fit.mjs`, given the record, the runs file and the
  programs. Each run's program must match its SHA-256 in the runs file, and the runs
  file must name the record's content hash. It fits only the motion programs (no
  spindle start), at 100% feed and rapid, timed one way.
- **The objective:** weighted least squares on ln(estimate / measured). Each run's
  noise σ is the larger of the timer's resolution over its own time and the pooled
  scatter of the repeats (in log units). So a short program carries only the precision
  it has. When the misfit exceeds the noise (χ²/dof over 1), σ is scaled up by it, never
  down. The standard errors and the valley test are then no tighter than the misfit
  allows. `fit.json`'s `birge` says whether it applied, and the factor (√(χ²/dof)).
- **The search:**
  - `ln timeFactor` is solved exactly at each point, since it scales the whole time.
  - `ln accelFactor` and `ln junctionDeviation` are searched on a 17 × 17 log-spaced
    grid over the box, then refined with three sweeps of golden-section inside the best
    node's cell.
  - The box: accelFactor 0.25-4 (the record's range); junction deviation 0.001-1 mm.
    Above 1 mm no planner corners, and a value there would only flatten the search.
  - There's no randomness: the same inputs give the same bytes.
- **It refuses:**
  - fewer than 5 timed runs (the 3 factors + 2), or no program timed twice. The repeats
    are what measure the noise floor;
  - two factors that trade off. The Jacobian is taken over all three factors at the
    optimum (timeFactor included: it trades off with accelFactor on cruise-dominated
    programs). Any pair's |correlation| over 0.95 is refused: past it (a variance
    inflation factor of about 10), one factor's estimate is mostly the other's. An
    ill-conditioned matrix (over 10⁸) is refused too;
  - a second valley: any grid node more than one step from the best with
    Δχ² ≤ 2.3, the 68% region of two free parameters;
  - a factor within 1% (in log) of the box's edge. It's refused, never clamped;
  - a single informant: a program timed once, without which a factor's standard error
    grows more than 1/√(1 − 0.9) ≈ 3.2 times (it held 90% of what the runs say about
    the factor). "junctionDeviation rests on one run (cal-03): time it twice";
  - a fit that hangs on one run: leaving any run out moves a factor by more than 3
    standard errors.
- **It warns, without refusing,** of a factor with a standard error over 25%. On a real
  router's programs, with synthetic times, junction deviation comes out
  at about ±55%: it moves the corners program by about 3% across its whole range. Its
  effect on a real job is what acceptance measures. But it's listed in `fit.json` as
  `undetermined`, with its standard error, and **acceptance keeps the record's existing
  value for it** (seed or manual) unless the production jobs show it matters. Reporting
  ±55% is honest; writing that value into a record as fitted would not be (reviewer,
  2026-10-27).
- **Reported, not fitted:**
  - the override runs, as a ratio to their program's 100/100 time;
  - the rapids' error under each rapid model, at the fitted factors;
  - the events program's implied spin-up plus spin-down, against the record's.

  A person sets these in the record, as `"measured"` (ADR-0048). Each run's
  leave-one-out error and the grid's best five nodes are reported too.

- **The output is `fit.json`, not a machine record.** It has its own format,
  `woodpatch-gcode-fit`, version 1, so it can't be read as a record. It carries its
  provenance: the toolkit's commit, whether the tree had changes, the record's id,
  revision and content hash, the runs file's SHA-256, and each program's SHA-256.
  `fit.txt` is the same for a person. Both name programs and hashes, never program
  text. `--out` must be new, empty and outside the repository (the real path, so a
  symlink back into the tree is refused).
- **Only acceptance writes a calibrated record** (5c-2). A calibrated record claims
  residuals over production jobs (ADR-0041), and can't hold a seed value. A fit's runs
  are neither. The acceptance check reads `fit.json` with at least 5 production jobs,
  and records `fit.json`'s SHA-256. It must refuse a `fit.json` made from a tree with
  changes, or whose record hash isn't the record it's applied to.
- **Private, as ADR-0047:** the guard refuses a tracked `fit.json` or `fit.txt`, and any
  file holding the fit's format name, outside the code that defines it.

**Consequences.** On short programs (about 30 s each) the fit can't separate
accelFactor from junction deviation (correlation about −0.97 on the example). The
generator's default 240 s target, and the tests' 120 s, can. So the generator now
refuses a `--target` under 120 s: nobody times programs the fit will then refuse. On
the router, the corners program is the junction deviation's only informant, so it must
be timed twice.

## ADR-0050: Calibrating the estimator: acceptance on production jobs

**Status:** Proposed, 2026-10-28 (parcel 5c-2). The reviewer's GO on the outline, with a
ruling on `--keep` and five conditions, all met here. Revised after review: two holes
closed (distinct programs; `fit.json` trusted past its evidence) and the reviewer's
rulings on `fittedOn` and `--keep` applied. The record's identity and the adoption
conditions are settled with the storing application. Two details of adoption are still
being confirmed with it ([DECISION PENDING], below). Follows ADR-0049.

**Context.** A fit (ADR-0049) is graded only on the programs it was fitted to, so it
can't show that the estimator is right on real work. ADR-0041 makes a calibrated record
claim residuals over production jobs, and forbids a seed value in one. So something has
to check the fit on real jobs, and refuse to relabel what nobody measured.

**Decision.**

- **The tool:** `tools/calibration/accept.mjs`. It takes the uncalibrated record,
  `fit.json`, the runs file the fit read, the calibration programs, and a timings file of
  production jobs (the fixtures' `timings` shape, each entry with its file's SHA-256,
  method, date and overrides).
- **`fit.json` is a claim; the record, the runs and the programs are the evidence.** The
  tool fits again from them, and refuses unless `fit.json` is exactly what that fit makes
  (everything but the toolkit's commit and state and Node's version). It then uses only
  its own result: the factors, the undetermined list, and the calibration programs, which
  come from the runs file. So an edited `fit.json` can't empty the program list (which
  would switch off the check below), move a factor, or take the junction deviation out of
  `undetermined` to write it as fitted. Fitting again takes about half a minute.
- **It refuses its inputs outright** when:
  - `fit.json` isn't a fitted `woodpatch-gcode-fit` v1, doesn't say its tree was clean
    (absent counts as changes), names another record's hash, or isn't what the fit makes;
  - the toolkit's own tree has changes;
  - the runs file isn't the one the fit read, or a timed run has no real date;
  - a file can't be read, a job's bytes don't match its SHA-256, a measured time isn't a
    finite positive number, a job isn't at 100% feed and rapid, the jobs mix timing
    methods, or a job's path isn't plain and relative;
  - on the command line: a flag given twice, an unknown flag, or `--operator` or
    `--decided-on` without `--keep`.
- **It grades** each job with exactly the values the candidate record will hold. A job
  timed more than once is averaged. It refuses:
  - fewer than 5 distinct production programs. Distinct means distinct **motion**: the
    SHA-256 of the interpreted steps, line numbers dropped. Two files with the same motion
    (a re-export, a "-v2" copy) are refused by name: time it under one name, and enter
    repeats as more timings of that file;
  - any job more than ±5% off its measured time;
  - a job whose repeat timings spread past 5%, where the spread is the full range
    (max − min) over the mean. Stricter than a half-width, deliberately: a timing that
    varies that much can't decide a ±5% question (reviewer's condition 5);
  - a job that is one of the calibration programs: by raw bytes, after normalising
    (line endings, comments, whitespace, blank lines, case), or by motion, which also
    catches a CAM or controller re-post (N numbers, `G01`, `X50.000`, word order, an
    O-number, a split modal line). A job carrying the generator's `CALIBRATION AIR CUT`
    header is refused too (condition 4);
  - a job timed before the earliest calibration run: it grades an earlier state of the
    machine (reviewer's ruling).
- **Undetermined factors** (the fit's `undetermined`):
  - An undetermined `timeFactor` or `accelFactor` is refused. An uncalibrated record has
    no value of them to keep.
  - An undetermined junction deviation keeps the record's value, and is tested, not
    assumed. Every job is estimated again at the kept value's ±2 SE, in log space,
    clamped to the fit's box (condition 1). The report shows both ends for each job, and
    a move at either end counts. If any job moves more than 1%, it matters for this
    work: refused, and the corners program is timed again. If the kept value lies
    outside the fit's own ±2 SE range, the runs place it elsewhere: refused.
- **Seeds are never relabelled quietly** (ADR-0041; the reviewer's ruling).
  - `--keep junctionDeviation` turns a kept seed into `"manual"`, only when acceptance
    exercises it (some job's estimate moves at all) and it doesn't matter (at most 1%).
    It needs `--operator` and `--decided-on`. `accept.json` records them, with the
    sensitivity table that justified it, only when the whole check passes. A refused
    run reports no `--keep`, and the value stays a seed.
  - `--keep` on a junction deviation that isn't a seed is refused: there's nothing to
    keep. On a fitted one, likewise. It applies to nothing else.
  - A seed no job exercises has no evidence either way, so it's refused: it must be
    measured.
  - Any other seed left in the record is refused, by path: measure it and enter it as
    `"measured"`. On the router, that's the tool-change time.
- **On a pass, it writes three files**, `accept.json` last, so an accepted report never
  exists without its record.
  - `record.json`: the candidate. A fitted junction deviation gets source `"fitted"`.
    `calibration` gets `status: "calibrated"`, the factors, `residuals` (jobs, mean and
    max absolute error), and `fittedOn`. The record is read back through `readMachine`
    before it's written, so the tool can't emit a record the schema refuses.
  - `fittedOn` is the latest date among the fit's timed runs: the date the factors rest
    on. Never the clock (condition 2), and never a job's date, so a mistyped 2099 can't
    stretch the calibration's age limit (reviewer's ruling).
  - `accept.json`: the provenance (the toolkit's commit, the record hash before and
    after, the SHA-256s of `fit.json`, the runs and the jobs), every job's numbers, the
    sensitivity table and any `--keep`. It records `node: process.version`, so its bytes
    depend on the Node version, deliberately: it says what produced it. `record.json`
    doesn't, so the candidate's hash doesn't.
  - `accept.txt`: the same, for a person.

  On a refusal, only `accept.json` and `accept.txt` are written, with status `refused`.

- **The record's identity.** `id` and `revision` are unchanged. `revision` is the
  **schema** revision (ADR-0041: "a recalibrated machine keeps both"); the content hash
  (the JCS SHA-256 every estimate echoes) is what tells records apart. **Same `id` and
  `revision` with a different hash is the normal recalibration case**, so nothing may
  key a stored quote, or anything else, on (`id`, `revision`) alone: it keys on the hash.
  Settled with the reviewer and the storing application, which keeps each record it
  adopts as an immutable version keyed by its hash, and calls those versions, not
  revisions, so ADR-0041's word keeps one meaning.
- **A candidate, not a calibration.** The toolkit proposes; the storing application
  adopts, through its own flow (ADR-0041). The candidate goes to the private fixtures
  repository, and from there to that flow. The conditions of adoption, agreed with the
  storing application:
  - **It refuses a stale candidate.** The candidate's "before" hash (`hashBefore` in
    `accept.json`) must be the version currently in effect, checked under a lock so two
    adoptions can't race. A condition of adoption, not a nice-to-have: without it, a
    candidate made from an older record could replace a newer one.
  - It refuses a candidate whose own SHA-256 isn't `accept.json`'s `hashAfter`.
  - It refuses a candidate that changes anything but the calibration. Kinematics, the
    spindle and overheads are machine edits, not a calibration.
  - A named person adopts it, who must be a current user of that application, and an
    append-only audit entry records who and when, the hashes before, of the candidate and
    as adopted, and `accept.json`'s SHA-256.
  - That application may hold a version back for sign-off (say, a time factor far from
    1. and never price on it until approved. Approving it is refused if a newer version
       has taken effect since.
- **[DECISION PENDING: two details, put to the storing application]**
  - **`calibration.status` in the record.** The schema allows only `"uncalibrated"` and
    `"calibrated"`, and only `"calibrated"` may carry the factors, `fittedOn` and the
    residuals. So the candidate must say `"calibrated"`. A held-back or pending state is
    the storing application's, on its version, never a value in the record (the schema
    would refuse it). The adopted record should then be the candidate byte for byte, and
    its hash `hashAfter`; a difference is a signal, not the normal case.
  - **What counts as "the calibration".** A calibration changes the `calibration` block
    and `planner.junctionDeviation` (fitted, or a kept seed made `"manual"`), and nothing
    else. The "changes anything but the calibration" refusal must allow exactly those.
- **Private, as ADR-0047:** `--out` goes outside the repository. The guard refuses a
  tracked `accept.json` or `accept.txt`, and any file holding
  `woodpatch-gcode-acceptance`. The candidate record is caught as a machine record.

**Consequences.** No calibrated record exists without at least 5 real, distinct jobs
within ±5%, and without every seed either measured, or kept by a named person on
evidence that it doesn't matter. A machine whose controller hides its junction deviation
can be calibrated without one, as long as its work doesn't depend on it. The timings
file must say how each job was timed, so the fixtures' entries gain a `method` field.
Acceptance fits again, so it takes about as long as the fit.

## ADR-0051: Publishing the packages to npm

**Status:** Accepted, 2026-11-08. The operator's decisions on scope, authentication,
versioning and who releases; the release workflow's shape cleared in review before it
was written.

**Context.** The applications that build on the toolkit consume `@woodpatch/gcode-svelte` (and
through it the core, viewer and editor) as ordinary npm dependencies, pinned to an exact
version (ADR-0030). Nothing published them. A publish credential is the most valuable
thing CI can hold: whoever has one can ship code under our name to everyone who installs
the packages, and stealing publish tokens through build-time dependency code is a known
attack.

**Decision.**

- **Scope and packages.** `@woodpatch` (an npm organisation). Four packages:
  `gcode-core`, `gcode-viewer`, `gcode-editor`, `gcode-svelte`. The estimate server and
  the db schema stay `"private": true` and never publish; the pack check asserts it.
- **One version for all four.** A changesets `fixed` group: they always release together,
  at the same version, so an application pins one number. The first release is 0.1.0, and
  they stay below 1.0 until an application has used them in earnest.
- **Versioning is a PR.** `pnpm changeset version` bumps the versions and writes the
  changelogs, in an ordinary reviewed PR, merged like any other. No bot.
- **Releasing is by hand.** `.github/workflows/release.yml` (`release-npm`) runs only on
  `workflow_dispatch`, from `main`, started by a listed releaser (the operator), and
  holds for approval in the `npm-release` environment. The environment's required
  reviewer and its main-only deployment-branch rule are enforced by GitHub, outside the
  workflow file: they are the real gate. The workflow's own ref and actor checks refuse
  early and cheaply. It also requires CI's `checks`, `reuse` and `provenance` jobs to have
  passed on the commit. **Dry run by default.**
- **The environment must already be protected.** GitHub creates a missing environment on
  first use with no protection at all, so `build` reads `npm-release`'s settings and
  refuses unless it has a required reviewer, admins can't bypass it, and its only
  deployment rule is the branch `main`.
- **Two jobs; the credential never meets dependency code.** The `build` job (read-only,
  no environment, no secrets) installs, builds, tests and packs, and passes the four
  tarballs to `publish` as job outputs: base64, in parts, as `release-server.yml` does
  (ADR-0046). There is no artifact action (ADR-0006). The `publish` job is the only one
  with `id-token: write`, and the only one with the environment and so its secret. It
  checks out nothing and runs nothing from the repository or its dependencies: a
  hash-pinned Node (CI's, kept equal by a test) and a hash-pinned npm, both pinned **in the
  workflow** and checked before extraction, plus base-system tools by absolute path. It
  verifies the bundle's SHA-256, that it holds exactly the four tarballs, and each
  tarball's SHA-256 and npm integrity, then publishes in dependency order.
- **Trusted publishing (OIDC), with provenance.** npm accepts a publish only from this
  repository's `release.yml` in the `npm-release` environment, with no long-lived token,
  and records which commit and workflow built each version. It needs npm 11.5.1 or later;
  Node 22 bundles npm 10, so the publish job pins npm 11 on its own. Moving CI to Node 24
  would remove that, as a separate change.
- **The first publish of each package needs a token.** npm attaches a trusted publisher
  only to a package that already exists. For that one run, a granular token (publish
  only, `@woodpatch` only, a one-day expiry) is set as the environment's
  `NPM_BOOTSTRAP_TOKEN`. npm reads it from the environment; it is never written to disk,
  and the run logs that it was used, and for which packages. Afterwards the secret is
  deleted and each package is set to refuse tokens altogether ("require two-factor
  authentication and disallow tokens"), which leaves trusted publishing as the only way
  to publish. npm deletes a trusted-publisher setup 48 hours after it's created unless a
  publish validates it, so the setups are attached immediately before the next release,
  not at the bootstrap; that release validates them and binds them to this repository.
  A refused publish through trusted publishing says so in the log. RELEASING.md has the
  steps.
- **Re-runs are safe.** A version already on npm is skipped, and reported as skipped, only
  if the registry's integrity is exactly this tarball's. Any other copy refuses the run.
  `pnpm pack` is reproducible, so a re-run makes the same tarballs. Publishing the
  placeholder version 0.0.0 is refused.
- **What ships is an allowlist.** `scripts/check-pack.mjs` packs every package and checks
  the tarballs themselves, on every PR and again in `build`:
  - each file list matches a committed allowlist (`scripts/pack-manifests/`) exactly;
  - nothing on a denylist (`.npmrc`, `.env*`, fixtures, tests, server or db files);
  - the packed `package.json`: right name, the lockstep version, MIT, public with
    provenance, no `workspace:` range and no install-time lifecycle script;
  - LICENSE and NOTICE as the root's, and the notice on every entry point;
  - no source map with an absolute source, and no build path in any other file.
- CI shellchecks the release workflow's scripts, and a test keeps its shape: no actions,
  `permissions: {}` at the top, the credential only in `publish`, the pins, and **no
  Actions cache in either job** (a poisoned cache has reached a release job's token
  elsewhere; npm's cache is a fresh directory in the run).

**Consequences.** Releasing takes the operator: start the run, approve it. A compromised
build-time dependency can tamper with what `build` packs, but can't publish it: the pack
check and the review of the run stand between, and it never holds a credential. Source
maps (with their sources embedded) ship, for consumers' debugging; declaration maps don't,
as they point at sources the packages don't ship. The four tarballs are about 325 kB, so
the bundle is about 438,000 of the 480,000 base64 characters the job outputs allow, and
every pack check logs the figure. When the packages outgrow it, the build fails loudly,
and the way forward is to split the outputs across two build jobs (each job has its own
limit, and the second pack must reproduce the first's hashes). Not an artifact action,
which would be an exception to ADR-0006.

## ADR-0052: Arcs are planned in pieces, each with its own limits

**Status:** Accepted, 2026-11-08. The reviewer's GO on the outline, with one correction
(the centripetal cap takes the normal's shares), folded in. Amends ADR-0043 (c).

**Context.** ADR-0043 planned each arc as one segment. One segment has one set of
limits, so every axis in the arc's plane was charged its worst case (a share of 1) along
the whole arc: its speed was capped by the slowest plane axis's velocity, and its
acceleration by the slowest's acceleration. On a machine with a slow Z, a G18 arc that
runs from level to vertical was capped at Z's limits even where X carries the motion.
ADR-0043 expected arcs to come out optimistic. On a timed production job of over a
thousand such arcs they came out about 20% pessimistic: worse than any other error the
calibration has found, and invisible to a fit on the calibration programs, which hold few
arcs out of the plane.

**Decision.**

- **Pieces.** An arc is planned as pieces of at most `ARC_PIECE_DEGREES` (2 degrees),
  at least one, at most 1800 (past that, the pieces grow). A helix shares its rise out
  evenly; a spiral (a tolerated radius mismatch) its radius change.
- **Each piece's limits are its own, and never optimistic.** Each axis's share is maxed
  over the piece, in closed form (the larger end, or 1 if the piece passes that
  component's peak):
  - the **tangent's** shares give the piece's speed cap (each axis's velocity over its
    share) and its acceleration (each axis's acceleration over its share), the tightest;
  - the **normal's** shares, the in-plane direction towards the centre, give the
    centripetal cap `sqrt(a * r)`, with `a` each axis's acceleration over its share. At
    the level end of a G18 arc the tangent is on X but the centripetal load is on Z.
  - Each axis's full acceleration bounds the tangential and the centripetal parts on its
    own; they aren't summed. That is how a controller plans them, and the timed jobs
    agree.
- **No corners inside an arc.** Its pieces meet tangentially, so the junction between
  them is uncapped and the pieces' own caps bind; a boundary never dips below both. The
  arc's entry and exit junctions are as before.
- **Blocks, not pieces.** The look-ahead window counts program blocks, and the block-rate
  floor applies to the arc as a whole (a shortfall is added to its last piece): the
  controller's limits are per G-code block, and pieces are only a planning device.
- **Why 2 degrees.** Taking each piece's worst case, the estimate converges from above.
  On a synthetic level-to-vertical G18 arc (R35, 88 degrees, F5400, Z at 3000 mm/min and
  300 mm/s²), against 0.1-degree chords: 5-degree pieces 1.8% over, 2-degree 0.7%,
  1-degree 0.3%. The tests pin the 2-degree figure within 1% of fine chords.

**Consequences.**

- On the timed arc-dense production job, the estimate moves from about 20% over to
  about 1% under. Linear-only jobs are unchanged. On the calibration programs, the arcs
  program's misfit falls from +2.2% to +1.7%, and the fit's chi-squared from 36.5 to
  22.7. The figures are aggregates; the jobs and their times stay private (ADR-0047).
- An XY arc on equal axes, at a feed that binds throughout, is unchanged (the golden
  value is unchanged). A circle on equal axes runs faster between axis crossings, where
  the centripetal load is shared by both axes.
- A one-piece arc is no longer charged a share of 1 on both plane axes, only the share
  it reaches: slightly faster than before, never faster than a fine-chord plan.
- A long arc is up to 1800 segments for the planner; it stays linear in their number.

## ADR-0053: Calibration programs in the vertical planes

**Status:** Accepted, 2026-11-08. The reviewer's GO on the outline, with four safety
conditions folded in (M1-M4 below). Extends ADR-0047.

**Context.** ADR-0047's programs never move Z together with X or Y: Z moves only on G53
lines, alone, so where Z goes never depends on the work offset the operator sets. That
keeps them safe, but it means they can't test an arc in G18 or G19, nor a straight move
in X and Z together. Those are exactly what timed jobs disagreed on: the arc model
(ADR-0052) out of the XY plane, and steep XZ line segments that ran as if Z accelerated
more slowly than its setting.

**Decision.**

- **A separate command and set.** `tools/calibration/programs-planes.mjs` writes
  `cal-v-01` to `cal-v-11`, with its own checker. The relaxed rules can't reach the first
  set, whose programs are byte for byte as before (a test pins their hashes).
- **The programs set their own offset, so Z still never depends on the operator's.**
  Each sets G54.1 P100: X and Y copied from G54 with `G10 L20.1 P100 X0 Y0` (Masso:
  the active offset plus the value), and Z0 at the safe height in machine coordinates
  with `G10 L20 P100 Z<safe>` (Masso: the value). On LinuxCNC, L20 means something
  else, so the command refuses any dialect that doesn't read G10 as Masso does.
- **M1, M2: checked with nothing moving.** The spindle goes to the safe height (G53) and
  to G54 X0 Y0, the program sets P100 and selects it, and an M0 stops it there. Where the
  spindle already is should read X0 Y0 Z0 in work coordinates, and the safe height in
  machine Z. A wrong G10, in X, Y or Z, is caught before anything moves under it.
- **M3: feed only.** Under P100 every move is G1, G2 or G3, so the first lap's low feed
  override governs all of them. The only rapid is the final G53 return to the safe
  height.
- **M4: the state is restored.** Each program opens with `G21 G90 G17 G94`, `G54 G40 G80`
  (from generator v3; `G21 G90 G17 G94 G54` before) and closes
  with `G53 G0 Z<safe>`, `G17 G54`, so the plane and offset are the operator's again. The
  header says what to run if one is stopped part-way.
- **What the checker holds**, on the written G-code read back:
  - the prologue and epilogue exactly, in order;
  - every point within the slab (safe height to `--plunge` below) and the envelope, and
    each arc's whole circle too, so a bulge can't leave the slab while its chord stays in;
  - no feed above the slowest axis it moves;
  - no segment over 667 blocks/s (what cal-05 ran without slowing), so the fit can't
    mistake the block rate for Z's acceleration;
  - plain feed moves only in the body.
- **The programs.** In each plane: arcs (quarters from level to vertical, semicircles,
  full circles; radii 3, 7 and up to 14 mm; two feeds, the same in every plane), the
  same paths as lines at a chord tolerance of 0.01 mm (CAM-like), and again at 0.002 mm
  (the densest likely). In ZX and YZ also steep lines at 15, 45 and 75 degrees.
- **Timed by stopwatch**, from cycle start after the M0 to the end: the operator's wait is
  not machine time, and the estimate counts an M0 as nothing.

**Consequences.** The machine's G10 is checked by the operator at each run, until it has
been confirmed on the machine. The programs overwrite G54.1 P100, so a machine that uses
it for real work can't run them as they are. CALIBRATION.md §4a has the steps.

## ADR-0054: Stock, and rapids that reach into it

**Status:** Accepted, 2026-11-17 (the operator's request; outline to review the same day).

**Context.** On some jobs the spindle can't rise above the work. The machine's highest Z
is below the workpiece's top, so every travel has to go round it. A preview that draws
the path alone can't show that a rapid goes straight through the stock. Only the
operator knows where the stock is.

**Decision.**

- **Stock is shapes the caller supplies**, in the program's starting work frame:
  positions as interpreted, which are G54's when no work offsets are supplied. The stock
  is fixed to the table, but how a position after G55, G92 or G53, or under cutter
  compensation, relates to that frame isn't known. So the check reads each move's
  `TravelFrame` (ADR-0041) and judges a position only where every axis carries the
  starting offsets' id. A rapid ending anywhere else isn't judged, and one info
  diagnostic (`STOCK_NOT_CHECKED`) counts those rapids from the first one's line. Even a
  return to G54 after G55 is skipped, since the interpreter can't tell the offsets came
  back unchanged. A skipped check can miss a crash, but it never invents one (reviewer,
  2026-11-17).
- **A tool length change keeps the work frame** (reviewer, 2026-12-23). M6, M6.1, G43
  and G49 give Z a new travel-check id, since the machine's Z moves by a length the
  preview doesn't know. But a tool length offset doesn't move the WORK frame: it makes
  the programmed Z the tip's Z in it, whichever tool is in, and the tip in the work
  frame is what this check compares. So `TravelFrame` carries a second id per axis,
  `work`, that sees through tool length changes, and the stock check reads that one.
  The travel check's `ids` are unchanged. Coordinate system changes, G10 to the active
  system, G92/G52 and G53 still set a move apart. **This assumes the tool lengths are
  set correctly on the machine**: a wrong one is a crash the check can't see. Without
  it, an ordinary CAM header (G49, or a tool change) would have switched the check off
  for the rest of the program.
- **Except a G49 that cancels a length the program applied** (reviewer, 2026-12-24).
  Then Z is the spindle's reference point, and the tip is lower by the tool's length:
  `G43 H1 … G49, G0 Z5, G0 X50` is a known way to crash. From such a G49 until the next
  G43, Z is in a frame of its own and rapids are counted as not checked. The next G43
  puts Z back in the work frame it had under a length (unless a work offset changed in
  between). A tool change in between doesn't: with G49 in force it applies no length.
  A G49 in the header, before any G43, cancels only an unknown starting length and
  keeps the work frame, as before.
- **Boxes only for now:** square to the axes, placed by the lowest corner, sized along
  X, Y and Z. `StockShape` is a tagged union (`kind: 'box'`) so that cylinders, spheres
  and other prisms can join it without breaking callers. `validateStock` names what's
  wrong, and `checkStock` refuses invalid shapes rather than guessing.
- **Only rapids are flagged** (`STOCK_RAPID_COLLISION`). A feed move into stock is
  cutting, which is the point.
- **The tool is a vertical cylinder of the given radius, from its tip upwards.** A rapid
  collides where, at some point along it, the tip is below a box's top and the tool's
  circle overlaps the footprint. That includes passing under a box, because the shank
  would go through it. The test is exact:
  - clip the move to the part where the tip is below the top;
  - minimise the footprint's signed distance along it, which is convex, so a ternary
    search finds the minimum;
  - compare that with the radius.
    Touching is not a collision, so a bit parked against the stock stays quiet. The radius
    defaults to 0, the centre line, because a program doesn't say what cutter it uses.
- **An axis the program hasn't commanded yet is the interpreter's assumption** (0), not
  a real place. A move ending with such an axis isn't judged. A move starting from one
  is judged only where it ends. So the usual CAM opening, X and Y first and then Z down
  to a clearance height, is quiet. The first move's start is likewise unknown, unless
  the caller interpreted from the machine's real start and says so (`startKnown`).
- **`checkStockMoves` takes plain moves** (from, to, whether a rapid, the line), so a
  caller that keeps moves rather than steps runs the same check. `stockMoves` gives a
  program's moves with what's known of each end already resolved, and `checkStock` is
  `checkStockMoves` on them. The viewer keeps that list, not its drawn vertices: a drawn
  path joins points the machine may never travel between, such as a park at an unknown
  home.
- **One warning per rapid**, naming the first box it meets, up to a cap (100, or a whole
  number of 1 or more), then one counting the rest. The point given is the tip's lowest
  while the tool overlaps, so a plunge reports its depth, not its entry. Like the travel
  check, the message gives numbers, the line and the shape's own name, capped at 64
  characters and JSON-escaped, never program text. A move that isn't finite numbers is
  refused, not passed as clear.

**In the viewer and playground:**

- `GcodeViewer.setStock` draws each visible box with translucent faces and solid edges,
  and the views frame it with the path. `showCollisions(lines)` draws those lines on top
  in their own colour, through the stock. The worker keeps the program's rapids as the
  core's `stockMoves` resolved them (`LoadedProgram.rapids`, typed arrays, transferred),
  and `stockCollisions` runs `checkStockMoves` on them. So a page re-checks as the stock
  changes without loading the program again, and gets exactly `checkStock`'s result.
  The drawn path isn't used: it joins points the machine may never travel between, and
  it can be coarsened or truncated. `GcodeViewer.dispose` frees the collision material
  too.
- `showDimensions(on)` draws the box round the drawn path, dashed, with dimension lines
  for X, Y and Z and the lowest and highest corners' coordinates. The labels are DOM
  elements (three's CSS2DRenderer, set with textContent) over the canvas, created the
  first time measurements are shown.
- The Svelte `GcodeViewer` passes `stock`, `collisions` and `dimensions` through.
- The playground's Stock panel adds, edits, hides and deletes boxes, can add a box round
  the path, and takes the tool radius. It keeps the stock in localStorage and saves and
  loads it as JSON. A loaded file is untrusted: capped at 64 KB, at most 50 boxes, and
  every field checked before use, corners and sizes within ±100 m (finite isn't enough:
  1e308 would break the framing). Ids stay ones the next load accepts. Collisions join
  the diagnostics list. The panel's result never reads as all clear when not everything
  was looked at (reviewer, 2026-12-23): with no rapid judged it says only "No rapid
  could be checked", and why; otherwise it says how many rapids were checked and how
  many weren't, from `stockRapidCounts` (the worker's rapids by what the check does
  with them). It adds "Tool radius 0: the centre line only" when it is, so a clean
  check isn't read as safe for the bit. Box names reach the page as text only. A
  Measure button toggles the measurements. The panel has a grid row of its own in the
  left pane, so it can't overflow under the editor.

**Consequences.** The operator can place boxes, show them, and see these warnings. A tool that isn't a straight cylinder (a holder wider than
the cutter, say) isn't modelled. Give the larger radius if it matters. Other shapes,
rotation, and a feed move rubbing the stock at the wrong depth are left for later.

## ADR-0055: CI does each check once

**Status:** Accepted, 2026-12-24. From an efficiency review of CI.

**Decision.** Three steps of the `checks` job and one of `deploy-playground` did work
another step had already done. Each now does only its own. Nothing is checked less.

- **Upstream is characterised once a run.** The golden step
  (`golden-legacy.cjs --check`) and the parity ledger (`parity.mjs --check`) each ran
  every fixture through upstream's parser. The golden step now also saves upstream's
  paths (`--paths-out`, in the job's temporary directory), and the ledger reads them
  (`--paths`). The ledger refuses, and never characterises again or reads an older
  file, when the file is missing or unreadable, is another format, was made in another
  checkout, lacks a fixture, or holds a fixture whose source has changed since (by
  SHA-256). It still checks each path against its golden's hash. The saved entry is
  the whole of what `characterise()` returned, so nothing the ledger reads is left
  out. Measured on the build machine: the ledger took 27 to 29 s and now takes 8 s;
  its report (`--explain`) is byte-identical, and `docs/PARITY.md` is unchanged.
  Locally, `parity.mjs` without `--paths` still characterises for itself.
- **Each package's sources are type-checked once.** A package built by
  `scripts/build-package.mjs` type-checks its sources as it builds (declarations
  only, from `tsconfig.build.json`, which is `tsconfig.json`). Then CI's `pnpm
typecheck` checked the same program again (`tsc --noEmit -p tsconfig.json`) before
  the tests' config. CI now runs `typecheck:extra` in each package: the tests' config
  for a built package, and the whole `typecheck` for the two the build doesn't check
  (the Svelte components and the playground). `scripts/typecheck-ci.mjs` refuses,
  before running anything, a package with `typecheck` but no `typecheck:extra`, a built
  package whose `typecheck` isn't the build's check followed by its `typecheck:extra`,
  a `tsconfig.build.json` that is anything but `{ "extends": "./tsconfig.json" }`, and an
  unbuilt package whose two scripts differ. It also refuses a package with a
  `tsconfig.json` and no `typecheck`, and a build script that no longer runs tsc on
  `tsconfig.build.json` or mentions `noCheck` (the script says CI counts on it).
  `--list` prints what each package checks, and where. Locally, `pnpm typecheck` still
  runs everything, and **the release workflow keeps the full `pnpm typecheck`**, so a
  hole in the guard would be caught before anything ships. Measured: 90.5 s of CPU
  becomes 77.1 s; the wall time barely moves (30.5 to 28.2 s), since pnpm runs the
  packages in parallel.
- **The deploy builds only the site.** `deploy-playground` built the whole workspace.
  It now builds the playground and the packages it depends on (core, viewer, editor).
  The site's files hash the same either way. CPU 23 to 16 s; wall about the same.

**Not done: TypeScript's incremental mode.** CI starts from a clean checkout each run,
so a build-info file would have to be cached between runs to help, and a cached
compiler state is one more thing that can be stale. Not running a check twice gets most
of the saving with nothing to cache.

## ADR-0056: An estimate doesn't time a move it can't place

**Status:** Accepted, 2026-12-26. The server isn't deployed yet, so no quote changes.

**Context.** Some moves sit in frames whose relation the toolkit doesn't know. A G53
move goes to a machine position, while the moves around it are at work positions, so
the distance between them depends on the operator's work offset. A Masso G28 goes to the
machine's home, and a G30 to its parking position; neither is in the program. The
machine record also lets overheads be left out. This decision says how an estimate
treats all of these.

**Decision.**

- **The estimator compares each move's ends in the frames the interpreter stamps.** A
  new `TravelFrame.atWork` lists the axes whose end is at a work position: reached by a
  work move, not the start position and not a place the interpreter lost track of (a
  home nobody gave). A move is timed as written where both ends are pinned, or both are
  work positions, or it starts from the start position (as before). Two work positions
  in different frames (a coordinate system change, G10 or G92 between them) are timed
  with the program's own offsets, as before. Otherwise, between a work position and a
  machine one, or to or from a lost one, the length depends on an offset nobody gave:
  `POSITION_UNKNOWN`, and `totalMs` is null. A G30 to an unknown parking position
  (`SEMANTIC_PARK_UNKNOWN`) is one too.
- **An assumed work offset, if the record gives one, stands in.**
  `positions.assumedWorkOffset` (machine mm, the work offset and tool length together)
  places a work position at `to - offset + assumed` (the offset in force when the axis
  got there), and a pinned one where it is. The
  move is then timed (lines only: an arc across frames stays unknown). The result says
  so as a field, `workOffsetAssumed`, and in a note naming the axes and values.
- **The record's home and parking positions** (`positions.home`, `positions.park`) go
  to the interpreter. They make G28 and G30 moves pinned, the same as the travel check.
- **Unset overheads are reported.** The response's `overheadsUnset` lists the ones the
  record left out, and is always present (empty when all are set), so an older server
  that lacks the field can't look complete. Each one gets a note.
- **Pricing rule (the server's README):** price automatically only from `totalMs`, when
  `complete` and `calibrated` are true and `overheadsUnset` is empty. Show the notes and
  `workOffsetAssumed` wherever the time is shown.

**Consequences.** A program with none of G28, G30 or G53 estimates as before, to the
millisecond (tested, with and without positions in the record). A job with a G53
retract has no total until the machine's record carries an assumed work offset, read at
the machine with its home and parking positions.

**The calibration tools** read their programs with no G92 and no tool length offset at
the start (`workOffsets: {}`, `toolLengthOffsetAtStart: 'off'`). A planes program sets
G54.1 P100 in machine terms and stops at M0 until the operator reads work Z0 at machine
Z = the safe height, which checks the whole Z offset, so its Z moves are machine
positions and its estimate stays complete. X and Y need no such check: the programs
never move them in machine terms (the generator writes G53 only for Z: the retract and
the return), and P100's X and Y zero is set at where the tool stands under G54, so
every X and Y move is between two work positions the program itself relates. Nothing in
the estimate hangs on where G54's X and Y zero is.

**Not done.** The first move from the start position is still timed from where the
program's numbers put the start. Where the machine really stands when the job starts
(at home, at the parking position, or where the last job ended) is a separate
question.

## ADR-0057: Transforms: units nobody stated, line checksums, and feed ranges

**Status:** Accepted, 2026-12-26.

**Context.** Three things a transform depends on but the program may not say outright:
the units of a program that moves before any G20/G21, the `*nn` checksum a line may
carry, and which lines run when a Masso `M66 … S<n>` may skip some.

**Decision.**

- **Units nobody stated.** Move, rotate, mirror and scale take an optional `assume`
  ('mm' or 'inch', default mm), as the units conversion and arcs-to-lines already do:
  the units of a program that moves before it states them. Only a length in the op
  depends on it (a translation, or a point other than the origin), and then a warning,
  `TRANSFORM_UNITS_ASSUMED`, says which units were assumed. A rotation, mirror or scale
  about the origin is the same in either, so it has no warning. The run check reads both
  programs in the same assumed units.
- **Line checksums.** `editLine`, the one primitive every transform edits through,
  recomputes a `*nn` checksum that was right before the edit: the exclusive-or of the
  line's UTF-8 bytes before the `*` (RepRap, Marlin). A checksum that was already wrong
  is left as it was, since the controller rejects that line either way and the transform
  shouldn't make it acceptable. Arcs-to-lines keeps the N word and checksum on the
  first chord; the chords after it have neither, which such controllers accept.
- **Feed overrides on a range, or on plunges or cuts only,** use the shared list of
  lines that may not run (`transform/skips.ts`), as the spindle override does: a line a
  Masso M66 may skip, or a `/` line where block delete is a switch, that feeds or sets
  the feed is refused, and so is an M66 whose S isn't a count of lines. A plain override
  of every feed scales each F wherever it runs, so it isn't affected.

## ADR-0058: Custom controllers

**Status:** Accepted, 2026-12-30. Operator request (2026-09-28); the four choices marked
"decided" were made in review on 2026-12-30, before the code.

**Context.** The built-in profiles cover three controllers. Somebody with another one, or
with a Masso set up differently, needs the preview, the whole-job checks and the
transforms to follow theirs. The profile is already data (ADR-0023), so a custom
controller is a document, not code.

**Decision.** A custom controller is a small JSON document: a name, the built-in
controller it's based on, and only the settings that differ.

```json
{
  "format": "woodpatch-gcode-controller",
  "version": 1,
  "name": "Workshop router",
  "base": { "id": "masso-g3-5.13", "rulesRevision": 1 },
  "settings": { "dwellUnits": "seconds", "codes": { "accept": ["G64"] } }
}
```

`customDialect(document)` in the core checks it and builds the dialect. It's the only way
from one to the other. `readController(text)` in `@woodpatch/gcode-db` is the way in for
text from a file.

- **Differences, not a copy of every rule** (decided). So a corrected value in the base
  reaches the custom controller too. A base's id names its firmware line, and a new
  firmware line is a new id (ADR-0041), so a base can't turn into another controller.
- **It can be told that its base has changed.** Each built-in profile has a
  `rulesRevision`, which goes up whenever its rules do, and the document records the one
  it was saved against. The result says when that's older than today's (`baseChanged`).
  A test pins each revision to a hash of the profile's rules, so a rule can't change
  without it. This is used rather than the toolkit's version, which also changes when no
  rule has, and stays the same between releases when one has. A change to the
  interpreter's own code, with every rule the same, isn't seen by the test: whoever makes
  one that alters what a rule means raises the revision by hand.
- **Refused, never repaired.** An unknown field, a value out of range, a base that's gone
  or newer than this toolkit's, or a setting that doesn't fit its base refuses the whole
  document, naming the field. It's never read as the base alone, and no setting is
  dropped. An example that doesn't fit: `/` as a switch on a Masso-based controller. Its
  M66 also skips lines, and the transforms don't check the two together (ADR-0034).
- **Only codes the toolkit knows** can be accepted (decided). A maker's own M code stays
  "not supported; line not run": marking one "accepted, does nothing" would have the
  preview vouch for a line nobody has checked.
- **Every result says so.** With checks turned off, a clean result means less than under a
  built-in controller. So the interpreter and the transforms put a note first
  (`CONTROLLER_CUSTOM`). It says the base; which whole-job checks are off, the tool-change
  order warnings among them, and one that's off in the base too; every setting the
  document gives, since one that isn't a check can still quieten one (a tool change that
  doesn't stop the spindle, a wider arc limit); that the base has changed since, if it
  has; and last the name, a stranger's text that could otherwise pass for the toolkit's.
  It's added in the core, outside the limit on diagnostics, so whatever shows a result's
  diagnostics shows it. `Dialect.custom` carries the same as data.
- **A file somebody opens is a stranger's.** At most 16,384 bytes, checked before it's
  parsed; the strict parser (repeated keys refused); every object read by its own fields,
  so `__proto__` is just an unknown one. A name is 1 to 100 characters with no control,
  format or separator characters, and is shown as text, never as markup. A refusal quotes
  no value from the document but a known code, and a field's name is escaped and shortened.
- **Not for pricing** (decided). The machine record and the estimate server take built-in
  controllers only.

**What can be set:** the codes accepted or refused; the end code, M5 before the end, a
spindle speed, the spindle on while cutting; whether a tool change stops the spindle, its
order warnings, and M6 with no T; dwell units; the repeat letter and whether repeats step
under G91; G73's back-off and G83's clearance; how far an arc's radii may differ, and
whether more is an error; `/` lines; a feed move with no F. An arc limit given here is the
limit: the base's extra allowance for a big radius (LinuxCNC's 0.1%) doesn't apply on top.
It's at most 0.5 mm, Masso's own: with "warn", an arc off by up to 100 times the limit is
still drawn, so a wider limit would draw a mistyped centre hundreds of millimetres out.

**What can't, in version 1:** expression rules, G10, G28/G30, M66, subprograms, and an R
kept across G90/G91. Each is a behaviour with its own code, not a value. They're the
base's.

**Versioning.** Any change to the format, a new setting included, is a new version. The
toolkit reads its own version and older ones, and refuses a newer one, saying so.

**Consequences.** `@woodpatch/gcode-db` now depends on the core, where it had no
dependency. Everything that uses it already has the core.
