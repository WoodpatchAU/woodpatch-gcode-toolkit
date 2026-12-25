// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

import type { Dialect } from '../dialect/profiles.js';
import { interpret } from '../interp/interpret.js';
import type { Axis, Position, Step } from '../interp/types.js';
import { arcPoint, startAngle } from '../path/path.js';
import type { Diagnostic, Program } from '../syntax/types.js';
import type { AffineMap } from './map.js';
import type { Skips } from './skips.js';

/**
 * The check every geometric transform runs on its own result: both
 * programs run through the interpreter, with block delete off and, where "/" is a
 * switch, on, and every move of the result must land where the original's move, mapped,
 * lands. Every move, not only the last point: two errors can cancel by the end.
 *
 * It's a belt, not the rule. The walk refuses what it knows to be wrong, with reasons a
 * machinist can act on; this catches whatever the walk missed. Two things it can't see:
 * a Masso M66 skip (the preview never takes it, so the walk refuses mode words in its
 * range), and work offsets (the preview runs with them all zero).
 */

/** Within 2 µm per axis: a rounded word moves at most half its last decimal (an inch's 4 decimals: 1.27 µm). */
const TOLERANCE = 0.002;
/** Errors named before the rest are only counted: one cause usually refuses many lines. */
const MAX_ERRORS = 20;

export interface MappedCheck {
  readonly errors: Diagnostic[];
  readonly warnings: Diagnostic[];
  /** The original moved before it stated its units, so they were assumed. */
  readonly unitsAssumed: boolean;
}

/**
 * `leftAsWritten` names, per line, the axes the transform deliberately didn't map (G53,
 * homes, G10, and travel at a retract height after them): those aren't compared.
 */
export function checkMapped(
  original: Program,
  result: Program,
  m: AffineMap,
  dialect: Dialect,
  skips: Skips,
  leftAsWritten: ReadonlyMap<number, ReadonlySet<Axis>>,
  units: 'mm' | 'inch' = 'mm',
): MappedCheck {
  const errors: Diagnostic[] = [];
  const warnings: Diagnostic[] = [];
  const deletable = original.lines.some((_, i) => skips.deletable(i));
  let refused = 0;
  let unitsAssumed = false;
  /** Where the ORIGINAL stops in the preview, per switch position: said once, at the end. */
  const stops: { blockDelete: boolean; line: number; message: string | undefined }[] = [];
  for (const blockDelete of deletable ? [false, true] : [false]) {
    const was = interpret(original, { dialect, blockDelete, units });
    const now = interpret(result, { dialect, blockDelete, units });
    if (was.diagnostics.some((d) => d.code === 'SEMANTIC_UNITS_ASSUMED')) unitsAssumed = true;
    if (!was.completed) {
      // The original already stops in the preview: only what it ran can be compared.
      const why = [...was.diagnostics].reverse().find((d) => d.severity === 'error');
      stops.push({ blockDelete, line: why?.line ?? 0, message: why?.message });
    } else if (!now.completed) {
      const why = [...now.diagnostics].reverse().find((d) => d.severity === 'error');
      errors.push({
        severity: 'error',
        code: 'TRANSFORM_RUN_DIFFERS',
        message: `The transformed program stops here${blockDelete ? ' with block delete on' : ''}${why ? ` (${why.message})` : ''}, where the original runs on. Refusing`,
        line: why?.line ?? 0,
      });
      continue;
    }
    // The two runs side by side: the transform adds and removes no line, so each step of
    // the result is the original's step at the same place. Where the original stopped,
    // every move it ran is compared, so a result that stops sooner is refused; moves the
    // result runs past that point have nothing to be compared with (the warning says so).
    const sa = was.steps.filter((st) => !st.file);
    const sb = now.steps.filter((st) => !st.file);
    const len = was.completed ? Math.max(sa.length, sb.length) : sa.length;
    let lastLine = -1;
    for (let i = 0; i < len; i++) {
      const s = sa[i];
      const t = sb[i];
      let why: string | null;
      let n: number;
      if (!s || !t) {
        n = (s ?? t)?.line ?? 0;
        why = s
          ? 'the original moves on here, and the result has stopped'
          : 'the result moves on here, and the original has stopped';
      } else if (s.line !== t.line) {
        n = Math.min(s.line, t.line);
        why = 'its steps come in another order';
      } else {
        n = s.line;
        why = stepDifference(s, t, m, leftAsWritten.get(n));
      }
      if (!why || n === lastLine) continue;
      lastLine = n;
      refused++;
      // Out of step, every later pair differs: one error says it.
      const outOfStep = !s || !t || s.line !== t.line;
      // An R-format arc near a half circle is ill-conditioned: half a micrometre at its
      // end moves its centre by about √(2·R·0.0005), 0.1 mm at R10. Then the honest
      // refusal must say what to do about it.
      const rArc =
        s?.kind === 'arc' &&
        (original.lines[n - 1]?.tokens ?? []).some((t) => t.kind === 'word' && t.letter === 'R');
      if (refused <= MAX_ERRORS)
        errors.push({
          severity: 'error',
          code: 'TRANSFORM_RUN_DIFFERS',
          message: `Once transformed, this line runs differently from the original${blockDelete ? ' with block delete on' : ''} (${why}). ${rArc ? 'An arc written with R near a half circle moves its centre a long way when its end point is rounded: write this arc with I and J instead. ' : ''}The transform checks its own result by running both, and this one failed, so it's refusing rather than writing a program that may be wrong`,
          line: n,
        });
      if (outOfStep) break;
    }
  }
  if (stops.length) {
    // Once, whichever switch position stopped: a run that stops with block delete off,
    // and completes with it on, must still say that it wasn't checked (review of the
    // run check).
    const where = (st: (typeof stops)[number]) =>
      `line ${st.line || '?'}${deletable ? ` with block delete ${st.blockDelete ? 'on' : 'off'}` : ''}${st.message ? ` (${st.message})` : ''}`;
    warnings.push({
      severity: 'warning',
      code: 'TRANSFORM_UNCHECKED',
      message: `The preview stops at ${stops.map(where).join(', and at ')}, so the lines after it weren't checked by running the transformed program`,
      line: (stops[0] as (typeof stops)[number]).line,
    });
  }
  if (refused > MAX_ERRORS)
    errors.push({
      severity: 'error',
      code: 'TRANSFORM_RUN_DIFFERS',
      message: `…and ${refused - MAX_ERRORS} more lines like these`,
      line: 0,
    });
  return { errors, warnings, unitsAssumed };
}

/** Why the result's step isn't the original's step mapped, or null. No allocation per step. */
export function stepDifference(
  s: Step,
  t: Step,
  m: AffineMap,
  exempt: ReadonlySet<Axis> | undefined,
): string | null {
  if (s.kind !== t.kind) return `a ${s.kind}, then a ${t.kind}`;
  if ((s.kind !== 'linear' && s.kind !== 'arc') || (t.kind !== 'linear' && t.kind !== 'arc'))
    return null;
  if (far(s.to, s.offset, t.to, t.offset, m, exempt, XYZ)) return 'it ends somewhere else';
  if (s.kind === 'arc' && t.kind === 'arc') {
    if (s.turns !== t.turns) return `${s.turns} turns, then ${t.turns}`;
    // A mirror reverses the sweep: its size is what must stay. Coarse, so a sliver can
    // never become a full circle; WHERE the arc goes is the fine test.
    if (Math.abs(Math.abs(s.sweep) - Math.abs(t.sweep)) > 0.1)
      return `an arc of ${((Math.abs(s.sweep) * 180) / Math.PI).toFixed(3)}°, then ${((Math.abs(t.sweep) * 180) / Math.PI).toFixed(3)}°`;
    // Only the plane's two axes of a centre mean anything.
    const plane = t.plane === 'XY' ? PLANE_XY : t.plane === 'ZX' ? PLANE_ZX : PLANE_YZ;
    if (far(s.centre, s.offset, t.centre, t.offset, m, exempt, plane))
      return 'its arc centre moves';
    if (far(midpoint(s), s.offset, midpoint(t), t.offset, m, exempt, XYZ))
      return 'its arc bulges somewhere else';
  }
  return null;
}

const XYZ: readonly Axis[] = ['X', 'Y', 'Z'];
const PLANE_XY: readonly Axis[] = ['X', 'Y'];
const PLANE_ZX: readonly Axis[] = ['Z', 'X'];
const PLANE_YZ: readonly Axis[] = ['Y', 'Z'];

/**
 * Whether `q` (the result's, in machine terms with offset `qo`) is more than the
 * tolerance from `p` (the original's, offset `po`) mapped, on any of `axes` not exempt.
 * Compared in work terms: the map is of work coordinates.
 */
function far(
  p: Position,
  po: Position,
  q: Position,
  qo: Position,
  m: AffineMap,
  exempt: ReadonlySet<Axis> | undefined,
  axes: readonly Axis[],
): boolean {
  const x = p.X - po.X;
  const y = p.Y - po.Y;
  for (const ax of axes) {
    if (exempt?.has(ax)) continue;
    // A zero coefficient takes nothing from its axis, even an unknown one (0 × NaN is NaN).
    const want =
      ax === 'X'
        ? mul(m.a, x) + mul(m.b, y) + m.tx
        : ax === 'Y'
          ? mul(m.c, x) + mul(m.d, y) + m.ty
          : mul(m.sz, p.Z - po.Z) + m.tz;
    const got = q[ax] - qo[ax];
    // Both unknown is the same; one known and the other not is a difference.
    const a = Number.isFinite(want);
    const b = Number.isFinite(got);
    if (a !== b || (a && b && Math.abs(want - got) > TOLERANCE)) return true;
  }
  return false;
}

const mul = (k: number, v: number) => (k === 0 ? 0 : k * v);

/** The point halfway along an arc, in machine coordinates. */
export function midpoint(a: Extract<Step, { kind: 'arc' }>): Position {
  const p = new Float64Array(3);
  arcPoint(a, startAngle(a), 0.5, p, 0);
  return { ...a.to, X: p[0] as number, Y: p[1] as number, Z: p[2] as number };
}
