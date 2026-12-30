// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import { MASSO_G3 } from '@woodpatch/gcode-core';
import { describe, expect, it } from 'vitest';
import { MAX_CONTROLLER_BYTES, readController } from './index.js';

// A custom controller's text (ADR-0058). The fields' own rules are core's tests.

const DOC = {
  format: 'woodpatch-gcode-controller',
  version: 1,
  name: 'My router',
  base: { id: MASSO_G3.id, rulesRevision: MASSO_G3.rulesRevision },
  settings: { dwellUnits: 'seconds' },
};
const TEXT = JSON.stringify(DOC);
const problems = (text: string) => {
  const r = readController(text);
  return r.ok ? [] : r.problems.map((p) => `${p.code} ${p.path}`);
};

describe('readController', () => {
  it('reads a document, and gives back what to save', () => {
    const r = readController(TEXT);
    if (!r.ok) throw new Error('refused');
    expect(r.dialect.interpreter.dwellUnits).toBe('seconds');
    expect(r.dialect.name).toBe('My router');
    expect(readController(JSON.stringify(r.document)).ok).toBe(true);
  });

  it('refuses text over the limit before parsing it, counting bytes', () => {
    // Not JSON at all, so a parse would have said so instead.
    expect(problems('x'.repeat(MAX_CONTROLLER_BYTES + 1))).toEqual(['CONTROLLER_TOO_LARGE ']);
    expect(problems('é'.repeat(MAX_CONTROLLER_BYTES / 2 + 1))).toEqual(['CONTROLLER_TOO_LARGE ']);
    expect(problems(TEXT.padEnd(MAX_CONTROLLER_BYTES))).toEqual([]);
  });

  it('refuses a key given twice, which JSON.parse would take the last of', () => {
    const twice = TEXT.replace('"dwellUnits":', '"dwellUnits":"milliseconds","dwellUnits":');
    expect(JSON.parse(twice)).toEqual(DOC);
    expect(problems(twice)).toEqual(['CONTROLLER_JSON ']);
  });

  it('refuses __proto__, at the top and in a group', () => {
    expect(problems(TEXT.replace('{', '{"__proto__":{"a":1},'))).toEqual([
      'CONTROLLER_UNKNOWN_FIELD ',
    ]);
    expect(problems(TEXT.replace('"dwellUnits"', '"__proto__"'))).toEqual([
      'CONTROLLER_UNKNOWN_FIELD settings',
    ]);
  });

  it("refuses what isn't JSON, or isn't an object, without throwing", () => {
    for (const bad of ['', '{', '// {}', '['.repeat(5000)])
      expect(problems(bad)).toEqual(['CONTROLLER_JSON ']);
    for (const bad of ['null', '[]', '"x"', '1'])
      expect(problems(bad)).toEqual(['CONTROLLER_TYPE ']);
  });
});
