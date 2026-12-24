// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

/**
 * Stock, and the moves that would crash into it (ADR-0054).
 *
 * The operator describes the stock on the table as shapes in the program's starting
 * work frame: positions as interpreted with no work offsets supplied, which are G54's
 * (the usual work zero). The stock is fixed to the table, and how a G55, G92 or G53
 * position relates to G54 isn't known, so a move ending in any other frame isn't
 * judged: one info diagnostic counts those rapids. Nor is a position on an axis the
 * program hasn't commanded yet (the interpreter assumes 0 there).
 *
 * A tool length change (M6, M6.1, G43, a header G49) doesn't set a move apart. Under a
 * tool length offset the programmed Z is the TIP's Z in the work frame, whichever tool
 * is in, and the tip in the work frame is what this compares with the stock. That
 * ASSUMES the tool lengths are set correctly on the machine: a wrong one is a crash
 * this can't see. But a G49 that CANCELS a length the program applied leaves Z at the
 * spindle's reference point, with the tip lower by the tool's length: from there until
 * the next G43, rapids aren't judged.
 *
 * Only boxes for now;
 * the shape type is a tagged union so cylinders, spheres and prisms can follow.
 *
 * `checkStock` flags RAPIDS that reach into stock. A feed move into stock is cutting,
 * which is the point, so it is never flagged. The tool is a vertical cylinder of the
 * given radius from its tip upwards: a rapid collides where, at some point along it,
 * the tip is below a box's top and the tool's circle overlaps the box's footprint.
 * Below a box's bottom counts too, since the shank above the tip would pass through
 * it. Touching is not a collision, so a bit parked against the stock stays quiet.
 *
 * Like the travel check, messages give numbers, the line and the shape's own name
 * (capped and JSON-escaped), never program text.
 */

import type { Diagnostic } from '../syntax/types.js';
import { PLANE_AXES } from '../interp/planes.js';
import type { Step, TravelFrame } from '../interp/types.js';

/** A point or a size along X, Y and Z, in millimetres. */
export interface Xyz {
  readonly X: number;
  readonly Y: number;
  readonly Z: number;
}

/**
 * A rectangular block, square to the axes: placed by its lowest corner (minimum X, Y
 * and Z) and sized along X (length), Y (width) and Z (height).
 */
export interface StockBox {
  readonly kind: 'box';
  /** The caller's own handle for it (unique among the shapes passed together). */
  readonly id: string;
  /** Shown in messages. */
  readonly name: string;
  readonly min: Xyz;
  readonly size: Xyz;
}

/** A piece of stock. Boxes only for now. */
export type StockShape = StockBox;

export interface StockCheckOptions {
  /** The cutter's radius, mm. 0 (the default) checks the tool's centre line only. */
  readonly toolRadius?: number;
  /**
   * True when the steps were interpreted from where the machine really is, in the work
   * frame, when the program starts (`interpret`'s `start` option). The program doesn't
   * say, so by default the start is the interpreter's assumption: an axis the program
   * hasn't commanded yet isn't a known place, and a move starting from one is judged
   * only where it ENDS.
   */
  readonly startKnown?: boolean;
  /**
   * At most this many collisions are reported one by one; the rest are counted. A whole
   * number, 1 or more. Default 100.
   */
  readonly maxReports?: number;
}

/** Rounding slack, so a move exactly touching stock never warns. */
const EPS = 1e-6;
const DEFAULT_MAX_REPORTS = 100;

/** The interpreter's frame id for the starting position (TravelFrame.work). */
const START_ID = 0;
/** Its id for positions under the offsets in force when the program starts. */
const START_OFFSETS_ID = 1;
/** Longest box name a message carries. */
const MAX_NAME_IN_MESSAGE = 64;

const num = (v: number): string => String(Math.round(v * 1000) / 1000);
const finite = (p: Xyz): boolean =>
  Number.isFinite(p.X) && Number.isFinite(p.Y) && Number.isFinite(p.Z);
/** A box's name as a message shows it: capped, and quoted with every control escaped. */
const quoted = (name: string): string =>
  JSON.stringify(
    name.length > MAX_NAME_IN_MESSAGE ? `${name.slice(0, MAX_NAME_IN_MESSAGE)}…` : name,
  );

/**
 * What's wrong with a set of shapes, as messages (empty: fine). Every number must be
 * finite, every size above zero, and ids unique.
 */
export function validateStock(shapes: readonly StockShape[]): string[] {
  const problems: string[] = [];
  const ids = new Set<string>();
  shapes.forEach((s, i) => {
    const label = `shape ${i + 1}${s?.name ? ` ("${s.name}")` : ''}`;
    if (!s || s.kind !== 'box') {
      problems.push(`${label}: only boxes are supported`);
      return;
    }
    if (typeof s.id !== 'string' || s.id === '') problems.push(`${label}: no id`);
    else if (ids.has(s.id)) problems.push(`${label}: the id "${s.id}" is used twice`);
    ids.add(s.id);
    if (!s.min || !finite(s.min)) problems.push(`${label}: its corner isn't three finite numbers`);
    if (!s.size || !finite(s.size)) problems.push(`${label}: its size isn't three finite numbers`);
    else if (!(s.size.X > 0 && s.size.Y > 0 && s.size.Z > 0)) {
      problems.push(`${label}: its length, width and height must all be above zero`);
    } else if (
      s.min &&
      finite(s.min) &&
      !finite({ X: s.min.X + s.size.X, Y: s.min.Y + s.size.Y, Z: s.min.Z + s.size.Z })
    ) {
      problems.push(`${label}: its far corner isn't a finite number`);
    }
  });
  return problems;
}

/** Signed distance in XY from (x, y) to a box's footprint: negative inside. */
function footprintDistance(b: StockBox, x: number, y: number): number {
  const x0 = b.min.X;
  const x1 = b.min.X + b.size.X;
  const y0 = b.min.Y;
  const y1 = b.min.Y + b.size.Y;
  const dx = Math.max(x0 - x, 0, x - x1);
  const dy = Math.max(y0 - y, 0, y - y1);
  if (dx > 0 || dy > 0) return Math.hypot(dx, dy);
  return -Math.min(x - x0, x1 - x, y - y0, y1 - y);
}

/**
 * How a straight move from `a` to `b` (mm) meets a box with a tool of radius
 * `r`: null if it doesn't, else how far the tool's circle reaches into the footprint at
 * most (`overlap`), and the point where the tip is lowest while it overlaps (`at`).
 */
export function rapidHitsBox(
  a: Xyz,
  b: Xyz,
  box: StockBox,
  r: number,
): { readonly at: Xyz; readonly overlap: number } | null {
  const top = box.min.Z + box.size.Z;
  // The part of the move where the tip is below the top: an interval of t.
  let lo = 0;
  let hi = 1;
  const dz = b.Z - a.Z;
  if (Math.abs(dz) < 1e-12) {
    if (!(a.Z < top - EPS)) return null;
  } else {
    const t = (top - EPS - a.Z) / dz; // where z(t) = top - EPS
    if (dz > 0) hi = Math.min(hi, t);
    else lo = Math.max(lo, t);
    if (lo > hi) return null;
  }
  const at = (t: number): Xyz => ({
    X: a.X + (b.X - a.X) * t,
    Y: a.Y + (b.Y - a.Y) * t,
    Z: a.Z + dz * t,
  });
  // The footprint's signed distance is convex, and so is it along a straight move:
  // a ternary search finds its minimum over [lo, hi] (plateaus included).
  const f = (t: number): number => {
    const p = at(t);
    return footprintDistance(box, p.X, p.Y);
  };
  let l = lo;
  let h = hi;
  for (let i = 0; i < 100 && h - l > 1e-12; i++) {
    const m1 = l + (h - l) / 3;
    const m2 = h - (h - l) / 3;
    if (f(m1) <= f(m2)) h = m2;
    else l = m1;
  }
  const best = (l + h) / 2;
  const d = Math.min(f(best), f(lo), f(hi));
  const tBest = d === f(lo) ? lo : d === f(hi) ? hi : best;
  const overlap = r - d; // how far the tool's circle reaches into the footprint
  if (!(overlap > EPS)) return null;
  // Where the tool overlaps is an interval of t round tBest (a sublevel set of a convex
  // function). Report its deepest point, the tip's lowest there, not where it enters:
  // on a plunge the overlap is the same all the way down.
  const inside = (t: number): boolean => r - f(t) > EPS;
  const edge = (from: number, to: number): number => {
    if (inside(to)) return to;
    let a = from; // inside
    let b = to; // outside
    for (let i = 0; i < 60; i++) {
      const m = (a + b) / 2;
      if (inside(m)) a = m;
      else b = m;
    }
    return a;
  };
  const t0 = edge(tBest, lo);
  const t1 = edge(tBest, hi);
  const deepest = at(t0).Z <= at(t1).Z ? at(t0) : at(t1);
  return { at: deepest, overlap };
}

/**
 * One straight move or arc, as the stock check needs it: where it starts and ends,
 * whether it's a rapid, and what's known of those places. The first move in a sequence
 * is the program's first motion.
 */
export interface StockMove {
  readonly rapid: boolean;
  readonly from: Xyz;
  readonly to: Xyz;
  readonly line: number;
  readonly file?: string;
  /**
   * False when `from` isn't a known place in the stock's frame (an axis not commanded
   * yet, say): the move is then judged only where it ends. When absent: true, except for
   * the first move in the sequence without `startKnown`.
   */
  readonly fromKnown?: boolean;
  /** False when `to` has an axis not commanded yet: the move isn't judged. Default true. */
  readonly toKnown?: boolean;
  /**
   * True when `to` is in another frame than the stock's (after G55, G92 or G53, say):
   * not judged, and counted in one info diagnostic if it's a rapid.
   */
  readonly apart?: boolean;
}

type Known = 'known' | 'unset' | 'apart';

/** What's known of a step's endpoint in the stock's frame, from its TravelFrame. */
function endpoint(frame: TravelFrame | undefined, startKnown: boolean): Known {
  if (!frame) return 'apart';
  let unset = false;
  for (const a of ['X', 'Y', 'Z'] as const) {
    // A machine position (G53) isn't comparable with a work one when the offsets aren't
    // known, nor is a position under cutter compensation, whose real path is offset.
    if (frame.pinned.includes(a)) return 'apart';
    if (frame.compensated && PLANE_AXES[frame.compensated].includes(a)) return 'apart';
    // The work frame, not the full id: a tool length change keeps it (see TravelFrame.work).
    const id = frame.work[a];
    if (id === START_OFFSETS_ID) continue;
    if (id === START_ID) {
      if (!startKnown) unset = true;
      continue;
    }
    return 'apart';
  }
  return unset ? 'unset' : 'known';
}

/**
 * Checks a program's rapids (from `interpret`) against the stock. Returns one warning
 * per rapid that reaches into a shape (the first shape it meets, in the order given),
 * up to `maxReports`, then one more counting the rest, and one info diagnostic counting
 * rapids that end outside the stock's frame and so weren't checked. Throws on invalid
 * shapes or options: see `validateStock`.
 */
export function checkStock(
  steps: readonly Step[],
  shapes: readonly StockShape[],
  options: StockCheckOptions = {},
): Diagnostic[] {
  return checkStockMoves(stockMoves(steps, options), shapes, options);
}

/**
 * A program's motion steps as the stock check takes them, each with what's known of its
 * ends in the stock's frame (see `StockMove`). `checkStock` is `checkStockMoves` on
 * these; a caller that re-checks as the stock changes (the viewer) keeps them instead
 * of the steps.
 */
export function* stockMoves(
  steps: readonly Step[],
  options: Pick<StockCheckOptions, 'startKnown'> = {},
): Generator<StockMove> {
  const startKnown = options.startKnown === true;
  // What was known where the previous move ended: at first, the start position.
  let before: Known = startKnown ? 'known' : 'unset';
  for (const s of steps) {
    if (s.kind === 'linear' || s.kind === 'arc') {
      const after = endpoint(s.frame, startKnown);
      yield {
        rapid: s.kind === 'linear' && s.rapid,
        from: s.from,
        to: s.to,
        line: s.line,
        ...(s.file !== undefined ? { file: s.file } : {}),
        fromKnown: before === 'known',
        toKnown: after === 'known',
        apart: after === 'apart',
      };
      before = after;
    }
  }
}

/**
 * `checkStock` on moves from anywhere: a drawn path, say, where the interpreter's
 * steps aren't to hand. Arcs can be given as `rapid: false` moves (they never are
 * rapids); only the first move's position in the sequence matters for them.
 */
export function checkStockMoves(
  moves: Iterable<StockMove>,
  shapes: readonly StockShape[],
  options: StockCheckOptions = {},
): Diagnostic[] {
  const problems = validateStock(shapes);
  if (problems.length > 0) throw new TypeError(`checkStock: ${problems.join('; ')}`);
  const r = options.toolRadius ?? 0;
  if (!(Number.isFinite(r) && r >= 0)) {
    throw new TypeError('checkStock: toolRadius must be a finite number, 0 or more');
  }
  const max = options.maxReports ?? DEFAULT_MAX_REPORTS;
  if (!(Number.isInteger(max) && max >= 1)) {
    throw new TypeError('checkStock: maxReports must be a whole number, 1 or more');
  }
  const out: Diagnostic[] = [];
  if (shapes.length === 0) return out;
  let extra = 0;
  let apart = 0;
  let firstApart: StockMove | null = null;
  let first = true;
  for (const step of moves) {
    const isFirst = first;
    first = false;
    // A move from anywhere: a NaN would make every comparison false, so the move would
    // pass as clear. Refuse it rather than fail open.
    if (!finite(step.from) || !finite(step.to)) {
      throw new TypeError(`checkStock: the move on line ${step.line} isn't finite numbers`);
    }
    if (!step.rapid) continue;
    if (step.apart === true) {
      apart++;
      firstApart ??= step;
      continue;
    }
    if (step.toKnown === false) continue;
    const to: Xyz = step.to;
    // Where the move starts, if the move doesn't say: the first move's start is the
    // interpreter's assumption unless `startKnown`. Where it isn't known, only where the
    // move ends is a known place.
    const fromKnown = step.fromKnown ?? !(isFirst && !options.startKnown);
    const from: Xyz = fromKnown ? step.from : to;
    for (const box of shapes) {
      const hit = rapidHitsBox(from, to, box, r);
      if (!hit) continue;
      if (out.length >= max) {
        extra++;
        break;
      }
      const top = box.min.Z + box.size.Z;
      const reach = r > 0 ? ` (tool radius ${num(r)})` : '';
      out.push({
        severity: 'warning',
        code: 'STOCK_RAPID_COLLISION',
        message: `a rapid reaches into the stock ${quoted(box.name)}${reach}: at X${num(hit.at.X)} Y${num(hit.at.Y)} the tip is at Z${num(hit.at.Z)}, ${num(top - hit.at.Z)} below its top (Z${num(top)})`,
        line: step.line,
        ...(step.file !== undefined ? { file: step.file } : {}),
      });
      break;
    }
  }
  if (extra > 0) {
    const last = out[out.length - 1] as Diagnostic;
    out.push({
      severity: 'warning',
      code: 'STOCK_RAPID_COLLISION_MORE',
      message: `and ${extra} more rapids reach into the stock`,
      line: last.line,
      ...(last.file !== undefined ? { file: last.file } : {}),
    });
  }
  if (firstApart) {
    out.push({
      severity: 'info',
      code: 'STOCK_NOT_CHECKED',
      message:
        apart === 1
          ? "this rapid wasn't checked against the stock: it ends in another work frame (after G55, G92, G53 or under cutter compensation), whose place relative to the stock isn't known"
          : `${apart} rapids, the first on this line, weren't checked against the stock: they end in another work frame (after G55, G92, G53 or under cutter compensation), whose place relative to the stock isn't known`,
      line: firstApart.line,
      ...(firstApart.file !== undefined ? { file: firstApart.file } : {}),
    });
  }
  return out;
}
