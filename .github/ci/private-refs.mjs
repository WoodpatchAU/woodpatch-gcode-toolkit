// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
//
// The matcher behind check-private-refs.sh: which lines refer to Woodpatch's private
// work. Reads "where<TAB>text" lines on stdin and prints each `where` that does, once.
//
// Links are unambiguous. Refused: any link into another repository of the organisation
// (all private; deliberately not named here, since this file is public), the
// organisation's owner/repo#NNNN form, and a link to an issue or PR numbered in the
// thousands unless it's on github.com under another owner (an upstream project's).
// Links are read twice: as written, and as a browser would resolve them (see resolved).
//
// A bare "#" and 4-5 digits is not: in a G-code toolkit it is also a G-code parameter
// (`#5221`, [#5422 GT -10]) or an upstream project's issue. Six or more digits are
// colours (#232329). So such a number is refused unless IT (not its line) shows which:
// - G-code syntax: inside brackets, followed by a sign or comparison and an operand
//   ([#5422 GT -10], [#5420 * SIN[30]]), or a 5000s parameter closing them ([#5221]);
//   assigned a value (#1000=5); or assigned from another parameter (#100=#5221);
// - an outside project's reference: LinuxCNC or grbl (public trackers that reach four
//   digits) named right before it, "LinuxCNC issues #1528/#2169", or another owner's
//   owner/repo#NNNN;
// - a system parameter (the 5000s) in backticks or quotes, or on a line about G-code.
// Known gaps, accepted in review (so they're deliberate): a private number in the 5000s
// on a line about G-code; glued forms (issue#NNNN, PR#NNNN, a private repo's name glued
// to #NNNN); a fullwidth or zero-width "#", or &#35; or &#x23;; another owner's x/y#NNNN;
// a link whose text only becomes one after more than one decoding, or through a
// redirect; a private number smuggled into an outside list ("LinuxCNC #1528/#NNNN"); and
// shapes that are valid G-code too: "#NNNN = 3 open items", "#NNNN = [WIP]", "#NNNN = ...",
// "#NNNN=1 of 3", "[#NNNN and #44]", "[#NNNN - 2 follow-ups]".
import { realpathSync } from 'node:fs';
import process from 'node:process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const NUMBER = /(^|[^0-9A-Za-z&])#([0-9]{4,5})(?![0-9A-Za-z])/g;
const NUMBERED_LINK = /\/(issues|pull)\/[0-9]{4,}/gi;
// What ends a URL in prose and markup, reading back from a match: whitespace, a quote,
// a backtick, a bracket or angle bracket (href="…", Markdown (…), <…>), a comma, "=".
const URL_SEPARATOR = /[\s"'`()<>[\],=]/;
// Longer than this, a URL isn't read at all (refused): keeps the scan linear.
const MAX_URL = 2048;
// A URL that could reach the organisation whatever its owner segment says: a
// dot-segment, raw or percent-encoded; the organisation's name anywhere in it (a query
// or a fragment, say); or "&", since HTML and Markdown decode character references
// (&#46;, &#x2e;, &period;) before a browser resolves the URL, and a Dependabot link
// never has one. Such a URL never exempts anything.
const SUSPECT_URL = /\.\.|%2e|woodpatchau|&/i;
// redirect.github.com is the host Dependabot writes its release-note links with.
const GITHUB_ISSUE = /^(?:https?:\/\/)?(?:www\.|redirect\.)?github\.com\/([a-z0-9-]+)\//i;
// A number that is the text of a link to that same-numbered issue or PR, as Dependabot's
// release notes write it: <a href="https://redirect.github.com/o/r/issues/N">#N</a>,
// or in Markdown, [#N](https://github.com/o/r/pull/N). The link says whose it is.
// Bounded (at MAX_URL), so text that keeps almost matching can't make a scan quadratic.
const LINKED_NUMBER = [
  /<a\s+href="([^"\s]{1,2048})"[^>]{0,2048}>#([0-9]{4,5})<\/a>/gi,
  /\[#([0-9]{4,5})\]\(([^)\s]{1,2048})\)/g,
];
const ORG_LINK = /github\.com[/:]woodpatchau\/([a-z0-9._-]+)/gi;
const ORG_RAW = /raw\.githubusercontent\.com\/woodpatchau\/([a-z0-9._-]+)/gi;
const ORG = 'woodpatchau';
const OWN_REPO = 'woodpatch-gcode-toolkit';
// A GitHub host in resolved text (a trailing dot and a port allowed), and the path after
// it: up to a separator, a query or a fragment. The path is part of the match, so a long
// line of hosts is still read once.
const GITHUB_PATH = /github(?:usercontent)?\.com\.?(?::[0-9]*(?=[/:]))?[/:]([^\s"'`()<>[\],?#]*)/gi;
// The named character references that can spell part of a URL.
const NAMED = new Map([
  ['period', '.'],
  ['sol', '/'],
  ['bsol', '\\'],
  ['colon', ':'],
  ['percnt', '%'],
  ['hyphen', '-'],
  ['dash', '-'],
  ['lowbar', '_'],
  ['amp', '&'],
  ['Tab', ''],
  ['NewLine', ''],
]);
// An outside project's issue: its name RIGHT BEFORE the number (optionally "issue(s)",
// "PR(s)" or "bug(s)" between), and a "/#NNNN" list continuing it, as in
//   LinuxCNC issues #1528/#2169
// Only projects whose public trackers reach four digits: after any other name, such a
// number can only be ours. A line merely naming the project exempts nothing else on it.
const OUTSIDE_REF = /\b(linuxcnc|grbl)\b(\s+(issues?|prs?|bugs?))?\s+#[0-9]{4,5}(\/#[0-9]{4,5})*/gi;
// The owner/repo#NNNN form, bounded by GitHub's own limits (owner 39, repository 100),
// so a long run of name characters can't make the scan quadratic.
const REPO_REF = /\b([A-Za-z0-9-]{1,39})\/[A-Za-z0-9._-]{1,100}#[0-9]{4,5}/g;
// What may follow a parameter inside an expression: a sign or a comparison.
// ...and an operand after it: a number, a parameter, a bracket or a function (SIN[…]).
const EXPR_NEXT =
  /^\s*([-+*/]|\*\*|(EQ|NE|GT|GE|LT|LE|AND|OR|XOR|MOD)\b)\s*([-+]?[0-9.]|#|\[|[A-Z]+\[)/i;
// How far around a number the rules look: past it, the number isn't exempted (refused).
const CONTEXT = 200;
const ABOUT_GCODE = /\b[GM][0-9]|param|coordinate|offset|\bhome\b|\baxis\b|position/i;

/** The owner of a GitHub URL if it's another owner's, unambiguously; else undefined. */
function outsideOwner(url) {
  if (SUSPECT_URL.test(url)) return undefined;
  // A scheme part-way in ("see:https://…") starts the URL there, and what's before it
  // is ignored: "evil.example/https://github.com/o/r/issues/N" counts as o's link. The
  // number it carries is then o's to have published, and an org link is still refused
  // (SUSPECT_URL looks at the whole candidate).
  const k = url.search(/https?:\/\//i);
  const owner = GITHUB_ISSUE.exec(k > 0 ? url.slice(k) : url)?.[1]?.toLowerCase();
  return owner === 'woodpatchau' ? undefined : owner;
}

/** Whether a repository name, as a link gives it, is anything but this repository's. */
function privateRepo(name) {
  // A name ends at the first character GitHub doesn't allow in one (Markdown's ** or |
  // after a link, say), and punctuation that ends a sentence isn't part of it.
  const end = name.toLowerCase().search(/[^a-z0-9._-]/);
  const repo = (end < 0 ? name : name.slice(0, end)).toLowerCase().replace(/\.+$/, '');
  return repo.replace(/\.git$/, '') !== OWN_REPO;
}

/** A run of percent-encoded bytes, decoded: as UTF-8, or if it isn't, its ASCII only. */
function percentDecoded(run) {
  try {
    return decodeURIComponent(run);
  } catch {
    return run.replace(/%([0-7][0-9a-f])/gi, (_, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
  }
}

/**
 * The text as a browser would read its URLs, for the link rules only: character
 * references decoded, then percent-encoding, "\\" as "/", compatibility forms (a
 * fullwidth letter or dot) as the plain ones, and what a URL drops (tabs, and every
 * character Unicode calls ignorable, which a host drops) dropped. It can only add refusals: the text as written is
 * checked too.
 */
function resolved(text) {
  return text
    .replace(/&(?:#([0-9]+)|#x([0-9a-f]+)|([a-z]{3,7}));?/gi, (all, dec, hex, name) => {
      if (name !== undefined) return NAMED.get(name) ?? all;
      const code = dec !== undefined ? Number(dec) : Number.parseInt(hex, 16);
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/(?:%[0-9a-f]{2})+/gi, percentDecoded)
    .normalize('NFKC')
    .replace(/\u3002/g, '.')
    .replace(/[\t\r\n\p{Default_Ignorable_Code_Point}]/gu, '')
    .replace(/\\/g, '/');
}

/** Whether a GitHub URL's path, its "." and ".." resolved, is in a private repository. */
function privatePath(path) {
  const parts = [];
  for (const part of path.toLowerCase().split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '' && part !== '.') parts.push(part);
  }
  // The owner is usually first, but not on every host (api.github.com/repos/o/r).
  const at = parts.indexOf(ORG);
  const repo = at < 0 ? undefined : parts[at + 1];
  return repo !== undefined && privateRepo(repo);
}

/** Whether a line has a link to private work, by its organisation or its number. */
function privateLink(text) {
  for (const m of text.matchAll(ORG_LINK)) if (privateRepo(m[1] ?? '')) return true;
  for (const m of text.matchAll(ORG_RAW)) if (privateRepo(m[1] ?? '')) return true;
  // The whole URL before each match, however deep its path (Dependabot links
  // github.com/o/r/tree/HEAD/packages/p/issues/N). One pass over the line finds where
  // each URL starts, so a long line costs linear time.
  let sep = -1;
  let scanned = 0;
  for (const m of text.matchAll(NUMBERED_LINK)) {
    for (; scanned < m.index; scanned++) if (URL_SEPARATOR.test(text[scanned])) sep = scanned;
    if (m.index - (sep + 1) > MAX_URL) return true;
    if (outsideOwner(text.slice(sep + 1, m.index)) === undefined) return true;
  }
  return false;
}

/** Whether one line of text refers to private work. */
export function leaks(text) {
  if (privateLink(text)) return true;
  const read = resolved(text);
  if (read !== text && privateLink(read)) return true;
  for (const m of read.matchAll(GITHUB_PATH)) if (privatePath(m[1] ?? '')) return true;
  // Spans of text that are an outside project's own references.
  const outside = [];
  for (const m of text.matchAll(OUTSIDE_REF)) outside.push([m.index, m.index + m[0].length]);
  for (const [i, pattern] of LINKED_NUMBER.entries()) {
    for (const m of text.matchAll(pattern)) {
      const [url, n] = i === 0 ? [m[1] ?? '', m[2] ?? ''] : [m[2] ?? '', m[1] ?? ''];
      // The issue or PR the link points at (a fixed pattern; nothing built at run time).
      const same = /\/(?:issues|pull)\/([0-9]+)(?![0-9])/.exec(url)?.[1] === n;
      if (outsideOwner(url) !== undefined && same) {
        // Only the link's own text, "#N": nothing else inside the match is exempt.
        const at = m.index + (i === 0 ? m[0].lastIndexOf(`>#${n}<`) + 1 : 1);
        outside.push([at, at + 1 + n.length]);
      }
    }
  }
  for (const m of text.matchAll(REPO_REF)) {
    // The organisation's own owner/repo#NNNN is private work (this repo's numbers are
    // two-digit); any other owner's is an outside project's.
    if ((m[1] ?? '').toLowerCase() === 'woodpatchau') return true;
    outside.push([m.index, m.index + m[0].length]);
  }
  // The numbers come in order, so one pass over the spans, in order, finds each one's.
  outside.sort(([a], [b]) => a - b);
  let next = 0;
  let covered = 0;
  /** Whether the line is about G-code: asked at most once, however many numbers it has. */
  let aboutGcode;
  for (const m of text.matchAll(NUMBER)) {
    const hash = (m.index ?? 0) + (m[1] ?? '').length;
    for (; next < outside.length && outside[next][0] <= hash; next++)
      covered = Math.max(covered, outside[next][1]);
    if (hash < covered) continue;
    const before = m[1] ?? '';
    const end = (m.index ?? 0) + m[0].length;
    const rest = text.slice(end, end + CONTEXT);
    const n = Number(m[2]);
    const parameter = n >= 5000 && n <= 5999;
    // In an expression: a sign or comparison follows, or a system parameter closes it.
    if (before === '[' && (EXPR_NEXT.test(rest) || (parameter && /^\s*\]/.test(rest)))) continue;
    // Assigned to: #1000=5. Assigned from another parameter: #100=#5221.
    if (/^\s*=\s*([-+]?[0-9.]|#|\[)/.test(rest)) continue;
    if (
      before === '=' &&
      /#([0-9]+|<[^>]*>)\s*$/.test(text.slice(Math.max(0, hash - 1 - CONTEXT), hash - 1))
    )
      continue;
    // Prose writes a parameter, and a reference, in backticks or quotes: only the 5000s.
    if (parameter && ((before !== '' && '`\'"'.includes(before)) || rest[0] === '`')) continue;
    if (parameter && (aboutGcode ??= ABOUT_GCODE.test(text))) continue;
    return true;
  }
  return false;
}

// Run as a command (not imported). Compared through realpath, so a path with spaces or
// a symlink (the pre-push hook's copy) can't silently skip the scan (review of #44).
const self = realpathSync(fileURLToPath(import.meta.url));
const invoked = process.argv[1] ? realpathSync(process.argv[1]) : '';
if (self === invoked) {
  const seen = new Set();
  for await (const line of createInterface({ input: process.stdin })) {
    const tab = line.indexOf('\t');
    const where = tab < 0 ? '' : line.slice(0, tab);
    if (!seen.has(where) && leaks(tab < 0 ? line : line.slice(tab + 1))) {
      seen.add(where);
      process.stdout.write(`${where}\n`);
    }
  }
}
