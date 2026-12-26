// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import { GENERIC, interpret, MASSO_G3, parse, transformText, type TransformOp } from '../index.js';

// Parcel 4c (ADR-0036): feed and spindle overrides.

const o = (src: string, op: TransformOp, dialect = GENERIC) =>
  transformText(src, [op], { dialect });
const codes = (r: { diagnostics: readonly { code: string }[] }) => r.diagnostics.map((d) => d.code);
/** The feed each feed move actually runs at, mm/min, as the interpreter reads the result. */
const feeds = (src: string) =>
  interpret(parse(src))
    .steps.filter((s) => (s.kind === 'linear' && !s.rapid) || s.kind === 'arc')
    .map((s) =>
      (s.kind === 'linear' || s.kind === 'arc') && s.feed?.mode === 'per-minute'
        ? s.feed.mmPerMinute
        : null,
    );

const JOB =
  'G21 G90\nG0 X0 Y0 Z5\nG1 Z-1 F200\nG1 X10 F800\nG1 Y10\nG0 Z5\nG0 X20\nG1 Z-1 F200\nG1 X30 F800';

describe('feed override', () => {
  it('scales every F word for a plain override', () => {
    const r = o(JOB, { op: 'feed', percent: 90 });
    expect(r.text).toBe(JOB.replace(/F200/g, 'F180').replace(/F800/g, 'F720'));
    expect(feeds(r.text)).toEqual([180, 720, 720, 180, 720]);
  });

  it('overrides only plunges, restoring the cutting feed after each', () => {
    const src = 'G21 G90\nG0 X0 Y0 Z5\nF600\nG1 Z-1\nG1 X10\nG1 Z-2\nG1 Y10';
    const r = o(src, { op: 'feed', percent: 50, only: 'plunge' });
    expect(r.text).toBe(
      'G21 G90\nG0 X0 Y0 Z5\nF600\nG1 Z-1 F300\nG1 X10 F600\nG1 Z-2 F300\nG1 Y10 F600',
    );
    expect(feeds(r.text)).toEqual([300, 600, 300, 600]);
    // Cuts only: the plunges keep 600.
    expect(feeds(o(src, { op: 'feed', percent: 120, only: 'cut' }).text)).toEqual([
      600, 720, 600, 720,
    ]);
  });

  it('overrides a range of lines, and restores the feed after it', () => {
    const r = o(JOB, { op: 'feed', percent: 50, lines: { from: 4, to: 5 } });
    expect(feeds(r.text)).toEqual([200, 400, 400, 200, 800]);
    expect(r.text.split('\n')[7]).toBe('G1 Z-1 F200');
  });

  it('counts drilling cycles as plunges', () => {
    const src = 'G21 G90\nG0 X0 Y0 Z5\nF300\nG81 X5 Y5 Z-3 R2\nG80\nG1 X10 F800';
    expect(o(src, { op: 'feed', percent: 50, only: 'plunge' }).text).toBe(
      'G21 G90\nG0 X0 Y0 Z5\nF300\nG81 X5 Y5 Z-3 R2 F150\nG80\nG1 X10 F800',
    );
  });

  it('keeps inch feeds to 2 decimals and inverse time scaled too', () => {
    expect(o('G20 G1 X1 F33', { op: 'feed', percent: 90 }).text).toBe('G20 G1 X1 F29.70');
    expect(o('G21 G93 G1 X1 F2', { op: 'feed', percent: 50 }).text).toBe('G21 G93 G1 X1 F1');
  });

  it('refuses a selective override behind control flow; a plain one is fine', () => {
    const src = 'G21\no100 sub\nG1 Z-1 F100\no100 endsub\no100 call';
    expect(codes(o(src, { op: 'feed', percent: 50, only: 'plunge' }))).toContain(
      'TRANSFORM_CONTROL_FLOW',
    );
    expect(o(src, { op: 'feed', percent: 50 }).text).toContain('G1 Z-1 F50');
  });

  it('says when moves run before any F (the machine rate)', () => {
    expect(
      codes(o('G21\nG1 X1\nG1 Z-1 F100', { op: 'feed', percent: 50, only: 'cut' }, MASSO_G3)),
    ).toContain('TRANSFORM_FEED_UNSET');
  });
});

describe('spindle override', () => {
  it("scales S, except Masso M66's S (a line count)", () => {
    expect(o('M3 S18000\nG1 X1 F100\nS12000', { op: 'spindle', percent: 90 }).text).toBe(
      'M3 S16200\nG1 X1 F100\nS10800',
    );
    expect(o('M66 P1 L3 S2', { op: 'spindle', percent: 50 }, MASSO_G3).text).toBe('M66 P1 L3 S2');
    expect(
      o('M3 S18000\nS12000', { op: 'spindle', percent: 50, lines: { from: 2, to: 2 } }).text,
    ).toBe('M3 S18000\nS6000');
  });
});

describe('override ops are validated', () => {
  it.each([
    { op: 'feed' },
    { op: 'feed', percent: 0 },
    { op: 'feed', percent: 90, only: 'rapid' },
    { op: 'feed', percent: 90, lines: { from: 5, to: 2 } },
    { op: 'spindle', percent: 90, only: 'cut' },
  ])('refuses %j', (op) => {
    expect(codes(o('G1 X1 F100', op as unknown as TransformOp))).toContain('TRANSFORM_BAD_OP');
  });

  it('refuses a selective override past a block-deletable feed line, where "/" is a switch', () => {
    // With block delete on, line 2 is skipped and line 3 would run at F300, not 100.
    const src = 'G21 G90\nG1 X1 F300\n/G1 Z-1 F100\nG1 Z-2\nG1 X2\nM2';
    const r = transformText(src, [{ op: 'feed', percent: 50, only: 'plunge' }]);
    expect(r.ok).toBe(false);
    expect(r.diagnostics.map((d) => `${d.code}@${d.line}`)).toEqual(['TRANSFORM_BLOCK_DELETE@3']);
    // A plain override is right either way; so is Masso, which runs "/" lines.
    expect(transformText(src, [{ op: 'feed', percent: 50 }]).ok).toBe(true);
    expect(
      transformText(src, [{ op: 'feed', percent: 50, only: 'plunge' }], { dialect: MASSO_G3 }).ok,
    ).toBe(true);
    // A block-deletable line that doesn't feed is fine.
    expect(
      transformText('G21\nG1 X1 F300\n/M8\nG1 Z-1\nM2', [
        { op: 'feed', percent: 50, only: 'plunge' },
      ]).ok,
    ).toBe(true);
  });

  it('refuses an override whose result no controller reads, rather than write an exponent', () => {
    for (const op of [
      { op: 'feed', percent: 1e300 },
      { op: 'feed', percent: 1e300, only: 'plunge' },
      { op: 'spindle', percent: 1e300 },
    ] as const) {
      const src = 'G21 G90\nM3 S18000\nG1 X1 F300\nG1 Z-1\nM2';
      const r = transformText(src, [op]);
      expect(r.ok, JSON.stringify(op)).toBe(false);
      expect(r.text).toBe(src);
      expect(r.diagnostics.map((d) => d.code)).toContain('TRANSFORM_OUT_OF_RANGE');
    }
  });
});

describe('synchronised motion: tapping and threading', () => {
  // F is the pitch times S there, so scaling one alone changes the pitch.
  const TAP = 'G21 G90 G17\nM3 S500\nG0 X0 Y0 Z5\nG84 X10 Y10 Z-10 R2 F625\nG80\nM2\n';

  it('refuses a feed override in a program that taps, naming the line', () => {
    for (const op of [
      { op: 'feed', percent: 50 },
      { op: 'feed', percent: 50, only: 'cut' },
      { op: 'feed', percent: 50, lines: { from: 2, to: 2 } },
    ] as TransformOp[]) {
      const r = o(TAP, op);
      expect(r.ok).toBe(false);
      expect(r.text).toBe(TAP);
      const e = r.diagnostics.find((d) => d.severity === 'error');
      expect(e?.code).toBe('TRANSFORM_SYNCHRONISED');
      expect(e?.line).toBe(4);
      expect(e?.message).toContain('G84 taps a hole');
    }
  });

  it('refuses a spindle override there too', () => {
    const r = o(TAP, { op: 'spindle', percent: 50 });
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain('TRANSFORM_SYNCHRONISED');
  });

  it('refuses threading (G33, G76) and the rigid-tap codes', () => {
    for (const g of [
      'G33 Z-10 K1.5',
      'G33.1 Z-10 K1.25',
      'G76 P1.5 Z-10 I-0.5 J0.2 K0.9',
      'G74 X0 Y0 Z-5 R2 F500',
    ]) {
      const r = o(`G21 G90\nM3 S400\nG0 X0 Y0 Z2\n${g}\nM2\n`, { op: 'feed', percent: 80 });
      expect(r.ok, g).toBe(false);
      expect(r.diagnostics.find((d) => d.severity === 'error')?.message).toMatch(
        /cuts a thread|taps a hole/,
      );
    }
  });

  it('still overrides a program that only drills', () => {
    const r = o('G21 G90\nM3 S500\nG0 X0 Y0 Z5\nG81 X10 Y10 Z-10 R2 F600\nG80\nM2\n', {
      op: 'feed',
      percent: 50,
    });
    expect(r.ok).toBe(true);
    expect(r.text).toContain('F300');
  });
});

describe('small feeds', () => {
  it('writes more decimals where the source has too few, within 0.01%', () => {
    expect(o('G21 G90\nG1 X1 F0.4\nM2\n', { op: 'feed', percent: 10 }).text).toBe(
      'G21 G90\nG1 X1 F0.04\nM2\n',
    );
    expect(o('G21 G90\nG1 X1 F0.1\nM2\n', { op: 'feed', percent: 50 }).text).toBe(
      'G21 G90\nG1 X1 F0.05\nM2\n',
    );
    // In inches too, and in feed per revolution, where small numbers are the rule.
    expect(o('G20 G90 G95\nG1 X1 F0.002\nM2\n', { op: 'feed', percent: 33 }).text).toBe(
      'G20 G90 G95\nG1 X1 F0.00066\nM2\n',
    );
    // Still the source's decimals where they hold it.
    expect(o('G21 G90\nG1 X1 F800\nM2\n', { op: 'feed', percent: 90 }).text).toBe(
      'G21 G90\nG1 X1 F720\nM2\n',
    );
  });

  it('writes an inserted F the same way', () => {
    const r = o('G21 G90\nG1 Z-1 F0.4\nG1 X10\nM2\n', { op: 'feed', percent: 10, only: 'cut' });
    expect(r.text).toBe('G21 G90\nG1 Z-1 F0.4\nG1 X10 F0.04\nM2\n');
  });

  it('refuses a feed six decimals cannot hold within 0.01%', () => {
    const r = o('G21 G90\nG1 X1 F0.00001\nM2\n', { op: 'feed', percent: 1 });
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain('TRANSFORM_FEED_PRECISION');
  });
});

describe('spindle override on a range of lines: S is modal', () => {
  const sp = (src: string, from: number, to: number, dialect = GENERIC) =>
    o(src, { op: 'spindle', percent: 50, lines: { from, to } }, dialect);

  it('restores the original speed after the range', () => {
    const r = sp('G21 G90\nM3 S1000\nG1 X1 F100\nS2000\nG1 X2\nG1 X3\nM2\n', 4, 5);
    expect(r.ok).toBe(true);
    expect(r.text).toBe('G21 G90\nM3 S1000\nG1 X1 F100\nS1000\nG1 X2\nG1 X3 S2000\nM2\n');
  });

  it('scales a speed set before the range, inside it', () => {
    const r = sp('G21 G90\nM3 S1000\nG1 X1 F100\nG1 X2\nG1 X3\nM2\n', 4, 4);
    expect(r.text).toBe('G21 G90\nM3 S1000\nG1 X1 F100\nG1 X2 S500\nG1 X3 S1000\nM2\n');
  });

  it('refuses a "/" line that sets the speed, where block delete is a switch', () => {
    const r = sp('G21 G90\nM3 S1000\n/S1500\nG1 X1 F100\nM2\n', 4, 4);
    expect(r.ok).toBe(false);
    expect(r.diagnostics[0]?.message).toContain('This "/" line sets the spindle speed');
    // On the Masso, "/" lines always run.
    expect(sp('G21 G90\nM3 S1000\n/S1500\nG1 X1 F100\nM2\n', 4, 4, MASSO_G3).ok).toBe(true);
  });

  it('refuses a range that starts or ends on a line that may not run', () => {
    const r = sp('G21 G90\nM3 S1000\nG1 X1 F100\n/G1 X2\nG1 X3\nM2\n', 4, 5);
    expect(r.ok).toBe(false);
    expect(r.diagnostics[0]?.message).toContain(
      'start or end the range on a line that always runs',
    );
  });

  it('refuses a range in a program with subroutines or calls', () => {
    const r = sp('G21 G90\nM3 S1000\no100 sub\nG1 X1 F100\no100 endsub\no100 call\nM2\n', 4, 4);
    expect(r.ok).toBe(false);
    expect(codes(r)).toContain('TRANSFORM_CONTROL_FLOW');
  });

  it('never writes an S on an M66 line, whose S counts lines', () => {
    const r = sp('G21 G90\nM3 S1000\nG1 X1 F100\nM66 P0 L3 Q5 S0\nG1 X3\nM2\n', 4, 5, MASSO_G3);
    expect(r.ok).toBe(false);
    expect(r.diagnostics[0]?.message).toContain('is an M66, whose S counts lines');
  });
});

describe('a feed override on a range of lines, and lines a Masso M66 may skip', () => {
  const SKIP = 'G21 G90\nG1 X1 F100\nM66 P0 L3 Q5 S1\nG1 X2 F200\nG1 X3\nG1 X4\nM2\n';
  const feed = (src: string, op: TransformOp) => o(src, op, MASSO_G3);

  it('refuses a range when a skipped line sets the feed: the F after it depends on the input', () => {
    const r = feed(SKIP, { op: 'feed', percent: 50, lines: { from: 5, to: 5 } });
    expect(r.ok).toBe(false);
    expect(r.text).toBe(SKIP);
    const e = r.diagnostics.find((d) => d.severity === 'error');
    expect(e?.line).toBe(4);
    expect(e?.message).toContain('M66 at line 3 skips this line');
  });

  it('refuses plunges or cuts only, for the same reason', () => {
    expect(feed(SKIP, { op: 'feed', percent: 50, only: 'cut' }).ok).toBe(false);
  });

  it('refuses after an M66 whose S is no count of lines', () => {
    const r = feed(SKIP.replace('S1', 'S1.5'), {
      op: 'feed',
      percent: 50,
      lines: { from: 5, to: 6 },
    });
    expect(r.ok).toBe(false);
  });

  it('a plain override of every feed still works: each F is scaled wherever it runs', () => {
    const r = feed(SKIP, { op: 'feed', percent: 50 });
    expect(r.ok).toBe(true);
    expect(r.text).toBe(SKIP.replace('F100', 'F50').replace('F200', 'F100'));
  });

  it('a skip range with no feed in it is fine', () => {
    const src = 'G21 G90\nG1 X1 F100\nM66 P0 L3 Q5 S1\nM8\nG1 X3\nM2\n';
    const r = feed(src, { op: 'feed', percent: 50, lines: { from: 5, to: 5 } });
    expect(r.ok).toBe(true);
    expect(r.text).toBe(src.replace('G1 X3', 'G1 X3 F50').concat(''));
  });
});
