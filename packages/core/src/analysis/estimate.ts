// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

/**
 * The machining-time estimator (ADR-0043). The estimate feeds quotes, so it says what it
 * doesn't know rather than guessing: time it can't work out is listed as unknown, and
 * the estimate is then incomplete (never to be priced automatically).
 *
 * The model is trapezoidal (constant acceleration), as on Masso 5.13:
 * - each move's top speed is its feed, capped by every axis's maximum velocity projected
 *   onto the move, and for an arc by its centripetal limit sqrt(a * r);
 * - its acceleration is every axis's limit projected onto the move, the tightest;
 * - corners slow to GRBL's junction-deviation speed;
 * - a backward pass (every move can still stop where it must, and within the look-ahead)
 *   and a forward pass (every move accelerates from its entry) fix each junction's
 *   speed; each move's time is then closed-form;
 * - a block-rate floor: no move takes less than 1/blockRate s.
 *
 * Pure and deterministic: no clock, no randomness, sums in program order, and junction
 * speeds use only square roots (correctly rounded everywhere).
 */

import { PLANE_AXES, PLANE_NORMAL } from '../interp/planes.js';
import {
  AXES,
  type Axis,
  type InterpretResult,
  type Position,
  type Step,
  type TravelFrame,
} from '../interp/types.js';

/** One axis's limits: velocity per minute, acceleration per second squared. */
export interface EstimateAxis {
  /** mm/min (deg/min for A, B and C). */
  readonly maxVelocity: number;
  /** mm/s² (deg/s²). */
  readonly acceleration: number;
}

/**
 * The machine, as plain numbers. The server maps a validated machine record (ADR-0041)
 * onto this; core never reads the record itself.
 */
export interface EstimateMachine {
  /** X, Y and Z are required; a rotary axis a program moves without limits is unknown. */
  readonly axes: Readonly<Record<'X' | 'Y' | 'Z', EstimateAxis>> &
    Partial<Readonly<Record<'A' | 'B' | 'C', EstimateAxis>>>;
  /** mm/min. Absent: each axis's maxVelocity. */
  readonly rapidRate?: number;
  /**
   * How rapids move. 'coordinated': like a G1 at rapidRate, blended with its
   * neighbours. 'per-axis': each axis at its own speed, stopping at both ends.
   */
  readonly rapidModel: 'coordinated' | 'per-axis';
  /** Whether the rapid model was measured on the machine; if not, the estimate says so. */
  readonly rapidModelConfirmed: boolean;
  /** mm. GRBL's cornering model. */
  readonly junctionDeviation: number;
  /** Blocks per second the controller can process. Absent: no floor. */
  readonly blockRate?: number;
  /** Blocks of look-ahead, a positive integer. Absent: unlimited. */
  readonly lookahead?: number;
  readonly spinUpSeconds: number;
  readonly spinDownSeconds: number;
  readonly toolChangeSeconds: number;
  readonly programStartSeconds: number;
  /** Per M0: an assumed operator response. */
  readonly pauseSeconds: number;
  /** Null when the machine isn't calibrated: both factors are then 1. */
  readonly calibration: { readonly timeFactor: number; readonly accelFactor: number } | null;
  /**
   * Where a work position of 0 typically sits on the machine, per linear axis (machine
   * mm, the work offset and tool length together, as the controller applies them). Used
   * only for a move between a work position and one the program doesn't put in the
   * same frame (a G53 move, a home or parking position): without it, such a move's
   * length isn't known (`POSITION_UNKNOWN`). With it, the move is timed and the result
   * says the work offset was assumed (`workOffsetAssumed`).
   */
  readonly assumedWorkOffset?: Partial<Record<'X' | 'Y' | 'Z', number>>;
}

export interface EstimateOptions {
  /** Per M1 (optional stop). Default 0: optional stops usually run switched off. */
  readonly optionalStopSeconds?: number;
  /** Per spindle-speed change while it runs. Default 0: the controller's docs don't say it waits. */
  readonly speedChangeSeconds?: number;
}

/** Why some time isn't known. */
export type UnknownReason =
  | 'LINE_REFUSED'
  | 'FEED_UNSPECIFIED'
  | 'FEED_ZERO'
  | 'RPM_UNKNOWN'
  | 'WAIT_FOR_INPUT'
  | 'AXIS_NOT_DESCRIBED'
  /**
   * A move whose distance isn't known: between a work position and a machine one (G53,
   * a home or parking position) with no assumed work offset, to or from a position the
   * interpreter lost track of (an unknown home), or to a parking position not known.
   */
  | 'POSITION_UNKNOWN';

export interface EstimateUnknown {
  readonly line: number;
  readonly file?: string;
  readonly reason: UnknownReason;
}

export interface EstimateResult {
  /**
   * Integer milliseconds, rounded once from the unrounded sum: the figure to price from.
   * NULL when the estimate is incomplete, so a partial figure can't be priced by
   * accident (ADR-0043: an incomplete estimate is never priced automatically).
   */
  readonly totalMs: number | null;
  /** The time that IS known, complete or not (equal to totalMs when complete). */
  readonly knownMs: number;
  /** Motion at a programmed feed, and rapids. */
  readonly cutMs: number;
  readonly rapidMs: number;
  /** Spindle delays, tool changes, pauses, program start. */
  readonly eventMs: number;
  readonly dwellMs: number;
  /** Motion and dwell time per tool in the spindle (null: none yet). */
  readonly perTool: readonly { readonly tool: number | null; readonly ms: number }[];
  /** Time this estimate couldn't work out: it isn't in the totals. */
  readonly unknowns: readonly EstimateUnknown[];
  /** False whenever there are unknowns. An incomplete estimate is never priced automatically. */
  readonly complete: boolean;
  readonly calibrated: boolean;
  /**
   * True when some move was timed with `assumedWorkOffset` standing in for the work
   * offset: the total rests on that assumption, and a note names the axes.
   */
  readonly workOffsetAssumed: boolean;
  /** Assumptions a quote should show (e.g. "M1 optional stops counted as 0 s"). */
  readonly notes: readonly string[];
}

// ── Segments ─────────────────────────────────────────────────────────────

/** A move the planner plans through, or a fixed-time one it doesn't. */
interface Segment {
  readonly line: number;
  readonly file: string | undefined;
  readonly rapid: boolean;
  readonly tool: number | null;
  readonly length: number;
  /** Unit direction at the start and the end (they differ on an arc). */
  readonly u0: Float64Array;
  readonly u1: Float64Array;
  /** mm/s. */
  readonly vmax: number;
  /** mm/s². */
  readonly accel: number;
  /** Seconds, for a move whose time is fixed (inverse time, per-axis rapid): not planned. */
  readonly fixed: number | null;
  /** The planner must be at rest before this segment (a stop between). */
  stopBefore: boolean;
  /**
   * The program block (G-code move) it belongs to. An arc's pieces share one: look-ahead
   * and the block-rate floor count blocks, not pieces.
   */
  readonly block: number;
}

const DIM = AXES.length;
const EPS = 1e-12;

function vector(from: Position, to: Position): Float64Array {
  const d = new Float64Array(DIM);
  for (let i = 0; i < DIM; i++) d[i] = to[AXES[i] as Axis] - from[AXES[i] as Axis];
  return d;
}

function norm(d: Float64Array): number {
  let s = 0;
  for (let i = 0; i < DIM; i++) s += (d[i] as number) * (d[i] as number);
  return Math.sqrt(s);
}

/**
 * Seconds for one move of length L from v0 to v1 (both reachable), top speed vmax,
 * acceleration a: a trapezoid, or a triangle when vmax isn't reached.
 */
export function segmentTime(L: number, v0: number, v1: number, vmax: number, a: number): number {
  if (L <= 0) return 0;
  const peak2 = (2 * a * L + v0 * v0 + v1 * v1) / 2;
  if (peak2 <= vmax * vmax) {
    const peak = Math.sqrt(peak2);
    return (peak - v0) / a + (peak - v1) / a;
  }
  const accelDist = (vmax * vmax - v0 * v0) / (2 * a);
  const decelDist = (vmax * vmax - v1 * v1) / (2 * a);
  return (vmax - v0) / a + (vmax - v1) / a + (L - accelDist - decelDist) / vmax;
}

/**
 * GRBL's junction-deviation speed (mm/s) between two unit directions: the speed at which
 * a circle of deviation `delta`, tangent to both moves, is taken at acceleration `a`.
 * Straight on is uncapped; a reversal is 0.
 */
export function junctionSpeed(
  u1: Float64Array,
  u2: Float64Array,
  a: number,
  delta: number,
): number {
  let dot = 0;
  for (let i = 0; i < DIM; i++) dot += (u1[i] as number) * (u2[i] as number);
  const cos = Math.min(1, Math.max(-1, -dot));
  const s = Math.sqrt((1 - cos) / 2); // sin(theta/2), theta the angle between the reversed first and the second
  if (s >= 1 - EPS) return Infinity;
  if (s <= EPS) return 0;
  return Math.sqrt((a * delta * s) / (1 - s));
}

// ── The estimate ─────────────────────────────────────────────────────────

/** Refuses machine numbers that would make the estimate meaningless (NaN, Infinity). */
function checkMachine(machine: EstimateMachine, options: EstimateOptions): void {
  const fail = (what: string): never => {
    throw new RangeError(`EstimateMachine: ${what}`);
  };
  const positive = (v: number | undefined, what: string): void => {
    if (v !== undefined && !(Number.isFinite(v) && v > 0))
      fail(`${what} must be a finite number above 0`);
  };
  const nonNegative = (v: number | undefined, what: string): void => {
    if (v !== undefined && !(Number.isFinite(v) && v >= 0))
      fail(`${what} must be a finite number, 0 or more`);
  };
  // A JavaScript caller can leave out what the type requires: name the field, rather
  // than fail later with "the estimate is not finite" (review of #72).
  const required = (v: unknown, what: string): void => {
    if (v === undefined) fail(`${what} is required`);
  };
  for (const a of ['X', 'Y', 'Z'] as const) required(machine.axes[a], `axes.${a}`);
  for (const [a, lim] of Object.entries(machine.axes)) {
    if (lim === undefined) continue;
    required(lim.maxVelocity, `${a}.maxVelocity`);
    required(lim.acceleration, `${a}.acceleration`);
    positive(lim.maxVelocity, `${a}.maxVelocity`);
    positive(lim.acceleration, `${a}.acceleration`);
  }
  positive(machine.rapidRate, 'rapidRate');
  // A mistyped model ('peraxis') would otherwise run as coordinated, and say complete.
  if (machine.rapidModel !== 'coordinated' && machine.rapidModel !== 'per-axis')
    fail("rapidModel must be 'coordinated' or 'per-axis'");
  if (typeof machine.rapidModelConfirmed !== 'boolean')
    fail('rapidModelConfirmed must be true or false');
  for (const k of [
    'junctionDeviation',
    'spinUpSeconds',
    'spinDownSeconds',
    'toolChangeSeconds',
    'programStartSeconds',
    'pauseSeconds',
    'calibration',
  ] as const)
    required(machine[k], k);
  nonNegative(machine.junctionDeviation, 'junctionDeviation');
  positive(machine.blockRate, 'blockRate');
  if (
    machine.lookahead !== undefined &&
    !(Number.isSafeInteger(machine.lookahead) && machine.lookahead >= 1)
  )
    fail('lookahead must be a whole number of blocks, 1 or more (absent: unlimited)');
  nonNegative(machine.spinUpSeconds, 'spinUpSeconds');
  nonNegative(machine.spinDownSeconds, 'spinDownSeconds');
  nonNegative(machine.toolChangeSeconds, 'toolChangeSeconds');
  nonNegative(machine.programStartSeconds, 'programStartSeconds');
  nonNegative(machine.pauseSeconds, 'pauseSeconds');
  for (const [a, v] of Object.entries(machine.assumedWorkOffset ?? {}))
    if (!['X', 'Y', 'Z'].includes(a) || !(v === undefined || Number.isFinite(v)))
      fail(`assumedWorkOffset.${a} must be X, Y or Z, a finite number of mm`);
  if (machine.calibration !== null) {
    positive(machine.calibration.timeFactor, 'calibration.timeFactor');
    positive(machine.calibration.accelFactor, 'calibration.accelFactor');
  }
  nonNegative(options.optionalStopSeconds, 'optionalStopSeconds');
  nonNegative(options.speedChangeSeconds, 'speedChangeSeconds');
}

/**
 * Estimates how long the machine takes to run a program. Pass the whole result of
 * `interpret`: a line it refused (an error) is time this estimate can't account for, so
 * each one is listed as an unknown and the estimate is incomplete. Given bare steps, the
 * caller vouches there were no errors.
 */
export function estimateTime(
  input: readonly Step[] | Pick<InterpretResult, 'steps' | 'diagnostics'>,
  machine: EstimateMachine,
  options: EstimateOptions = {},
): EstimateResult {
  const steps = 'steps' in input ? input.steps : input;
  // Validated here too: this is a public export, whatever the caller's mapping did.
  checkMachine(machine, options);
  const accelFactor = machine.calibration?.accelFactor ?? 1;
  const timeFactor = machine.calibration?.timeFactor ?? 1;
  const optionalStop = options.optionalStopSeconds ?? 0;
  const speedChange = options.speedChangeSeconds ?? 0;
  const notes: string[] = [];
  const unknowns: EstimateUnknown[] = [];
  const axisLimit = (a: Axis): EstimateAxis | undefined =>
    (machine.axes as Partial<Record<Axis, EstimateAxis>>)[a];

  // Seconds by category, and per tool, summed in program order.
  let cut = 0;
  let rapid = 0;
  let event = machine.programStartSeconds;
  let dwell = 0;
  const perTool = new Map<number | null, number>();
  const toolAdd = (tool: number | null, s: number): void => {
    perTool.set(tool, (perTool.get(tool) ?? 0) + s);
  };
  let pausesM0 = 0;
  let pausesM1 = 0;
  let speedChanges = 0;

  let tool: number | null = null;
  let spindleOn = false;
  let rpm: number | null = null;
  let segments: Segment[] = [];
  let block = 0; // the program block each segment belongs to
  let stopPending = true; // the program starts at rest

  const unknown = (step: Step, reason: UnknownReason): void => {
    unknowns.push({
      line: step.line,
      ...(step.file !== undefined ? { file: step.file } : {}),
      reason,
    });
  };
  if ('diagnostics' in input) {
    for (const d of input.diagnostics) {
      // A parking position not known: the move there isn't a step at all.
      if (d.code === 'SEMANTIC_PARK_UNKNOWN') {
        unknowns.push({
          line: d.line,
          ...(d.file !== undefined ? { file: d.file } : {}),
          reason: 'POSITION_UNKNOWN',
        });
        continue;
      }
      if (d.severity !== 'error') continue;
      unknowns.push({
        line: d.line,
        ...(d.file !== undefined ? { file: d.file } : {}),
        reason: 'LINE_REFUSED',
      });
    }
  }

  const add = (planned: readonly [Segment, number][]): void => {
    for (const [s, seconds] of planned) {
      if (s.rapid) rapid += seconds;
      else cut += seconds;
      toolAdd(s.tool, seconds);
    }
  };
  /** The speed the planned moves left the machine at: the start of the unplanned ones. */
  const carry = { v: 0 };
  /** When to try planning part of the run next: after a try that can't, not until it doubles. */
  let nextTry = PLANNING.window;
  /** Plans the run of segments since the last flush, adding their time. */
  const flush = (): void => {
    if (segments.length === 0) return;
    add(planChain(segments, machine, carry.v));
    segments = [];
    carry.v = 0; // planned to rest
    nextTry = PLANNING.window;
  };
  /**
   * Plans the first part of a long run with no stop in it, so the segments kept stay
   * bounded (a million short arcs, each up to 1,800 pieces, are otherwise all held).
   * Exact: the plan of the window treats its end as a stop, which can only lower a
   * junction's speed where the moves after that junction are too short to stop in from
   * the fastest speed in the window. Only the junctions before that point are committed,
   * at a block boundary (the block-rate floor is per block), and the speed at the last
   * one carries into the rest.
   */
  const flushSome = (): void => {
    nextTry = Math.max(PLANNING.window, 2 * segments.length);
    let fastest = 0;
    for (const sg of segments) if (sg.fixed === null) fastest = Math.max(fastest, sg.vmax);
    const need = fastest * fastest;
    if (!Number.isFinite(need)) return;
    let room = 0; // 2 * accel * length after junction c, to the window's end
    let c = segments.length;
    while (c > 0 && room < need) {
      c--;
      const sg = segments[c] as Segment;
      room += sg.fixed === null ? 2 * sg.accel * sg.length : 0;
    }
    if (room < need) return; // too short to stop in: keep collecting
    while (c > 0 && (segments[c] as Segment).block === (segments[c - 1] as Segment).block) c--;
    if (c === 0) return;
    add(planChain(segments, machine, carry.v, c, carry));
    segments = segments.slice(c);
    nextTry = Math.max(PLANNING.window, 2 * segments.length);
    PLANNING.parts++;
  };
  /**
   * A stop: the planner is at rest before the next move, so the moves so far are
   * planned now (a stop is a hard zero anyway). Their time is then added in program
   * order, before whatever the stop adds.
   */
  const stop = (): void => {
    stopPending = true;
    flush();
  };

  // The end of the last move: where the next one starts, in what frame (null: the start).
  let last: { frame: TravelFrame | undefined; offset: Position } | null = null;
  /** Per axis, the work offset in force when the axis last arrived where it is. */
  const arrival: Record<Axis, number> = { X: 0, Y: 0, Z: 0, A: 0, B: 0, C: 0 };
  const assumedAxes = new Set<Axis>();
  let assumedMoves = 0;

  for (const step of steps) {
    switch (step.kind) {
      case 'linear':
      case 'arc': {
        const placed = place(step, last, arrival, machine.assumedWorkOffset, assumedAxes);
        for (const a of AXES) {
          const s0 = last?.frame;
          const s1 = step.frame;
          if (
            step.to[a] !== step.from[a] ||
            !s0 ||
            !s1 ||
            s0.ids[a] !== s1.ids[a] ||
            s0.pinned.includes(a) !== s1.pinned.includes(a)
          )
            arrival[a] = step.offset[a];
        }
        last = { frame: step.frame, offset: step.offset };
        if (placed === null) {
          unknown(step, 'POSITION_UNKNOWN');
          stop();
          continue;
        }
        if (placed !== step) assumedMoves++;
        // A per-rev feed needs a turning spindle: stopped, its last speed doesn't count.
        const rpmNow = spindleOn ? rpm : null;
        const segs = segmentOf(
          placed,
          machine,
          axisLimit,
          accelFactor,
          rpmNow,
          tool,
          block,
          unknown,
        );
        if (segs === null) {
          stop();
          continue;
        }
        if (segs === 'empty') continue;
        block++;
        for (const seg of segs) {
          seg.stopBefore = stopPending;
          stopPending = seg.fixed !== null; // a fixed-time move ends at rest
          if (seg.fixed !== null) seg.stopBefore = true;
          segments.push(seg);
        }
        if (segments.length >= nextTry) flushSome();
        break;
      }
      case 'dwell':
        stop();
        dwell += step.seconds;
        toolAdd(tool, step.seconds);
        break;
      case 'tool-change':
        stop();
        event += machine.toolChangeSeconds;
        tool = step.tool;
        break;
      case 'spindle': {
        stop();
        const on = step.state !== 'off';
        if (on && !spindleOn) event += machine.spinUpSeconds;
        else if (!on && spindleOn) event += machine.spinDownSeconds;
        else if (on && spindleOn && step.rpm !== null && step.rpm !== rpm) {
          event += speedChange;
          speedChanges++;
        }
        spindleOn = on;
        if (step.rpm !== null) rpm = step.rpm;
        break;
      }
      case 'pause':
        stop();
        if (step.optional) {
          event += optionalStop;
          pausesM1++;
        } else {
          event += machine.pauseSeconds;
          pausesM0++;
        }
        break;
      case 'wait':
        stop();
        unknown(step, 'WAIT_FOR_INPUT');
        break;
      case 'coolant':
        // Controllers synchronise on coolant changes (GRBL does): motion stops.
        stop();
        break;
      case 'message':
        break;
      case 'end':
        stop();
        break;
    }
  }
  flush();

  if (!machine.rapidModelConfirmed)
    notes.push(`rapids modelled as ${machine.rapidModel}, not yet measured on this machine`);
  if (machine.calibration === null) notes.push('the machine is not calibrated');
  if (assumedMoves > 0) {
    const at = [...assumedAxes]
      .sort()
      .map((a) => `${a} ${machine.assumedWorkOffset?.[a as 'X' | 'Y' | 'Z']}`)
      .join(', ');
    notes.push(
      `${assumedMoves} move(s) between work and machine positions timed with the work zero assumed at machine ${at} mm`,
    );
  }
  if (pausesM1 > 0)
    notes.push(`${pausesM1} optional stop(s) (M1) counted as ${optionalStop} s each`);
  if (speedChanges > 0)
    notes.push(`${speedChanges} spindle speed change(s) counted as ${speedChange} s each`);
  if (pausesM0 > 0)
    notes.push(`${pausesM0} pause(s) (M0) counted as ${machine.pauseSeconds} s each`);

  const ms = (s: number): number => Math.floor(s * timeFactor * 1000 + 0.5);
  const known = ms(cut + rapid + event + dwell);
  // Validated inputs give finite times; never report a non-finite one as known.
  if (!Number.isFinite(known)) throw new RangeError('estimateTime: the estimate is not finite');
  const complete = unknowns.length === 0;
  return {
    totalMs: complete ? known : null,
    knownMs: known,
    cutMs: ms(cut),
    rapidMs: ms(rapid),
    eventMs: ms(event),
    dwellMs: ms(dwell),
    perTool: [...perTool].map(([t, s]) => ({ tool: t, ms: ms(s) })),
    unknowns,
    complete,
    calibrated: machine.calibration !== null,
    workOffsetAssumed: assumedMoves > 0,
    notes,
  };
}

/**
 * A move as the estimate times it, or null when its length isn't known. Its ends are
 * compared axis by axis in the frames the interpreter stamped (TravelFrame):
 * - both pinned (machine positions), or both work positions (in any work frame: a
 *   coordinate system change between them is timed with the program's own offsets): as
 *   written;
 * - from the start position (frame id 0): as written, the start being where the
 *   program's numbers put it, as always;
 * - otherwise the distance depends on an offset this estimate doesn't know. With an
 *   assumed work offset for the axis, a work position is placed at `to - offset +
 *   assumed` and a pinned one where it is, and the move is timed between them (lines
 *   only: an arc across frames is unknown). Anything else is unknown.
 */
function place(
  step: Extract<Step, { kind: 'linear' | 'arc' }>,
  last: { frame: TravelFrame | undefined; offset: Position } | null,
  arrival: Readonly<Record<Axis, number>>,
  assumed: EstimateMachine['assumedWorkOffset'],
  assumedAxes: Set<Axis>,
): Extract<Step, { kind: 'linear' | 'arc' }> | null {
  const end = step.frame;
  if (!end) return step; // a producer that stamps no frames: nothing to compare
  const start = last?.frame;
  if (last && !start) return step;
  const apart: Axis[] = [];
  for (const a of AXES) {
    const p0 = start ? start.pinned.includes(a) : false;
    const p1 = end.pinned.includes(a);
    if (p0 && p1) continue;
    if (!p0 && (start ? start.ids[a] : 0) === 0) continue; // from the start position
    if (!p0 && !p1 && start) {
      // Two work positions: timed with the program's own offsets, even across a
      // coordinate system change (as always). One the interpreter lost track of (an
      // unknown home) is unknown, unless the axis hasn't moved since.
      if (start.work[a] === end.work[a]) continue;
      if (start.atWork?.includes(a) && end.atWork?.includes(a)) continue;
    }
    apart.push(a);
  }
  if (apart.length === 0) return step;
  if (step.kind !== 'linear' || !assumed || !start || !last) return null;
  const from = { ...step.from };
  const to = { ...step.to };
  for (const a of apart) {
    const v = a === 'X' || a === 'Y' || a === 'Z' ? assumed[a] : undefined;
    if (v === undefined) return null;
    const at = (f: TravelFrame, p: Position, offset: Position): number | null =>
      f.pinned.includes(a) ? p[a] : f.atWork?.includes(a) ? p[a] - offset[a] + v : null;
    const f0 = at(start, step.from, arrival);
    const f1 = at(end, step.to, step.offset);
    if (f0 === null || f1 === null) return null;
    from[a] = f0;
    to[a] = f1;
  }
  for (const a of apart) assumedAxes.add(a);
  return { ...step, from, to };
}

/**
 * Arcs are planned in pieces of at most this sweep (ADR-0043, amended): each piece has
 * its own limits, so an arc runs fast where its fast axis carries it and slows only
 * where a slow one does. Degrees, because the error in a piece's limits depends only on
 * the angle it sweeps, never on the radius. Each piece takes its worst case, so the
 * estimate converges from above: on a G18 roundover stroke (R35, 88 degrees, F5400, a
 * slow Z), 5-degree pieces are 1.8% over 0.1-degree chords, 2-degree 0.7%, 1-degree
 * 0.3% (the tests pin the 2-degree figure).
 */
export const ARC_PIECE_DEGREES = 2;
/** At most this many pieces per arc (a 10-turn helix); past it, the pieces grow. */
const ARC_MAX_PIECES = 1800;

/**
 * Segments collected before a long run without a stop is planned in part. Internal,
 * not exported by the package: a test sets it small to check that planning in windows
 * gives the same time as planning whole.
 */
export const PLANNING = { window: 100_000, parts: 0 };

/** The largest |sin| over [lo, hi]: 1 if the interval holds a peak, else an end's. */
function maxAbsSin(lo: number, hi: number): number {
  if (Math.ceil((lo - Math.PI / 2) / Math.PI) <= Math.floor((hi - Math.PI / 2) / Math.PI)) return 1;
  return Math.max(Math.abs(Math.sin(lo)), Math.abs(Math.sin(hi)));
}

/** The largest |cos| over [lo, hi]: 1 if the interval holds a peak, else an end's. */
function maxAbsCos(lo: number, hi: number): number {
  if (Math.ceil(lo / Math.PI) <= Math.floor(hi / Math.PI)) return 1;
  return Math.max(Math.abs(Math.cos(lo)), Math.abs(Math.cos(hi)));
}

/**
 * The share of an arc piece's speed and of its centripetal acceleration that each axis
 * carries, maxed over the piece (so a piece's limits are never optimistic anywhere in
 * it). Angles are measured from the plane's first axis towards its second. `f` is the
 * in-plane part of the speed (1 for a flat arc, less on a helix).
 * Exported for the tests, which check it against sampling.
 */
export function arcPieceShares(
  lo: number,
  hi: number,
  f: number,
): {
  readonly tangent: readonly [number, number];
  readonly normal: readonly [number, number];
} {
  // The tangent is (-sin, cos) and the normal (towards the centre) is (-cos, -sin).
  return {
    tangent: [f * maxAbsSin(lo, hi), f * maxAbsCos(lo, hi)],
    normal: [maxAbsCos(lo, hi), maxAbsSin(lo, hi)],
  };
}

/** The feed as a speed (mm/s), a fixed time, or null (recorded as unknown). */
function feedOf(
  step: Extract<Step, { kind: 'linear' | 'arc' }>,
  rpm: number | null,
  unknown: (s: Step, r: UnknownReason) => void,
): { readonly v: number } | { readonly fixed: number } | null {
  const feed = step.feed;
  if (feed === null || feed.mode === 'unspecified') {
    unknown(step, 'FEED_UNSPECIFIED');
    return null;
  }
  let v: number;
  if (feed.mode === 'inverse-time') {
    if (!(feed.perMinute > 0)) {
      unknown(step, 'FEED_ZERO');
      return null;
    }
    return { fixed: 60 / feed.perMinute };
  } else if (feed.mode === 'per-revolution') {
    if (rpm === null || !(rpm > 0)) {
      unknown(step, 'RPM_UNKNOWN');
      return null;
    }
    v = (feed.mmPerRevolution * rpm) / 60;
  } else {
    v = feed.mmPerMinute / 60;
  }
  if (!(v > 0)) {
    unknown(step, 'FEED_ZERO');
    return null;
  }
  return { v };
}

/**
 * The segments for a motion step (one, or an arc's pieces), 'empty' for a zero-length
 * one, or null if its time is unknown. All of them carry the step's block number.
 */
function segmentOf(
  step: Extract<Step, { kind: 'linear' | 'arc' }>,
  machine: EstimateMachine,
  axisLimit: (a: Axis) => EstimateAxis | undefined,
  accelFactor: number,
  rpm: number | null,
  tool: number | null,
  block: number,
  unknown: (s: Step, r: UnknownReason) => void,
): Segment[] | 'empty' | null {
  if (step.kind === 'arc')
    return arcSegments(step, axisLimit, accelFactor, rpm, tool, block, unknown);

  const d = vector(step.from, step.to);
  const length = norm(d);
  if (length < EPS) return 'empty';
  const u0 = d.map((x) => x / length);

  // Per-axis limits projected onto the move: each axis's share is its component of the
  // direction, and the tightest limit wins.
  let vAxis = Infinity;
  let aAxis = Infinity;
  for (let i = 0; i < DIM; i++) {
    const sh = Math.abs(u0[i] as number);
    if (sh < EPS) continue;
    const lim = axisLimit(AXES[i] as Axis);
    if (!lim) {
      unknown(step, 'AXIS_NOT_DESCRIBED');
      return null;
    }
    vAxis = Math.min(vAxis, lim.maxVelocity / 60 / sh);
    aAxis = Math.min(aAxis, (lim.acceleration * accelFactor) / sh);
  }

  const base = {
    line: step.line,
    file: step.file,
    tool,
    block,
    length,
    u0,
    u1: u0,
    accel: aAxis,
    stopBefore: false,
  };

  if (step.rapid) {
    if (machine.rapidModel === 'per-axis') {
      // Each axis at its own speed, from rest to rest: the slowest decides.
      let t = 0;
      for (let i = 0; i < DIM; i++) {
        const dist = Math.abs(d[i] as number);
        if (dist < EPS) continue;
        const lim = axisLimit(AXES[i] as Axis);
        if (!lim) {
          unknown(step, 'AXIS_NOT_DESCRIBED');
          return null;
        }
        t = Math.max(
          t,
          segmentTime(dist, 0, 0, lim.maxVelocity / 60, lim.acceleration * accelFactor),
        );
      }
      return [{ ...base, rapid: true, vmax: Infinity, fixed: t }];
    }
    const rate = machine.rapidRate !== undefined ? machine.rapidRate / 60 : Infinity;
    return [{ ...base, rapid: true, vmax: Math.min(rate, vAxis), fixed: null }];
  }

  const feed = feedOf(step, rpm, unknown);
  if (feed === null) return null;
  if ('fixed' in feed) return [{ ...base, rapid: false, vmax: Infinity, fixed: feed.fixed }];
  return [{ ...base, rapid: false, vmax: Math.min(feed.v, vAxis), fixed: null }];
}

/**
 * An arc as pieces of at most ARC_PIECE_DEGREES. Each piece's speed cap and acceleration
 * come from the axes' shares of its TANGENT, maxed over the piece; its centripetal cap,
 * sqrt(a * r), from their shares of its NORMAL, since the centripetal acceleration acts
 * towards the centre (on a G18 arc's near-level end the tangent is on X but the load is
 * on Z). Each axis's full acceleration bounds each kind on its own; they aren't summed,
 * as the controller plans them separately. Pieces of one arc meet tangentially, so the
 * planner puts no corner between them. A helix shares its rise out evenly.
 */
function arcSegments(
  step: Extract<Step, { kind: 'arc' }>,
  axisLimit: (a: Axis) => EstimateAxis | undefined,
  accelFactor: number,
  rpm: number | null,
  tool: number | null,
  block: number,
  unknown: (s: Step, r: UnknownReason) => void,
): Segment[] | 'empty' | null {
  const [a1, a2] = PLANE_AXES[step.plane];
  const normal = PLANE_NORMAL[step.plane];
  const i1 = AXES.indexOf(a1);
  const i2 = AXES.indexOf(a2);
  const iN = AXES.indexOf(normal);
  const planarAll = (Math.abs(step.sweep) * (step.radius + step.endRadius)) / 2;
  const dnAll = step.to[normal] - step.from[normal];
  if (Math.sqrt(planarAll * planarAll + dnAll * dnAll) < EPS) return 'empty';

  const lims: (EstimateAxis | undefined)[] = [axisLimit(a1), axisLimit(a2), axisLimit(normal)];
  if (!lims[0] || !lims[1] || (Math.abs(dnAll) >= EPS && !lims[2])) {
    unknown(step, 'AXIS_NOT_DESCRIBED');
    return null;
  }
  const [l1, l2, lN] = lims;

  const feed = feedOf(step, rpm, unknown);
  if (feed === null) return null;

  const theta0 = Math.atan2(step.from[a2] - step.centre[a2], step.from[a1] - step.centre[a1]);
  const sign = step.sweep >= 0 ? 1 : -1;
  const radiusAt = (t: number): number => step.radius + (step.endRadius - step.radius) * t;
  const n =
    'fixed' in feed
      ? 1 // a fixed-time move isn't planned: one piece
      : Math.min(
          ARC_MAX_PIECES,
          Math.max(1, Math.ceil(Math.abs(step.sweep) / ((ARC_PIECE_DEGREES * Math.PI) / 180))),
        );
  const dTheta = step.sweep / n;
  const dn = dnAll / n;

  const out: Segment[] = [];
  for (let k = 0; k < n; k++) {
    const ta = theta0 + dTheta * k;
    const tb = theta0 + dTheta * (k + 1);
    const planar = (Math.abs(dTheta) * (radiusAt(k / n) + radiusAt((k + 1) / n))) / 2;
    const length = Math.sqrt(planar * planar + dn * dn);
    if (length < EPS) continue;
    const f = planar / length;
    const tangent = (theta: number): Float64Array => {
      const u = new Float64Array(DIM);
      u[i1] = -Math.sin(theta) * sign * f;
      u[i2] = Math.cos(theta) * sign * f;
      u[iN] = dn / length;
      return u;
    };
    const base = {
      line: step.line,
      file: step.file,
      tool,
      block,
      length,
      u0: tangent(ta),
      u1: tangent(tb),
      rapid: false,
      stopBefore: false,
    };
    if ('fixed' in feed) {
      out.push({ ...base, accel: Infinity, vmax: Infinity, fixed: feed.fixed });
      continue;
    }
    const sh = arcPieceShares(Math.min(ta, tb), Math.max(ta, tb), f);
    const along = Math.abs(dn) / length;
    let vAxis = Infinity;
    let aTan = Infinity;
    let aCent = Infinity;
    const take = (lim: EstimateAxis, tShare: number, nShare: number): void => {
      const a = lim.acceleration * accelFactor;
      if (tShare >= EPS) {
        vAxis = Math.min(vAxis, lim.maxVelocity / 60 / tShare);
        aTan = Math.min(aTan, a / tShare);
      }
      // The centripetal acceleration is (f v)^2 / r, towards the centre: in the plane.
      if (nShare >= EPS) aCent = Math.min(aCent, a / (nShare * f * f));
    };
    take(l1 as EstimateAxis, sh.tangent[0], sh.normal[0]);
    take(l2 as EstimateAxis, sh.tangent[1], sh.normal[1]);
    if (along >= EPS) take(lN as EstimateAxis, along, 0);
    const r = Math.min(radiusAt(k / n), radiusAt((k + 1) / n));
    const vmax = Math.min(feed.v, vAxis, Math.sqrt(aCent * r));
    out.push({ ...base, accel: aTan, vmax, fixed: null });
  }
  return out.length > 0 ? out : 'empty';
}

/**
 * Plans a list of segments in program order: junction speeds, then the backward and
 * forward passes, then each segment's time. Returns each segment with its seconds.
 */
function planChain(
  list: readonly Segment[],
  machine: EstimateMachine,
  /** The speed at the first junction: 0 at rest, or carried from a part planned before. */
  v0 = 0,
  /** How many segments to give times for; the rest are only look-ahead. */
  commit = list.length,
  /** Receives the speed at junction `commit`. */
  carried?: { v: number },
): [Segment, number][] {
  const n = list.length;
  const out: [Segment, number][] = [];
  // v[j]: the speed at junction j, before segment j (v[n] is the end, at rest).
  const v = new Float64Array(n + 1);
  const cap = new Float64Array(n + 1);
  cap[0] = v0;
  cap[n] = 0;
  for (let j = 1; j < n; j++) {
    const prev = list[j - 1] as Segment;
    const cur = list[j] as Segment;
    if (cur.stopBefore || prev.fixed !== null || cur.fixed !== null) {
      cap[j] = 0;
      continue;
    }
    const a = Math.min(prev.accel, cur.accel);
    cap[j] = Math.min(
      junctionSpeed(prev.u1, cur.u0, a, machine.junctionDeviation),
      prev.vmax,
      cur.vmax,
    );
  }
  if ((list[0] as Segment).stopBefore) cap[0] = 0;

  // Look-ahead: the machine must be able to stop by the end of the next L segments,
  // honouring every junction cap among them. Unrolled, that backward pass from rest is
  //   v_j^2 <= min( P_end, min over k in (j, end) of (cap_k^2 + P_k) ) - P_j,
  // with P the prefix sums of 2*a*length and end = j + L (at rest there). The global
  // backward pass below already gives min over ALL k > j of (cap_k^2 + P_k) - P_j, and a
  // junction beyond the window can't beat P_end (cap_k^2 + P_k >= P_k >= P_end). So the
  // window adds just one bound, v_j^2 <= P_end - P_j, and the plan is exact, in O(n).
  // (A differential test checks this against an O(n * L) backward pass per junction.)
  const L = machine.lookahead;
  if (L !== undefined) {
    const P = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const s = list[i] as Segment;
      P[i + 1] = (P[i] as number) + (s.fixed === null ? 2 * s.accel * s.length : 0);
    }
    // The window is L BLOCKS from junction j's block: an arc's pieces are one block.
    let end = 0;
    for (let j = 1; j < n; j++) {
      const until = (list[j] as Segment).block + L;
      if (end < j) end = j;
      while (end < n && (list[end] as Segment).block < until) end++;
      const stopWithin = Math.sqrt(Math.max(0, (P[end] as number) - (P[j] as number)));
      cap[j] = Math.min(cap[j] as number, stopWithin);
    }
  }

  // Backward pass: each junction can still slow to the next within the segment.
  v[n] = 0;
  for (let j = n - 1; j >= 0; j--) {
    const s = list[j] as Segment;
    const next = v[j + 1] as number;
    const reach = s.fixed === null ? Math.sqrt(next * next + 2 * s.accel * s.length) : 0;
    v[j] = Math.min(cap[j] as number, reach);
  }
  // Forward pass: each junction is reachable from the previous one.
  for (let j = 0; j < n; j++) {
    const s = list[j] as Segment;
    const prev = v[j] as number;
    const reach = s.fixed === null ? Math.sqrt(prev * prev + 2 * s.accel * s.length) : 0;
    v[j + 1] = Math.min(v[j + 1] as number, reach);
  }

  // The block-rate floor is per BLOCK: an arc's pieces together take at least 1/blockRate,
  // any shortfall added to its last piece, so a long arc isn't slowed piece by piece.
  const floor =
    machine.blockRate !== undefined && machine.blockRate > 0 ? 1 / machine.blockRate : 0;
  let blockTime = 0;
  for (let j = 0; j < commit; j++) {
    const s = list[j] as Segment;
    let t =
      s.fixed !== null
        ? s.fixed
        : segmentTime(s.length, v[j] as number, v[j + 1] as number, s.vmax, s.accel);
    blockTime += t;
    const last = j === n - 1 || (list[j + 1] as Segment).block !== s.block;
    if (last) {
      if (blockTime < floor) t += floor - blockTime;
      blockTime = 0;
    }
    out.push([s, t]);
  }
  if (carried) carried.v = v[commit] as number;
  return out;
}
