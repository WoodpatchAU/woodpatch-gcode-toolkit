// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
//
// The playground's bundle budget (parcel 3f, ADR-0031), gzipped:
// - page: the JavaScript the page's entry loads;
// - reader: the worker that reads programs, which every visit downloads;
// - transforms: the transform panel's worker, downloaded when the first transform runs.
// The two workers were one script until its 55 kB ran short (ADR-0037, ADR-0038).
// Fails the build otherwise. Real growth (a new heavy dependency, say) has to be a
// deliberate budget change in the same PR, not something that just happens.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const BUDGET_KB = { page: 300, reader: 35, transforms: 55 };
// Each worker script's name in the build: its source file's, then a hash.
const WORKERS = { reader: /^worker-[\w-]{8}\.js$/, transforms: /^transformWorker-[\w-]{8}\.js$/ };

const assets = join(resolve(dirname(fileURLToPath(import.meta.url)), '..'), 'dist/assets');
const js = readdirSync(assets).filter((f) => f.endsWith('.js'));
const gz = (f) => gzipSync(readFileSync(join(assets, f)), { level: 9 }).length;
const kb = (bytes) => (bytes / 1000).toFixed(1);

// The page's code is what its entry loads: the entry chunk plus everything reachable
// through its static and dynamic imports, per Vite's manifest. The manifest doesn't say
// which worker a chunk belongs to, so those go by name. A chunk that is neither the
// page's nor exactly one of the two worker scripts fails the build: nothing ships
// without a budget.
let manifest;
try {
  manifest = JSON.parse(readFileSync(join(assets, '../.vite/manifest.json'), 'utf8'));
} catch {
  console.error('::error::bundle budget: dist/.vite/manifest.json missing (build.manifest)');
  process.exit(1);
}
const pageFiles = new Set();
const visit = (key) => {
  const chunk = manifest[key];
  if (!chunk || pageFiles.has(chunk.file)) return;
  pageFiles.add(chunk.file);
  for (const k of [...(chunk.imports ?? []), ...(chunk.dynamicImports ?? [])]) visit(k);
};
for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) visit(key);
const page = js.filter((f) => pageFiles.has(`assets/${f}`));
const rest = js.filter((f) => !pageFiles.has(`assets/${f}`));
const reader = rest.filter((f) => WORKERS.reader.test(f));
const transforms = rest.filter((f) => WORKERS.transforms.test(f));
if (page.length === 0 || reader.length !== 1 || transforms.length !== 1 || rest.length !== 2) {
  console.error(
    `::error::bundle budget: expected page chunks and one script for each worker, found ${js.join(', ')}`,
  );
  process.exit(1);
}
let failed = false;
for (const [name, files] of Object.entries({ page, reader, transforms })) {
  const size = files.reduce((sum, f) => sum + gz(f), 0);
  const limit = BUDGET_KB[name] * 1000;
  const line = `${name}: ${kb(size)} kB gzipped of ${BUDGET_KB[name]} kB (${files.join(', ')})`;
  if (size > limit) {
    failed = true;
    console.error(`::error::bundle budget exceeded, ${line}`);
  } else console.log(`bundle budget ok, ${line}`);
}
process.exitCode = failed ? 1 : 0;
