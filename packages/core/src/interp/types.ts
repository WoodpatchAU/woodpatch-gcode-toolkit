// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

import type { ExpressionRules } from '../expr/rules.js';
import type { InterpreterRules } from './rules.js';
import type { Dialect } from '../dialect/profiles.js';
import type { Diagnostic } from '../syntax/types.js';

/** The axes the interpreter tracks. XYZ move the tool; ABC are tracked but not simulated. */
export const AXES = ['X', 'Y', 'Z', 'A', 'B', 'C'] as const;
export type Axis = (typeof AXES)[number];

/** A position on every tracked axis, in millimetres (ABC in degrees). */
export type Position = Readonly<Record<Axis, number>>;

export type Plane = 'XY' | 'ZX' | 'YZ';

/**
 * How a motion's feed is expressed (G94 / G93 / G95), converted to millimetres
 * where it's a length. `null` feed on a rapid: rapids run at the machine's rate,
 * which is Phase 5's business, not the program's.
 */
export type Feed =
  | { readonly mode: 'per-minute'; readonly mmPerMinute: number }
  | { readonly mode: 'inverse-time'; readonly perMinute: number }
  | { readonly mode: 'per-revolution'; readonly mmPerRevolution: number }
  /**
   * No F was ever given, and the controller runs the move anyway at a rate the
   * operator sets on the machine (Masso). Its time can't be known from the program.
   */
  | { readonly mode: 'unspecified' };

/**
 * What a preview can know about where a move really ends on the machine (the travel
 * check, ADR-0041). Positions are computed with every work offset the PROGRAM didn't
 * set taken as 0, and the operator's own offsets (G54 and so on), tool lengths and
 * cutter radii are unknown. So an endpoint is exact only up to an unknown shift per
 * axis, except on axes the program put somewhere known in machine terms.
 */
export interface TravelFrame {
  /**
   * Axes whose `to` is a known machine position: moved by G53, by a Masso G28/G30 to
   * a position the caller supplied, or under a work offset the caller supplied
   * (`workOffsets`); an incremental move keeps the axis's state.
   */
  readonly pinned: readonly Axis[];
  /**
   * Axes, not pinned, whose `to` is a WORK position: reached by a work move under some
   * offsets, its real place that position plus the operator's offset then in force
   * (unknown). Not the start position, nor a place a move to an unknown home or parking
   * position left the axis: those are just unknown. Absent: none (older producers).
   */
  readonly atWork?: readonly Axis[];
  /**
   * Per axis, an id for the unknown shift the endpoint carries (its real place is its
   * computed one plus that shift). Two unpinned endpoints with the same id on an axis
   * differ by exactly what their positions say. An absolute work move takes the shift of
   * the offsets in force, which gets a new id wherever they may change by an unknown
   * amount (a coordinate system change, a G10 to the active system, G92/G52 and their
   * cancels, a tool length change, a tool change); an incremental move keeps its
   * start's; the start position, and a return to an unknown home, have their own.
   */
  readonly ids: Readonly<Record<Axis, number>>;
  /**
   * Per axis, the WORK frame the endpoint is in: `ids` with tool length changes (M6,
   * M6.1, G43, a header G49) seen through. Under a tool length offset the programmed Z
   * is the tip's Z in the work frame, whichever tool is in, so endpoints with the same
   * `work` id compare in the work frame, assuming the machine's tool lengths are set
   * right. A G49 that cancels a length the program applied gives Z a frame of its own
   * until the next G43 (Z is then the spindle's reference point, not the tip), and
   * coordinate system changes, G10 to the active system, G92/G52 and G53 still give a
   * new one. The stock check (ADR-0054) reads this; the travel check reads `ids`.
   */
  readonly work: Readonly<Record<Axis, number>>;
  /**
   * Cutter compensation was on (G41/G42): the real path is offset by an unknown tool
   * radius in the plane, so this move's plane axes are uncertain either way.
   */
  readonly compensated?: Plane;
  /**
   * An arc whose centre isn't comparable with its ends: an absolute centre (G90.1) is in
   * the offsets' frame, and its ends weren't both in it. Its interior isn't checked.
   */
  readonly centreApart?: true;
}

/**
 * One thing the program makes the machine do, in execution order.
 *
 * Positions are MACHINE coordinates in millimetres (ADR-0019). `offset` is the total
 * work offset in force (coordinate system + G92/G52), so work coordinates are
 * `position - offset`. That lets G53, G10, G92 and coordinate-system changes compose
 * exactly, while a viewer can still draw in work coordinates.
 */
export type Step = StepKind & {
  /**
   * The subprogram file the step came from, as the program resolver named it; absent
   * for the main program. `line` is a line of that file.
   */
  readonly file?: string;
};

type StepKind =
  | {
      readonly kind: 'linear';
      readonly line: number;
      readonly rapid: boolean;
      readonly from: Position;
      readonly to: Position;
      readonly feed: Feed | null;
      readonly offset: Position;
      /** What's known of the endpoint on the machine. Absent: unknown. */
      readonly frame?: TravelFrame;
    }
  | {
      readonly kind: 'arc';
      readonly line: number;
      readonly from: Position;
      readonly to: Position;
      readonly plane: Plane;
      readonly clockwise: boolean;
      /**
       * Centre in machine coordinates, resolved for both I/J/K and R format (ADR-0022).
       * Only the plane's two axes are meaningful; the others are the start's.
       */
      readonly centre: Position;
      /** Radius at the start, in mm. */
      readonly radius: number;
      /**
       * Radius at the end, in mm. It differs from `radius` only when the controller
       * tolerated a mismatch: the tool then spirals, the radius changing evenly with angle.
       */
      readonly endRadius: number;
      /**
       * Signed sweep in radians, full turns included. Positive is counter-clockwise
       * seen from the plane's positive normal (G17 +Z, G18 +Y, G19 +X), turning from
       * the plane's first axis to its second (XY, ZX, YZ).
       */
      readonly sweep: number;
      /** Full turns from P (default 1). */
      readonly turns: number;
      readonly feed: Feed;
      readonly offset: Position;
      /** What's known of the endpoint on the machine. Absent: unknown. */
      readonly frame?: TravelFrame;
    }
  | { readonly kind: 'dwell'; readonly line: number; readonly seconds: number }
  | { readonly kind: 'tool-change'; readonly line: number; readonly tool: number | null }
  | {
      readonly kind: 'spindle';
      readonly line: number;
      readonly state: 'cw' | 'ccw' | 'off';
      readonly rpm: number | null;
      /** Set when the spindle stopped because of a tool change, not an M5. */
      readonly by?: 'tool-change';
    }
  | {
      readonly kind: 'coolant';
      readonly line: number;
      readonly mist: boolean;
      readonly flood: boolean;
    }
  | { readonly kind: 'pause'; readonly line: number; readonly optional: boolean }
  /**
   * Waiting for a machine input (Masso M66). Its time is unknown: up to the timeout,
   * or until the input changes. `skipLines` are the lines the controller skips if the
   * input condition is met; the preview draws them, as if it wasn't.
   */
  | {
      readonly kind: 'wait';
      readonly line: number;
      readonly input: number | null;
      readonly timeoutSeconds: number | null;
      readonly skipLines: number;
    }
  /** An operator message (Masso MSG line, LinuxCNC (MSG, …) comment). '' clears it. */
  | {
      readonly kind: 'message';
      readonly line: number;
      readonly text: string;
      readonly target: 'screen' | 'workshop' | 'both';
    }
  | { readonly kind: 'end'; readonly line: number; readonly by: 'M2' | 'M30' | 'M99' | '%' };

export interface InterpretOptions {
  /**
   * The controller the program is for (parcel 2e-1, ADR-0023): MASSO_G3, GENERIC or
   * LINUXCNC. `rules` and `interpreterRules` override its parts. Default: LinuxCNC 2.9.
   */
  readonly dialect?: Dialect;
  /** Expression rules (ADR-0018). Default: LINUXCNC_RULES. */
  readonly rules?: ExpressionRules;
  /** Controller-dependent interpreter behaviour (ADR-0019). Default: LINUXCNC_INTERPRETER_RULES. */
  readonly interpreterRules?: InterpreterRules;
  /** The block-delete ("optional skip") switch: when on, lines starting "/" are skipped. Default: on. */
  readonly blockDelete?: boolean;
  /** Machine position before the first line. Default: all zeros. */
  readonly start?: Partial<Position>;
  /**
   * The units in force before the program states any (G20/G21): the user's units
   * preference (operator decision, 2026-09-28). Default mm. Given explicitly, a program
   * that moves before stating its units also gets a warning (SEMANTIC_UNITS_ASSUMED),
   * since a controller would read it in whatever units IT defaults to.
   */
  readonly units?: 'mm' | 'inch';
  /**
   * Supplies a subprogram that lives in its own file (parcel 2c-3, ADR-0021): LinuxCNC
   * `o<name> call` (name lower-cased, e.g. "myfile" for myfile.ngc) or Masso
   * `M98 P<n>` (name "10" for 10.nc). Return the file's text, or undefined if there is
   * no such file. The core never reads files itself, so it runs the same in a browser
   * and on a server; the caller decides where subprograms come from. Must be
   * synchronous: fetch asynchronously beforehand if needed.
   */
  readonly resolveProgram?: (request: ProgramRequest) => string | undefined;
  /**
   * The machine's own positions, in machine coordinates (mm), for controllers that go
   * to them (Masso G28/G30, parcel 2e-2). Missing axes: `home` defaults to the machine
   * origin; an unknown `park` is reported and the move isn't drawn.
   */
  readonly machine?: {
    readonly home?: Partial<Position>;
    readonly park?: Partial<Position>;
  };
  /**
   * The operator's work offsets, when known (the travel check, ADR-0042): coordinate
   * system number (1-9 for G54-G59.3; 101-200 for Masso's G54.1 P1-P100; any other key
   * is ignored) to its offset in machine millimetres. A supplied axis makes absolute
   * moves on it under that system land at known machine positions. Systems or axes not
   * supplied stay unknown; the two are never mixed.
   *
   * **Contract:** supplying this at all, even `{}`, states that no G92 offset is in
   * force when the program starts. It doesn't make the stored G92 values known: they
   * persist on a controller, and G92.3 restores them.
   */
  readonly workOffsets?: Readonly<Record<number, Partial<Position>>>;
  /**
   * Whether a tool length offset is in force when the program starts (the travel
   * check). `'unknown'` (the default): one may be, from MDI or a controller that applies
   * it on a tool change, so Z positions stay unknown until the program cancels it (G49).
   * `'off'`: the caller knows there's none.
   */
  readonly toolLengthOffsetAtStart?: 'off' | 'unknown';
  /**
   * Whether a coordinate system rotation (G10 L2 ... R) may be in force when the program
   * starts (the travel check). `'none'` (the default) is a CONTRACT: the caller states
   * no rotation is left on the controller, as rotation isn't simulated. `'unknown'`: X
   * and Y moves are then never comparable, so no X/Y travel claim is made.
   */
  readonly coordinateRotationAtStart?: 'none' | 'unknown';
  /** Safety caps for untrusted input. Hitting one stops the run with an error. */
  readonly limits?: Partial<InterpretLimits>;
  /**
   * Called before each block that executes, with the modal state it runs under: the
   * state the controller is in at that line, whatever the text above it says. A
   * transform that reads modes from the text uses it to check that the run agrees
   * (review of toolkit #37: a subroutine runs in its caller's modes; a block-deleted
   * line may not run). Not called for skipped lines or O-word flow lines.
   */
  readonly onBlock?: (block: {
    readonly line: number;
    readonly file?: string;
    readonly state: ModalState;
  }) => void;
}

export interface ProgramRequest {
  readonly kind: 'o-word' | 'm98';
  readonly name: string;
}

/**
 * Resource limits, independent of any controller (ADR-0021). A controller's own limit
 * (e.g. call depth) says "this won't run on the machine"; these say "too large to
 * process", so a hostile or broken file cannot hang a server.
 */
export interface InterpretLimits {
  /** Loop iterations (while, do, repeat, M98 L) across the whole run. Default 1,000,000. */
  readonly maxLoopIterations: number;
  /** Blocks executed, counting each loop pass and canned-cycle repeat. Default 20,000,000. */
  readonly maxBlocks: number;
  /** Call nesting, whatever the dialect allows. Default 64. */
  readonly maxCallDepth: number;
  /**
   * Steps kept, each a few hundred bytes. This is what bounds memory: a loop can emit
   * many steps per iteration. Default 2,000,000 (aztec, a 224k-line job, needs 224k).
   */
  readonly maxSteps: number;
  /** Diagnostics kept; beyond this they're counted, not stored. Default 10,000. */
  readonly maxDiagnostics: number;
  /**
   * Pecks in one G73/G83 hole: ceil(depth / Q). Beyond it the line is refused, not
   * looped. A tiny Q (or one below the float resolution of the depth) would otherwise
   * never end. Default 10,000 (1 m deep at Q0.1).
   */
  readonly maxPecks: number;
}

/**
 * The interpreter's limits: counts, not time. Inside them the cost grows linearly with
 * the blocks run, so a caller running a program from someone it doesn't trust gives it
 * a worker with a deadline, as the server and the playground do.
 */
export const DEFAULT_LIMITS: InterpretLimits = Object.freeze({
  maxLoopIterations: 1_000_000,
  maxBlocks: 20_000_000,
  maxCallDepth: 64,
  maxSteps: 2_000_000,
  maxDiagnostics: 10_000,
  maxPecks: 10_000,
});

/** The modal state after the last line: useful for tests, editors and resuming. */
export interface ModalState {
  readonly motion: 'G0' | 'G1' | 'G2' | 'G3' | 'G80' | 'G73' | 'G81' | 'G82' | 'G83';
  readonly plane: Plane;
  readonly units: 'mm' | 'inch';
  readonly distance: 'absolute' | 'incremental';
  readonly arcDistance: 'absolute' | 'incremental';
  readonly feedMode: 'per-minute' | 'inverse-time' | 'per-revolution';
  /** 1-9: G54-G59.3. 101-200: G54.1 P1-P100 (Masso's extended offsets). */
  readonly coordinateSystem: number;
  readonly cutterCompensation: 'off' | 'left' | 'right';
  readonly toolLengthOffset: boolean;
  readonly retract: 'initial' | 'r-plane';
  /**
   * Whether a run of canned cycles is open: the level where it began (LinuxCNC
   * `cycle_il`) is set, and a G91 cycle's R is measured from it. A cycle line opens one;
   * only a line that runs a motion other than a cycle (G0-G3, G80, G38.x…) ends it.
   * A comment, a dwell, a line with only F or S, and G10/G28/G30/G52/G92 don't
   * (LinuxCNC 2.9 `convert_motion`, ADR-0020). Through `onBlock` it is the state as a
   * line STARTS: true there means the line continues a run that began earlier.
   */
  readonly cycleSeriesOpen: boolean;
  readonly pathControl: 'G61' | 'G61.1' | 'G64';
  readonly position: Position;
  /** Feed rate in mm/min, (inverse time: per minute; per rev: mm/rev), or null if never set. */
  readonly feedRate: number | null;
  readonly spindle: { readonly state: 'cw' | 'ccw' | 'off'; readonly rpm: number | null };
  readonly tool: number | null;
}

export interface InterpretResult {
  readonly steps: readonly Step[];
  /**
   * The interpreter's own findings, including expression-evaluation errors. Syntax
   * findings stay on the {@link Program} they came from; show both together.
   */
  readonly diagnostics: readonly Diagnostic[];
  readonly state: ModalState;
  /**
   * False when the run was cut short: a call to a missing subprogram, or a safety
   * limit (the error says which). The steps then stop where the run did, so whatever
   * judges the whole job (its end, the spindle at the end) has not seen all of it.
   */
  readonly completed: boolean;
}
