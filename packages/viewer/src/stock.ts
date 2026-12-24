// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

import {
  checkStockMoves,
  type Diagnostic,
  type StockCheckOptions,
  type StockMove,
  type StockShape,
} from '@woodpatch/gcode-core';
import {
  RAPID_APART,
  RAPID_FROM_KNOWN,
  RAPID_SUBPROGRAM,
  RAPID_TO_KNOWN,
  type LoadedProgram,
} from './program.js';

/**
 * The core's stock check (ADR-0054) on a loaded program, so a page can re-check as the
 * stock changes without loading the program again. It runs on the program's rapids as
 * the worker resolved them (`LoadedProgram.rapids`, from core `stockMoves`), not on the
 * drawn path: the same result as `checkStock` on the interpreter's steps. Rapids in
 * subprogram files are reported with `file: 'subprogram'`.
 */
export function stockCollisions(
  p: LoadedProgram,
  shapes: readonly StockShape[],
  options: Omit<StockCheckOptions, 'startKnown'> = {},
): Diagnostic[] {
  const r = p.rapids;
  function* moves(): Generator<StockMove> {
    for (let i = 0; i < r.count; i++) {
      const e = i * 6;
      const f = r.flags[i] as number;
      yield {
        rapid: true,
        from: { X: r.ends[e] as number, Y: r.ends[e + 1] as number, Z: r.ends[e + 2] as number },
        to: { X: r.ends[e + 3] as number, Y: r.ends[e + 4] as number, Z: r.ends[e + 5] as number },
        line: r.line[i] as number,
        ...((f & RAPID_SUBPROGRAM) !== 0 ? { file: 'subprogram' } : {}),
        fromKnown: (f & RAPID_FROM_KNOWN) !== 0,
        toKnown: (f & RAPID_TO_KNOWN) !== 0,
        apart: (f & RAPID_APART) !== 0,
      };
    }
  }
  return checkStockMoves(moves(), shapes, options);
}

/** How many of a program's rapids the stock check judges, and why the rest aren't. */
export interface StockRapidCounts {
  /** Every rapid in the program. */
  readonly total: number;
  /** Rapids judged against the stock: they end in the starting work frame. */
  readonly judged: number;
  /** Rapids ending in another work frame (G55, G92, G53, cutter compensation). */
  readonly apart: number;
  /** Rapids ending where the program hasn't set every axis yet (X, Y or Z unset). */
  readonly unset: number;
}

/**
 * Counts `stockCollisions`'s rapids by what it does with them, so a page never reads
 * "nothing reaches into the stock" as all clear when nothing was looked at. It depends
 * on the program alone, not on the shapes.
 */
export function stockRapidCounts(p: LoadedProgram): StockRapidCounts {
  const r = p.rapids;
  let judged = 0;
  let apart = 0;
  for (let i = 0; i < r.count; i++) {
    const f = r.flags[i] as number;
    if ((f & RAPID_APART) !== 0) apart++;
    else if ((f & RAPID_TO_KNOWN) !== 0) judged++;
  }
  return { total: r.count, judged, apart, unset: r.count - judged - apart };
}
