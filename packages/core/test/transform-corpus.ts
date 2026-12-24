// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
//
// The transform corpus check (parcel 4a, ADR-0033), shared by three test files so the
// large fixtures run in parallel: every op on every fixture is either refused cleanly
// (the file untouched) or moves every step exactly where the op's map says, and the
// identities (rotate x4, mirror x2) give the file back byte for byte.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  GENERIC,
  interpret,
  MASSO_G3,
  mapOf,
  parse,
  transform,
  write,
  type AffineMap,
  type Dialect,
  type Position,
  type Step,
  type GeometricOp,
  type Program,
} from '../src/index.js';
import { arcPoint, startAngle } from '../src/path/path.js';

// ── The corpus: every transform is either refused cleanly or geometrically right ──

/** A fixture: `transform/…` from this package's own test fixtures, else the repo's. */
export const read = (p: string) =>
  readFileSync(
    new URL(
      p.startsWith('transform/') ? `./fixtures/${p}` : `../../../fixtures/${p}`,
      import.meta.url,
    ),
    'utf8',
  );
export const CORPUS: [string, Dialect][] = [
  ...['tux', 'webgcode', 'test_pycam', 'aztec_calendar'].map((f): [string, Dialect] => [
    `upstream/${f}.ngc`,
    GENERIC,
  ]),
  ['machine/masso-dialect-test-v1.nc', MASSO_G3],
  ...readdirSync(new URL('../../../fixtures/synthetic/', import.meta.url))
    .filter((f) => f.endsWith('.ngc'))
    .map((f): [string, Dialect] => [`synthetic/${f}`, GENERIC]),
  // Programs the transform should ACCEPT, exercising what the review of #33 found:
  // incremental after absolute, machine/home retracts around tool changes, and a
  // Masso job with cycles and K repeats.
  ['transform/abs-then-inc.ngc', GENERIC],
  ['transform/toolchange-retracts.ngc', GENERIC],
  ['transform/masso-job.nc', MASSO_G3],
];

/** Lines a transform leaves as written by design: machine-coordinate and home moves. */
/**
 * Lines a transform leaves as written by design (machine-coordinate and home moves),
 * with the axes each one moves: its axis words, or all three for a bare G28/G30.
 */
function untouchedLines(program: Program): Map<number, readonly ('X' | 'Y' | 'Z')[]> {
  const out = new Map<number, readonly ('X' | 'Y' | 'Z')[]>();
  for (const line of program.lines) {
    let home = false;
    let machine = false;
    const axes: ('X' | 'Y' | 'Z')[] = [];
    for (const tok of line.tokens) {
      if (tok.kind !== 'word') continue;
      if (tok.letter === 'X' || tok.letter === 'Y' || tok.letter === 'Z') axes.push(tok.letter);
      if (tok.letter === 'G' && tok.value?.kind === 'number') {
        if (tok.value.value === 53) machine = true;
        if (tok.value.value === 28 || tok.value.value === 30) home = true;
      }
    }
    if (machine) out.set(line.lineNo, axes);
    else if (home) out.set(line.lineNo, axes.length ? axes : ['X', 'Y', 'Z']);
  }
  return out;
}

/**
 * Lines that run between a machine/home move of Z and the next absolute Z (outside a
 * canned cycle): rapids there travel at the retract height, left as it is by design.
 */
function retractTravelLines(
  program: Program,
  untouched: ReadonlyMap<number, readonly ('X' | 'Y' | 'Z')[]>,
): Set<number> {
  const out = new Set<number>();
  let stale = false;
  let absolute = true;
  for (const line of program.lines) {
    let cycle = false;
    let z = false;
    for (const tok of line.tokens) {
      if (tok.kind !== 'word') continue;
      if (tok.letter === 'Z') z = true;
      if (tok.letter === 'G' && tok.value?.kind === 'number') {
        const g = tok.value.value;
        if (g === 90) absolute = true;
        if (g === 91) absolute = false;
        if ((g >= 81 && g <= 89) || g === 73) cycle = true;
      }
    }
    if (untouched.get(line.lineNo)?.includes('Z')) {
      stale = true;
      continue;
    }
    if (stale && z && absolute && !cycle) stale = false;
    else if (stale) out.add(line.lineNo);
  }
  return out;
}

type Motion = Extract<Step, { kind: 'linear' | 'arc' }>;
/** A program's motion steps. Text is parsed here: a result is always read back from
 *  what was written, never from the transform's own Program. */
const motions = (src: string | Program, dialect: Dialect, units?: 'mm' | 'inch') =>
  interpret(typeof src === 'string' ? parse(src) : src, {
    dialect,
    ...(units ? { units } : {}),
  }).steps.filter((s): s is Motion => s.kind === 'linear' || s.kind === 'arc');

/**
 * Freezes a parsed program all the way down, so the tests that share it can't change
 * it: a transform that wrote to its input would throw here (test modules are strict),
 * not quietly corrupt the next test's starting point. A Program is plain objects and
 * arrays (syntax/types.ts).
 */
function deepFreeze<T>(root: T): T {
  const stack: unknown[] = [root];
  while (stack.length > 0) {
    const v = stack.pop();
    if (v === null || typeof v !== 'object' || Object.isFrozen(v)) continue;
    Object.freeze(v);
    for (const k of Object.keys(v)) stack.push((v as Record<string, unknown>)[k]);
  }
  return root;
}

/**
 * Collects a test's mismatches, so a large file costs one expect, not one per value,
 * and a failure lists every mismatch (the first 20, and how many), not only the first.
 */
function mismatches() {
  const bad: string[] = [];
  return {
    check(ok: boolean, what: string): void {
      if (!ok) bad.push(what);
    },
    /** |got - want| < tol (a NaN fails). */
    near(got: number, want: number, tol: number, what: string): void {
      if (!(Math.abs(got - want) < tol)) bad.push(`${what}: ${got} vs ${want}`);
    },
    done(): void {
      expect(bad.slice(0, 20), `${bad.length} mismatches`).toEqual([]);
    },
  };
}
const work = (p: Position, o: Position) => [p.X - o.X, p.Y - o.Y, p.Z - o.Z] as const;
const apply = (m: AffineMap, [x, y, z]: readonly [number, number, number]) =>
  [m.a * x + m.b * y + m.tx, m.c * x + m.d * y + m.ty, m.sz * z + m.tz] as const;
const OPS: GeometricOp[] = [
  { op: 'rotate', degrees: 90, about: { x: 3, y: -7 } },
  { op: 'rotate', degrees: 180 },
  { op: 'rotate', degrees: 270 },
  { op: 'mirror', axis: 'x', about: 5 },
  { op: 'mirror', axis: 'y' },
  { op: 'translate', x: 1.25, y: -3.5, z: 0.75 },
  { op: 'scale', x: 2, about: { x: 1, y: 1 } },
  { op: 'rotate', degrees: 30 },
];

/**
 * The first line that gives each axis an ABSOLUTE value and actually moves. Before it,
 * the position on that axis depends on where the machine started (or on incremental
 * moves from there), which the program never wrote, so no transform moves it.
 */
function firstCommanded(
  program: Program,
  moved: ReadonlySet<number>,
): Record<'X' | 'Y' | 'Z', number> {
  const first = { X: Infinity, Y: Infinity, Z: Infinity };
  let absolute = true;
  for (const line of program.lines) {
    let machine = false;
    for (const tok of line.tokens)
      if (tok.kind === 'word' && tok.letter === 'G' && tok.value?.kind === 'number') {
        if (tok.value.value === 90) absolute = true;
        if (tok.value.value === 91) absolute = false;
        if ([53, 28, 30, 10, 92].includes(tok.value.value)) machine = true;
      }
    if (!absolute || machine || !moved.has(line.lineNo)) continue;
    for (const tok of line.tokens)
      if (tok.kind === 'word' && (tok.letter === 'X' || tok.letter === 'Y' || tok.letter === 'Z'))
        first[tok.letter] = Math.min(first[tok.letter], line.lineNo);
  }
  return first;
}

/** The corpus suite for `entries` (a slice of {@link CORPUS}). */
export function corpusSuite(entries: [string, Dialect][]): void {
  describe.each(entries)('%s', (file, dialect) => {
    const src = read(file);
    // Parsed once for the whole file, and frozen: every test starts from it.
    const parsed = deepFreeze(parse(src));
    const before = motions(parsed, dialect);
    const first = firstCommanded(parsed, new Set(before.map((s) => s.line)));
    const untouched = untouchedLines(parsed);
    const retractTravel = retractTravelLines(parsed, untouched);

    // The 224k-line sample takes several seconds per op (parse, transform, re-parse,
    // interpret twice), so it runs the most telling op, a quarter turn about a point
    // (words renamed and translated), plus rotate ×4. Every other file runs every op, and
    // the smaller real jobs cover the mirror identity.
    const big = file.includes('aztec');
    const ops = big ? ([OPS[0]] as GeometricOp[]) : OPS;
    it.each(ops.map((op) => [JSON.stringify(op), op] as const))(
      '%s: refused cleanly, or every move lands where the map says',
      (_, op) => {
        const r = transform(parsed, [op], { dialect });
        if (!r.ok) {
          expect(r.diagnostics.some((d) => d.severity === 'error')).toBe(true);
          expect(write(r.program)).toBe(src); // refused: untouched
          return;
        }
        const after = motions(write(r.program), dialect);
        expect(after.length).toBe(before.length);
        const m = mapOf(op);
        const det = m.a * m.d - m.b * m.c;
        // Rounding to 3 decimals (mm) or 4 (inch) moves a point by at most ~1.3 µm per
        // axis; a centre derived from rounded I/J, a little more.
        const tol = 0.004;
        const m_ = mismatches();
        for (let i = 0; i < before.length; i++) {
          const b = before[i] as Motion;
          const a = after[i] as Motion;
          m_.check(a.kind === b.kind, `step ${i} (line ${b.line}): kind`);
          // A machine or home move is left as written: the axes it names go where they
          // always went; its other axes are wherever the (transformed) tool already was.
          // (A G28/G30 goes via an intermediate point first; in G91 that's relative to
          // where the transformed tool is, so only the final, home step is compared.)
          const moved = untouched.get(b.line);
          if (moved) {
            const last = (before[i + 1] as Motion | undefined)?.line !== b.line;
            if (last)
              for (const k of moved)
                m_.near(a.to[k], b.to[k], 1e-9, `line ${b.line}: untouched ${k}`);
            continue;
          }
          const want = apply(m, work(b.to, b.offset));
          const got = work(a.to, a.offset);
          // An output axis is comparable once every input axis it depends on is commanded.
          const known = { X: b.line >= first.X, Y: b.line >= first.Y, Z: b.line >= first.Z };
          const comparable = [
            (m.a === 0 || known.X) && (m.b === 0 || known.Y),
            (m.c === 0 || known.X) && (m.d === 0 || known.Y),
            known.Z && !retractTravel.has(b.line),
          ];
          // A rapid travelling at a machine/home Z retract height keeps that height.
          if (retractTravel.has(b.line))
            m_.near(a.to.Z, b.to.Z, 1e-9, `line ${b.line}: retract travel Z`);
          const axisTol = tol * Math.max(1, m.sz, Math.abs(m.a) + Math.abs(m.b));
          for (let k = 0; k < 3; k++)
            if (comparable[k])
              m_.near(got[k] as number, want[k] as number, axisTol, `line ${b.line} axis ${k}`);
          if (b.kind === 'arc' && a.kind === 'arc') {
            const wc = apply(m, work(b.centre, b.offset));
            const gc = work(a.centre, a.offset);
            const [p, q] = b.plane === 'XY' ? [0, 1] : b.plane === 'ZX' ? [2, 0] : [1, 2];
            // The centre is the start plus I/J/K: comparable where the endpoint is.
            for (const k of [p, q] as const)
              if (comparable[k])
                m_.near(
                  gc[k] as number,
                  wc[k] as number,
                  tol * 4,
                  `line ${b.line}: arc centre axis ${k}`,
                );
            const flipped = b.plane === 'XY' ? det < 0 : b.plane === 'ZX' ? m.a < 0 : m.d < 0;
            m_.check(
              a.clockwise === (flipped ? !b.clockwise : b.clockwise),
              `line ${b.line}: arc direction`,
            );
          }
        }
        m_.done();
      },
      60_000,
    );

    // Units (parcel 4b, ADR-0034): a conversion moves nothing, and mm → inch → mm lands
    // within a micrometre (the plan's acceptance).
    it('converting units moves nothing: every step lands where it did, at the same feed', () => {
      // Both targets, and both assumptions for a program that states no units: the
      // original is read in the assumed units, the result states its own.
      // (The 224k-line sample runs one combination; the rest run all four.)
      for (const to of big ? (['inch'] as const) : (['inch', 'mm'] as const))
        for (const assume of big ? (['mm'] as const) : (['mm', 'inch'] as const)) {
          const r = transform(parsed, [{ op: 'units', to, assume }], { dialect });
          if (!r.ok) {
            expect(write(r.program)).toBe(src);
            continue;
          }
          const was = motions(parsed, dialect, assume);
          const after = motions(write(r.program), dialect);
          expect(after.length).toBe(was.length);
          const m_ = mismatches();
          for (let i = 0; i < was.length; i++) {
            const b = was[i] as Motion;
            const a = after[i] as Motion;
            const at = `${to}/${assume}: line ${b.line}`;
            m_.check(a.kind === b.kind, `${at} kind`);
            for (const k of ['X', 'Y', 'Z'] as const)
              m_.near(a.to[k], b.to[k], 0.002, `${at} ${k}`);
            if (a.kind === 'arc' && b.kind === 'arc') {
              m_.check(a.clockwise === b.clockwise, `${at} direction`);
              m_.check(a.turns === b.turns, `${at} turns`);
            }
            const fb = b.kind === 'arc' || !b.rapid ? b.feed : null;
            const fa = a.kind === 'arc' || !a.rapid ? a.feed : null;
            if (fb?.mode === 'per-minute' && fa?.mode === 'per-minute')
              // F to 5 inch decimals or 3 mm: well under 0.01 mm/min.
              m_.near(fa.mmPerMinute, fb.mmPerMinute, 0.01, `${at} feed`);
          }
          m_.done();
          // Dwells too: a P that is a dwell must come through untouched (review of #37:
          // a G64 P shared with a G82 dwell once came out 25x shorter).
          const dwells = (text: string | Program, units?: 'mm' | 'inch') =>
            interpret(typeof text === 'string' ? parse(text) : text, {
              dialect,
              ...(units ? { units } : {}),
            })
              .steps.filter((s) => s.kind === 'dwell')
              .map((s) => (s.kind === 'dwell' ? s.seconds : 0));
          expect(dwells(write(r.program)), `${to}/${assume}: dwells`).toEqual(
            dwells(parsed, assume),
          );
        }
    }, 120_000);

    it('mm → inch → mm lands within a micrometre', () => {
      const r = transform(
        parsed,
        [
          { op: 'units', to: 'inch' },
          { op: 'units', to: 'mm' },
        ],
        {
          dialect,
        },
      );
      if (!r.ok) return;
      const after = motions(write(r.program), dialect);
      expect(after.length).toBe(before.length);
      const m_ = mismatches();
      for (let i = 0; i < before.length; i++)
        for (const k of ['X', 'Y', 'Z'] as const) {
          const d = Math.abs((after[i] as Motion).to[k] - (before[i] as Motion).to[k]);
          m_.check(d <= 0.001, `line ${(before[i] as Motion).line} ${k}: ${d}`);
        }
      m_.done();
    }, 60_000);

    // Overrides (parcel 4c, ADR-0036): the geometry is untouched, and each move's
    // actual feed (as the interpreter reads the result) is EXACTLY the original times the
    // override where it applies, and exactly the original where it doesn't. A line is a
    // plunge when all its feed moves are vertical (Z only), else a cut.
    it("a feed override changes each move's feed as it should, and nothing else", () => {
      const kind = new Map<number, 'cut' | 'plunge'>();
      for (const b of before) {
        if (b.kind === 'linear' && b.rapid) continue;
        const vertical =
          b.kind === 'linear' &&
          Math.hypot(b.to.X - b.from.X, b.to.Y - b.from.Y) < 1e-9 &&
          b.to.Z !== b.from.Z;
        if (!vertical) kind.set(b.line, 'cut');
        else if (kind.get(b.line) !== 'cut') kind.set(b.line, 'plunge');
      }
      for (const only of [undefined, 'plunge', 'cut'] as const) {
        const r = transform(parsed, [{ op: 'feed', percent: 80, ...(only ? { only } : {}) }], {
          dialect,
        });
        if (!r.ok) {
          expect(write(r.program)).toBe(src);
          continue;
        }
        const after = motions(write(r.program), dialect);
        expect(after.length).toBe(before.length);
        const m_ = mismatches();
        for (let i = 0; i < before.length; i++) {
          const b = before[i] as Motion;
          const a = after[i] as Motion;
          for (const k of ['X', 'Y', 'Z'] as const)
            m_.check(Object.is(a.to[k], b.to[k]), `${only ?? 'all'}: line ${b.line} ${k} moved`);
          if (b.kind === 'linear' && b.rapid) continue;
          const fb = b.feed;
          const fa = a.kind === 'arc' || !a.rapid ? a.feed : null;
          if (fb?.mode !== 'per-minute' || fa?.mode !== 'per-minute') continue;
          const applies = only === undefined || kind.get(b.line) === only;
          const want = applies ? fb.mmPerMinute * 0.8 : fb.mmPerMinute;
          // F is written to 1 decimal in mm, 2 in inches (0.127 mm/min).
          const d = Math.abs(fa.mmPerMinute - want);
          m_.check(d <= 0.13, `${only ?? 'all'}: line ${b.line}: feed off by ${d}`);
        }
        m_.done();
      }
    }, 60_000);

    // Arc to line (parcel 4d, ADR-0037): each arc becomes chords within the tolerance
    // of it, ending exactly where it did, and every other move is untouched. A refusal
    // leaves the file as it was.
    it('arcs to lines: every chord within 0.01 mm of its arc, everything else as it was', () => {
      const tol = 0.01;
      const r = transform(parsed, [{ op: 'arcs', tolerance: tol }], { dialect });
      if (!r.ok) {
        expect(write(r.program)).toBe(src);
        return;
      }
      const after = motions(write(r.program), dialect);
      const m_ = mismatches();
      let j = 0;
      for (const b of before) {
        if (b.kind !== 'arc') {
          const a = after[j++];
          if (!a) {
            m_.check(false, `line ${b.line}: missing from the result`);
            break;
          }
          m_.check(a.kind === b.kind, `line ${b.line}: kind`);
          for (const k of ['X', 'Y', 'Z'] as const)
            m_.near(a.to[k], b.to[k], 1e-9, `line ${b.line} ${k}`);
          continue;
        }
        const chords = chordsOf(b, after, j);
        if (chords.length === 0) {
          // Without its chords the rest can't be lined up: stop here.
          m_.check(false, `line ${b.line}: no chords`);
          break;
        }
        const dev = arcDeviation(b, chords);
        m_.check(dev <= tol * (1 + 1e-9), `line ${b.line}: chord deviation ${dev}`);
        const last = chords.at(-1) as Motion;
        for (const k of ['X', 'Y', 'Z'] as const)
          m_.near(last.to[k], b.to[k], 1e-6, `line ${b.line} ${k}`);
        j += chords.length;
      }
      m_.done();
      expect(j).toBe(after.length);
    }, 120_000);

    it('rotating a quarter turn four times gives the file back, byte for byte', () => {
      let p: Program = parsed;
      for (let i = 0; i < 4; i++) {
        const r = transform(p, [{ op: 'rotate', degrees: 90 }], { dialect });
        if (!r.ok) return; // refused (e.g. an XZ-plane arc): nothing to compare
        p = r.program;
      }
      expect(write(p)).toBe(src);
    }, 60_000);

    it.skipIf(big)(
      'mirroring twice gives the file back, byte for byte',
      () => {
        // About an axis through the origin: every value stays exact at its own decimals.
        // (About another line, the geometry round-trips, but a value that passes through a
        // non-exact intermediate gains decimals: 1 in → 0.9016 → 1.0000.)
        const r = transform(
          parsed,
          [
            { op: 'mirror', axis: 'x' },
            { op: 'mirror', axis: 'x' },
          ],
          { dialect },
        );
        if (r.ok) expect(write(r.program)).toBe(src);
      },
      60_000,
    );
  });
}

type ArcStep = Extract<Step, { kind: 'arc' }>;
const PLANE_AB = { XY: ['X', 'Y'], ZX: ['Z', 'X'], YZ: ['Y', 'Z'] } as const;

/**
 * The chords an arc became, starting at after[j]: the chords are evenly spaced in
 * angle, so the first one's angle gives their number.
 */
function chordsOf(arc: ArcStep, after: readonly Motion[], j: number): Motion[] {
  const first = after[j];
  if (!first || first.kind !== 'linear' || first.rapid) return [];
  const [a, b] = PLANE_AB[arc.plane];
  const angle = Math.atan2(first.to[b] - arc.centre[b], first.to[a] - arc.centre[a]);
  const turn = 2 * Math.PI;
  const step = (((Math.sign(arc.sweep) * (angle - startAngle(arc))) % turn) + turn) % turn;
  const n = Math.max(1, Math.round(Math.abs(arc.sweep) / (step || turn)));
  return after.slice(j, j + n) as Motion[];
}

/** The largest distance from the chords to the arc, at the same fraction of its sweep. */
function arcDeviation(arc: ArcStep, chords: readonly Motion[]): number {
  const start = startAngle(arc);
  const p = new Float64Array(3);
  let worst = 0;
  chords.forEach((c, i) => {
    for (const u of [0, 0.25, 0.5, 0.75, 1]) {
      arcPoint(arc, start, (i + u) / chords.length, p, 0);
      const d = (['X', 'Y', 'Z'] as const).map(
        (k, m) => c.from[k] + (c.to[k] - c.from[k]) * u - (p[m] as number),
      );
      worst = Math.max(worst, Math.hypot(...d));
    }
  });
  return worst;
}
