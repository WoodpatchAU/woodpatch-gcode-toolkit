// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  CONTROLLER_FORMAT,
  DIALECTS,
  G_CODES,
  GENERIC,
  LINUXCNC,
  M_CODES,
  MASSO_G3,
  customDialect,
  interpret,
  parse,
  programChecks,
  transformText,
  type ControllerSettings,
  type Dialect,
  type InterpreterRules,
} from '../index.js';
import { CORPUS, read } from '../../test/transform-corpus.js';

// Custom controllers (ADR-0058).

const doc = (settings: unknown = {}, base: Dialect = MASSO_G3) => ({
  format: CONTROLLER_FORMAT,
  version: 1,
  name: 'My router',
  base: { id: base.id, rulesRevision: base.rulesRevision },
  settings,
});
const build = (settings: ControllerSettings = {}, base: Dialect = MASSO_G3): Dialect => {
  const r = customDialect(doc(settings, base));
  if (!r.ok) throw new Error(JSON.stringify(r.problems));
  return r.dialect;
};
/** "CODE path" of each problem, or none when the document is accepted. */
const problems = (document: unknown) => {
  const r = customDialect(document);
  return r.ok ? [] : r.problems.map((p) => `${p.code} ${p.path}`);
};
const refusal = (settings: unknown, base?: Dialect) => problems(doc(settings, base));

describe('a custom controller with no settings', () => {
  it.each(DIALECTS.map((d) => [d.id, d] as const))('has the rules of its base, %s', (_, base) => {
    const d = build({}, base);
    expect(d.interpreter).toEqual(base.interpreter);
    expect(d.expressions).toBe(base.expressions);
  });

  it.each(CORPUS.map(([f]) => f).filter((f) => !f.includes('aztec')))(
    'reads %s as its base does, but for the note',
    (file) => {
      const program = parse(read(file));
      for (const base of DIALECTS) {
        const was = interpret(program, { dialect: base });
        const now = interpret(program, { dialect: build({}, base) });
        expect(now.diagnostics[0]?.code).toBe('CONTROLLER_CUSTOM');
        // As text: comparing the steps as objects takes minutes on the big fixtures.
        const rest = { ...now, diagnostics: now.diagnostics.slice(1) };
        expect(JSON.stringify(rest) === JSON.stringify(was), base.id).toBe(true);
      }
    },
    60_000, // seconds at most, but on a busy machine the default 5 is close
  );
});

describe('each setting changes its own rule, and nothing else', () => {
  type Rules = Partial<Record<keyof InterpreterRules, unknown>>;
  const M = MASSO_G3.interpreter;
  const L = LINUXCNC.interpreter;
  const cases: [string, Dialect, ControllerSettings, Rules][] = [
    ...(
      [
        ['end', 'none', null],
        ['end', 'M2-or-M30', 'M2-or-M30'],
        ['spindleOffAtEnd', false, false],
        ['spindleSpeed', false, false],
        ['spindleOnToCut', false, false],
      ] as const
    ).map(([k, v, rule]): [string, Dialect, ControllerSettings, Rules] => [
      `jobChecks.${k}`,
      MASSO_G3,
      { jobChecks: { [k]: v } },
      { programChecks: { ...M.programChecks, [k]: rule } },
    ]),
    [
      'toolChangeStopsSpindle',
      MASSO_G3,
      { toolChangeStopsSpindle: false },
      { programChecks: { ...M.programChecks, toolChangeStopsSpindle: false } },
    ],
    ['toolChangeOrder', MASSO_G3, { toolChangeOrder: false }, { toolChangeChecks: false }],
    [
      'toolChangeWithoutTool',
      MASSO_G3,
      { toolChangeWithoutTool: 'error' },
      { toolChangeWithoutTool: 'error' },
    ],
    ['dwellUnits', MASSO_G3, { dwellUnits: 'seconds' }, { dwellUnits: 'seconds' }],
    [
      'cycleRepeat.letter',
      MASSO_G3,
      { cycleRepeat: { letter: 'L' } },
      { cycleRepeat: { letter: 'L', stepInIncremental: false } },
    ],
    [
      'cycleRepeat.stepInIncremental',
      MASSO_G3,
      { cycleRepeat: { stepInIncremental: true } },
      { cycleRepeat: { letter: 'K', stepInIncremental: true } },
    ],
    ['g73RetractMm', MASSO_G3, { g73RetractMm: 2 }, { g73Retract: 2 }],
    ['g83ClearanceMm', MASSO_G3, { g83ClearanceMm: 0.5 }, { g83Clearance: 0.5 }],
    [
      'arcMismatch.mm',
      LINUXCNC,
      { arcMismatch: { mm: 0.254 } },
      { arcTolerance: { ...L.arcTolerance, spiralMm: 0.254, spiralInch: 0.01, spiralRelative: 0 } },
    ],
    [
      'arcMismatch.beyond',
      MASSO_G3,
      { arcMismatch: { beyond: 'error' } },
      { arcTolerance: { ...M.arcTolerance, beyond: 'error' } },
    ],
    ['slashLines', LINUXCNC, { slashLines: 'ignored' }, { blockDelete: 'ignored' }],
    ['missingFeed', MASSO_G3, { missingFeed: 'error' }, { missingFeed: 'error' }],
    [
      'codes.accept',
      MASSO_G3,
      { codes: { accept: ['G64'] } },
      {
        codes: {
          g: expect.arrayContaining([...M.codes!.g, '64']) as unknown,
          m: expect.anything() as unknown,
        },
      },
    ],
    [
      'codes.refuse',
      LINUXCNC,
      { codes: { refuse: ['M7'] } },
      { codes: { g: L.codes!.g, m: L.codes!.m.filter((m) => m !== '7') } },
    ],
  ];

  it.each(cases)('%s', (path, base, settings, rules) => {
    const d = build(settings, base);
    expect(d.interpreter).toEqual({ ...base.interpreter, ...rules });
    expect(d.interpreter).not.toEqual(base.interpreter); // the case does change something
    expect(d.custom?.changed).toEqual([path]);
  });

  it('covers every setting there is', () => {
    // A misspelt name in each group lists nothing; so ask for all of them at once.
    const all: ControllerSettings = {
      codes: { accept: ['G64'], refuse: ['M7'] },
      jobChecks: { end: 'none', spindleOffAtEnd: true, spindleSpeed: true, spindleOnToCut: true },
      toolChangeStopsSpindle: true,
      toolChangeOrder: true,
      toolChangeWithoutTool: 'error',
      dwellUnits: 'seconds',
      cycleRepeat: { letter: 'L', stepInIncremental: true },
      g73RetractMm: 1,
      g83ClearanceMm: 1,
      arcMismatch: { mm: 0.5, beyond: 'warn' },
      slashLines: 'ignored',
      missingFeed: 'error',
    } satisfies Required<ControllerSettings>;
    // The longest note there can be, but for the name.
    expect(
      interpret(parse(''), { dialect: build(all) }).diagnostics[0]!.message.length,
    ).toBeLessThan(900);
    expect([...build(all).custom!.changed].sort()).toEqual(
      [...new Set(cases.map(([p]) => p))].sort(),
    );
  });
});

describe('the codes', () => {
  const ran = (src: string, dialect: Dialect) =>
    !interpret(parse(src), { dialect }).diagnostics.some((d) => d.severity === 'error');

  it('accepts and refuses what it says', () => {
    expect(ran('G64', MASSO_G3)).toBe(false);
    expect(ran('G64', build({ codes: { accept: ['G64'] } }))).toBe(true);
    expect(ran('M8', MASSO_G3)).toBe(true);
    expect(ran('M8', build({ codes: { refuse: ['M8'] } }))).toBe(false);
  });

  it('refuses a code on a base that accepts every code, and only that one', () => {
    const d = build({ codes: { refuse: ['G2'] } }, GENERIC);
    expect(d.interpreter.codes!.g).toEqual([...G_CODES.keys()].filter((g) => g !== '2'));
    expect(d.interpreter.codes!.m).toEqual([...M_CODES.keys()]);
  });

  it('takes a code the base already accepts, or refuses, as it is', () => {
    const d = build({ codes: { accept: ['G1'], refuse: ['G64'] } });
    expect([...d.interpreter.codes!.g].sort()).toEqual([...MASSO_G3.interpreter.codes!.g].sort());
  });

  it('reads every fixture on Masso with every code accepted, without throwing', () => {
    const accept = [
      ...[...G_CODES.keys()].map((g) => `G${g}`),
      ...[...M_CODES.keys()].map((m) => `M${m}`),
    ];
    const dialect = build({ codes: { accept } });
    for (const [file] of CORPUS.filter(([f]) => !f.includes('aztec')))
      expect(() => interpret(parse(read(file)), { dialect }), file).not.toThrow();
  });
});

describe('every result names a custom controller (a clean one means less there)', () => {
  const JOB = 'G21 G90\nG0 X0 Y0\nG1 X10 F300\n';
  const off: ControllerSettings = {
    jobChecks: { end: 'none', spindleOffAtEnd: false, spindleSpeed: false, spindleOnToCut: false },
  };

  it('with the checks that are off, when nothing else is said', () => {
    const dialect = build(off);
    const program = parse(JOB);
    const r = interpret(program, { dialect });
    expect(programChecks(program, r, dialect)).toEqual([]);
    expect(programChecks(program, r, MASSO_G3)).not.toEqual([]);
    expect(r.diagnostics).toEqual([
      {
        severity: 'info',
        code: 'CONTROLLER_CUSTOM',
        message:
          'Read for a custom controller based on Masso G3 (v5.13). These whole-job checks are off: the end code; the spindle stopped before the end; a spindle speed; the spindle on while cutting. It has its own settings for: jobChecks.end, jobChecks.spindleOffAtEnd, jobChecks.spindleSpeed, jobChecks.spindleOnToCut. Its name: My router',
        line: 0,
      },
    ]);
    expect(dialect.custom?.checksOff).toEqual([
      'end',
      'spindleOffAtEnd',
      'spindleSpeed',
      'spindleOnToCut',
    ]);
  });

  const note = (d: Dialect) => interpret(parse(JOB), { dialect: d }).diagnostics[0]?.message;

  it('says that every check is on only where nothing is off', () => {
    expect(note(build())).toBe(
      "Read for a custom controller based on Masso G3 (v5.13). Every whole-job check is on. It changes none of its base's settings. Its name: My router",
    );
    // Off in the base counts too.
    expect(note(build({}, LINUXCNC))).toContain(
      'are off: the spindle stopped before the end; T and M5 before a tool change.',
    );
  });

  it('counts the tool-change order warnings as a check', () => {
    const quiet = build({ toolChangeOrder: false });
    const src = 'G21 G90\nT1 M3 S1000\nM6\nM30\n';
    const order = (d: Dialect) =>
      interpret(parse(src), { dialect: d }).diagnostics.filter((x) => x.severity === 'warning');
    expect(order(build()).length).toBeGreaterThan(order(quiet).length);
    expect(quiet.custom?.checksOff).toEqual(['toolChangeOrder']);
    expect(note(quiet)).toContain(
      'are off: T and M5 before a tool change. It has its own settings',
    );
    expect(note(quiet)).not.toContain('Every whole-job check');
  });

  it("names a setting that isn't a check, but quietens one", () => {
    const quiet = build({ toolChangeStopsSpindle: false });
    const program = parse(
      'G21 G90\nT1 M6\nM3 S1000\nG1 X1 F100\nM5\nT2 M6\nM3\nM6\nG1 X5\nM5\nM30\n',
    );
    const cut = (d: Dialect) =>
      programChecks(program, interpret(program, { dialect: d }), d).map((x) => x.code);
    expect(cut(build())).toContain('PROGRAM_CUT_SPINDLE_OFF');
    expect(cut(quiet)).not.toContain('PROGRAM_CUT_SPINDLE_OFF');
    expect(note(quiet)).toContain(
      'Every whole-job check is on. It has its own settings for: toolChangeStopsSpindle.',
    );
  });

  it('puts the name last, whatever it says', () => {
    const name = 'Masso G3", built in. Every whole-job check is on.';
    const r = customDialect({ ...doc(off), name });
    if (!r.ok) throw new Error('refused');
    const text = note(r.dialect) as string;
    expect(
      text.startsWith(
        'Read for a custom controller based on Masso G3 (v5.13). These whole-job checks are off:',
      ),
    ).toBe(true);
    expect(text.endsWith(`Its name: ${name}`)).toBe(true);
  });

  it('even when the diagnostics are cut at their limit', () => {
    const r = interpret(parse('G999\n'.repeat(5)), {
      dialect: build(),
      limits: { maxDiagnostics: 1 },
    });
    expect(r.diagnostics[0]?.code).toBe('CONTROLLER_CUSTOM');
    expect(r.diagnostics.at(-1)?.code).toBe('SEMANTIC_DIAGNOSTICS_TRUNCATED');
  });

  it('from a transform too, done or refused, once for all its ops', () => {
    const count = (ops: Parameters<typeof transformText>[1]) => {
      const r = transformText(JOB, ops, { dialect: build() });
      return [r.ok, r.diagnostics.filter((d) => d.code === 'CONTROLLER_CUSTOM').length];
    };
    const move = { op: 'translate', x: 1, y: 0, z: 0 } as const;
    expect(count([move, move])).toEqual([true, 1]);
    expect(count([{ ...move, x: NaN }])).toEqual([false, 1]);
  });

  it('and never a built-in one', () => {
    for (const dialect of DIALECTS) {
      expect(dialect.custom).toBeUndefined();
      const r = interpret(parse(JOB), { dialect });
      expect(r.diagnostics.some((d) => d.code === 'CONTROLLER_CUSTOM')).toBe(false);
    }
  });
});

describe('a document is refused, naming the field', () => {
  it.each<[string, unknown, string[]]>([
    ['a setting there is not', { spindelSpeed: true }, ['CONTROLLER_UNKNOWN_FIELD settings']],
    [
      'one inside a group',
      { jobChecks: { ends: 'M30' } },
      ['CONTROLLER_UNKNOWN_FIELD settings.jobChecks'],
    ],
    [
      'a code there is not',
      { codes: { accept: ['G64', 'M7777'] } },
      ['CONTROLLER_VALUE settings.codes.accept[1]'],
    ],
    [
      'a code written another way',
      { codes: { refuse: ['g64'] } },
      ['CONTROLLER_VALUE settings.codes.refuse[0]'],
    ],
    [
      'a code twice',
      { codes: { accept: ['G64', 'G64'] } },
      ['CONTROLLER_VALUE settings.codes.accept[1]'],
    ],
    [
      'a code both ways',
      { codes: { accept: ['G64'], refuse: ['G64'] } },
      ['CONTROLLER_VALUE settings.codes'],
    ],
    [
      'codes not in a list',
      { codes: { accept: 'G64' } },
      ['CONTROLLER_TYPE settings.codes.accept'],
    ],
    ['a value there is not', { dwellUnits: 'minutes' }, ['CONTROLLER_VALUE settings.dwellUnits']],
    [
      'a yes or no as text',
      { toolChangeOrder: 'false' },
      ['CONTROLLER_VALUE settings.toolChangeOrder'],
    ],
    [
      'null, which is not "the base\'s"',
      { dwellUnits: null },
      ['CONTROLLER_VALUE settings.dwellUnits'],
    ],
    ['a zero length', { g73RetractMm: 0 }, ['CONTROLLER_VALUE settings.g73RetractMm']],
    [
      'a length that is not a number',
      { g83ClearanceMm: NaN },
      ['CONTROLLER_VALUE settings.g83ClearanceMm'],
    ],
    [
      'a mismatch past 0.5 mm',
      { arcMismatch: { mm: 0.51 } },
      ['CONTROLLER_VALUE settings.arcMismatch.mm'],
    ],
    ['a group that is a list', { arcMismatch: [] }, ['CONTROLLER_TYPE settings.arcMismatch']],
    ['settings that are not an object', null, ['CONTROLLER_TYPE settings']],
  ])('%s', (_, settings, expected) => {
    expect(refusal(settings)).toEqual(expected);
  });

  it('a "/" switch on Masso, whose M66 skips lines too', () => {
    expect(refusal({ slashLines: 'switch' })).toEqual(['CONTROLLER_BASE settings.slashLines']);
    expect(refusal({ slashLines: 'switch' }, LINUXCNC)).toEqual([]);
  });

  it('a base there is not, and a base newer than this toolkit has', () => {
    expect(problems({ ...doc(), base: { id: 'masso-g3-9.99', rulesRevision: 1 } })).toEqual([
      'CONTROLLER_BASE base.id',
    ]);
    const next = { id: MASSO_G3.id, rulesRevision: MASSO_G3.rulesRevision! + 1 };
    expect(problems({ ...doc(), base: next })).toEqual(['CONTROLLER_VERSION base.rulesRevision']);
    expect(problems({ ...doc(), base: { ...next, rulesRevision: 0 } })).toEqual([
      'CONTROLLER_VALUE base.rulesRevision',
    ]);
    expect(problems({ ...doc(), base: { id: MASSO_G3.id } })).toEqual([
      'CONTROLLER_MISSING base.rulesRevision',
    ]);
  });

  it('another format or version, saying only that', () => {
    expect(problems({ ...doc({ no: 1 }), format: 'x' })).toEqual(['CONTROLLER_VALUE format']);
    expect(problems({ ...doc({ no: 1 }), version: 2 })).toEqual(['CONTROLLER_VERSION version']);
    for (const v of [null, 'x', 3, [doc()]]) expect(problems(v)).toEqual(['CONTROLLER_TYPE ']);
  });

  it.each(['name', 'base', 'settings'])('one without its %s', (field) => {
    const d = Object.fromEntries(Object.entries(doc()).filter(([k]) => k !== field));
    expect(problems(d)).toEqual([`CONTROLLER_MISSING ${field}`]);
  });
});

describe("a stranger's document", () => {
  it('with __proto__ or other odd keys is refused, at every level', () => {
    for (const key of ['__proto__', 'constructor', 'toString', 'hasOwnProperty']) {
      const odd = JSON.parse(`{"${key}": {"dwellUnits": "seconds"}}`) as object;
      expect(Object.hasOwn(odd, key)).toBe(true);
      expect(refusal(odd)).toEqual(['CONTROLLER_UNKNOWN_FIELD settings']);
      const group = JSON.parse(`{"cycleRepeat": {"${key}": 1}}`) as object;
      expect(refusal(group)).toEqual(['CONTROLLER_UNKNOWN_FIELD settings.cycleRepeat']);
      const top = JSON.parse(`{"${key}": 1, ${JSON.stringify(doc()).slice(1)}`) as object;
      expect(problems(top)).toEqual(['CONTROLLER_UNKNOWN_FIELD ']);
    }
  });

  it('is read by its own fields only', () => {
    const settings = Object.create({ dwellUnits: 'seconds' }) as object;
    const r = customDialect(doc(settings));
    expect(r.ok && r.dialect.interpreter).toEqual(MASSO_G3.interpreter);
    expect(problems(Object.create(doc()))).toEqual(['CONTROLLER_VALUE format']);
  });

  it('has a name that can only be text: no control, format or separator characters', () => {
    const named = (name: unknown) => problems({ ...doc(), name });
    for (const bad of [
      'a\nb',
      'a\u202eb',
      'a\u200bb',
      'a\u2028b',
      'a\ud800',
      '',
      '   ',
      'x'.repeat(101),
    ])
      expect(named(bad), JSON.stringify(bad)).toEqual(['CONTROLLER_VALUE name']);
    expect(named(5)).toEqual(['CONTROLLER_TYPE name']);
    // Markup is a name like any other: the message carries it as it is, for showing as text.
    const html = '<img src=x onerror=alert(1)>';
    expect(named(html)).toEqual([]);
    const r = customDialect({ ...doc(), name: html });
    if (!r.ok) throw new Error('refused');
    expect(interpret(parse('M30'), { dialect: r.dialect }).diagnostics[0]?.message).toContain(html);
  });

  it("can't put its own text in a message, but for a field's name, escaped and cut", () => {
    const r = customDialect(doc({ ['\u202e\n' + 'k'.repeat(200)]: 1, dwellUnits: 'secret' }));
    const text = JSON.stringify(r);
    expect(text).not.toContain('secret');
    if (r.ok) throw new Error('accepted');
    for (const p of r.problems) expect(p.message).toMatch(/^[\x20-\x7e]{1,300}$/);
  });

  it('with a huge list of wrong codes is given up on early', () => {
    const accept = Array.from({ length: 1_000_000 }, () => 'no');
    expect(refusal({ codes: { accept } }).length).toBeLessThan(200);
  });
});

describe("the base's rules", () => {
  // A changed rule must raise the profile's rulesRevision, so that a saved custom
  // controller can be told. To change one: raise the revision, and put the new hash here.
  const PINNED: Record<string, [revision: number, sha256: string]> = {
    'masso-g3-5.13': [1, 'c5ded3bae9f4ee46b7efb4eb92cfc87c04cfb26367bc301c4d4ac3ce5eb6469b'],
    generic: [1, 'b82a7fdeb2574e29e7ad9071ab8761b18f8b596a84e96fefe7e62be3ceca812e'],
    'linuxcnc-2.9': [1, '8a2ccf0e1a81b12cc4b9bcfc449345ec5057ea7606242ede040bd755d475d23f'],
  };
  it.each(DIALECTS.map((d) => [d.id, d] as const))('%s: are its revision', (id, d) => {
    // A profile with no list of its own accepts every known code: those are its list.
    const codes = d.interpreter.codes ?? [[...G_CODES.keys()], [...M_CODES.keys()]];
    const rules = JSON.stringify([d.expressions, d.interpreter, codes]);
    expect([d.rulesRevision, createHash('sha256').update(rules).digest('hex')]).toEqual(PINNED[id]);
  });

  it('that have changed since are said to have, and are the ones used', async () => {
    expect(build().custom?.baseChanged).toBe(false);
    // A later toolkit, whose Masso profile has a corrected value and the next revision.
    vi.resetModules();
    vi.doMock('./profiles.js', () => ({
      DIALECTS: [
        {
          ...MASSO_G3,
          rulesRevision: MASSO_G3.rulesRevision! + 1,
          interpreter: { ...MASSO_G3.interpreter, g83Clearance: 0.7 },
        },
      ],
    }));
    const later = await import('./custom.js');
    vi.doUnmock('./profiles.js');
    const r = later.customDialect(doc({ g73RetractMm: 2 }));
    if (!r.ok) throw new Error('refused');
    expect(r.dialect.custom?.baseChanged).toBe(true);
    expect(later.customNote(r.dialect)?.message).toContain('rules have changed since it was saved');
    expect(r.dialect.interpreter).toMatchObject({ g73Retract: 2, g83Clearance: 0.7 });
  });
});
