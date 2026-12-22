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
