// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

/**
 * One estimate, from a parsed request to the response body (ADR-0044). Pure and
 * synchronous: the HTTP layer (5d-2) runs it in a worker, inside its budgets.
 *
 * It can throw: on a broken invariant (checked below), from `mapRecord`, or from core
 * (a RangeError). The HTTP layer must answer ANY throw with INTERNAL and its fixed
 * message, and never return or log the error's message or stack (ADR-0044).
 */

import {
  checkTravel,
  estimateTime,
  interpret,
  parse,
  type Diagnostic,
  type EstimateUnknown,
  type Severity,
} from '@woodpatch/gcode-core';
import {
  BUILD,
  MAX_LISTED,
  REQUEST_VERSION,
  boundText,
  utcDay,
  type EstimateRequest,
} from './contract.js';
import { echoRecord, mapRecord, type Overhead, type RecordEcho } from './map.js';

/** A list cut at MAX_LISTED entries, with how many there were. */
export interface Listed<T> {
  count: number;
  items: T[];
}

/** A finding, without its character span. */
export interface Finding {
  severity: Severity;
  code: string;
  message: string;
  line: number;
  file?: string;
}

export interface EstimateResponse {
  v: typeof REQUEST_VERSION;
  /** The deployed server and core build that computed this. Opaque; store it with the estimate. */
  build: string;
  /** ADR-0041's echo: what the estimate was computed for. */
  record: RecordEcho & { hash: string };
  estimate: {
    /**
     * Integer milliseconds: the figure to price from. NULL unless `complete`. Never
     * price from `knownMs`, and never price automatically when `calibrated` is false.
     */
    totalMs: number | null;
    /** The time that is known, complete or not: an "at least", never a price input. */
    knownMs: number;
    cutMs: number;
    rapidMs: number;
    eventMs: number;
    dwellMs: number;
    complete: boolean;
    calibrated: boolean;
    /**
     * The overheads the machine record leaves out, counted as 0 s. Always present: an
     * empty list when all are set. Never price automatically unless it's empty.
     */
    overheadsUnset: Overhead[];
    /**
     * True when a move between work and machine positions was timed with the record's
     * `positions.assumedWorkOffset`: the total rests on it, and a note names the axes.
     */
    workOffsetAssumed: boolean;
    perTool: Listed<{ tool: number | null; ms: number }>;
    unknowns: Listed<EstimateUnknown>;
    notes: Listed<string>;
  };
  /** The travel check's warnings (ADR-0042): each one certain. None means only that. */
  travel: Listed<Finding>;
  /** The parser's and the interpreter's findings, in line order. They may quote the G-code. */
  diagnostics: Listed<Finding>;
}

function listed<T, U>(all: readonly T[], map: (t: T) => U): Listed<U> {
  return { count: all.length, items: all.slice(0, MAX_LISTED).map(map) };
}

// A message may quote the G-code (a long comment, say): cut to MAX_TEXT, so a response
// stays bounded whatever the input.
const finding = (d: Diagnostic): Finding => ({
  severity: d.severity,
  code: d.code,
  message: boundText(d.message),
  line: d.line,
  ...(d.file !== undefined ? { file: boundText(d.file) } : {}),
});

/** Days after `fittedOn` that a calibration is stale (ADR-0048; CALIBRATION.md §5). */
export const CALIBRATION_MAX_AGE_DAYS = 90;

const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;

/**
 * The notes on a calibration's age (ADR-0048), as of `today`: one past the limit, one
 * dated in the future, otherwise none. Only notes: `calibrated` stays the record's
 * status (ADR-0044's biconditional), and the caller gates on its own stored fittedOn.
 */
export function calibrationAgeNotes(request: EstimateRequest, today: string): string[] {
  const cal = request.record.calibration;
  if (cal.status !== 'calibrated') return [];
  // Both are real dates: the record's is validated, and today's is checked by the caller.
  const days = Math.round((Date.parse(today) - Date.parse(cal.fittedOn)) / 86_400_000);
  if (days < 0) {
    return [`calibrated on ${cal.fittedOn}, after today (${today}): check the record's date`];
  }
  if (days > CALIBRATION_MAX_AGE_DAYS) {
    return [
      `calibrated on ${cal.fittedOn}, ${days} days ago: past the ${CALIBRATION_MAX_AGE_DAYS}-day limit, recalibrate`,
    ];
  }
  return [];
}

const OVERHEAD_NAMES: Readonly<Record<Overhead, string>> = {
  toolChangeSeconds: 'tool change time',
  programStartSeconds: 'program start time',
  pauseSeconds: 'pause (M0) time',
};

/** A note for each overhead the record leaves out: a person must see it with the time. */
export function overheadNotes(unset: readonly Overhead[]): string[] {
  return unset.map((k) => `${OVERHEAD_NAMES[k]} not in the machine record: counted as 0 s`);
}

/**
 * The estimate's notes: the calibration age first, since it's about the whole estimate,
 * then the estimator's. The list is cut at MAX_LISTED, so a note at the end could be
 * the one dropped. The estimator writes a handful today, but the order shouldn't
 * depend on that.
 */
export function estimateNotes(
  age: readonly string[],
  estimator: readonly string[],
): Listed<string> {
  return listed([...age, ...estimator], boundText);
}

/**
 * `today` is the UTC day (YYYY-MM-DD) the response is for: it decides the calibration
 * age notes, so the cache key carries it too, and a cached answer never outlives it.
 */
export function handleEstimate(
  request: EstimateRequest,
  build: string,
  today: string,
): EstimateResponse {
  if (!BUILD.test(build)) throw new Error(`build must be 1-128 printable ASCII characters`);
  if (!DAY.test(today) || utcDay(Date.parse(today)) !== today) {
    throw new Error('today must be a real date, YYYY-MM-DD');
  }
  const { machine, travel, dialect, positions, overheadsUnset } = mapRecord(request.record);
  const program = parse(request.gcode);
  // No resolveProgram: a request is one file, so a call to another file is refused,
  // and the estimate is incomplete. The machine's home and parking positions, where the
  // record gives them, make G28 and G30 moves known.
  const result = interpret(program, {
    dialect,
    ...(positions.home || positions.park ? { machine: positions } : {}),
  });
  const e = estimateTime(result, machine);
  // A run cut short always reports the error that cut it, so it's never complete.
  // Checked rather than assumed: an estimate priced from half a job is the costly bug.
  if (!result.completed && e.complete) throw new Error('a cut-short run gave a complete estimate');
  // ADR-0044's two biconditionals, which the caller checks too: a total exactly when
  // complete, and calibrated exactly when the record says so.
  if (e.complete !== (e.totalMs !== null)) throw new Error('complete and totalMs disagree');
  const recordCalibrated = request.record.calibration.status === 'calibrated';
  if (e.calibrated !== recordCalibrated) throw new Error('calibrated and the record disagree');

  const diagnostics = [...program.diagnostics, ...result.diagnostics].sort(
    (a, b) => a.line - b.line,
  );
  return {
    v: REQUEST_VERSION,
    build,
    record: { ...echoRecord(request.record), hash: request.recordHash },
    estimate: {
      totalMs: e.totalMs,
      knownMs: e.knownMs,
      cutMs: e.cutMs,
      rapidMs: e.rapidMs,
      eventMs: e.eventMs,
      dwellMs: e.dwellMs,
      complete: e.complete,
      calibrated: e.calibrated,
      overheadsUnset: [...overheadsUnset],
      workOffsetAssumed: e.workOffsetAssumed,
      perTool: listed(e.perTool, (t) => ({ tool: t.tool, ms: t.ms })),
      unknowns: listed(e.unknowns, (u) => ({
        line: u.line,
        reason: u.reason,
        ...(u.file !== undefined ? { file: boundText(u.file) } : {}),
      })),
      notes: estimateNotes(
        [...calibrationAgeNotes(request, today), ...overheadNotes(overheadsUnset)],
        e.notes,
      ),
    },
    travel: listed(checkTravel(result.steps, travel), finding),
    diagnostics: listed(diagnostics, finding),
  };
}
