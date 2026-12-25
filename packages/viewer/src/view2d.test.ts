// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadProgram } from './program.js';
import { GcodeView2D } from './view2d.js';

// The 2D plan's drawing work, counted. Node has no canvas, so small fakes stand in for
// the DOM: each canvas's context counts the segments drawn on it (lineTo) and the
// copies made onto it (drawImage), and frames run when the test says so.

interface FakeCtx {
  lineTo: number;
  drawImage: number;
}

let contexts: FakeCtx[];
let frames: (() => void)[];
const saved: Record<string, unknown> = {};
const GLOBALS = ['document', 'ResizeObserver', 'requestAnimationFrame', 'cancelAnimationFrame'];

function fakeContext(): FakeCtx {
  const counts: FakeCtx = { lineTo: 0, drawImage: 0 };
  contexts.push(counts);
  // Any other method is a no-op, and any property can be set.
  return new Proxy(counts, {
    get: (t, k) =>
      k === 'lineTo' || k === 'drawImage'
        ? () => t[k]++
        : k in t
          ? t[k as keyof FakeCtx]
          : () => {},
    set: () => true,
  });
}

function fakeCanvas() {
  const ctx = fakeContext();
  return {
    width: 0,
    height: 0,
    style: {},
    getContext: () => ctx,
    addEventListener() {},
    removeEventListener() {},
    remove() {},
  };
}

beforeEach(() => {
  contexts = [];
  frames = [];
  const g = globalThis as Record<string, unknown>;
  for (const k of GLOBALS) saved[k] = g[k];
  g.document = { createElement: () => fakeCanvas() };
  g.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  g.requestAnimationFrame = (cb: () => void) => frames.push(cb);
  g.cancelAnimationFrame = () => {};
});

afterEach(() => {
  const g = globalThis as Record<string, unknown>;
  for (const k of GLOBALS) g[k] = saved[k];
});

/** Runs the frames requested so far. */
const flush = () => {
  const run = frames.splice(0);
  for (const f of run) f();
  return run.length;
};

// 40 cuts on lines 3 to 42, so the path's segments far outnumber one line's.
const SRC = `G21 G90 F100\nG0 X0 Y0\n${Array.from({ length: 40 }, (_, i) => `G1 X${i + 1} Y${i % 2}`).join('\n')}`;

function setup() {
  const container = { clientWidth: 400, clientHeight: 300, appendChild() {} };
  const view = new GcodeView2D(container as unknown as HTMLElement);
  // The view canvas is made first, the base layer second.
  const [screen, base] = contexts as [FakeCtx, FakeCtx];
  view.setProgram(loadProgram(SRC));
  flush();
  return { view, container, screen, base };
}

describe('GcodeView2D drawing', () => {
  it('a highlight change copies the base layer and draws one line, not the program', () => {
    const { view, screen, base } = setup();
    const drawn = base.lineTo;
    expect(drawn).toBeGreaterThan(40); // grid and path
    expect(screen.drawImage).toBe(1);

    const before = screen.lineTo;
    view.highlightLine(10);
    expect(flush()).toBe(1);
    expect(base.lineTo).toBe(drawn); // the base layer wasn't drawn again
    expect(screen.drawImage).toBe(2);
    expect(screen.lineTo - before).toBe(1); // line 10's one segment
  });

  it('a pan, a zoom, a ghost or a new program draws the base layer again', () => {
    const { view, base } = setup();
    let drawn = base.lineTo;
    const again = (what: () => void) => {
      what();
      flush();
      expect(base.lineTo).toBeGreaterThan(drawn);
      drawn = base.lineTo;
    };
    again(() => view.setGhost(loadProgram('G0 X5 Y5\nG1 X6 F100')));
    again(() => view.fit()); // the ghost is framed too: a new transform
    again(() => view.setProgram(loadProgram(SRC)));
  });

  it('a new CSS size draws the base layer again, even at the same pixel size', () => {
    // Review of #101: browser zoom from 1x to 2x halves the CSS size and keeps the
    // pixel size. A layer drawn for the old size would put the path where it was,
    // while the highlight and the click test use the new size.
    const g = globalThis as Record<string, unknown>;
    const dpr = g.devicePixelRatio;
    try {
      g.devicePixelRatio = 1;
      const { view, container, base } = setup();
      const drawn = base.lineTo;
      g.devicePixelRatio = 2;
      container.clientWidth = 200;
      container.clientHeight = 150;
      view.resize();
      flush();
      expect(base.lineTo).toBeGreaterThan(drawn);
    } finally {
      g.devicePixelRatio = dpr;
    }
  });

  it('draws nothing while hidden, and draws once it is shown again', () => {
    const { view, container, screen } = setup();
    container.clientWidth = 0;
    container.clientHeight = 0;
    view.highlightLine(5);
    view.setGhost(loadProgram('G0 X5'));
    expect(flush()).toBe(0);
    const copies = screen.drawImage;

    container.clientWidth = 400;
    container.clientHeight = 300;
    view.resize(); // what the ResizeObserver does when it's shown
    expect(flush()).toBe(1);
    expect(screen.drawImage).toBe(copies + 1);
  });
});
