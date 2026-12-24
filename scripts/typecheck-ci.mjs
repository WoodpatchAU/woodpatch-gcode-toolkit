// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
//
// CI's typecheck: each package's `typecheck:extra`, the checks its build hasn't already
// done (an efficiency review: CI type-checked each package's sources twice, once
// in its build and again in `typecheck`).
//
// A package built by scripts/build-package.mjs type-checks its sources as it builds
// (tsc -p tsconfig.build.json --emitDeclarationOnly: the same program as
// `tsc --noEmit -p tsconfig.json`, plus the declaration checks). Its `typecheck:extra`
// is its `typecheck` without that first check. Any other package's `typecheck:extra` is
// its whole `typecheck`. This script refuses, before running anything, if a package
// doesn't fit that shape, so a check can't drop out of CI unnoticed:
//
//   - a package with `typecheck` and no `typecheck:extra`;
//   - a built package whose `typecheck` isn't `tsc --noEmit -p tsconfig.json && <extra>`,
//     or whose tsconfig.build.json is anything but `{ "extends": "./tsconfig.json" }`
//     (then the build would check something else);
//   - any other package whose `typecheck:extra` isn't its `typecheck`;
//   - a package with a tsconfig.json and no `typecheck`;
//   - a build script that no longer runs tsc on tsconfig.build.json, or mentions noCheck.
//
// The release workflow still runs the full `pnpm typecheck`, so a hole in this guard
// would be caught before anything ships.
//
// Run after `pnpm build`. Locally, `pnpm typecheck` still runs every check.
//
//   node scripts/typecheck-ci.mjs           check the shapes, then run typecheck:extra
//   node scripts/typecheck-ci.mjs --list    print what each package checks, and where
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BUILD = 'node ../../scripts/build-package.mjs';
const BUILD_CHECK = 'tsc --noEmit -p tsconfig.json';

const problems = [];
// The build script must still type-check: tsc on tsconfig.build.json, never --noCheck.
const builder = readFileSync(join(root, 'scripts/build-package.mjs'), 'utf8');
if (!builder.includes("'tsconfig.build.json'"))
  problems.push('scripts/build-package.mjs no longer runs tsc on tsconfig.build.json');
if (/noCheck/i.test(builder))
  problems.push('scripts/build-package.mjs mentions noCheck: the build must type-check');
const rows = [];
for (const group of ['packages', 'apps'])
  for (const name of readdirSync(join(root, group)).sort()) {
    const dir = join(root, group, name);
    let pkg;
    try {
      pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    } catch {
      continue; // not a package
    }
    const s = pkg.scripts ?? {};
    const where = `${group}/${name}`;
    if (!s.typecheck) {
      // TypeScript with no typecheck at all would be checked nowhere.
      if (existsSync(join(dir, 'tsconfig.json')))
        problems.push(`${where}: has a tsconfig.json but no "typecheck" script`);
      continue;
    }
    const extra = s['typecheck:extra'];
    if (!extra) {
      problems.push(`${where}: has "typecheck" but no "typecheck:extra"`);
      continue;
    }
    if (s.build === BUILD) {
      if (s.typecheck !== `${BUILD_CHECK} && ${extra}`)
        problems.push(
          `${where}: "typecheck" must be "${BUILD_CHECK} && <typecheck:extra>", the build's check then the rest`,
        );
      let build;
      try {
        build = JSON.parse(readFileSync(join(dir, 'tsconfig.build.json'), 'utf8'));
      } catch {
        build = null;
      }
      if (JSON.stringify(build) !== JSON.stringify({ extends: './tsconfig.json' }))
        problems.push(
          `${where}: tsconfig.build.json must be exactly { "extends": "./tsconfig.json" }, so the build checks what "${BUILD_CHECK}" would`,
        );
      rows.push([where, `build: ${BUILD_CHECK} (+ declarations)`, `CI: ${extra}`]);
    } else {
      if (extra !== s.typecheck)
        problems.push(
          `${where}: not type-checked by its build, so "typecheck:extra" must equal "typecheck"`,
        );
      rows.push([where, 'build: no type-check', `CI: ${extra}`]);
    }
  }

if (process.argv.includes('--list')) {
  for (const r of rows) console.log(r.join('  |  '));
  process.exit(problems.length ? 1 : 0);
}
if (problems.length) {
  for (const p of problems) console.error(`::error::${p}`);
  process.exit(1);
}
execFileSync('pnpm', ['-r', '--if-present', 'run', 'typecheck:extra'], {
  cwd: root,
  stdio: 'inherit',
});
