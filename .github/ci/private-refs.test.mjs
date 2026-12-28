// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
//
// The private-refs matcher, both ways: what it must refuse (including every shape the
// review of #44 slipped past an earlier version) and what it must let through (G-code
// parameters, upstream issue references and colours that are on main today).
// Run: node --test .github/ci/
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { test } from 'node:test';
import { leaks } from './private-refs.mjs';

// The leak cases are built at run time, from a separate "#" and made-up five-digit numbers
// the tracker won't reach for years (a failing assert prints its line in the public log), so this
// public file never contains a reference itself (and passes the check it tests).
const H = '#';
const ORG = 'Woodpatch' + 'AU';

test('refuses references to private work', () => {
  for (const line of [
    `see ${H}99901 here`,
    `see ${H}99902`,
    `Masso O-words refused (${H}99901)`,
    `LinuxCNC dialect: fixes ${H}99901`,
    `upstream behaviour kept, see ${H}99901`,
    `fix for \`${H}99901\``,
    `see '${H}99902'`,
    `G64 P tolerance (${H}99901)`,
    `param ${H}5210 = 0 (${H}99901)`,
    `fixes ${H}5210 today`,
    `https://github.com/${ORG}/some-private-repo`,
    `https://github.com/${ORG.toLowerCase()}/other/pull/3`,
    'something/issues/' + '99901',
    `${ORG}/private-thing${H}99901`,
    // Round 3 of the review: names whose trackers never reach four digits, and syntax
    // that only looks like G-code.
    `Masso ${H}99901 refused`,
    `webgcode issue ${H}99901`,
    `[${H}99901]`,
    `ref=${H}99901`,
    `${H}100=${H}99901`.replace(`${H}100=`, 'x='),
    `git@github.com:${ORG}/private-thing.git`,
    `https://raw.githubusercontent.com/${ORG}/private-thing/main/x`,
    `https://github.com/${ORG}/woodpatch-gcode-toolkit/pull/` + '99901',
    // Paths, as the check feeds them: "/" made a space.
    `docs notes-${H}99901.md`,
    `${H}99901 notes.md`,
    // Round 4: "assigned" to prose, and an operator with no operand after it.
    `${H}99901 = launch prerequisite`,
    `see ${H}99901= notes`,
    `[${H}99901 - relay]`,
    `[${H}99901 + follow-ups]`,
    `[${H}99901 or later]`,
    `[${H}99901 / the guard]`,
  ])
    assert.equal(leaks(line), true, line);
});

test('lets through G-code parameters, outside projects and colours', () => {
  for (const line of [
    '(#38) and #12',
    'o1 while [#5422 GT -10]',
    '#100=#5221',
    '#1000=5 assigns a global',
    'Programs that read or write them (`#5221` and so on) see',
    '  - G28 home #5161; G30 home #5181;',
    ' * - #5221+20(n-1)- coordinate system n.',
    "  it('accepts #5601 and rejects #5602 (RS274NGC_MAX_PARAMETERS is an array size)', () => {",
    "    ['#5602', 'EXPR_PARAMETER_OUT_OF_RANGE'],",
    '  // LinuxCNC issues #1528/#2169: endpoints that (nearly) coincide in the plane are a full circle.',
    'see LinuxCNC/linuxcnc#2169',
    'https://github.com/LinuxCNC/linuxcnc/issues/2169',
    'grbl issue #1234 is upstream',
    '#100=#5221',
    'o1 if [#1000 GT 5]',
    '[#5221]',
    '[#5420 * SIN[30]]',
    '#1000 = 5',
    '#1000=-2.5',
    '  --panel: #232329;',
    "  '.cm-activeLine': { backgroundColor: '#8080800f' },",
    `https://github.com/${ORG}/woodpatch-gcode-toolkit/pull/12`,
    '&#1234; is an entity',
  ])
    assert.equal(leaks(line), false, line);
});

// Dependabot's release notes link each upstream issue as <a href="…/issues/N">#N</a>,
// on redirect.github.com. The link names the owner, so the number is theirs. Built at
// run time like the cases above: the pre-push hook's copy of an older matcher reads
// this file too.
const ISSUES = '/iss' + 'ues/';
const PULL = '/pu' + 'll/';
test("lets through a number that is the text of another owner's link to it", () => {
  const vite = 'https://redirect.github.com/vitejs/vite';
  for (const line of [
    `<li><strong>deps:</strong> update launch-editor (<a href="${vite}${ISSUES}23654">${H}23654</a>) (<a href="https://github.com/vitejs/vite/commit/22fd1d5">22fd1d5</a>)</li>`,
    `<a href="https://github.com/vitejs/vite${PULL}23653">${H}23653</a>`,
    `fixed upstream in [${H}23653](https://github.com/vitejs/vite${PULL}23653)`,
    `${vite}${ISSUES}23654`,
    `(<a href="https://github.com/vitejs/vite/tree/HEAD/packages/vite${ISSUES}23657">${H}23657</a>)</li>`,
    // A URL in backticks, or after a comma, "=" or a colon.
    `see \`https://github.com/vitejs/vite${ISSUES}23654\``,
    `a,https://github.com/vitejs/vite${ISSUES}23654`,
    `url=https://github.com/vitejs/vite${PULL}23653`,
    `see:https://github.com/vitejs/vite${PULL}23653`,
  ])
    assert.equal(leaks(line), false, line);
});

test('still refuses a linked number that is ours, or not what the link says', () => {
  const vite = `https://redirect.github.com/vitejs/vite${ISSUES}23654`;
  const N = '999' + '01'; // built at run time, like H
  for (const line of [
    // The text's number isn't the link's.
    `<a href="${vite}">${H}99901</a>`,
    `[${H}99901](${vite})`,
    // The organisation's own link, on either host.
    `<a href="https://redirect.github.com/${ORG}/x/issues/${N}">${H}99901</a>`,
    `https://redirect.github.com/${ORG.toLowerCase()}/x/pull/3`,
    `<a href="https://github.com/${ORG}/x/tree/HEAD/y/issues/${N}">${H}99901</a>`,
    `(see https://github.com/${ORG.toLowerCase()}/x/tree/main/issues/${N})`,
    `"something/deeper/path/issues/${N}"`,
    // A dot-segment or the organisation's name hidden in the URL (review of #70).
    `https://github.com/vitejs/../${ORG}/x${ISSUES}${N}`,
    `https://github.com/vitejs/%2e%2e/${ORG}/x${ISSUES}${N}`,
    `https://github.com/vitejs/vite${ISSUES}1234?next=/${ORG}/x${ISSUES}${N}`,
    // Character references, which HTML and Markdown decode before the browser resolves
    // the URL (review of #70).
    `https://github.com/vitejs/&#46;&#46;/&#87;oodpatchAU/x${ISSUES}${N}`,
    `<a href="https://github.com/vitejs/&#x2e;&#x2e;/x/y${ISSUES}${N}">${H}${N}</a>`,
    `[${H}${N}](https://github.com/vitejs/&period;&period;/x/y${ISSUES}${N})`,
    `https://github.com/vitejs/&#37;2e&#37;2e/x/y${ISSUES}${N}`,
    // Each SUSPECT_URL arm on its own: %2e with the name encoded, and the name in a
    // fragment ("#" doesn't end a URL).
    `https://github.com/vitejs/%2e%2e/%57oodpatchAU/x${ISSUES}${N}`,
    `https://github.com/vitejs/vite${ISSUES}1234#/${ORG}/x${ISSUES}${N}`,
    `https://github.com/vitejs/../%57oodpatchAU/x${ISSUES}${N}`,
    // The exemption covers the link's own #N only, never the rest of the tag.
    `<a href="https://github.com/vitejs/vite${ISSUES}12345" title="${H}99901">${H}12345</a>`,
    `<a href="https://github.com/vitejs/vite${ISSUES}12345 ${H}99901">${H}12345</a>`,
    `[${H}12345](https://github.com/vitejs/vite${ISSUES}12345?q=${H}99901)`,
    // Not GitHub at all.
    `<a href="https://example.com/issues/${N}">${H}99901</a>`,
    // A private number beside a genuine Dependabot link.
    `<a href="${vite}">${H}23654</a> and ${H}99902`,
  ])
    assert.equal(leaks(line), true, line);
});

test('reads lines that keep almost matching in linear time', () => {
  const t0 = performance.now();
  for (const line of [
    '<a href="x"'.repeat(20_000),
    `[${H}12345](`.repeat(20_000),
    'a-'.repeat(100_000),
    `a/b${H}`.repeat(50_000),
  ])
    leaks(line);
  assert.ok(performance.now() - t0 < 2000, `took ${performance.now() - t0} ms`);
});

test('reads many numbers on a line in linear time', () => {
  const many = 20_000;
  for (const [line, leak] of [
    [`${H}5221 `.repeat(many) + 'G1', false],
    [`${H}1=${H}5221 `.repeat(many), false],
    [`LinuxCNC ${H}1528 `.repeat(many), false],
    [`G1 [${H}5221 ${' '.repeat(300)}`.repeat(1000), false],
    // Hosts, paths and references: the resolved form is read once too.
    ['github.com/a/../'.repeat(many), false],
    ['github.com:443'.repeat(many), false],
    ['&#46;%2e\\'.repeat(many), false],
    ['%2e'.repeat(many), false],
    ['%ff'.repeat(many), false],
  ]) {
    const t0 = performance.now();
    assert.equal(leaks(line), leak, line.slice(0, 40));
    const took = performance.now() - t0;
    assert.ok(took < 1000, `${line.slice(0, 40)}: took ${took} ms`);
  }
});

test('reads a link as a browser resolves it', () => {
  // Apart from its first letter, so that no line here spells the link it tests.
  const rest = ORG.slice(1);
  const W = `%57${rest}`;
  const own = 'woodpatch-gcode-toolkit';
  for (const line of [
    `https://github.com/other/../${ORG}/private-thing`,
    `https://github.com/./${ORG}/private-thing`,
    `https://github.com/other/%2e%2E/${ORG}/private-thing`,
    `https://github.com/other/&#46;&period;/${ORG}/private-thing`,
    `https://github.com/${ORG}/${own}/../private-thing`,
    `https://github.com:443/${ORG}/private-thing`,
    `https://github.com:/${ORG}/private-thing`,
    `https://github.com./${ORG}/private-thing`,
    `https://github.com.:443/${ORG}/private-thing`,
    `https://github.com//${ORG}/private-thing`,
    `https://github.com/${ORG}//private-thing`,
    `https:\\\\github.com\\${ORG}\\private-thing`,
    `https:\\\\github.com\\${ORG}\\private-thing\\issues\\` + '99901',
    `somewhere\\issues\\` + '99901',
    `https://github.com/${W}/private-thing`,
    `https://github.com/&#87;${rest}/private-thing`,
    `https://github.com/&#x57;${rest}/private-thing`,
    `https://github.com/&#0087${rest}/private-thing`,
    `https://github.com/&#${'0'.repeat(20)}87;${rest}/private-thing`,
    `https://github.com/&#37;57${rest}/private-thing`,
    `https://github.com&sol;${ORG}&sol;private-thing`,
    `https://github%2Ecom/${ORG}/private-thing`,
    `https://GitHub.com/${ORG.toUpperCase()}%2Fprivate-thing`,
    `https://\uff47ithub\u3002com/${ORG}/private-thing`,
    // Characters a host drops: as they are, as a reference, and percent-encoded.
    `https://git\u00adhub.com/${ORG}/private-thing`,
    `https://git\u034fhub.com/${ORG}/private-thing`,
    `https://git\ufe0fhub.com/${ORG}/private-thing`,
    `https://git\u{e0100}hub.com/${ORG}/private-thing`,
    `https://git&#847;hub.com/${ORG}/private-thing`,
    `https://git%C2%ADhub.com/${ORG}/private-thing`,
    `https://%EF%BD%87ithub.com/${ORG}/private-thing`,
    // Bytes that aren't UTF-8 beside encoded ASCII: the ASCII is still read.
    `https://github.com/%FF%2F${ORG}%2Fprivate-thing`,
    // Only the end of a name is cut: these are other repositories, or no name at all.
    `https://github.com/${ORG}/${own}-notes`,
    `https://github.com/${ORG}/${own}.notes**`,
    `https://github.com:443/${ORG}/**private-thing**`,
    `https://api.github.com/repos/${ORG}/private-thing`,
    `https://raw.githubusercontent.com:443/${ORG}/private-thing/main/x`,
    `ssh://git@github.com:22/${ORG}/private-thing.git`,
    `<a href="https://github.com:443/${ORG}/private-thing">x</a>`,
  ])
    assert.equal(leaks(line), true, line);
  for (const line of [
    // This repository, however it's spelled.
    `https://github.com:443/${ORG}/${own}/pull/12`,
    `https://github.com./${ORG}/${own}.`,
    `https:\\\\github.com\\${ORG}\\${own}\\pull\\12`,
    `https://github.com/${W}/${own}/blob/main/README.md?plain=1#L3`,
    `git clone https://github.com:443/${ORG}/${own}.git`,
    `https://github.com/other/../${ORG}/${own}`,
    // ...with Markdown, or the end of a sentence, right after it.
    `**https://github.com/${ORG}/${own}**`,
    `| https://github.com:443/${ORG}/${own}| next cell`,
    `see https://github.com/${ORG}/${own}.`,
    `see https://github.com:443/${ORG}/${own}; then`,
    // The organisation's page, and other owners' links.
    `https://github.com/${ORG}`,
    `https://github.com:443/LinuxCNC/linuxcnc/blob/2.9/src/emc/rs274ngc/interp_cycles.cc`,
    'https://github.com/a/b/../c?x=%20&amp;y=1',
    // Not URLs: escapes, percentages and backslashes in code.
    String.raw`/^\s*(\d+)%$/ && 'a\\b' && "&amp;" && '50%'`,
    String.raw`packages\core\src\index.ts at 100%25`,
  ])
    assert.equal(leaks(line), false, line);
});

test('reads a long line in linear time', () => {
  const link = `<a href="https://redirect.github.com/vitejs/vite${ISSUES}23654">${H}23654</a> `;
  const line = link.repeat(2000) + 'x'.repeat(100_000);
  const t0 = performance.now();
  assert.equal(leaks(line), false);
  // An unbroken 200k-character token with links in it: refused, quickly.
  const token = `https://github.com/vitejs/vite${ISSUES}23654`.repeat(5000);
  assert.equal(leaks(token), true);
  assert.ok(performance.now() - t0 < 2000, `took ${performance.now() - t0} ms`);
});
