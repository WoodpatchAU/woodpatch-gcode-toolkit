// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  checkStock,
  checkStockMoves,
  interpret,
  parse,
  rapidHitsBox,
  stockMoves,
  validateStock,
  type Diagnostic,
  type StockBox,
  type StockCheckOptions,
} from '../index.js';

// A fictional block: 100 x 50 x 20, its top at Z0 (the usual work zero on the top face).
const BLOCK: StockBox = {
  kind: 'box',
  id: 'b1',
  name: 'Block',
  min: { X: 0, Y: 0, Z: -20 },
  size: { X: 100, Y: 50, Z: 20 },
};

const check = (
  src: string,
  shapes = [BLOCK],
  options: StockCheckOptions = {},
  start?: { X: number; Y: number; Z: number },
): Diagnostic[] =>
  checkStock(interpret(parse(src), start ? { start } : {}).steps, shapes, {
    ...options,
    ...(start ? { startKnown: true } : {}),
  });
const warnings = (ds: Diagnostic[]): Diagnostic[] => ds.filter((d) => d.severity === 'warning');
const lines = (ds: Diagnostic[]): number[] => warnings(ds).map((d) => d.line);

describe('checkStock: which rapids reach into the stock', () => {
  it('flags a rapid across the block below its top, not one above it', () => {
    const src = 'G0 X-10 Y25 Z5\nG0 Z-5\nG0 X110\nG0 Z5\nG0 X-10\n';
    const ds = check(src);
    expect(lines(ds)).toEqual([3]);
    expect(ds[0]?.code).toBe('STOCK_RAPID_COLLISION');
    expect(ds[0]?.message).toContain('"Block"');
    expect(ds[0]?.message).toContain('5 below its top (Z0)');
  });

  it('never flags feed moves: cutting stock is the point', () => {
    expect(check('G0 X-10 Y25 Z5\nG1 Z-5 F500\nG1 X110\nG2 X110 Y25 I0 J0\n')).toEqual([]);
  });

  it('flags a rapid plunge onto the block, not one that stops on its top face', () => {
    expect(lines(check('G0 X50 Y25 Z10\nG0 Z-1\n'))).toEqual([2]);
    expect(check('G0 X50 Y25 Z10\nG0 Z0\n')).toEqual([]);
  });

  it('reports the deepest point of a plunge, not where it enters', () => {
    const ds = check('G0 X50 Y25 Z10\nG0 Z-8\n');
    expect(ds[0]?.message).toContain('the tip is at Z-8, 8 below its top (Z0)');
    // Rising out of the stock: the deepest point is the start.
    const up = check('G0 X50 Y25 Z-6\nG0 X60 Z10\n', [BLOCK], {}, { X: 0, Y: 0, Z: 0 });
    expect(warnings(up)[0]?.message).toContain('Z-6, 6 below');
  });

  it('counts the shank: a tip under the block, over its footprint, collides', () => {
    expect(lines(check('G0 X-10 Y25 Z-30\nG0 X50\n'))).toEqual([2]);
  });

  it('uses the tool radius: a near miss at the centre line, a graze within the radius', () => {
    // The centre line runs 5 mm off the block's side.
    const src = 'G0 X-10 Y-5 Z-5\nG0 X110\n';
    expect(check(src)).toEqual([]);
    expect(check(src, [BLOCK], { toolRadius: 4.9 })).toEqual([]);
    expect(lines(check(src, [BLOCK], { toolRadius: 5.1 }))).toEqual([2]);
    // Exactly touching is not a collision.
    expect(check(src, [BLOCK], { toolRadius: 5 })).toEqual([]);
  });

  it('measures the radius from a corner, not the side lines extended', () => {
    // The centre line passes (−3, −3) off the corner at (0, 0): 4.24 mm from it.
    const src = 'G0 X-13 Y7 Z-5\nG0 X7 Y-13\n';
    expect(check(src, [BLOCK], { toolRadius: 4.2 })).toEqual([]);
    expect(lines(check(src, [BLOCK], { toolRadius: 4.3 }))).toEqual([2]);
  });

  it('flags a diagonal that clips a corner, and only while the tip is low enough', () => {
    expect(lines(check('G0 X-10 Y20 Z-5\nG0 X20 Y-10\n'))).toEqual([2]);
    // Rising across the corner: through Z0 before it reaches the footprint.
    expect(check('G0 X-10 Y20 Z-5\nG0 X20 Y-10 Z15\n')).toEqual([]);
  });

  it("doesn't trust the interpreter's assumed start, unless it's given one", () => {
    // The first move ends outside the block: without a start, nothing is known before.
    expect(check('G0 X-10 Y25 Z-5\n')).toEqual([]);
    // Parked inside the block's footprint, low: the move out of it crosses the stock.
    const start = { X: 50, Y: 25, Z: -5 };
    expect(lines(check('G0 X-10 Y25 Z-5\n', [BLOCK], {}, start))).toEqual([1]);
    // And a first move ENDING in the stock is flagged either way.
    expect(lines(check('G0 X50 Y25 Z-5\n'))).toEqual([1]);
  });

  it("doesn't judge a move in another frame: after G92 its place isn't known", () => {
    // G92 makes here read X-100, by an unknown amount: where the words land isn't known.
    const ds = check('G0 X-10 Y25 Z5\nG92 X-100\nG0 X50 Y25 Z-5\nG0 X60\n');
    expect(warnings(ds)).toEqual([]);
    expect(ds.map((d) => [d.code, d.severity, d.line])).toEqual([['STOCK_NOT_CHECKED', 'info', 3]]);
    expect(ds[0]?.message).toContain('2 rapids');
  });

  it('after G55, a rapid that would collide in G54 is not reported, but counted', () => {
    const src = 'G54\nG0 X-10 Y25 Z5\nG0 Z-5\nG55\nG0 X110\n';
    const ds = check(src);
    expect(warnings(ds)).toEqual([]);
    expect(ds.map((d) => [d.code, d.line])).toEqual([['STOCK_NOT_CHECKED', 5]]);
    expect(ds[0]?.message).toMatch(/^this rapid wasn't checked/);
    // The same rapid in G54 is flagged.
    expect(lines(check('G54\nG0 X-10 Y25 Z5\nG0 Z-5\nG0 X110\n'))).toEqual([4]);
  });

  it("doesn't judge a G53 machine position against the work-frame stock", () => {
    // G53 Z0 is the top of the machine's travel, not work Z0: unknown here.
    const ds = check('G0 X50 Y25 Z30\nG53 G0 Z0\n');
    expect(warnings(ds)).toEqual([]);
    expect(ds.map((d) => d.code)).toEqual(['STOCK_NOT_CHECKED']);
  });

  describe('a tool length change keeps the work frame (it assumes the lengths are set right)', () => {
    // Six rapids, two of which reach into the block: line 3 (across it) and 6 (a plunge).
    const BODY = 'G0 X-10 Y25 Z5\nG0 Z-5\nG0 X110\nG0 Z5\nG0 X50\nG0 Z-1\n';
    const run = (header: string) => {
      const ds = check(`${header}\n${BODY}`);
      const offset = header.split('\n').length;
      return {
        found: lines(ds).map((l) => l - offset),
        unchecked: ds.some((d) => d.code === 'STOCK_NOT_CHECKED'),
      };
    };

    it.each([
      ['G21 G90 G54'],
      ['G17 G21 G40 G49 G80 G90 G54'],
      ['G17 G21 G40 G49 G80 G90 G54\nT1 M6'],
      ['G17 G21 G40 G49 G80 G90 G54\nT1 M6\nG43 H1'],
      ['G49\nT1 M6\nG43 H1\nT2 M6\nG43 H2'],
    ])('after %j, both collisions are found and every rapid is judged', (header) => {
      expect(run(header)).toEqual({ found: [3, 6], unchecked: false });
    });

    it.each([
      ['G43 H1\nG55', 'G43 then G55'],
      ['T1 M6\nG92 Z0', 'M6 then G92 Z0'],
    ])('but %j still sets the moves apart (%s)', (header) => {
      expect(run(header)).toEqual({ found: [], unchecked: true });
    });

    // A G49 that cancels a length the program applied leaves Z at the spindle's
    // reference point, the tip lower by the tool's length (reviewer's S1).
    it.each([
      ['G43 H1\nG49', 'the repro: G43 ... G49, then rapids'],
      ['G43 H1\nG49\nT2 M6', 'a tool change applies no length under G49'],
      ['G43 H1\nG49\nG92 Z0\nG43 H1', 'a work offset changed while cancelled'],
      ['G43 H1\nG55\nG49\nG43 H1', 'G55 stays apart through G49 and G43'],
    ])('after %j, Z is apart until the next G43 (%s)', (header) => {
      expect(run(header)).toEqual({ found: [], unchecked: true });
    });

    it.each([
      ['G43 H1\nG49\nG43 H1', 'G43 again'],
      ['G43 H1\nG49\nT2 M6\nG43 H2', 'the usual change between tools'],
      ['G43 H1\nG49\nG49\nG43 H1', 'G49 twice: the base is kept'],
      ['G49\nG43 H1\nG49\nG43 H1', 'a header G49 first'],
    ])('after %j, the next G43 puts Z back in the work frame (%s)', (header) => {
      expect(run(header)).toEqual({ found: [3, 6], unchecked: false });
    });

    // The interpreter accepts only G43 among the forms that apply a length. The others
    // are refused, and a refused line forgets every position: counted, never passed.
    it.each([['G43.1 Z0'], ['G43.2 H1'], ['G43.4 H1'], ['G44 H1']])(
      '%j is refused, so the rapids after it are not checked',
      (header) => {
        expect(run(header)).toEqual({ found: [], unchecked: true });
      },
    );

    it("doesn't change the travel check's own ids", () => {
      const steps = interpret(parse('G0 Z5\nG43 H1\nG0 Z5\n')).steps;
      const frames = steps.flatMap((s) => (s.kind === 'linear' && s.frame ? [s.frame] : []));
      expect(frames.map((f) => f.ids.Z === frames[0]?.ids.Z)).toEqual([true, false]);
      expect(frames.map((f) => f.work.Z)).toEqual([1, 1]);
    });
  });

  it("the usual CAM opening is quiet: X and Y first, Z still the interpreter's 0", () => {
    // A box topped at Z20: before the first Z word, the tip's Z isn't known.
    const tall: StockBox = { ...BLOCK, min: { X: 0, Y: 0, Z: 0 }, size: { X: 100, Y: 50, Z: 20 } };
    expect(check('G0 X50 Y25\nG0 Z25\n', [tall])).toEqual([]);
    expect(check('G0 Z25\nG0 X50 Y25\n', [tall])).toEqual([]);
    // Once known, a rapid down into it is flagged, judged where it ends.
    expect(lines(check('G0 X50 Y25\nG0 Z10\n', [tall]))).toEqual([2]);
  });

  it('reports the first shape a rapid meets, once per rapid', () => {
    const other: StockBox = { ...BLOCK, id: 'b2', name: 'Other', min: { X: 200, Y: 0, Z: -20 } };
    const ds = check('G0 X-10 Y25 Z-5\nG0 X310\n', [BLOCK, other]);
    expect(lines(ds)).toEqual([2]);
    expect(ds[0]?.message).toContain('"Block"');
  });

  it('caps the reports and counts the rest', () => {
    const src = 'G0 X-10 Y25 Z-5\n' + 'G0 X110\nG0 X-10\n'.repeat(5);
    const ds = check(src, [BLOCK], { maxReports: 3 });
    expect(ds.map((d) => d.code)).toEqual([
      'STOCK_RAPID_COLLISION',
      'STOCK_RAPID_COLLISION',
      'STOCK_RAPID_COLLISION',
      'STOCK_RAPID_COLLISION_MORE',
    ]);
    expect(ds[3]?.message).toContain('7 more');
  });

  it('a long workpiece the spindle cannot rise above: travel must go round it', () => {
    // A fictional beam along -X whose top stands 10 mm above Z0, the highest the tool
    // can go; the bit parks against its end, at X0 Y50.
    const beam: StockBox = {
      kind: 'box',
      id: 'beam',
      name: 'Beam',
      min: { X: -500, Y: 0, Z: -90 },
      size: { X: 500, Y: 100, Z: 100 },
    };
    const park = { X: 8, Y: 50, Z: 0 };
    // Straight from the park position to the far side of the beam: through it.
    expect(lines(check('G0 Z0\nG0 X-100 Y-10\n', [beam], { toolRadius: 8 }, park))).toEqual([2]);
    // Out in front of the end, along beside the beam, then in: clear all the way.
    const round = 'G0 Z0\nG0 X20 Y50\nG0 Y-20\nG0 X-100\nG0 Y-8\n';
    expect(check(round, [beam], { toolRadius: 8 }, park)).toEqual([]);
  });

  it('a program kept off the stock is silent, at the cutter radius too', () => {
    // Round the block at 10 mm: in front, beside, then down beside it and along.
    const src = 'G0 X-10 Y-10 Z5\nG0 Z-15\nG0 X110\nG0 Y60\nG0 X-10\nG0 Y-10\n';
    expect(check(src, [BLOCK], { toolRadius: 8 })).toEqual([]);
  });
});

describe('checkStockMoves: the same check on moves from anywhere', () => {
  it('gives what checkStock gives on the same program', () => {
    const src = 'G0 X-10 Y25 Z5\nG0 Z-5\nG0 X110\nG1 X50 F500\nG0 X-10 Y25 Z-5\n';
    const steps = interpret(parse(src)).steps;
    const moves = steps.flatMap((s) =>
      s.kind === 'linear' || s.kind === 'arc'
        ? [{ rapid: s.kind === 'linear' && s.rapid, from: s.from, to: s.to, line: s.line }]
        : [],
    );
    expect(checkStockMoves(moves, [BLOCK])).toEqual(checkStock(steps, [BLOCK]));
    expect(lines(checkStockMoves(moves, [BLOCK]))).toEqual([3, 5]);
  });

  it('stockMoves carries what is known, so its rapids alone give the same result', () => {
    const src = 'G0 X50 Y25\nG1 Z5 F500\nG0 X-10\nG0 Z-5\nG0 X110\nG55\nG0 X50\n';
    const steps = interpret(parse(src)).steps;
    const all = [...stockMoves(steps)];
    expect(all.map((m) => [m.line, m.fromKnown, m.toKnown, m.apart])).toEqual([
      [1, false, false, false], // Z not yet commanded
      [2, false, true, false],
      [3, true, true, false],
      [4, true, true, false],
      [5, true, true, false],
      [7, true, false, true], // after G55
    ]);
    const rapids = all.filter((m) => m.rapid);
    expect(checkStockMoves(rapids, [BLOCK])).toEqual(checkStock(steps, [BLOCK]));
    expect(checkStock(steps, [BLOCK]).map((d) => [d.code, d.line])).toEqual([
      ['STOCK_RAPID_COLLISION', 5],
      ['STOCK_NOT_CHECKED', 7],
    ]);
  });
});

describe('rapidHitsBox: agrees with a brute-force sample along the move', () => {
  // Independent of stock.ts: whether (x, y) is within rr of the block's footprint, by
  // cases (the sides pushed out, and a disc at each corner). A negative rr shrinks it.
  const X0 = 0;
  const X1 = 100;
  const Y0 = 0;
  const Y1 = 50;
  const within = (x: number, y: number, rr: number): boolean => {
    if (rr <= 0) return x >= X0 - rr && x <= X1 + rr && y >= Y0 - rr && y <= Y1 + rr;
    if (x >= X0 - rr && x <= X1 + rr && y >= Y0 && y <= Y1) return true;
    if (x >= X0 && x <= X1 && y >= Y0 - rr && y <= Y1 + rr) return true;
    for (const [cx, cy] of [
      [X0, Y0],
      [X1, Y0],
      [X0, Y1],
      [X1, Y1],
    ] as const) {
      if ((x - cx) ** 2 + (y - cy) ** 2 <= rr * rr) return true;
    }
    return false;
  };
  // The least rr that reaches (x, y), by bisection on `within`: its footprint distance.
  const reach = (x: number, y: number): number => {
    let lo = -40;
    let hi = 400;
    for (let i = 0; i < 50; i++) {
      const m = (lo + hi) / 2;
      if (within(x, y, m)) hi = m;
      else lo = m;
    }
    return hi;
  };

  it('for random moves and radii, in both directions', () => {
    const coord = fc.double({ min: -50, max: 150, noNaN: true });
    fc.assert(
      fc.property(
        coord,
        coord,
        coord,
        coord,
        coord,
        coord,
        fc.double({ min: 0, max: 10, noNaN: true }),
        (ax, ay, az, bx, by, bz, r) => {
          const a = { X: ax, Y: ay, Z: az / 4 };
          const b = { X: bx, Y: by, Z: bz / 4 };
          const hit = rapidHitsBox(a, b, BLOCK, r);
          // Brute force: the deepest overlap over 2,001 points along the move.
          let best = -Infinity;
          const N = 2000;
          for (let i = 0; i <= N; i++) {
            const t = i / N;
            const z = a.Z + (b.Z - a.Z) * t;
            if (!(z < 0 - 1e-6)) continue;
            best = Math.max(best, r - reach(a.X + (b.X - a.X) * t, a.Y + (b.Y - a.Y) * t));
          }
          // Sampling misses at most a step's worth of depth.
          const step = Math.hypot(b.X - a.X, b.Y - a.Y) / N + 1e-6;
          if (hit) {
            // Not shallower than seen, and not deeper than could be there.
            expect(hit.overlap).toBeGreaterThanOrEqual(best - 1e-6);
            expect(hit.overlap).toBeLessThanOrEqual(best + step + 1e-6);
            // Its reported point is on the move, below the top, and overlapping.
            expect(hit.at.Z).toBeLessThan(0);
            expect(within(hit.at.X, hit.at.Y, r + 1e-6)).toBe(true);
          } else {
            expect(best).toBeLessThanOrEqual(step);
          }
          if (best > step) expect(hit).not.toBeNull();
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('validateStock', () => {
  it('accepts boxes with finite numbers, positive sizes and unique ids', () => {
    expect(validateStock([BLOCK])).toEqual([]);
  });

  it('names each problem', () => {
    const bad = [
      { ...BLOCK, size: { X: 0, Y: 1, Z: 1 } },
      { ...BLOCK, min: { X: Number.NaN, Y: 0, Z: 0 } },
      { ...BLOCK, kind: 'sphere' } as unknown as StockBox,
    ];
    const p = validateStock(bad);
    expect(p).toHaveLength(4);
    expect(p.join('\n')).toMatch(/above zero/);
    expect(p.join('\n')).toMatch(/used twice/);
    expect(p.join('\n')).toMatch(/finite/);
    expect(p.join('\n')).toMatch(/only boxes/);
  });

  it('refuses a far corner that overflows', () => {
    const huge = { ...BLOCK, min: { X: 1e308, Y: 0, Z: 0 }, size: { X: 1e308, Y: 1, Z: 1 } };
    expect(validateStock([huge]).join('\n')).toMatch(/far corner/);
  });

  it('checkStock refuses invalid shapes and options rather than guessing', () => {
    const steps = interpret(parse('G0 X1\n')).steps;
    expect(() => checkStock(steps, [{ ...BLOCK, size: { X: -1, Y: 1, Z: 1 } }])).toThrow(TypeError);
    expect(() => checkStock(steps, [BLOCK], { toolRadius: -1 })).toThrow(TypeError);
    for (const maxReports of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => checkStock(steps, [BLOCK], { maxReports })).toThrow(/maxReports/);
    }
    expect(checkStock(steps, [BLOCK], { maxReports: 1 })).toEqual([]);
  });

  it("refuses a move that isn't finite numbers, rather than passing it as clear", () => {
    const bad = {
      rapid: true,
      from: { X: 0, Y: 0, Z: 5 },
      to: { X: Number.NaN, Y: 25, Z: -5 },
      line: 1,
    };
    expect(() => checkStockMoves([bad], [BLOCK])).toThrow(/line 1/);
  });

  it("caps a box's name in messages and escapes what's in it", () => {
    const name = `Evil\n\u001b[31m"${'x'.repeat(100)}`;
    const ds = check('G0 X-10 Y25 Z-5\nG0 X110\n', [{ ...BLOCK, name }]);
    const msg = ds[0]?.message ?? '';
    expect(msg.includes('\n') || msg.includes('\u001b')).toBe(false);
    expect(msg).toContain('"Evil\\n\\u001b[31m\\"');
    expect(msg).toContain('…"');
    expect(msg).not.toContain('x'.repeat(70));
  });
});
