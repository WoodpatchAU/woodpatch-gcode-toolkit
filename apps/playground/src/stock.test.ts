// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import { describe, expect, it } from 'vitest';
import {
  MAX_BOXES,
  MAX_COORD,
  nextId,
  parseStock,
  serialiseStock,
  stockMessage,
  type StockState,
} from './stock.js';

const GOOD: StockState = {
  toolRadius: 8,
  boxes: [
    {
      id: 's1',
      name: 'Beam',
      min: { X: -500, Y: 0, Z: -90 },
      size: { X: 500, Y: 90, Z: 100 },
      color: '#c8a165',
      visible: true,
    },
  ],
};
const file = (over: Record<string, unknown> = {}) => ({
  ...(JSON.parse(serialiseStock(GOOD)) as Record<string, unknown>),
  ...over,
});
const withBox = (b: Record<string, unknown>) => file({ boxes: [{ ...GOOD.boxes[0], ...b }] });

describe('a stock file', () => {
  it('round-trips through its JSON', () => {
    expect(parseStock(JSON.parse(serialiseStock(GOOD)))).toEqual(GOOD);
  });

  it('is refused unless it says what it is', () => {
    expect(parseStock({})).toMatch(/isn't a stock file/);
    expect(parseStock(file({ version: 2 }))).toMatch(/isn't a stock file/);
    expect(parseStock([1, 2])).toMatch(/isn't a stock file/);
  });

  it('is refused, with the reason, for any bad field', () => {
    expect(parseStock(file({ toolRadius: -1 }))).toMatch(/tool radius/);
    expect(parseStock(file({ boxes: 'no' }))).toMatch(/no list of boxes/);
    expect(parseStock(file({ boxes: Array(MAX_BOXES + 1).fill(GOOD.boxes[0]) }))).toMatch(
      /over 50/,
    );
    expect(parseStock(withBox({ id: '<img>' }))).toMatch(/bad id/);
    expect(parseStock(withBox({ name: 'x'.repeat(81) }))).toMatch(/at most 80/);
    expect(parseStock(withBox({ min: { X: 0, Y: 0 } }))).toMatch(/three numbers/);
    expect(parseStock(withBox({ size: { X: 1, Y: 1, Z: 'big' } }))).toMatch(/three numbers/);
    expect(parseStock(withBox({ size: { X: 0, Y: 1, Z: 1 } }))).toMatch(/above zero/);
    expect(parseStock(withBox({ color: 'red' }))).toMatch(/#rrggbb/);
    expect(parseStock(withBox({ visible: 'yes' }))).toMatch(/true or false/);
    expect(parseStock(file({ boxes: [GOOD.boxes[0], GOOD.boxes[0]] }))).toMatch(/used twice/);
  });
});

describe('nextId', () => {
  const box = (id: string) => ({ ...GOOD.boxes[0], id }) as never;
  it('is one above the largest in use', () => {
    expect(nextId([])).toBe('s1');
    expect(nextId([box('s7'), box('x')])).toBe('s8');
  });

  it('never makes an id the next load would refuse', () => {
    // A huge imported number: one past it would print as s1e+21.
    const huge = nextId([box(`s${'9'.repeat(22)}`), box('s3')]);
    expect(huge).toBe('s4');
    expect(nextId([box('s999999')])).toBe('s1');
    expect(nextId([box('s999999'), box('s1'), box('s2')])).toBe('s3');
    for (const id of [huge, nextId([box('s999999')])]) {
      expect(parseStock(withBox({ id }))).not.toBeTypeOf('string');
    }
  });
});

describe('coordinates', () => {
  it(`are refused past ±${MAX_COORD} mm, which would break the framing`, () => {
    expect(parseStock(withBox({ min: { X: 1e308, Y: 0, Z: 0 } }))).toMatch(/within/);
    expect(parseStock(withBox({ size: { X: MAX_COORD + 1, Y: 1, Z: 1 } }))).toMatch(/within/);
    expect(parseStock(withBox({ min: { X: -MAX_COORD, Y: 0, Z: 0 } }))).not.toBeTypeOf('string');
  });
});

describe('the panel message never reads as all clear when not everything was checked', () => {
  const counts = (judged: number, apart: number, unset = 0) => ({
    total: judged + apart + unset,
    judged,
    apart,
    unset,
  });

  it('with nothing judged, says only that', () => {
    expect(stockMessage(counts(0, 5), 0, false, 3)).toBe(
      'No rapid could be checked: they end in another work frame (G55, G92, G53, cutter compensation).',
    );
    expect(stockMessage(counts(0, 0, 2), 0, false, 3)).toBe(
      'No rapid could be checked: they end before the program sets X, Y and Z.',
    );
    expect(stockMessage(counts(0, 0), 0, false, 3)).toBe('The program has no rapids to check.');
    // One rapid: "it", not "they".
    expect(stockMessage(counts(0, 1), 0, false, 3)).toBe(
      "The program's one rapid couldn't be checked: it ends in another work frame (G55, G92, G53, cutter compensation).",
    );
  });

  it('with some judged, counts both', () => {
    expect(stockMessage(counts(12, 4), 0, false, 3)).toBe(
      "None of the 12 rapids checked reaches into the visible stock. 4 rapids weren't checked: they end in another work frame (G55, G92, G53, cutter compensation).",
    );
    expect(stockMessage(counts(1, 1, 1), 0, false, 3)).toBe(
      "The one rapid checked doesn't reach into the visible stock. 2 rapids weren't checked: they end in another work frame (G55, G92, G53, cutter compensation) or before the program sets X, Y and Z.",
    );
    expect(stockMessage(counts(3, 0, 1), 0, false, 3)).toBe(
      "None of the 3 rapids checked reaches into the visible stock. 1 rapid wasn't checked: it ends before the program sets X, Y and Z.",
    );
  });

  it('reports collisions, the cap, and the radius-0 caveat', () => {
    expect(stockMessage(counts(5, 0), 1, false, 0)).toBe(
      '1 rapid reaches into the stock: see the diagnostics. Tool radius 0: the centre line only.',
    );
    expect(stockMessage(counts(500, 2), 100, true, 3)).toMatch(
      /^100\+ rapids reach into the stock: see the diagnostics\. 2 rapids weren't checked/,
    );
  });
});
