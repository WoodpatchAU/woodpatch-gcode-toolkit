// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

import type { Dialect } from '../dialect/profiles.js';
import type { Line, Program, WordToken } from '../syntax/types.js';

/**
 * The lines of a program that may not run, though the text has them in order. Every
 * transform that walks the text and tracks modes or positions in text order needs
 * these: a mode set on such a line is in force for the lines after it only when it
 * runs, so a transform that reads it unconditionally writes them for the wrong mode.
 * Kept in one place so a new transform can't miss one of the two kinds:
 *
 * - **Block delete.** A line starting with "/" is skipped when the controller's block
 *   delete switch is on, where the dialect makes it a switch (LinuxCNC, generic). The
 *   Masso G3 runs "/" lines always: test T7 of the dialect test program, run on the
 *   machine, ran one (ADR-0023's table; `blockDelete: 'ignored'` in its profile).
 * - **Masso M66 skips.** `M66 … S<n>` skips the next n lines when its input condition is
 *   met. The preview never takes that skip, so those lines behave like block-deletable
 *   ones that no run of the interpreter shows.
 */
export interface SkipRange {
  /** The M66 line's index. */
  readonly at: number;
  /**
   * The last index the range may hold: counted generously, up to the n-th line of code
   * after the M66, so blank and comment lines can't shorten it. Right for refusing.
   */
  readonly end: number;
  /**
   * The last index it SURELY holds: the first n physical lines, however Masso counts.
   * Right for exempting (review of #37: the generous count is wrong for that).
   */
  readonly sure: number;
}

export interface Skips {
  /** Every M66 skip range, in the order of their M66 lines. */
  readonly ranges: readonly SkipRange[];
  /** M66 lines whose S can't be read as a count of lines: each one refuses. */
  readonly unclear: readonly { readonly index: number; readonly message: string }[];
  /**
   * Per line index: the index of the latest-starting M66 whose range may hold the line,
   * or -1 for a line in no range.
   */
  readonly skippedBy: Int32Array;
  /** Whether "/" on this line may skip it: block delete is a switch, and it's there. */
  deletable(index: number): boolean;
  /** Whether the line may not run: block-deletable, or in an M66 range. */
  mayNotRun(index: number): boolean;
}

/** Every line that may not run, and why. Linear in the program's length. */
export function skipsOf(program: Program, dialect: Dialect): Skips {
  const lines = program.lines;
  const N = lines.length;
  const switchable = dialect.interpreter.blockDelete === 'switch';
  const deletable = (i: number) =>
    switchable &&
    ((lines[i] as Line | undefined)?.tokens.some((t) => t.kind === 'block-delete') ?? false);

  const ranges: SkipRange[] = [];
  const unclear: { index: number; message: string }[] = [];
  const skippedBy = new Int32Array(N).fill(-1);
  if (dialect.interpreter.m66 === 'masso-wait') {
    const wordsOf = (l: Line) => l.tokens.filter((t): t is WordToken => t.kind === 'word');
    const allWords = lines.map(wordsOf);
    // Lines of code (any word but N) in order, and how many come before each line.
    const code: number[] = [];
    const codeBefore = new Int32Array(N + 1);
    allWords.forEach((ws, i) => {
      if (ws.some((w) => w.letter !== 'N')) code.push(i);
      codeBefore[i + 1] = code.length;
    });
    lines.forEach((line, i) => {
      const ws = allWords[i] as WordToken[];
      if (!ws.some((w) => w.letter === 'M' && num0(w) === 66)) return;
      // S counts lines, so only a single whole number has a meaning anyone can rely on.
      // S1.5 may skip one line or two (rounded, truncated?), and "S2 S1" either; read
      // from the TEXT, since 1.9999999999999999 parses to 2 (review of #37). Refused,
      // rather than guessing.
      const sWords = ws.filter((w) => w.letter === 'S');
      const sw = sWords[0];
      const text = sw?.value ? line.text.slice(sw.value.span.start, sw.value.span.end) : '';
      // A count below zero isn't one either (S-0 is zero, and fine).
      const whole = /^\s*[+-]?\d+(\.0*)?\s*$/.test(text);
      const spaced = !whole && /^\s*[+-]?[\d\s]+(\.[0\s]*)?$/.test(text);
      if (sWords.length > 1 || (sw && (!whole || (num0(sw) ?? 0) < 0))) {
        unclear.push({
          index: i,
          message:
            sWords.length > 1
              ? 'This M66 has more than one S, so how many lines it skips is unclear. Refusing'
              : spaced
                ? `M66 S${text.trim()} is written with a space inside the number, so how many lines it skips is unclear. Refusing`
                : whole
                  ? `M66 S${text.trim()} is a negative number of lines, so what it skips is unclear. Refusing`
                  : `M66 S${text.trim()} isn't a whole number of lines, so how many lines it skips is unclear. Refusing`,
        });
        return;
      }
      const n = sw ? Math.max(0, Math.trunc(num0(sw) ?? 0)) : 0;
      if (n === 0 || i + 1 >= N) return; // skips nothing
      // The n-th line of code after the M66, or the end of the file.
      const k = (codeBefore[i + 1] as number) + n - 1;
      const end = k < code.length ? (code[k] as number) : N - 1;
      ranges.push({ at: i, end, sure: Math.min(i + n, N - 1) });
    });

    // The latest-starting range that holds each line: a stack of open ranges, by start.
    // Ranges start in index order, so each is pushed once and popped once (linear).
    const endsAt: number[][] = Array.from({ length: N }, () => []);
    ranges.forEach((r, id) => endsAt[r.end]?.push(id));
    const ended = new Uint8Array(ranges.length);
    const stack: number[] = [];
    let next = 0;
    for (let i = 0; i < N; i++) {
      while (next < ranges.length && (ranges[next] as SkipRange).at + 1 === i) stack.push(next++);
      while (stack.length && ended[stack[stack.length - 1] as number]) stack.pop();
      if (stack.length) skippedBy[i] = (ranges[stack[stack.length - 1] as number] as SkipRange).at;
      for (const id of endsAt[i] as number[]) ended[id] = 1;
    }
  }

  return {
    ranges,
    unclear,
    skippedBy,
    deletable,
    mayNotRun: (i) => deletable(i) || (skippedBy[i] ?? -1) >= 0,
  };
}

function num0(w: WordToken): number | null {
  return w.value?.kind === 'number' ? w.value.value : null;
}
