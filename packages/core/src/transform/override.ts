// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

import type { Dialect } from '../dialect/profiles.js';
import { interpret } from '../interp/interpret.js';
import { editLine, type LineEdit } from '../syntax/program.js';
import type { Diagnostic, Line, Program, WordToken } from '../syntax/types.js';
import { formatLike, MAX_WRITTEN, writable } from './format.js';
import type { LineRange } from './map.js';
import { skipsOf } from './skips.js';

/**
 * Feed and spindle overrides (parcel 4c, ADR-0036): scale F or S by a percentage,
 * written into the program, as a controller's override knob would at run time.
 *
 * F is MODAL, which is what makes a per-move-type override work at all. A program often
 * sets one F for plunges and cuts alike, so overriding only the plunges means giving
 * each plunge line its own F and restoring the original on the next cut. The walker
 * tracks the F the controller actually has at each line (after these edits), and writes
 * or inserts an F only where that would otherwise be wrong. Untouched lines stay
 * byte-for-byte.
 */

type MoveKind = 'cut' | 'plunge';

/** Each line's feed moves: plunge if all are vertical (Z only), cut if any isn't. */
function feedMoves(
  program: Program,
  dialect: Dialect,
): { moves: Map<number, MoveKind>; completed: boolean } {
  const out = new Map<number, MoveKind>();
  // Block delete off, so "/" lines are classified too.
  const run = interpret(program, { dialect, blockDelete: false });
  for (const s of run.steps) {
    if (s.file) continue;
    if (s.kind === 'arc') out.set(s.line, 'cut');
    else if (s.kind === 'linear' && !s.rapid) {
      // Vertical feed moves (plunges, and a boring cycle's feed back out) are 'plunge';
      // anything that moves in X/Y, ramps included, is 'cut'.
      const flat = Math.hypot(s.to.X - s.from.X, s.to.Y - s.from.Y) < 1e-9;
      const vertical = flat && s.to.Z !== s.from.Z;
      if (!vertical) out.set(s.line, 'cut');
      else if (out.get(s.line) !== 'cut') out.set(s.line, 'plunge');
    }
  }
  return { moves: out, completed: run.completed };
}

/**
 * Refuses a `letter` word whose value times `k` no controller could read (beyond
 * MAX_WRITTEN, ADR-0033). Every value an override writes is an original or an original
 * times `k`, so checking those first means the formatter never meets one.
 */
function outOfRange(program: Program, letter: string, k: number, errors: Diagnostic[]): void {
  for (const line of program.lines)
    for (const t of line.tokens)
      if (t.kind === 'word' && t.letter === letter && t.value?.kind === 'number') {
        const v = t.value.value * k;
        if (!writable(v))
          errors.push({
            severity: 'error',
            code: 'TRANSFORM_OUT_OF_RANGE',
            message: `${letter} would be ${Number.isFinite(v) ? String(v) : 'infinite'}: beyond ±${MAX_WRITTEN.toLocaleString('en-AU')}, no controller reads it. Refusing`,
            line: line.lineNo,
          });
      }
}

/**
 * Codes whose feed is tied to the spindle speed: tapping (G84, G74, Fanuc's G84.2/G84.3,
 * LinuxCNC's rigid G33.1) and threading (G33, G76). There F is the pitch times S, so
 * scaling either alone changes the pitch: the tap strips the thread or breaks. A
 * controller holds its override knobs at 100% through them, for that reason.
 */
const SYNCHRONISED_G = new Set([33, 33.1, 74, 76, 84, 84.2, 84.3]);

/** Refuses an override of `what` in a program with synchronised motion, naming its first line. */
function synchronised(
  program: Program,
  what: 'feed' | 'spindle speed',
  errors: Diagnostic[],
): void {
  for (const line of program.lines)
    for (const t of line.tokens)
      if (
        t.kind === 'word' &&
        t.letter === 'G' &&
        t.value?.kind === 'number' &&
        SYNCHRONISED_G.has(t.value.value)
      ) {
        errors.push({
          severity: 'error',
          code: 'TRANSFORM_SYNCHRONISED',
          message: `G${t.value.value} ${t.value.value === 33 || t.value.value === 76 ? 'cuts a thread' : 'taps a hole'}: its feed is the pitch times the spindle speed, so changing the ${what} alone changes the pitch, and the tap or thread is ruined. A controller holds its override at 100% there too. Refusing`,
          line: line.lineNo,
        });
        return;
      }
}

/**
 * A scaled feed, written with the source word's decimals where they are close enough,
 * and more where they aren't: within 0.01% (the units conversion's rule), so F0.4 at 10%
 * is F0.04, not F0.0. Null if six decimals still can't hold it.
 */
function formatFeed(value: number, source: string, minDecimals: number): string | null {
  for (let d = minDecimals; d <= 6; d++) {
    const text = formatLike(value, source, d);
    if (Math.abs(Number(text) - value) <= 1e-4 * Math.abs(value)) return text;
  }
  return null;
}

const inRange = (n: number, r: LineRange | undefined) => !r || (n >= r.from && n <= r.to);
/** Whether a line sets the spindle speed: an S word, not M66's count of lines. */
const spindleWord = (line: Line) => {
  const ws = line.tokens.filter((t): t is WordToken => t.kind === 'word');
  return (
    ws.some((w) => w.letter === 'S') &&
    !ws.some((w) => w.letter === 'M' && w.value?.kind === 'number' && w.value.value === 66)
  );
};
const hasFlow = (program: Program) =>
  program.lines.some((l) =>
    l.tokens.some(
      (t) =>
        (t.kind === 'oword' && t.keyword !== null) ||
        (t.kind === 'word' &&
          t.letter === 'M' &&
          t.value?.kind === 'number' &&
          (t.value.value === 98 || t.value.value === 99)),
    ),
  );

export function overrideFeed(
  program: Program,
  percent: number,
  only: MoveKind | undefined,
  lines: LineRange | undefined,
  dialect: Dialect,
): { ok: boolean; program: Program; diagnostics: Diagnostic[] } {
  const k = percent / 100;
  const errors: Diagnostic[] = [];
  const notes: Diagnostic[] = [];
  // A plain, global override scales every F word the same, wherever it runs. A
  // per-type or per-range one depends on which lines run as what, which control flow
  // makes unknowable.
  const selective = only !== undefined || lines !== undefined;
  if (selective && hasFlow(program))
    errors.push({
      severity: 'error',
      code: 'TRANSFORM_CONTROL_FLOW',
      message:
        'An override limited to plunges, cuts or a range of lines needs each line to run once, in order: subroutines, calls and loops make that unknowable. A plain override of every feed works',
      line: 0,
    });
  const classified = selective ? feedMoves(program, dialect) : null;
  const moves = classified?.moves ?? new Map<number, MoveKind>();
  // A run that stopped early never classified the lines after the stop. Defensive:
  // the causes of a stop other than the safety limits (2 million steps and the like)
  // are control flow, which a selective override has refused already.
  if (classified && !classified.completed)
    errors.push({
      severity: 'error',
      code: 'TRANSFORM_CONTROL_FLOW',
      message:
        "The preview's run stopped before the end, so which later lines are plunges or cuts is unknown: an override limited to plunges, cuts or lines can't be applied. A plain override of every feed works",
      line: 0,
    });
  // The walker tracks F in text order. A line that may not run (a "/" line where block
  // delete is a switch, or one a Masso M66 skips) and feeds or sets the feed leaves a
  // different F in force after it when it doesn't run (as the second review of #37
  // found for units), so a selective override can't be right both ways.
  const skips = selective ? skipsOf(program, dialect) : null;
  if (skips) {
    for (const u of skips.unclear)
      errors.push({
        severity: 'error',
        code: 'TRANSFORM_CONTROL_FLOW',
        message: u.message,
        line: (program.lines[u.index] as Line).lineNo,
      });
    program.lines.forEach((line, i) => {
      if (!skips.mayNotRun(i)) return;
      const feedWord = line.tokens.some(
        (t) =>
          t.kind === 'word' &&
          (t.letter === 'F' ||
            (t.letter === 'G' &&
              t.value?.kind === 'number' &&
              [93, 94, 95].includes(t.value.value))),
      );
      if (!feedWord && !moves.has(line.lineNo)) return;
      errors.push(
        skips.deletable(i)
          ? {
              severity: 'error',
              code: 'TRANSFORM_BLOCK_DELETE',
              message:
                'This block-deletable ("/") line feeds or sets the feed, and whether it runs is the block-delete switch: the feed in force after it depends on that, so an override limited to plunges, cuts or lines can\'t be right both ways. A plain override of every feed works',
              line: line.lineNo,
            }
          : {
              severity: 'error',
              code: 'TRANSFORM_CONTROL_FLOW',
              message: `M66 at line ${(program.lines[skips.skippedBy[i] as number] as Line).lineNo} skips this line when its input condition is met, and it feeds or sets the feed: the feed in force after it depends on the input, so an override limited to plunges, cuts or lines can't be right both ways. A plain override of every feed works`,
              line: line.lineNo,
            },
      );
    });
  }

  outOfRange(program, 'F', k, errors);
  synchronised(program, 'feed', errors);
  if (errors.length) return { ok: false, program, diagnostics: errors };
  let inch = false;
  let original: number | null = null; // the program's F, in its own terms
  let written: number | null = null; // the F the controller has after our edits
  let changed = 0;
  let unset = false;
  const out: Line[] = [];
  const tooSmall = (n: number, v: number) =>
    errors.push({
      severity: 'error',
      code: 'TRANSFORM_FEED_PRECISION',
      message: `F would be ${v}, which six decimals can't write within 0.01%. Refusing`,
      line: n,
    });
  for (const line of program.lines) {
    const n = line.lineNo;
    const words = line.tokens.filter((t): t is WordToken => t.kind === 'word');
    for (const w of words)
      if (w.letter === 'G' && w.value?.kind === 'number') {
        if (w.value.value === 20) inch = true;
        if (w.value.value === 21) inch = false;
      }
    const F = words.find((w) => w.letter === 'F');
    if (F) {
      if (F.value?.kind !== 'number') {
        errors.push({
          severity: 'error',
          code: 'TRANSFORM_EXPRESSION',
          message: `${line.text.slice(F.span.start, F.span.end)} is an expression or parameter: an override can't rewrite it faithfully`,
          line: n,
        });
        out.push(line);
        continue;
      }
      original = F.value.value;
    }
    const kind = selective ? moves.get(n) : undefined;
    // What this line's feed should be, and whether it feeds at all.
    const applies = inRange(n, lines) && (!only || kind === only);
    const feeds = selective ? kind !== undefined : true;
    const want = original === null ? null : applies ? original * k : original;
    const edits: LineEdit[] = [];
    const minDecimals = inch ? 2 : 1;
    if (F && F.value?.kind === 'number') {
      // An F word here: write what this line (or, on a line without a feed move, the
      // next ones by default) should have.
      const value = selective && !feeds ? original : want;
      const src = line.text.slice(F.value.span.start, F.value.span.end);
      const text = formatFeed(value as number, src, minDecimals);
      if (text === null) {
        tooSmall(n, value as number);
        out.push(line);
        continue;
      }
      if (text !== src) edits.push({ span: F.value.span, text });
      written = Number(text);
    } else if (
      feeds &&
      selective &&
      want !== null &&
      written !== null &&
      Math.abs(want - written) > 1e-9
    ) {
      // No F here, but the controller's F is wrong for this line: say it explicitly.
      const last = words[words.length - 1] as WordToken;
      const text = formatFeed(want, String(original), minDecimals);
      if (text === null) {
        tooSmall(n, want);
        out.push(line);
        continue;
      }
      edits.push({ span: { start: last.span.end, end: last.span.end }, text: ` F${text}` });
      written = Number(text);
    }
    if (feeds && selective && kind && original === null && applies) unset = true;
    if (edits.length) changed++;
    out.push(edits.length ? editLine(line, edits) : line);
  }
  if (errors.length) return { ok: false, program, diagnostics: errors };
  if (unset)
    notes.push({
      severity: 'warning',
      code: 'TRANSFORM_FEED_UNSET',
      message:
        "Some moves run before any F is given, at the machine's own rate: an override in the program can't reach them",
      line: 0,
    });
  notes.push({
    severity: 'info',
    code: 'TRANSFORM_FEED_OVERRIDE',
    message: `Feed ${only ? `(${only === 'cut' ? 'cutting moves' : 'plunges'}) ` : ''}set to ${percent}%${lines ? ` on lines ${lines.from}–${lines.to}` : ''}: ${changed} lines changed`,
    line: 0,
  });
  return {
    ok: true,
    program: { ...program, lines: out, diagnostics: out.flatMap((l) => l.diagnostics) },
    diagnostics: notes,
  };
}

/**
 * Spindle override. S is MODAL, like F: on a range of lines, the speed in force inside
 * the range is scaled, and the original is restored after it. So where the range starts
 * (or ends) on a line without an S word, one is written in: the scaled speed at the
 * range's first line of code, and the original at the first one after it.
 */
export function overrideSpindle(
  program: Program,
  percent: number,
  lines: LineRange | undefined,
  dialect: Dialect,
): { ok: boolean; program: Program; diagnostics: Diagnostic[] } {
  const k = percent / 100;
  const errors: Diagnostic[] = [];
  outOfRange(program, 'S', k, errors);
  synchronised(program, 'spindle speed', errors);
  // On a range, which S is in force at each line needs each line to run once, in order.
  const skips = lines ? skipsOf(program, dialect) : null;
  if (lines && hasFlow(program))
    errors.push({
      severity: 'error',
      code: 'TRANSFORM_CONTROL_FLOW',
      message:
        'A spindle override on a range of lines needs each line to run once, in order: subroutines, calls and loops make that unknowable. A plain override of every speed works',
      line: 0,
    });
  if (skips) {
    for (const u of skips.unclear)
      errors.push({
        severity: 'error',
        code: 'TRANSFORM_CONTROL_FLOW',
        message: u.message,
        line: (program.lines[u.index] as Line).lineNo,
      });
    // A speed set on a line that may not run is in force afterwards only if it ran.
    program.lines.forEach((line, i) => {
      if (!skips.mayNotRun(i)) return;
      if (spindleWord(line))
        errors.push({
          severity: 'error',
          code: 'TRANSFORM_CONTROL_FLOW',
          message: skips.deletable(i)
            ? 'This "/" line sets the spindle speed, and the controller skips it when block delete is on: the speed in force after it depends on the switch, so an override on a range of lines can\'t be right both ways. A plain override of every speed works'
            : `M66 at line ${(program.lines[skips.skippedBy[i] as number] as Line).lineNo} skips this line when its input condition is met, and it sets the spindle speed: the speed after it depends on the input, so an override on a range of lines can't be right both ways. A plain override of every speed works`,
          line: line.lineNo,
        });
    });
  }
  if (errors.length) return { ok: false, program, diagnostics: errors };
  let changed = 0;
  const out: Line[] = [];
  let original: number | null = null; // the program's S, in force in text order
  let written: number | null = null; // the S the controller has after these edits
  /** Writes a speed like the source word `src` (one decimal at most, as before). */
  const speed = (v: number, src: string) => formatLike(Math.round(v * 10) / 10, src, 0);
  for (const [index, line] of program.lines.entries()) {
    const n = line.lineNo;
    const words = line.tokens.filter((t): t is WordToken => t.kind === 'word');
    // Masso's M66 uses S for the number of lines to skip, not a speed.
    const m66 = words.some(
      (w) => w.letter === 'M' && w.value?.kind === 'number' && w.value.value === 66,
    );
    const S = m66 ? undefined : words.find((w) => w.letter === 'S');
    if (!S) {
      // No speed here: on a range, write one where the speed in force is wrong for this
      // line (the range's first line of code, and the first after it).
      const code = words.some((w) => w.letter !== 'N');
      const want = original === null ? null : inRange(n, lines) ? original * k : original;
      if (
        lines &&
        code &&
        want !== null &&
        written !== null &&
        speed(want, String(original)) !== speed(written, String(original))
      ) {
        if (m66 || skips?.mayNotRun(index)) {
          errors.push({
            severity: 'error',
            code: 'TRANSFORM_CONTROL_FLOW',
            message: `The spindle speed changes here, at the ${inRange(n, lines) ? 'start' : 'end'} of the range, but this line ${m66 ? 'is an M66, whose S counts lines' : 'may not run (a "/" line, or one an M66 skips)'}: start or end the range on a line that always runs`,
            line: n,
          });
          out.push(line);
          continue;
        }
        const last = words[words.length - 1] as WordToken;
        const text = speed(want, String(original));
        changed++;
        written = Number(text);
        out.push(
          editLine(line, [
            { span: { start: last.span.end, end: last.span.end }, text: ` S${text}` },
          ]),
        );
        continue;
      }
      out.push(line);
      continue;
    }
    if (S.value?.kind !== 'number') {
      errors.push({
        severity: 'error',
        code: 'TRANSFORM_EXPRESSION',
        message: `${line.text.slice(S.span.start, S.span.end)} is an expression or parameter: an override can't rewrite it faithfully`,
        line: n,
      });
      out.push(line);
      continue;
    }
    original = S.value.value;
    const src = line.text.slice(S.value.span.start, S.value.span.end);
    const text = inRange(n, lines) ? speed(S.value.value * k, src) : src;
    written = Number(text);
    if (text === src) {
      out.push(line);
      continue;
    }
    changed++;
    out.push(editLine(line, [{ span: S.value.span, text }]));
  }
  if (errors.length) return { ok: false, program, diagnostics: errors };
  return {
    ok: true,
    program: { ...program, lines: out, diagnostics: out.flatMap((l) => l.diagnostics) },
    diagnostics: [
      {
        severity: 'info',
        code: 'TRANSFORM_SPINDLE_OVERRIDE',
        message: `Spindle speed set to ${percent}%${lines ? ` on lines ${lines.from}–${lines.to}` : ''}: ${changed} lines changed`,
        line: 0,
      },
    ],
  };
}
