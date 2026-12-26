// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import { readFileSync } from 'node:fs';
import { parse } from '@woodpatch/gcode-core';
import { contentHash, parseStrictJson } from '@woodpatch/gcode-db';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import {
  ERRORS,
  MAX_GCODE_BYTES,
  MAX_LISTED,
  MAX_GCODE_LINES,
  MAX_TEXT,
  countLines,
  errorBody,
  parseRequest,
  type ErrorCode,
} from './contract.js';

// The cap tests build and parse inputs of up to 25 MB: seconds on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

const RECORD = readFileSync(
  new URL('../../db-schema/examples/example-router.json', import.meta.url),
  'utf8',
);
const GOOD = { v: 1, scope: 'contact:3f2a-11', gcode: 'G0 X1\n', machine: RECORD };
const body = (o: Record<string, unknown>): string => JSON.stringify(o);
const codeOf = (text: string): ErrorCode | 'ok' => {
  const r = parseRequest(text);
  return r.ok ? 'ok' : r.error.error.code;
};

describe('parseRequest', () => {
  it('accepts a good request, and hashes the record as received', () => {
    const r = parseRequest(body(GOOD));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.request.scope).toBe(GOOD.scope);
    expect(r.request.gcode).toBe(GOOD.gcode);
    const parsed = parseStrictJson(RECORD);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(r.request.recordHash).toBe(contentHash(parsed.value));
  });

  it('refuses a body that is not strict JSON', () => {
    expect(codeOf('{')).toBe('REQUEST_MALFORMED');
    expect(codeOf('{"v":1,"v":1}')).toBe('REQUEST_MALFORMED');
    // Equal after escapes are decoded: still a repeated key.
    expect(codeOf('{"v":1,"\\u0076":1}')).toBe('REQUEST_MALFORMED');
    expect(codeOf('{"v":1,"scope":"\\ud800"}')).toBe('REQUEST_MALFORMED');
  });

  it('reads the version before anything else', () => {
    expect(codeOf('[]')).toBe('REQUEST_INVALID');
    expect(codeOf(body({ ...GOOD, v: undefined }))).toBe('REQUEST_INVALID');
    for (const v of [2, 0, '1', null, 1.5]) {
      expect(codeOf(body({ ...GOOD, v })), String(v)).toBe('REQUEST_VERSION');
    }
    // A request of another version is judged by that version, not this one's fields.
    expect(codeOf(body({ v: 2, other: true }))).toBe('REQUEST_VERSION');
  });

  it('refuses unknown and reserved fields, and a hash the caller supplies', () => {
    for (const extra of ['toolId', 'materialId', 'hash', 'recordHash', 'dialect', '__proto__']) {
      const text = body({ ...GOOD }).replace(/}$/, `,${JSON.stringify(extra)}:"1"}`);
      expect(codeOf(text), extra).toBe('REQUEST_INVALID');
    }
    for (const missing of ['scope', 'gcode', 'machine']) {
      expect(codeOf(body({ ...GOOD, [missing]: undefined })), missing).toBe('REQUEST_INVALID');
    }
  });

  it('takes scope as an opaque token, 1-64 of A-Z a-z 0-9 : _ -', () => {
    for (const scope of ['a', 'staff:0b9e-77', 'A_b-C:9', 'x'.repeat(64)]) {
      expect(codeOf(body({ ...GOOD, scope })), scope).toBe('ok');
    }
    for (const scope of ['', 'x'.repeat(65), 'a b', 'a/b', 'a.b', 'é', 'a\n', 1, null]) {
      expect(codeOf(body({ ...GOOD, scope })), String(scope)).toBe('REQUEST_INVALID');
    }
  });

  it('takes the G-code and the record as strings', () => {
    expect(codeOf(body({ ...GOOD, gcode: ['G0'] }))).toBe('REQUEST_INVALID');
    // The record travels as its own text (ADR-0041's wire form), never as an object.
    expect(codeOf(body({ ...GOOD, machine: JSON.parse(RECORD) }))).toBe('REQUEST_INVALID');
  });

  it('refuses G-code over its byte or line cap, at the cap itself accepted', () => {
    expect(codeOf(body({ ...GOOD, gcode: 'G'.repeat(MAX_GCODE_BYTES) }))).toBe('ok');
    expect(codeOf(body({ ...GOOD, gcode: 'G'.repeat(MAX_GCODE_BYTES + 1) }))).toBe(
      'PROGRAM_TOO_LARGE',
    );
    // Bytes, not characters: é is two.
    expect(codeOf(body({ ...GOOD, gcode: 'é'.repeat(MAX_GCODE_BYTES / 2 + 1) }))).toBe(
      'PROGRAM_TOO_LARGE',
    );
    // n line breaks are n + 1 lines, as core reads them.
    expect(codeOf(body({ ...GOOD, gcode: '\n'.repeat(MAX_GCODE_LINES - 1) }))).toBe('ok');
    expect(codeOf(body({ ...GOOD, gcode: '\n'.repeat(MAX_GCODE_LINES) }))).toBe(
      'PROGRAM_TOO_LARGE',
    );
  });

  it("lists at most MAX_LISTED of a record's problems", () => {
    // 300 unknown fields, each a problem of its own.
    const extra = Array.from({ length: 300 }, (_, i) => `"x${i}":1`).join(',');
    const r = parseRequest(body({ ...GOOD, machine: RECORD.replace(/}\s*$/, `,${extra}}`) }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.error.code).toBe('MACHINE_INVALID');
    expect(r.error.error.problems).toHaveLength(MAX_LISTED);
  });

  it('bounds every text in an error body, and its problems', () => {
    const long = 'm'.repeat(2 * MAX_TEXT);
    const problems = Array.from({ length: MAX_LISTED + 5 }, () => ({
      code: 'MACHINE_UNKNOWN_FIELD' as const,
      path: long,
      message: long,
    }));
    const e = errorBody('MACHINE_INVALID', long, problems).error;
    expect(e.message).toHaveLength(MAX_TEXT);
    expect(e.problems).toHaveLength(MAX_LISTED);
    for (const p of e.problems ?? []) {
      expect(p.path).toHaveLength(MAX_TEXT);
      expect(p.message).toHaveLength(MAX_TEXT);
    }
  });

  it('accepts 1.0 and 1e0 as version 1: JSON has one number 1', () => {
    expect(codeOf(body(GOOD).replace('"v":1', '"v":1.0'))).toBe('ok');
    expect(codeOf(body(GOOD).replace('"v":1', '"v":1e0'))).toBe('ok');
  });

  it('refuses a bad record, listing why', () => {
    const r = parseRequest(body({ ...GOOD, machine: RECORD.replace('"generic"', '"grbl"') }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.error.code).toBe('MACHINE_INVALID');
    expect(r.error.error.problems?.map((p) => p.path)).toEqual(['dialect']);
    expect(codeOf(body({ ...GOOD, machine: '{' }))).toBe('MACHINE_INVALID');
  });

  it("never quotes the request's content in a message", () => {
    const secret = 'SECRET-JOB-7';
    const cases: string[] = [
      body({ ...GOOD, v: secret }),
      body({ ...GOOD, scope: `${secret} x` }),
      body({ ...GOOD, gcode: [secret] }),
      body({ ...GOOD, gcode: `(${secret})${'G'.repeat(MAX_GCODE_BYTES)}` }),
      body({ ...GOOD, machine: RECORD.replace('"Example router (fictional)"', `"${secret}\n"`) }),
      `{"v":1,"scope":"${secret}`,
    ];
    for (const text of cases) {
      const r = parseRequest(text);
      expect(r.ok).toBe(false);
      expect(JSON.stringify(r)).not.toContain(secret);
    }
    // A field name is the exception, escaped to printable ASCII.
    const r = parseRequest(body({ ...GOOD }).replace(/}$/, ',"a\\u2028b":1}'));
    expect(r.ok ? '' : r.error.error.message).toContain('"a\\u2028b"');
  });
});

describe('countLines', () => {
  it("counts lines as core's parser does", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^[a\r\n]{0,30}$/), (text) => {
        expect(countLines(text)).toBe(parse(text).lines.length);
      }),
      { numRuns: 2000 },
    );
  });
});

describe('ERRORS', () => {
  it("is exactly ADR-0044's table: every code, status and retriable flag", () => {
    // A literal copy of the ADR's table: the caller branches on these, so drift is red.
    expect(ERRORS).toEqual({
      REQUEST_TOO_LARGE: { status: 413, retriable: false },
      REQUEST_MALFORMED: { status: 400, retriable: false },
      REQUEST_INVALID: { status: 400, retriable: false },
      REQUEST_VERSION: { status: 400, retriable: false },
      MACHINE_INVALID: { status: 422, retriable: false },
      PROGRAM_TOO_LARGE: { status: 413, retriable: false },
      ESTIMATE_BUDGET_EXCEEDED: { status: 422, retriable: false },
      SERVER_BUSY: { status: 503, retriable: true },
      SCOPE_BUSY: { status: 429, retriable: true },
      METHOD_NOT_ALLOWED: { status: 405, retriable: false },
      NOT_FOUND: { status: 404, retriable: false },
      UNSUPPORTED_MEDIA_TYPE: { status: 415, retriable: false },
      INTERNAL: { status: 500, retriable: false },
    });
  });

  it("matches the table in ADR-0044's text", () => {
    const adr = readFileSync(new URL('../../../docs/DECISIONS.md', import.meta.url), 'utf8');
    // ADR-0044's own section only: a later ADR reusing a code mustn't silently win.
    const from = adr.indexOf('## ADR-0044');
    const to = adr.indexOf('\n## ', from + 1);
    const section = adr.slice(from, to === -1 ? undefined : to);
    const rows = [...section.matchAll(/^\s*\| ([A-Z_]+) +\| (\d{3}) +\| (yes|no) +\|/gm)];
    expect(rows).toHaveLength(Object.keys(ERRORS).length);
    const table = rows.map((m) => [m[1], { status: Number(m[2]), retriable: m[3] === 'yes' }]);
    expect(Object.fromEntries(table)).toEqual(ERRORS);
  });

  it('only busy answers are retriable, and every status is an HTTP error status', () => {
    const retriable = Object.entries(ERRORS)
      .filter(([, e]) => e.retriable)
      .map(([c]) => c);
    expect(retriable.sort()).toEqual(['SCOPE_BUSY', 'SERVER_BUSY']);
    for (const e of Object.values(ERRORS)) expect(e.status).toBeGreaterThanOrEqual(400);
  });
});
