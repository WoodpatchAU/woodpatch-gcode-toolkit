// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

import {
  DIALECTS,
  GENERIC,
  interpret,
  parse,
  pathBounds,
  programChecks,
  stockMoves,
  summarise,
  tessellate,
  type Diagnostic,
  type InterpretLimits,
  type PathBounds,
  type PathOptions,
  type ProgramSummary,
} from '@woodpatch/gcode-core';

/**
 * A program, ready to draw (parcel 3a, ADR-0026): the core's parse → interpret →
 * tessellate, flattened into plain data. Everything here is either a typed array or
 * a structured-cloneable object, so it can cross from a worker to the page with the
 * big arrays transferred, not copied.
 */
export interface LoadedProgram {
  /** Vertex count of the one continuous polyline (vertex 0 is the start). */
  readonly count: number;
  /** x, y, z per vertex, machine coordinates, mm (Float64: exact). */
  readonly positions: Float64Array;
  /** Per vertex: VERTEX_RAPID, VERTEX_FEED or VERTEX_ARC (core). Vertex 0 unused. */
  readonly kind: Uint8Array;
  /**
   * Per vertex: the 1-based main-program line of the move it ends; 0 for vertex 0 and
   * for moves from subprogram files (they belong to another file's lines).
   */
  readonly vertexLine: Uint32Array;
  readonly bounds: PathBounds;
  /**
   * The program at a glance: per-axis extents for cut and rapid moves (work
   * coordinates), feeds, spindle speeds, tools, distances and Z levels. Computed here,
   * in the worker, so the page gets it for free.
   */
  readonly summary: ProgramSummary;
  readonly diagnostics: readonly Diagnostic[];
  /** The path was coarsened or truncated to fit the vertex budget (core tessellate). */
  readonly coarsened: boolean;
  readonly truncated: boolean;
  /** The dialect actually used. */
  readonly dialect: string;
  /**
   * The program's rapids as the stock check takes them (core `stockMoves`, ADR-0054),
   * so a page can re-check as the stock changes without loading again. Kept apart
   * from the drawn path, which joins points the machine may never travel between.
   */
  readonly rapids: StockRapids;
}

/** Bits of `StockRapids.flags`, per rapid. */
export const RAPID_FROM_KNOWN = 1;
export const RAPID_TO_KNOWN = 2;
export const RAPID_APART = 4;
/** The rapid is in a subprogram file (its line is that file's). */
export const RAPID_SUBPROGRAM = 8;

/** Rapids for the stock check, as typed arrays (transferred from the worker). */
export interface StockRapids {
  readonly count: number;
  /** from x, y, z then to x, y, z per rapid: machine coordinates, mm. */
  readonly ends: Float64Array;
  /** The rapid's line (of its file). */
  readonly line: Uint32Array;
  /** RAPID_FROM_KNOWN | RAPID_TO_KNOWN | RAPID_APART | RAPID_SUBPROGRAM. */
  readonly flags: Uint8Array;
}

export interface LoadOptions {
  /** A dialect id from the core's DIALECTS ("generic", "masso-g3-5.13", "linuxcnc-2.9"). Default: generic. */
  readonly dialect?: string;
  readonly path?: PathOptions;
  readonly limits?: Partial<InterpretLimits>;
}

/** A path larger than this (mm) is flagged: 100 m, far beyond any router. */
const MAX_PLAUSIBLE_SPAN = 100_000;

/** Parse, interpret and tessellate. Synchronous; the worker entry runs exactly this. */
export function loadProgram(text: string, options: LoadOptions = {}): LoadedProgram {
  const dialect = DIALECTS.find((d) => d.id === options.dialect) ?? GENERIC;
  const program = parse(text);
  const result = interpret(program, {
    dialect,
    ...(options.limits ? { limits: options.limits } : {}),
  });
  const buffers = tessellate(result.steps, options.path);
  const vertexLine = new Uint32Array(buffers.count);
  for (let v = 1; v < buffers.count; v++) {
    const s = result.steps[buffers.step[v] as number];
    if (s && s.file === undefined) vertexLine[v] = s.line;
  }
  const bounds = pathBounds(result.steps);
  const rapids = collectRapids(result.steps);
  // Whole-job checks (ADR-0035): the end code the controller needs, and the spindle
  // while cutting. The viewer loads jobs, so it runs them.
  const diagnostics: Diagnostic[] = [
    ...program.diagnostics,
    ...result.diagnostics,
    ...programChecks(program, result, dialect),
  ];
  const b = bounds.all;
  if (b && Math.max(b.max.X - b.min.X, b.max.Y - b.min.Y, b.max.Z - b.min.Z) > MAX_PLAUSIBLE_SPAN)
    diagnostics.push({
      severity: 'warning',
      code: 'VIEW_SPAN_IMPLAUSIBLE',
      message: `The path spans more than ${MAX_PLAUSIBLE_SPAN / 1000} m, larger than any real machine; check the units and coordinates`,
      line: 0,
    });
  return {
    count: buffers.count,
    positions: buffers.positions,
    kind: buffers.kind,
    vertexLine,
    bounds,
    summary: summarise(result.steps),
    // Syntax findings live on the parsed program, the interpreter's on its result.
    diagnostics,
    coarsened: buffers.coarsened,
    truncated: buffers.truncated,
    dialect: dialect.id,
    rapids,
  };
}

/** The steps' rapids, with what's known of each end resolved (core `stockMoves`). */
function collectRapids(steps: Parameters<typeof stockMoves>[0]): StockRapids {
  const moves = [...stockMoves(steps)].filter((m) => m.rapid);
  const ends = new Float64Array(moves.length * 6);
  const line = new Uint32Array(moves.length);
  const flags = new Uint8Array(moves.length);
  moves.forEach((m, i) => {
    ends.set([m.from.X, m.from.Y, m.from.Z, m.to.X, m.to.Y, m.to.Z], i * 6);
    line[i] = m.line;
    flags[i] =
      (m.fromKnown ? RAPID_FROM_KNOWN : 0) |
      (m.toKnown ? RAPID_TO_KNOWN : 0) |
      (m.apart ? RAPID_APART : 0) |
      (m.file !== undefined ? RAPID_SUBPROGRAM : 0);
  });
  return { count: moves.length, ends, line, flags };
}

/** The ArrayBuffers of a LoadedProgram, for postMessage's transfer list. */
export function transferables(p: LoadedProgram): ArrayBuffer[] {
  return [
    p.positions.buffer,
    p.kind.buffer,
    p.vertexLine.buffer,
    p.rapids.ends.buffer,
    p.rapids.line.buffer,
    p.rapids.flags.buffer,
  ] as ArrayBuffer[];
}
