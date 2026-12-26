<!--
SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
SPDX-License-Identifier: MIT
-->

# Woodpatch G-code Toolkit

A G-code parser, visualiser and machining-time estimator for CNC routers, written in
TypeScript. It aims to handle real-world CAM output without silent errors, estimate
cut time from calibrated machine parameters, and edit programs (translate, rotate,
mirror, scale, unit conversion, feed override) while leaving untouched lines
byte-for-byte identical.

> **Status: early development, not yet released.** The core (parser, interpreter,
> diagnostics, the transforms, and the machining-time estimator), the viewer, the editor
> mode, the Svelte components, the estimate server and the machine record format work,
> and the playground puts the first four together. Nothing is published to npm yet, the
> server isn't deployed anywhere yet, and the APIs may still change.

## Acknowledgements

This project is a fork of **[webgcode](https://github.com/nraynaud/webgcode) by
Nicolas Raynaud**, and it starts from his work. From webgcode it inherits the
G-code parser and its grbl-derived arc maths, the trapezoidal speed planner behind
the time estimate, and the design of the 2D/3D path viewer with editor-line
highlighting. Those are being **rewritten** here in TypeScript, with a line model,
diagnostics and a modern three.js/CodeMirror stack. The original code is kept
unchanged under [`legacy/`](legacy/), with its full history. See
[`legacy/README.upstream.md`](legacy/README.upstream.md) for the upstream project's
own README.

webgcode is offered by its author under a choice of MIT **or** AGPL-3.0. This
toolkit is distributed under the **MIT** option. Upstream's own licence file is
preserved unmodified as [`LICENSE.txt`](LICENSE.txt), this project's licence is in
[`LICENSE`](LICENSE), and [`NOTICE`](NOTICE) has the full attribution.

**Fork point:** upstream `gh-pages` at `d315a359` ("add visucam link", 2025-09-18),
tagged here as `upstream-2025-09-18`. Upstream's `gh-pages` and `master` branches
are kept exactly as upstream left them.

## Layout

| Path                 | What                                                                                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core`      | `@woodpatch/gcode-core`: parser, interpreter, diagnostics, transforms, time estimator (no deps)                                                                                                      |
| `packages/viewer`    | `@woodpatch/gcode-viewer`: 3D/2D path view (three.js)                                                                                                                                                |
| `packages/editor`    | `@woodpatch/gcode-editor`: CodeMirror 6 G-code mode, with diagnostics                                                                                                                                |
| `packages/svelte`    | `@woodpatch/gcode-svelte`: Svelte 5 components, shipped as source                                                                                                                                    |
| `packages/server`    | `@woodpatch/gcode-server`: the machining-time estimate service: request contract, worker pool                                                                                                        |
| `packages/db-schema` | `@woodpatch/gcode-db`: the machine record format and its JSON Schema                                                                                                                                 |
| `apps/playground`    | The playground: open a file, see its path and diagnostics, measure it, place the stock, transform it                                                                                                 |
| `tools/`             | Dev tooling: the legacy-parser harness, golden generator, benchmarks, licence generator and calibration tools                                                                                        |
| `legacy/`            | Upstream webgcode, parked: not built, linted or shipped                                                                                                                                              |
| `fixtures/`          | Test corpus and characterisation goldens ([`fixtures/README.md`](fixtures/README.md))                                                                                                                |
| `docs/`              | [`DECISIONS.md`](docs/DECISIONS.md) (decision records), [`ANALYSIS.md`](docs/ANALYSIS.md) (how upstream behaves), [`legacy-libraries.md`](docs/legacy-libraries.md) (licences of vendored libraries) |

## Large or untrusted programs

`@woodpatch/gcode-core` bounds its work by counts, never by time:

- `interpret()` stops at 2,000,000 steps, 20,000,000 blocks run, 1,000,000 loop iterations, a call depth of 64 and 10,000 pecks per cycle (`DEFAULT_LIMITS`, adjustable with `limits`).
- Arcs-to-lines stops at 100,000 chords an arc, 2,000,000 lines written and 4,000,000 chords worked out in all.
- The estimator holds at most about 100,000 segments of a run without a stop.

Inside those limits the cost grows linearly with the blocks run, and nothing stops it after a set time. A program from someone you don't trust should run in a worker with a deadline, as the server (20 s a job) and the playground's transforms (120 s) do.

## Development

Requires Node 22+ and pnpm 12 (the exact version is pinned in `package.json`).

```sh
pnpm install
pnpm lint        # ESLint + Prettier
pnpm typecheck
pnpm test
pnpm build
pnpm licence:packages   # MIT notice present in every built package and minified bundle
node scripts/check-pack.mjs --out /tmp/packs   # npm tarballs against their allowlists (ADR-0051)
reuse lint              # every file carries copyright + licence information
```

`pnpm test` runs each package's tests in turn, one at a time, and carries on past a
package that fails, so the packages that depend on it still report; it fails if any
package failed. (pnpm's own order stops at a failing package and skips everything that
depends on it, even with `--no-bail`, so one red package could hide the others.)

Contributions need a DCO sign-off; see [`CONTRIBUTING.md`](CONTRIBUTING.md).

## Licence

MIT; see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE). If you bundle these packages,
keep legal comments in your minifier output (for example esbuild
`legalComments: 'inline'` or `'eof'`). Each package's built entry carries the MIT
notice as a `/*! … */` banner, and MIT requires it to travel with copies of the
software, minified ones included.
