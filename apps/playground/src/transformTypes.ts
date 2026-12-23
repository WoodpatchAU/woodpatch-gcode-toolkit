// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import type { Diagnostic, TransformOp } from '@woodpatch/gcode-core';

/** A transform, run in the worker (parcel 4e). */
export interface TransformRequest {
  readonly kind: 'transform';
  readonly id: number;
  readonly text: string;
  readonly ops: readonly TransformOp[];
  /** A dialect id, e.g. 'generic'. */
  readonly dialect: string;
  /**
   * Apply the ops one at a time, each to the last one's result, and answer with every
   * step (`steps`), stopping at the first refusal: a recipe in one round trip, still
   * undone a step at a time. Without it, the ops are one transform.
   */
  readonly stepwise?: boolean;
}

/** One step of a stepwise request: the same fields as a single transform's answer. */
export interface TransformStep {
  readonly ok: boolean;
  readonly text: string;
  readonly changedLines: number;
  readonly diagnostics: readonly Diagnostic[];
}

export interface TransformResponse {
  readonly kind: 'transform';
  readonly id: number;
  readonly ok: boolean;
  /** The result, or the input unchanged when refused. */
  readonly text: string;
  readonly changedLines: number;
  readonly diagnostics: readonly Diagnostic[];
  /**
   * Stepwise only: each step applied, and the refused one last if there was one. The
   * top-level fields are then the last step's.
   */
  readonly steps?: readonly TransformStep[];
}
