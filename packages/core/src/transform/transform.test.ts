// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  formatLike,
  GENERIC,
  LINUXCNC,
  interpret,
  MASSO_G3,
  mapOf,
  parse,
  transformText,
  type Dialect,
  type GeometricOp,
  type TransformOp,
} from '../index.js';

// Parcel 4a (ADR-0033): translate, rotate, mirror, scale.

const t = (src: string, ops: TransformOp[], dialect: Dialect = GENERIC) =>
  transformText(src, ops, { dialect });
const codes = (r: { diagnostics: readonly { code: string }[] }) => r.diagnostics.map((d) => d.code);

describe('formatLike', () => {
  it('keeps the source decimals when exact, else at least the minimum', () => {
    expect(formatLike(10, '10', 3)).toBe('10');
    expect(formatLike(-10, '10', 3)).toBe('-10');
    expect(formatLike(10.25, '10', 3)).toBe('10.250');
    expect(formatLike(10.75, '10.5', 3)).toBe('10.750');
    expect(formatLike(1.2345678, '1.000000', 3)).toBe('1.234568');
    expect(formatLike(-0, '0.000', 3)).toBe('0.000');
    expect(formatLike(-0.0001, '0.000', 3)).toBe('0.000'); // no negative zero
    expect(formatLike(-0.5, '.5', 3)).toBe('-.5');
    expect(formatLike(3, '2.', 3)).toBe('3.');
    expect(formatLike(1.23456, '1', 4)).toBe('1.2346');
  });
});

describe('translate', () => {
  it('moves absolute coordinates and leaves incremental ones alone', () => {
    expect(t('G90 G1 X10 Y5 Z-1', [{ op: 'translate', x: 0.25, y: -5, z: 1 }]).text).toBe(
      'G90 G1 X10.250 Y0 Z0',
    );
    expect(t('G91 G1 X10 Y5', [{ op: 'translate', x: 3, y: 4 }]).text).toBe('G91 G1 X10 Y5');
  });

  it("works in the program's units: mm in the op, inches in the file", () => {
    expect(t('G20 G90 G0 X1 Y2.5', [{ op: 'translate', x: 25.4, y: 1 }]).text).toBe(
      'G20 G90 G0 X2 Y2.5394',
    );
  });

  it("touches nothing it needn't: comments, spacing, case, other lines", () => {
    const src = '%\n(header) N10 g1 x 5.0 y2 (keep)\r\nM30\n%';
    expect(t(src, [{ op: 'translate', x: 1 }]).text).toBe(
      '%\n(header) N10 g1 x 6.0 y2 (keep)\r\nM30\n%',
    );
  });
});

describe('rotate', () => {
  it('turns a quarter exactly: values move between X and Y, letters stay put', () => {
    expect(t('G90 G1 X10 Y5', [{ op: 'rotate', degrees: 90 }]).text).toBe('G90 G1 X-5 Y10');
    expect(t('G1 X 9.843750 Y 0.100000', [{ op: 'rotate', degrees: -90 }]).text).toBe(
      'G1 X 0.100000 Y -9.843750',
    );
    // A single-axis move stays single-axis: X feeds only Y'.
    expect(t('G90 G1 X10', [{ op: 'rotate', degrees: 90 }]).text).toBe('G90 G1 Y10');
  });

  it('rotates arc centres as vectors (G91.1) and keeps R', () => {
    expect(t('G17 G2 X10 Y0 I5 J0', [{ op: 'rotate', degrees: 90 }]).text).toBe(
      'G17 G2 X0 Y10 I0 J5',
    );
    expect(t('G2 X10 Y0 R5', [{ op: 'rotate', degrees: 180 }]).text).toBe('G2 X-10 Y0 R5');
  });

  it('rotates about a point', () => {
    expect(t('G0 X10 Y0', [{ op: 'rotate', degrees: 90, about: { x: 10, y: 0 } }]).text).toBe(
      'G0 X10 Y0',
    );
  });

  it('at any angle writes both X and Y, from the position it knows', () => {
    const r = t('G90 G0 X10 Y0\nG1 X20 F100', [{ op: 'rotate', degrees: 30 }]);
    expect(r.ok).toBe(true);
    // 10·sin 30° is 5 to within rounding: exact at Y0's decimals, so written Y5.
    expect(r.text).toBe('G90 G0 X8.660 Y5\nG1 X17.321 Y10 F100');
  });

  it('refuses a general rotation where the position is unknown, or behind control flow', () => {
    const r = t('G90 G1 X10 F100', [{ op: 'rotate', degrees: 30 }]);
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain('TRANSFORM_UNKNOWN_POSITION');
    expect(r.text).toBe('G90 G1 X10 F100'); // unchanged
    const o = t('G0 X0 Y0\no100 sub\nG1 X1 F10\no100 endsub', [{ op: 'rotate', degrees: 30 }]);
    expect(codes(o)).toContain('TRANSFORM_CONTROL_FLOW');
  });

  it('refuses to turn an XZ/YZ-plane arc out of its plane', () => {
    expect(codes(t('G18 G2 X10 Z0 I5 K0', [{ op: 'rotate', degrees: 90 }]))).toContain(
      'TRANSFORM_PLANE_ARC',
    );
    expect(t('G18 G2 X10 Z0 I5 K0', [{ op: 'rotate', degrees: 180 }]).text).toBe(
      'G18 G3 X-10 Z0 I-5 K0',
    ); // X reversed in the ZX plane: the arc turns the other way
  });
});

describe('mirror', () => {
  it('negates the axis, flips arc direction and cutter compensation, and warns', () => {
    const r = t('G41 G2 X10 Y0 I5 J0', [{ op: 'mirror', axis: 'x' }]);
    expect(r.text).toBe('G42 G3 X-10 Y0 I-5 J0');
    expect(codes(r)).toContain('TRANSFORM_MIRROR_DIRECTION');
  });

  it('about a line, keeping leading zeros in G02', () => {
    expect(t('G02 X10 Y2 R3', [{ op: 'mirror', axis: 'y', about: 1 }]).text).toBe('G03 X10 Y0 R3');
  });

  it('flips an arc only in the planes the mirrored axis lies in', () => {
    expect(t('G19 G2 Y10 Z0 J5 K0', [{ op: 'mirror', axis: 'x' }]).text).toBe(
      'G19 G2 Y10 Z0 J5 K0',
    );
    expect(t('G19 G2 Y10 Z0 J5 K0', [{ op: 'mirror', axis: 'y' }]).text).toBe(
      'G19 G3 Y-10 Z0 J-5 K0',
    );
  });

  it('refuses a modal arc direction carried into a plane that needs the other handling', () => {
    // G2 set in XY (flipped by a Y mirror), then carried into YZ... also flipped there
    // (Y is in YZ): consistent. Into ZX (not flipped by a Y mirror): refused.
    const r = t('G17 G2 X1 Y1 I1 J0\nG18\nX2 Z1 I1 K0', [{ op: 'mirror', axis: 'y' }]);
    expect(codes(r)).toContain('TRANSFORM_ARC_DIRECTION_MODAL');
  });
});

describe('scale', () => {
  it('scales about a point; depths kept unless asked', () => {
    expect(t('G1 X10 Y4 Z-2', [{ op: 'scale', x: 2, about: { x: 5, y: 0 } }]).text).toBe(
      'G1 X15 Y8 Z-2',
    );
    expect(t('G1 X10 Y4 Z-2', [{ op: 'scale', x: 0.5, z: 0.5 }]).text).toBe('G1 X5 Y2 Z-1');
  });

  it('scales arcs evenly (R too), and refuses to make an ellipse', () => {
    expect(t('G2 X10 Y0 R5', [{ op: 'scale', x: 2 }]).text).toBe('G2 X20 Y0 R10');
    expect(codes(t('G2 X10 Y0 R5', [{ op: 'scale', x: 2, y: 1 }]))).toContain(
      'TRANSFORM_ARC_SCALE',
    );
    expect(t('G1 X10 Y10', [{ op: 'scale', x: 2, y: 1 }]).text).toBe('G1 X20 Y10');
  });

  it('refuses non-positive factors', () => {
    expect(codes(t('G1 X1', [{ op: 'scale', x: -1 }]))).toContain('TRANSFORM_BAD_OP');
  });
});

describe('what a transform leaves alone, and what stops it', () => {
  // ── Review of #33: each of these came back ok with a silently wrong toolpath ──

  it("fills an incremental move's missing axis with 0, not the absolute position", () => {
    const r = t('G90 G0 X10 Y20\nG91 G1 X5 F100', [{ op: 'rotate', degrees: 30 }]);
    expect(r.ok).toBe(true);
    // The vector (5, 0) rotated 30°: (4.330, 2.500). Not X-5.670 Y19.821.
    expect(r.text.split('\n')[1]).toBe('G91 G1 X4.330 Y2.500 F100');
  });

  it('carries rounding between incremental words: no drift over 10,000 steps', () => {
    const src = [
      'G21 G90 G0 X0 Y0',
      'G91 G1 F100',
      ...Array.from({ length: 10_000 }, () => 'G1 X0.1'),
    ];
    for (const op of [
      { op: 'rotate', degrees: 30 },
      { op: 'rotate', degrees: 10 },
      { op: 'scale', x: 1 / 3, z: 1 / 3 },
    ] as GeometricOp[]) {
      const r = t(src.join('\n'), [op]);
      expect(r.ok).toBe(true);
      const steps = interpret(parse(r.text)).steps.filter((s) => s.kind === 'linear');
      const end = steps[steps.length - 1]?.to;
      const m = mapOf(op);
      // The exact end: (1000, 0) mapped as a vector from the origin (the start is 0,0).
      expect(Math.abs((end?.X ?? 0) - m.a * 1000)).toBeLessThan(0.001);
      expect(Math.abs((end?.Y ?? 0) - m.c * 1000)).toBeLessThan(0.001);
    }
    // Each op now runs both programs through the interpreter to check its result: three
    // ops on 10,000 lines take longer than the default 5 s on a busy machine.
  }, 30_000);

  it('refuses G10 L20 except on Masso, where L20 means something else', () => {
    expect(codes(t('G10 L20 P1 X0\nG1 X1', [{ op: 'translate', x: 1 }]))).toContain(
      'TRANSFORM_UNSUPPORTED_CODE',
    );
    expect(t('G10 L20 P1 X0\nG1 X1', [{ op: 'translate', x: 1 }], MASSO_G3).ok).toBe(true);
  });

  it.each([
    'G68 X0 Y0 R30',
    'G5 X1 Y1 I1 J0 P1 Q0',
    'G43.1 Z2',
    'G87 X1 Y1 Z-1 R1 I1 J1 K1',
    'G38.2 Z-10 F10',
  ])("refuses a code it doesn't model: %s", (line) => {
    const r = t(`G21 G90 G0 X0 Y0\n${line}\nG1 X1 F10`, [{ op: 'mirror', axis: 'x' }]);
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain('TRANSFORM_UNSUPPORTED_CODE');
  });

  it('refuses control flow under every op, but not a bare program number', () => {
    const sub = 'G0 X0 Y0\no100 sub\nG91 G1 X1 F10\no100 endsub\no100 call';
    for (const op of [
      { op: 'rotate', degrees: 90 },
      { op: 'translate', x: 1 },
    ] as TransformOp[])
      expect(codes(t(sub, [op]))).toContain('TRANSFORM_CONTROL_FLOW');
    expect(
      codes(t('G0 X0 Y0\nM98 P100\nG1 X1 F10', [{ op: 'rotate', degrees: 90 }], MASSO_G3)),
    ).toContain('TRANSFORM_CONTROL_FLOW');
    expect(t('O1234\nG0 X1 Y1', [{ op: 'rotate', degrees: 90 }], MASSO_G3).ok).toBe(true);
  });

  it('refuses a move from a machine position the transform left as written', () => {
    // G53 X50 Y70 is untouched; G0 X30 alone would leave Y at the machine's 70.
    const r = t('G21 G90\nG53 G0 X50 Y70\nG0 X30\nG1 Z-1 F100', [{ op: 'rotate', degrees: 90 }]);
    expect(r.ok).toBe(false);
    expect(r.diagnostics.find((d) => d.code === 'TRANSFORM_UNKNOWN_POSITION')?.line).toBe(3);
    // Re-commanding both axes absolutely is fine.
    expect(
      t('G21 G90\nG53 G0 X50 Y70\nG0 X30 Y5\nG1 Z-1 F100', [{ op: 'rotate', degrees: 90 }]).ok,
    ).toBe(true);
    // A Z-only retract taints only Z: an XY-only transform carries on.
    expect(
      t('G21 G90\nG0 X1 Y1\nG53 G0 Z0\nG0 X2 Y2\nG0 Z5', [{ op: 'rotate', degrees: 90 }]).ok,
    ).toBe(true);
    expect(t('G21 G90\nG0 X1 Y1\nG28 G91 Z0\nG90 G0 X2 Y2', [{ op: 'mirror', axis: 'x' }]).ok).toBe(
      true,
    );
  });

  it('lets rapids travel at a Z retract height under a Z translation, and nothing else', () => {
    // Review of #33: every real job retracts for a tool change; strict refusal made Z
    // translation unusable. Rapids with no Z word travel at the retract height.
    const job = 'G21 G90\nG53 G0 Z0\nG0 X10 Y10\nG0 Z5\nG1 Z-1 F100\nG1 X20';
    const r = t(job, [{ op: 'translate', z: -2 }], MASSO_G3);
    expect(r.ok).toBe(true);
    expect(r.text).toBe('G21 G90\nG53 G0 Z0\nG0 X10 Y10\nG0 Z3\nG1 Z-3 F100\nG1 X20');
    expect(codes(r)).toContain('TRANSFORM_RETRACT_TRAVEL');
    // A feed move at the retract height, an incremental Z, or a cycle: still refused.
    for (const next of ['G1 X10 F100', 'G91 G0 Z-5', 'G81 X10 Y10 Z-1 R2 F100'])
      expect(codes(t(`G21 G90\nG53 G0 Z0\n${next}`, [{ op: 'translate', z: -2 }]))).toContain(
        'TRANSFORM_UNKNOWN_POSITION',
      );
    // XY still untransformed: rapids aren't exempt.
    expect(codes(t('G21 G90\nG53 G0 X0 Y0\nG0 X10', [{ op: 'translate', x: 1 }]))).toContain(
      'TRANSFORM_UNKNOWN_POSITION',
    );
  });

  it('refuses the Masso G68 rotations the review found changing R (pinned as found)', () => {
    const cycle = t(
      'G21 G90 G81 Z-1 R2 F100\nG68 X10 Y0 R30',
      [{ op: 'translate', z: 1 }],
      MASSO_G3,
    );
    expect(cycle.ok).toBe(false);
    expect(cycle.diagnostics.find((d) => d.code === 'TRANSFORM_UNSUPPORTED_CODE')?.line).toBe(2);
    const arc = t(
      'G21 G90 G0 X0 Y0\nG2 X10 Y0 I5 J0 F100\nG68 X10 Y0 R30',
      [{ op: 'scale', x: 2 }],
      MASSO_G3,
    );
    expect(arc.ok).toBe(false);
    expect(codes(arc)).toContain('TRANSFORM_UNSUPPORTED_CODE');
  });

  it('leaves G28/G30 as written: a quarter turn must not home a different axis', () => {
    const r = t('G21 G90 G0 X1 Y1\nG28 G91 X0\nG90 G0 X2 Y2', [{ op: 'rotate', degrees: 90 }]);
    expect(r.ok).toBe(true);
    expect(r.text.split('\n')[1]).toBe('G28 G91 X0');
    expect(codes(r)).toContain('TRANSFORM_HOME');
  });

  it('refuses ops with missing, misspelt or extra fields', () => {
    for (const op of [
      { op: 'rotate', deg: 90 },
      { op: 'rotate', degrees: 90, about: { x: 1 } },
      { op: 'translate', x: 1, w: 2 },
      { op: 'scale' },
      { op: 'mirror', axis: 'z' },
      { op: 'spin', degrees: 90 },
    ])
      expect(codes(t('G1 X1', [op as unknown as TransformOp]))).toContain('TRANSFORM_BAD_OP');
  });

  it('refuses expressions and parameters in words it would change', () => {
    const r = t('#1=5\nG1 X[#1+2] Y3', [{ op: 'rotate', degrees: 90 }]);
    expect(r.ok).toBe(false);
    expect(r.diagnostics.find((d) => d.code === 'TRANSFORM_EXPRESSION')?.line).toBe(2);
    // …but not in words it wouldn't: a translation along X leaves Y[...] alone.
    expect(t('G1 X1 Y[#1]', [{ op: 'translate', x: 1 }]).text).toBe('G1 X2 Y[#1]');
  });

  it('refuses G92 and G52, leaves G53 and G10 alone with warnings', () => {
    expect(codes(t('G92 X0\nG1 X1', [{ op: 'translate', x: 1 }]))).toContain('TRANSFORM_OFFSET');
    expect(codes(t('G52 X10\nG1 X1', [{ op: 'translate', x: 1 }]))).toContain('TRANSFORM_OFFSET');
    const r = t('G53 G0 X0 Y0\nG10 L2 P1 X5\nG1 X1 Y1', [{ op: 'translate', x: 1 }]);
    expect(r.text).toBe('G53 G0 X0 Y0\nG10 L2 P1 X5\nG1 X2 Y1');
    expect(codes(r)).toEqual(expect.arrayContaining(['TRANSFORM_G53', 'TRANSFORM_G10']));
  });

  it("knows Masso's K is a cycle repeat count, not a coordinate", () => {
    expect(t('G90 G81 X10 Y10 Z-2 R1 K3', [{ op: 'translate', x: 1, z: -1 }], MASSO_G3).text).toBe(
      'G90 G81 X11 Y10 Z-3 R0 K3',
    );
  });
});

describe('values no controller could read are refused', () => {
  const SRC = 'G21 G90\nG0 X1 Y2\nG2 X3 Y2 I1 J0 F100\nG91 G1 X0.5\nM2';

  it('refuses huge and overflowing results, naming the lines', () => {
    for (const op of [
      { op: 'scale', x: 1e308, y: 1e308 },
      { op: 'translate', x: 1e300 },
      { op: 'scale', x: 1e20 },
      { op: 'rotate', degrees: 30, about: { x: 1e300, y: 0 } },
    ] as const) {
      const r = transformText(SRC, [op]);
      expect(r.ok, JSON.stringify(op)).toBe(false);
      expect(r.text).toBe(SRC);
      expect(r.diagnostics.map((d) => d.code)).toContain('TRANSFORM_OUT_OF_RANGE');
      expect(r.diagnostics[0]?.line).toBeGreaterThan(0);
    }
    // The message shows the value itself, not a rounded exponent.
    const just = transformText('G21\nG0 X0', [{ op: 'translate', x: 1_000_000.0004 }]);
    expect(just.diagnostics[0]?.message).toContain('1000000.0004');
    // Up to the limit is fine.
    expect(transformText('G21\nG0 X1', [{ op: 'translate', x: 999_999 }]).text).toBe(
      'G21\nG0 X1000000',
    );
  });

  it('the formatter throws rather than write an exponent or Infinity', () => {
    expect(() => formatLike(1e21, '1', 3)).toThrow(RangeError);
    expect(() => formatLike(Infinity, '1', 3)).toThrow(RangeError);
    expect(() => formatLike(Number.NaN, '1', 3)).toThrow(RangeError);
    expect(formatLike(-1_000_000, '1', 3)).toBe('-1000000');
  });

  it('property: any scale or move either refuses, or writes only plain numbers in range', () => {
    const big = fc.oneof(
      fc.double({ min: -1e308, max: 1e308, noNaN: true, noDefaultInfinity: true }),
      fc.integer({ min: -2_000_000, max: 2_000_000 }),
    );
    fc.assert(
      fc.property(
        fc.oneof(
          big.map((x) => ({ op: 'translate' as const, x, y: 1 })),
          big.filter((x) => x !== 0).map((x) => ({ op: 'scale' as const, x, y: x })),
          big.map((x) => ({ op: 'rotate' as const, degrees: 45, about: { x, y: 0 } })),
        ),
        (op) => {
          const r = transformText(SRC, [op]);
          if (!r.ok) {
            expect(r.text).toBe(SRC);
            return;
          }
          for (const m of r.text.matchAll(/[A-Z]([^A-Z\s()]+)/g)) {
            const v = m[1] as string;
            expect(v, r.text).toMatch(/^[+-]?(\d+\.?\d*|\.\d+)$/);
            expect(Math.abs(Number(v)), r.text).toBeLessThanOrEqual(1_000_000);
          }
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('lines that may not run', () => {
  // A "/" line (where block delete is a switch) or a line a Masso M66 skips may not
  // run, so a mode it sets is in force afterwards only sometimes.
  const err = (r: ReturnType<typeof t>) => r.diagnostics.find((d) => d.severity === 'error');

  it('refuses a mode word on a "/" line, naming the line and what to do', () => {
    for (const [mode, op] of [
      ['G91', { op: 'translate', x: 5 }],
      ['G20', { op: 'translate', x: 5 }],
      ['G90', { op: 'rotate', degrees: 90 }],
      ['G18', { op: 'mirror', axis: 'x' }],
      ['G90.1', { op: 'scale', x: 2 }],
    ] as const) {
      const src = `G21 G90 G17\nG0 X0 Y0\n/${mode}\nG1 X10 Y0 F100\nG1 X20 Y5\nM2\n`;
      const r = t(src, [op]);
      expect(r.ok, mode).toBe(false);
      expect(r.text).toBe(src);
      expect(err(r)?.code).toBe('TRANSFORM_CONTROL_FLOW');
      expect(err(r)?.line).toBe(3);
      expect(err(r)?.message).toContain(`sets ${mode}`);
      expect(err(r)?.message).toContain('Take the "/" off this line');
    }
  });

  it('refuses a motion word on a "/" line only when a later line relies on it, and it maps differently', () => {
    const op: GeometricOp = { op: 'rotate', degrees: 30 };
    // The X Y I J line arcs or cuts straight, depending on the switch.
    const arc = t('G21 G90 G17\nG0 X0 Y0\nG1 X1 Y0 F100\n/G2\nX10 Y0 I5 J0\nM2\n', [op]);
    expect(arc.ok).toBe(false);
    expect(arc.diagnostics.find((d) => d.severity === 'error')?.message).toContain('sets G2');
    // G0 and G1 map alike, so which one runs doesn't change the result.
    expect(t('G21 G90\nG0 X0 Y0\nG1 X1 Y0 F100\n/G0\nX10 Y0\nM2\n', [op]).ok).toBe(true);
    // Nothing after it relies on it.
    expect(t('G21 G90\nG0 X0 Y0\n/G2\nG1 X10 Y0 F100\nM2\n', [op]).ok).toBe(true);
  });

  it('also on LinuxCNC, whose block delete is a switch too', () => {
    expect(t('G90\n/G91\nG1 X1 F1\n', [{ op: 'translate', x: 1 }], LINUXCNC).ok).toBe(false);
  });

  it('doesn\'t refuse a feed, spindle or tool word on a "/" line: the geometry doesn\'t change', () => {
    const r = t('G21 G90\nG0 X0 Y0\n/F200 S12000 M3\n/T2 M6\nG1 X10 Y5 F100\nM2\n', [
      { op: 'translate', x: 5 },
    ]);
    expect(r.ok).toBe(true);
    expect(r.text).toBe('G21 G90\nG0 X5 Y0\n/F200 S12000 M3\n/T2 M6\nG1 X15 Y5 F100\nM2\n');
  });

  it('moves a "/" line that only moves, and checks it with block delete on and off', () => {
    const r = t('G21 G90\nG0 X0 Y0\n/G1 X3 Y4 F100\nG1 X10 Y5\nM2\n', [
      { op: 'rotate', degrees: 90 },
    ]);
    expect(r.ok).toBe(true);
    expect(r.text).toBe('G21 G90\nG0 X0 Y0\n/G1 X-4 Y3 F100\nG1 X-5 Y10\nM2\n');
  });

  it('refuses a rotation that needs a position a "/" line may or may not have set', () => {
    const r = t('G21 G90\nG0 X0 Y0\n/G1 Y4 F100\nG1 X10\nM2\n', [{ op: 'rotate', degrees: 30 }]);
    expect(r.ok).toBe(false);
    expect(err(r)?.code).toBe('TRANSFORM_UNKNOWN_POSITION');
    expect(err(r)?.line).toBe(4);
    expect(err(r)?.message).toContain('whether line 3 ran');
    // Given explicitly, it's fine.
    expect(
      t('G21 G90\nG0 X0 Y0\n/G1 Y4 F100\nG1 X10 Y0\nM2\n', [{ op: 'rotate', degrees: 30 }]).ok,
    ).toBe(true);
  });

  it('runs "/" lines on the Masso, which always does (test T7), so nothing is refused', () => {
    const r = t(
      'G21 G90\nG0 X0 Y0\n/G91\nG1 X10 F100\nM2\n',
      [{ op: 'translate', x: 5 }],
      MASSO_G3,
    );
    expect(r.ok).toBe(true);
    expect(r.text).toBe('G21 G90\nG0 X5 Y0\n/G91\nG1 X10 F100\nM2\n'); // X10 is incremental there
  });

  it('refuses a mode word in the lines a Masso M66 skips', () => {
    const src = 'G21 G90\nG0 X0 Y0\nM66 P0 L3 Q5 S1\nG91\nG1 X10 F100\nM2\n';
    const r = t(src, [{ op: 'translate', x: 5 }], MASSO_G3);
    expect(r.ok).toBe(false);
    expect(err(r)?.line).toBe(4);
    expect(err(r)?.message).toContain('M66 at line 3 skips this line');
    // After the range, it's a mode like any other.
    expect(
      t(
        'G21 G90\nG0 X0 Y0\nM66 P0 L3 Q5 S1\nG4 P1\nG91\nG1 X10 F100\nM2\n',
        [{ op: 'translate', x: 5 }],
        MASSO_G3,
      ).ok,
    ).toBe(true);
  });

  it('refuses an M66 whose S is no count of lines', () => {
    const r = t('G21 G90\nM66 P0 L3 Q5 S1.5\nG1 X1 F100\n', [{ op: 'translate', x: 5 }], MASSO_G3);
    expect(r.ok).toBe(false);
    expect(err(r)?.message).toContain("isn't a whole number of lines");
  });

  it('refuses rounding it cannot carry, in one of several M66 ranges', () => {
    const src =
      'G21 G90\nG0 X0 Y0\nG91\nM66 P0 L3 Q5 S1\nG1 X0.1 F100\nM66 P1 L3 Q5 S1\nG1 X0.1\nM2\n';
    expect(t(src, [{ op: 'rotate', degrees: 30 }], MASSO_G3).ok).toBe(false);
    // A mirror converts exactly, so nothing needs carrying.
    expect(t(src, [{ op: 'mirror', axis: 'x' }], MASSO_G3).ok).toBe(true);
  });
});

describe('the check of every result against the original, by running both', () => {
  it("catches a result whose moves don't land where the map puts them", async () => {
    const { checkMapped } = await import('./check.js');
    const { skipsOf } = await import('./skips.js');
    const original = parse('G21 G90\nG0 X0 Y0\nG1 X10 Y5 F100\nG1 X20 Y5\nM2\n');
    const wrong = parse('G21 G90\nG0 X1 Y0\nG1 X11 Y5 F100\nG1 X20 Y5\nM2\n'); // line 4 not moved
    const m = mapOf({ op: 'translate', x: 1 });
    const c = checkMapped(original, wrong, m, GENERIC, skipsOf(original, GENERIC), new Map());
    expect(c.errors.map((e) => [e.code, e.line])).toEqual([['TRANSFORM_RUN_DIFFERS', 4]]);
    const right = parse('G21 G90\nG0 X1 Y0\nG1 X11 Y5 F100\nG1 X21 Y5\nM2\n');
    expect(
      checkMapped(original, right, m, GENERIC, skipsOf(original, GENERIC), new Map()).errors,
    ).toEqual([]);
  });

  it('compares every move, not only where the program ends', async () => {
    const { checkMapped } = await import('./check.js');
    const { skipsOf } = await import('./skips.js');
    const original = parse('G21 G90\nG0 X0 Y0\nG1 X10 F100\nG1 X20\nM2\n');
    // The middle move is wrong, the end is right.
    const wrong = parse('G21 G90\nG0 X0 Y0\nG1 X12 F100\nG1 X20\nM2\n');
    const m = mapOf({ op: 'translate' });
    const c = checkMapped(original, wrong, m, GENERIC, skipsOf(original, GENERIC), new Map());
    expect(c.errors.map((e) => e.line)).toEqual([3]);
  });
});

describe('the run check, where the preview stops', () => {
  // A "/" line with a repeat count past the step limit: the preview stops there with
  // block delete off, and runs to the end with it on (the line skipped).
  // (In G91: a repeat in G90 drills the same hole, which the preview counts once.)
  const STOPS_OFF =
    'G21 G90 G17\nG0 X0 Y0 Z5\nG91\n/G81 X0.001 Y0 Z-1 R1 L1000000 F100\nG80\nG90\nG1 X5 F100\nM2\n';

  it('warns when either switch position stops, saying which', () => {
    const r = t(STOPS_OFF, [{ op: 'translate', x: 1 }]);
    expect(r.ok).toBe(true);
    const w = r.diagnostics.find((d) => d.code === 'TRANSFORM_UNCHECKED');
    expect(w?.message).toContain('line 4 with block delete off');
    expect(w?.message).not.toContain('block delete on');
  });

  it('refuses a result that stops sooner than an original that stops too', async () => {
    const { checkMapped } = await import('./check.js');
    const { skipsOf } = await import('./skips.js');
    const big = 'G91 G81 X0.001 Y0 Z-1 R1 L1000000';
    const original = parse(`G21 G90 G17\nG0 X0 Y0 Z5\nG1 X1 F100\nG1 X2\nG1 X3\n${big}\nM2\n`);
    const sooner = parse(`G21 G90 G17\nG0 X0 Y0 Z5\nG1 X1 F100\n${big}\nG1 X3\nG80\nM2\n`);
    const m = mapOf({ op: 'translate' });
    const c = checkMapped(original, sooner, m, GENERIC, skipsOf(original, GENERIC), new Map());
    expect(c.errors.map((e) => e.line)).toEqual([4]);
    expect(c.errors[0]?.message).toContain('the result has stopped');
  });

  it('counts one unknown position against a known one as a difference', async () => {
    const { stepDifference } = await import('./check.js');
    const at = (X: number) => ({ X, Y: 0, Z: 0, A: 0, B: 0, C: 0 });
    const step = (X: number) =>
      ({
        kind: 'linear',
        line: 1,
        rapid: true,
        from: at(0),
        to: at(X),
        feed: null,
        offset: at(0),
      }) as const;
    const m = mapOf({ op: 'translate' });
    expect(stepDifference(step(Number.NaN), step(Number.NaN), m, undefined)).toBeNull();
    expect(stepDifference(step(1), step(Number.NaN), m, undefined)).toBe('it ends somewhere else');
    expect(stepDifference(step(1), step(Number.NaN), m, new Set(['X']))).toBeNull();
  });

  it('says to write an R half circle with I and J when rounding its end moves its centre', () => {
    const half = 'G21 G90 G17\nG0 X0 Y0\nG3 X20.0000 Y0.0000 R10 F100\nM2\n';
    const r = t(half, [{ op: 'rotate', degrees: 30 }]);
    expect(r.ok).toBe(false);
    expect(r.diagnostics.find((d) => d.severity === 'error')?.message).toContain(
      'write this arc with I and J',
    );
    // At 170° the centre is well conditioned: it transforms.
    expect(
      t('G21 G90 G17\nG0 X0 Y0\nG3 X19.8481 Y1.7365 R10 F100\nM2\n', [
        { op: 'rotate', degrees: 30 },
      ]).ok,
    ).toBe(true);
    // The same half circle with I and J transforms.
    expect(
      t('G21 G90 G17\nG0 X0 Y0\nG3 X20 Y0 I10 J0 F100\nM2\n', [{ op: 'rotate', degrees: 30 }]).ok,
    ).toBe(true);
  });
});

describe('a work offset or tool length change part-way', () => {
  // After G55 an axis a move doesn't name keeps its MACHINE position: its coordinate in
  // G55 depends on the offsets, which the transform can't know.
  const SRC = 'G21 G90 G17\nG54\nG0 X10 Y20\nG55\nG0 X5\nM2\n';

  it('refuses a rotation, mirror or scale that would move an unnamed axis', () => {
    for (const op of [
      { op: 'rotate', degrees: 90 },
      { op: 'mirror', axis: 'y' },
      { op: 'scale', x: 2 },
    ] as GeometricOp[]) {
      const r = t(SRC, [op]);
      expect(r.ok, op.op).toBe(false);
      const e = r.diagnostics.find((d) => d.severity === 'error');
      expect(e?.code).toBe('TRANSFORM_UNKNOWN_POSITION');
      expect(e?.line).toBe(5);
      expect(e?.message).toContain('G55 at line 4 changes the work offset');
      expect(e?.message).toContain('Give Y explicitly');
    }
  });

  it('allows a translation, which shifts both programs alike', () => {
    expect(t(SRC, [{ op: 'translate', x: 3, y: 4 }]).ok).toBe(true);
  });

  it('allows it when the first move after the change names every axis the op reshapes', () => {
    expect(
      t('G21 G90 G17\nG54\nG0 X10 Y20\nG55\nG0 X5 Y6\nG1 X7 F100\nM2\n', [
        { op: 'rotate', degrees: 90 },
      ]).ok,
    ).toBe(true);
    // A mirror in Y reshapes Y only: X may stay unnamed.
    expect(t('G21 G90\nG54\nG0 X10 Y20\nG55\nG0 Y6\nM2\n', [{ op: 'mirror', axis: 'y' }]).ok).toBe(
      true,
    );
  });

  it('treats a tool length change the same, for Z, when Z is scaled', () => {
    const src = 'G21 G90\nG0 X0 Y0 Z5\nG43 H2\nG0 X10\nM2\n';
    const r = t(src, [{ op: 'scale', x: 1, z: 2 }]);
    expect(r.ok).toBe(false);
    expect(r.diagnostics.find((d) => d.severity === 'error')?.message).toContain(
      'tool length offset',
    );
    expect(t(src, [{ op: 'rotate', degrees: 90 }]).ok).toBe(true); // Z isn't reshaped
  });

  it("doesn't refuse an offset selected before any position is known", () => {
    expect(t('G21 G90\nG55\nG0 X10 Y20\nG0 X5\nM2\n', [{ op: 'mirror', axis: 'x' }]).ok).toBe(true);
  });
});

describe('a program that never states its units', () => {
  const NONE = 'G90\nG0 X1 Y1\nG1 X2 F10\nM2\n';
  const warned = (r: { diagnostics: readonly { code: string }[] }) =>
    codes(r).includes('TRANSFORM_UNITS_ASSUMED');

  it('a translation is written in the assumed units, millimetres by default, and says so', () => {
    const mm = t(NONE, [{ op: 'translate', x: 25.4 }]);
    expect(mm.ok).toBe(true);
    expect(mm.text).toBe('G90\nG0 X26.400 Y1\nG1 X27.400 F10\nM2\n');
    expect(warned(mm)).toBe(true);
    const inch = t(NONE, [{ op: 'translate', x: 25.4, assume: 'inch' }]);
    expect(inch.ok).toBe(true);
    expect(inch.text).toBe('G90\nG0 X2 Y1\nG1 X3 F10\nM2\n');
    expect(warned(inch)).toBe(true);
    // The warning says what was assumed and what to do if that's wrong.
    const say = (r: typeof mm) =>
      r.diagnostics.find((d) => d.code === 'TRANSFORM_UNITS_ASSUMED')?.message ?? '';
    expect(say(mm)).toContain('assumed to be millimetres');
    expect(say(mm)).toContain('put G20 at its top and transform it again');
    expect(say(inch)).toContain('assumed to be inches');
    expect(say(inch)).toContain('put G21 at its top');
  });

  it('a rotation, mirror or scale about the origin needs no units, and no warning', () => {
    for (const op of [
      { op: 'rotate', degrees: 90 },
      { op: 'mirror', axis: 'x' },
      { op: 'scale', x: 2 },
    ] as GeometricOp[]) {
      const r = t(NONE, [op]);
      expect(r.ok, op.op).toBe(true);
      expect(warned(r), op.op).toBe(false);
    }
  });

  it('a point other than the origin is a length: assumed, and said', () => {
    const r = t(NONE, [{ op: 'rotate', degrees: 90, about: { x: 10, y: 0 } }]);
    expect(r.ok).toBe(true);
    expect(warned(r)).toBe(true);
  });

  it('a program that states its units first: no warning, and assume changes nothing', () => {
    const src = 'G20 G90\nG0 X1 Y1\nM2\n';
    const a = t(src, [{ op: 'translate', x: 25.4 }]);
    const b = t(src, [{ op: 'translate', x: 25.4, assume: 'mm' }]);
    expect(a.text).toBe('G20 G90\nG0 X2 Y1\nM2\n');
    expect(b.text).toBe(a.text);
    expect(warned(a)).toBe(false);
  });

  it('refuses an assume that is not mm or inch', () => {
    const r = t(NONE, [{ op: 'translate', x: 1, assume: 'cm' } as unknown as TransformOp]);
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain('TRANSFORM_BAD_OP');
  });
});
