// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { parse, tokenizeLine, write } from '../index.js';

// The corpus and property tests here take a few seconds, and more on a loaded machine:
// room for that, rather than the default 5 s.
vi.setConfig({ testTimeout: 30_000 });

// Tokenizer hardening for public input (plan §4.8): it never throws, and it runs in time
// linear in the line's length, whatever the line.

describe('the tokenizer on hostile lines', () => {
  it('reads a 10,000-deep sign chain and "#" chain without throwing', () => {
    const signs = `X${'-'.repeat(10_000)}#1`;
    const r = tokenizeLine(signs, 1);
    expect(r.tokens[0]).toMatchObject({ kind: 'word', letter: 'X', value: { kind: 'expression' } });
    expect(r.tokens[0]?.span).toEqual({ start: 0, end: signs.length });
    const hashes = `#${'#'.repeat(10_000)}1=2`;
    const h = tokenizeLine(hashes, 1);
    expect(h.tokens[0]).toMatchObject({ kind: 'assignment' });
    expect(h.tokens[0]?.span.end).toBe(hashes.length);
    // Signs that end in nothing: an error, not a throw.
    expect(tokenizeLine(`X${'+'.repeat(10_000)}`, 1).diagnostics.map((d) => d.code)).toContain(
      'SYNTAX_MISSING_VALUE',
    );
    expect(tokenizeLine('#'.repeat(10_000), 1).diagnostics.map((d) => d.code)).toContain(
      'SYNTAX_MISSING_VALUE',
    );
  });

  it('reads what it read before: signs, ## and functions', () => {
    const value = (src: string) => {
      const t = tokenizeLine(src, 1).tokens[0];
      return t?.kind === 'word' && t.value ? src.slice(t.value.span.start, t.value.span.end) : null;
    };
    expect(value('X-#1')).toBe('-#1');
    expect(value('X - [#2*2]')).toBe('- [#2*2]');
    expect(value('X+SIN[30]')).toBe('+SIN[30]');
    expect(value('X--#1')).toBe('--#1');
    expect(value('X--5')).toBe('--5');
    expect(value('X-5')).toBe('-5');
    expect(value('X##2')).toBe('##2');
    expect(value('X# #2')).toBe('# #2');
    expect(value('XATAN[1]/[2]')).toBe('ATAN[1]/[2]');
    expect(value('XSQRTY')).toBeNull(); // not a function: X has no value
    // The message is built only if kept (review of #61), and still says which letter.
    expect(tokenizeLine('X', 1).diagnostics[0]?.message).toBe('"X" has no value');
  });

  it('reports a malformed "##" from its innermost "#", as it did before the loop', () => {
    const at = (src: string) =>
      tokenizeLine(src, 1)
        .diagnostics.filter((d) => d.code !== 'SYNTAX_UNEXPECTED_CHARACTER')
        .map((d) => `${d.code} ${d.span?.start}-${d.span?.end}`);
    expect(at('X##')).toContain('SYNTAX_MISSING_VALUE 2-3');
    expect(at('X# #')).toContain('SYNTAX_MISSING_VALUE 3-4');
    expect(at('##<abc')).toEqual(['SYNTAX_UNTERMINATED_NAME 1-6']);
    expect(at('X-##')).toContain('SYNTAX_MISSING_VALUE 3-4');
  });

  it('property: no line makes it throw, and every line writes back as it was', () => {
    const piece = fc.constantFrom(
      '-',
      '+',
      '#',
      '##',
      '[',
      ']',
      'X',
      'M',
      'N1',
      'M3',
      'MSG ',
      'SIN[',
      'O100',
      '<',
      '>',
      '(',
      ')',
      ';',
      ' ',
      '1',
      '.',
      '=',
      'e',
      '%',
      '/',
      '*',
      '\u{1F600}',
    );
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 400 }), (parts) => {
        const line = parts.join('');
        expect(() => tokenizeLine(line, 1)).not.toThrow();
        expect(write(parse(line))).toBe(line);
      }),
      { numRuns: 500 },
    );
  });

  it('runs in time linear in the line length on the patterns that were quadratic', () => {
    // Both were quadratic before: M words re-walking every earlier token, and a word's
    // value scanning every following letter. (The sign and "#" chains were recursive,
    // not slow: the no-throw test above covers them.)
    const lines = (n: number) => ['N1 '.repeat(n / 2) + 'M3 '.repeat(n / 2), 'X'.repeat(n)];
    const time = (l: string) => {
      const t0 = performance.now();
      tokenizeLine(l, 1);
      return performance.now() - t0;
    };
    const small = lines(5_000);
    const large = lines(80_000);
    // Sixteen times the length: about 16x the time if linear, 256x if quadratic. A bound
    // of 64x is well clear of both, and the floor ignores short runs. Each length's best
    // reading counts, and a pause (garbage collection, a busy machine) only gets more
    // readings, for up to 2 s: a quadratic scan is over the bound in each.
    large.forEach((l, i) => {
      const s = small[i] as string;
      // The first readings also warm the tokenizer up, so that the short line isn't slow.
      let short = Math.min(...Array.from({ length: 10 }, () => time(s)));
      let long = Infinity;
      const bound = () => Math.max(64 * short, 40);
      const started = performance.now();
      while (long >= bound() && performance.now() - started < 2000) {
        short = Math.min(short, time(s));
        long = Math.min(long, time(l));
      }
      expect(long, `pattern ${i}: ${short} ms → ${long} ms`).toBeLessThan(bound());
    });
  }, 60_000);
});

describe('the tokenizer keeps its diagnostics bounded', () => {
  it('merges a run of the same unexpected character, caps distinct ones, reports each once', () => {
    const run = tokenizeLine('G1 X1 $$$ Y2 @', 1).diagnostics;
    expect(run.map((d) => `${d.span?.start}-${d.span?.end}`)).toEqual(['6-9', '13-14']);
    expect(run[0]?.message).toContain('3 of them');
    expect(tokenizeLine('!'.repeat(2_000_000), 1).diagnostics).toHaveLength(1);
    let mixed = '';
    for (let i = 0; i < 1000; i++) mixed += '!@$%'[i % 4];
    const capped = tokenizeLine(mixed, 1).diagnostics;
    expect(capped).toHaveLength(101);
    expect(capped.at(-1)?.message).toContain('not listed');
    // Every kind of finding is capped, not just unexpected characters (review of #51): a
    // line of bare letters made one SYNTAX_MISSING_VALUE per letter.
    const letters = tokenizeLine('X'.repeat(2_000_000), 1).diagnostics;
    expect(letters).toHaveLength(101);
    expect(letters.at(-1)?.span).toEqual({ start: 100, end: 2_000_000 });
    // The note carries the worst severity it stands for: an error past 100 infos is
    // still an error.
    const quiet = tokenizeLine(`${'X1 2 '.repeat(101)}@`, 1).diagnostics;
    expect(quiet.slice(0, 100).every((d) => d.severity === 'info')).toBe(true);
    expect(quiet.at(-1)?.code).toBe('SYNTAX_TOO_MANY_FINDINGS');
    // The error as the 101st finding: the note is made an error, not left an info.
    const first = tokenizeLine(`${'X1 2 '.repeat(100)}@`, 1).diagnostics;
    expect(first).toHaveLength(101);
    expect(first.at(-1)).toMatchObject({ severity: 'error', code: 'SYNTAX_TOO_MANY_FINDINGS' });
    expect(quiet.at(-1)).toMatchObject({
      severity: 'error',
      message: expect.stringContaining('not listed'),
    });
    // X-## once read "##" twice (after the failed sign chain): one report now.
    const twice = tokenizeLine('X-##', 1).diagnostics.filter(
      (d) => d.code === 'SYNTAX_MISSING_VALUE' && d.span?.start !== 0,
    );
    expect(twice).toHaveLength(1);
  });
});
