// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

import { G_CODES, M_CODES } from '../interp/codes.js';
import type { InterpreterRules, ProgramChecks } from '../interp/rules.js';
import type { Diagnostic } from '../syntax/types.js';
import { DIALECTS, type Dialect } from './profiles.js';

/**
 * Custom controllers (ADR-0058): a controller somebody describes as a built-in one plus
 * the settings that differ. The document holds only the differences, so a corrected
 * value in the base reaches it.
 *
 * {@link customDialect} is the only way from a document to a {@link Dialect}, and it
 * refuses rather than guesses: a field it doesn't know, or a setting that doesn't fit
 * the base, refuses the whole document. Text from a file goes through `readController`
 * in `@woodpatch/gcode-db` first (a size limit, and a parser that refuses repeated keys).
 */
export const CONTROLLER_FORMAT = 'woodpatch-gcode-controller';
/** Any change to the format is a new version. This toolkit reads this one and older. */
export const CONTROLLER_VERSION = 1;

export interface ControllerDocument {
  readonly format: typeof CONTROLLER_FORMAT;
  readonly version: 1;
  /** Shown as text wherever the controller is named. */
  readonly name: string;
  /** The built-in controller it's based on, and that one's `rulesRevision` when saved. */
  readonly base: { readonly id: string; readonly rulesRevision: number };
  readonly settings: ControllerSettings;
}

/** Only what differs from the base. An absent setting is the base's. */
export interface ControllerSettings {
  /** Codes to accept or refuse besides what the base does, e.g. "G64", "M7". */
  readonly codes?: { readonly accept?: readonly string[]; readonly refuse?: readonly string[] };
  /** What a whole job must have (`ProgramChecks`). `end: 'none'`: no check of the end. */
  readonly jobChecks?: {
    readonly end?: 'M30' | 'M2-or-M30' | 'none';
    readonly spindleOffAtEnd?: boolean;
    readonly spindleSpeed?: boolean;
    readonly spindleOnToCut?: boolean;
  };
  /** A tool change (M6) leaves the spindle stopped. */
  readonly toolChangeStopsSpindle?: boolean;
  /** Warn when T doesn't come before M6, or M5 doesn't. */
  readonly toolChangeOrder?: boolean;
  readonly toolChangeWithoutTool?: InterpreterRules['toolChangeWithoutTool'];
  readonly dwellUnits?: InterpreterRules['dwellUnits'];
  readonly cycleRepeat?: Partial<InterpreterRules['cycleRepeat']>;
  readonly g73RetractMm?: number;
  readonly g83ClearanceMm?: number;
  /** How far an arc's start and end radius may differ, and what more than that is. */
  readonly arcMismatch?: { readonly mm?: number; readonly beyond?: 'error' | 'warn' };
  readonly slashLines?: InterpreterRules['blockDelete'];
  readonly missingFeed?: InterpreterRules['missingFeed'];
}

/** What a result says about the custom controller it was read for. */
export interface CustomInfo {
  readonly base: { readonly id: string; readonly name: string };
  /** The base's rules have changed since the document was saved. */
  readonly baseChanged: boolean;
  /** The settings the document gives, as paths, e.g. "jobChecks.end". */
  readonly changed: readonly string[];
  /** The whole-job checks that are off, whether by the document or in the base. */
  readonly checksOff: readonly JobCheck[];
}
export type JobCheck =
  'end' | 'spindleOffAtEnd' | 'spindleSpeed' | 'spindleOnToCut' | 'toolChangeOrder';

export interface ControllerProblem {
  readonly code:
    | 'CONTROLLER_TYPE'
    | 'CONTROLLER_VALUE'
    | 'CONTROLLER_MISSING'
    | 'CONTROLLER_UNKNOWN_FIELD'
    | 'CONTROLLER_VERSION'
    | 'CONTROLLER_BASE';
  /** Where in the document, e.g. "settings.arcMismatch.mm". Empty: the document itself. */
  readonly path: string;
  /** Quotes no value from the document but a known code; a field's name is escaped and cut. */
  readonly message: string;
}

export type ControllerResult =
  | { readonly ok: true; readonly dialect: Dialect }
  | { readonly ok: false; readonly problems: readonly ControllerProblem[] };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
/** An own field, never an inherited one. */
const own = (o: Obj, key: string): unknown => (Object.hasOwn(o, key) ? o[key] : undefined);

/** Control and format characters (the bidi overrides too), and the line separators. */
const FORBIDDEN_IN_NAME = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u;
const MAX_NAME = 100;

/** A field's name for a message: printable ASCII, at most 64 characters of it. */
function quoted(key: string): string {
  const text = JSON.stringify(key.slice(0, 64)).replace(
    /[^\x20-\x7e]/g,
    (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  return key.length > 64 ? `${text}...` : text;
}

/** Each setting's rule: what it accepts, or the fields of a group of settings. */
type Rule =
  | { readonly oneOf: readonly (string | boolean)[] }
  /** Millimetres, more than 0 and at most this. */
  | { readonly mmUpTo: number }
  | { readonly codes: true }
  | { readonly fields: Readonly<Record<string, Rule>> };

const YES_NO: Rule = { oneOf: [true, false] };
const SETTINGS: Readonly<Record<string, Rule>> = {
  codes: { fields: { accept: { codes: true }, refuse: { codes: true } } },
  jobChecks: {
    fields: {
      end: { oneOf: ['M30', 'M2-or-M30', 'none'] },
      spindleOffAtEnd: YES_NO,
      spindleSpeed: YES_NO,
      spindleOnToCut: YES_NO,
    },
  },
  toolChangeStopsSpindle: YES_NO,
  toolChangeOrder: YES_NO,
  toolChangeWithoutTool: { oneOf: ['error', 'warning'] },
  dwellUnits: { oneOf: ['seconds', 'milliseconds'] },
  cycleRepeat: { fields: { letter: { oneOf: ['L', 'K'] }, stepInIncremental: YES_NO } },
  g73RetractMm: { mmUpTo: 50 },
  g83ClearanceMm: { mmUpTo: 50 },
  // 0.5 mm is Masso's, the widest of the built-in ones. An arc up to 100 times the limit is
  // drawn with a warning where `beyond` is 'warn', so a wider one would let wild arcs by.
  arcMismatch: { fields: { mm: { mmUpTo: 0.5 }, beyond: { oneOf: ['error', 'warn'] } } },
  slashLines: { oneOf: ['switch', 'ignored'] },
  missingFeed: { oneOf: ['error', 'machine-rate'] },
};

const known = (code: string) =>
  (code.startsWith('G') && G_CODES.has(code.slice(1))) ||
  (code.startsWith('M') && M_CODES.has(code.slice(1)));

class Checker {
  readonly problems: ControllerProblem[] = [];
  /** The settings given, as paths. */
  readonly changed: string[] = [];

  add(code: ControllerProblem['code'], path: string, message: string): void {
    this.problems.push({ code, path, message });
  }

  /** An object with exactly these fields allowed; `required` ones must be there. */
  object(v: unknown, path: string, allowed: readonly string[], required = false): v is Obj {
    if (!isObj(v)) {
      this.add('CONTROLLER_TYPE', path, 'must be an object');
      return false;
    }
    for (const key of Reflect.ownKeys(v))
      if (typeof key !== 'string' || !allowed.includes(key))
        this.add(
          'CONTROLLER_UNKNOWN_FIELD',
          path,
          `has a field ${quoted(String(key))} that this toolkit doesn't know`,
        );
    if (required)
      for (const key of allowed)
        if (!Object.hasOwn(v, key))
          this.add('CONTROLLER_MISSING', path ? `${path}.${key}` : key, 'is missing');
    return true;
  }

  settings(v: unknown, path: string, rules: Readonly<Record<string, Rule>>): void {
    if (!this.object(v, path, Object.keys(rules))) return;
    for (const [key, rule] of Object.entries(rules)) {
      if (!Object.hasOwn(v, key)) continue;
      const at = `${path}.${key}`;
      const value = own(v, key);
      if ('fields' in rule) {
        this.settings(value, at, rule.fields);
        continue;
      }
      this.changed.push(at.slice('settings.'.length));
      if ('oneOf' in rule) {
        if (!rule.oneOf.includes(value as string | boolean))
          this.add('CONTROLLER_VALUE', at, `must be one of ${rule.oneOf.join(', ')}`);
      } else if ('mmUpTo' in rule) {
        if (typeof value !== 'number' || !(value > 0 && value <= rule.mmUpTo))
          this.add(
            'CONTROLLER_VALUE',
            at,
            `must be a number of millimetres, more than 0 and at most ${rule.mmUpTo}`,
          );
      } else this.codes(value, at);
    }
  }

  private codes(v: unknown, path: string): void {
    if (!Array.isArray(v)) {
      this.add('CONTROLLER_TYPE', path, 'must be a list of codes');
      return;
    }
    const seen = new Set<unknown>();
    for (let i = 0; i < v.length; i++) {
      const code: unknown = v[i];
      if (typeof code !== 'string' || !known(code))
        this.add(
          'CONTROLLER_VALUE',
          `${path}[${i}]`,
          'isn\'t a code this toolkit knows (written like "G64" or "M7")',
        );
      else if (seen.has(code))
        this.add('CONTROLLER_VALUE', `${path}[${i}]`, 'is in the list twice');
      seen.add(code);
      // A list this wrong isn't worth reading to its end.
      if (this.problems.length > 100) return;
    }
  }
}

/**
 * Checks a document and builds its dialect. Everything is read from the document's own
 * fields, so it can come from a file, a worker message or a form. Never throws on plain
 * data.
 */
export function customDialect(document: unknown): ControllerResult {
  const c = new Checker();
  const refused = () => ({ ok: false, problems: c.problems }) as const;

  // The format and version first: another format's fields would only add noise.
  if (!isObj(document)) {
    c.add('CONTROLLER_TYPE', '', 'must be an object');
    return refused();
  }
  if (own(document, 'format') !== CONTROLLER_FORMAT) {
    c.add('CONTROLLER_VALUE', 'format', `must be "${CONTROLLER_FORMAT}"`);
    return refused();
  }
  const version = own(document, 'version');
  if (version !== CONTROLLER_VERSION) {
    const newer = Number.isSafeInteger(version) && (version as number) > CONTROLLER_VERSION;
    c.add(
      'CONTROLLER_VERSION',
      'version',
      newer ? 'is newer than this toolkit reads' : `must be ${CONTROLLER_VERSION}`,
    );
    return refused();
  }
  c.object(document, '', ['format', 'version', 'name', 'base', 'settings'], true);

  const name = own(document, 'name');
  if (Object.hasOwn(document, 'name')) {
    if (typeof name !== 'string') c.add('CONTROLLER_TYPE', 'name', 'must be text');
    else if (!name.trim() || name.length > MAX_NAME)
      c.add('CONTROLLER_VALUE', 'name', `must be 1 to ${MAX_NAME} characters, not all spaces`);
    else if (FORBIDDEN_IN_NAME.test(name))
      c.add('CONTROLLER_VALUE', 'name', 'must not hold control, format or separator characters');
  }

  let base: Dialect | undefined;
  let baseChanged = false;
  const b = own(document, 'base');
  if (Object.hasOwn(document, 'base') && c.object(b, 'base', ['id', 'rulesRevision'], true)) {
    if (Object.hasOwn(b, 'id')) {
      base = DIALECTS.find((d) => d.id === own(b, 'id'));
      if (!base)
        c.add(
          'CONTROLLER_BASE',
          'base.id',
          `must be one of ${DIALECTS.map((d) => d.id).join(', ')}`,
        );
    }
    if (Object.hasOwn(b, 'rulesRevision')) {
      const r = own(b, 'rulesRevision');
      if (!Number.isSafeInteger(r) || (r as number) < 1)
        c.add('CONTROLLER_VALUE', 'base.rulesRevision', 'must be a whole number of at least 1');
      else if (base?.rulesRevision !== undefined) {
        if ((r as number) > base.rulesRevision)
          c.add('CONTROLLER_VERSION', 'base.rulesRevision', 'is newer than this toolkit has');
        baseChanged = (r as number) < base.rulesRevision;
      }
    }
  }

  const settings = own(document, 'settings');
  if (Object.hasOwn(document, 'settings')) c.settings(settings, 'settings', SETTINGS);
  if (c.problems.length || !base) return refused();

  const s = settings as ControllerSettings;
  // Settings that are fine alone, and don't fit together or with this base.
  const accept = new Set(own((s.codes ?? {}) as Obj, 'accept') as string[] | undefined);
  const refuse = new Set(own((s.codes ?? {}) as Obj, 'refuse') as string[] | undefined);
  for (const code of accept)
    if (refuse.has(code))
      c.add('CONTROLLER_VALUE', 'settings.codes', `${code} is both accepted and refused`);
  if (own(s as Obj, 'slashLines') === 'switch' && base.interpreter.m66 === 'masso-wait')
    // The transforms don't check a "/" line inside the lines an M66 may skip.
    c.add(
      'CONTROLLER_BASE',
      'settings.slashLines',
      `can't be "switch" on a controller based on ${base.name}: its M66 also skips lines, and the two aren't checked together`,
    );
  if (c.problems.length) return refused();

  return {
    ok: true,
    dialect: build(name as string, base, baseChanged, s, c.changed, accept, refuse),
  };
}

function build(
  name: string,
  base: Dialect,
  baseChanged: boolean,
  settings: ControllerSettings,
  changed: readonly string[],
  accept: ReadonlySet<string>,
  refuse: ReadonlySet<string>,
): Dialect {
  const rules = base.interpreter;
  const get = <K extends keyof ControllerSettings>(key: K) =>
    own(settings as Obj, key) as ControllerSettings[K];
  /** A group of settings, its own fields only. */
  const group = <K extends 'jobChecks' | 'cycleRepeat' | 'arcMismatch'>(key: K) =>
    ({ ...get(key) }) as NonNullable<ControllerSettings[K]>;

  const { end, ...switches } = group('jobChecks');
  const stops = get('toolChangeStopsSpindle');
  const programChecks: Partial<ProgramChecks> = Object.freeze({
    ...rules.programChecks,
    ...switches,
    ...(end === undefined ? {} : { end: end === 'none' ? null : end }),
    ...(stops === undefined ? {} : { toolChangeStopsSpindle: stops }),
  });

  const { mm, beyond } = group('arcMismatch');
  const list = (letter: 'G' | 'M', all: ReadonlyMap<string, unknown>) => {
    const has = new Set(rules.codes?.[letter === 'G' ? 'g' : 'm'] ?? all.keys());
    // In the toolkit's own order, whatever the document's.
    return Object.freeze(
      [...all.keys()].filter(
        (k) => !refuse.has(letter + k) && (has.has(k) || accept.has(letter + k)),
      ),
    );
  };

  const interpreter: InterpreterRules = Object.freeze({
    ...rules,
    programChecks,
    // Untouched, the base's own list: null there means every code, new ones included.
    codes:
      accept.size || refuse.size
        ? Object.freeze({ ...rules.codes, g: list('G', G_CODES), m: list('M', M_CODES) })
        : rules.codes,
    toolChangeChecks: get('toolChangeOrder') ?? rules.toolChangeChecks,
    toolChangeWithoutTool: get('toolChangeWithoutTool') ?? rules.toolChangeWithoutTool,
    dwellUnits: get('dwellUnits') ?? rules.dwellUnits,
    cycleRepeat: Object.freeze({ ...rules.cycleRepeat, ...group('cycleRepeat') }),
    g73Retract: get('g73RetractMm') ?? rules.g73Retract,
    g83Clearance: get('g83ClearanceMm') ?? rules.g83Clearance,
    arcTolerance: Object.freeze({
      ...rules.arcTolerance,
      // The limit given is the limit: no allowance on top for a big radius.
      ...(mm === undefined ? {} : { spiralMm: mm, spiralInch: mm / 25.4, spiralRelative: 0 }),
      ...(beyond === undefined ? {} : { beyond }),
    }),
    blockDelete: get('slashLines') ?? rules.blockDelete,
    missingFeed: get('missingFeed') ?? rules.missingFeed,
  });

  const checksOff: JobCheck[] = [];
  if (programChecks.end === null) checksOff.push('end');
  for (const k of ['spindleOffAtEnd', 'spindleSpeed', 'spindleOnToCut'] as const)
    if (programChecks[k] === false) checksOff.push(k);
  if (!interpreter.toolChangeChecks) checksOff.push('toolChangeOrder');

  return Object.freeze({
    id: `custom:${base.id}`,
    name,
    description: `A custom controller based on ${base.name}.`,
    expressions: base.expressions,
    interpreter,
    custom: Object.freeze({
      base: Object.freeze({ id: base.id, name: base.name }),
      baseChanged,
      changed: Object.freeze([...changed]),
      checksOff: Object.freeze(checksOff),
    }),
  });
}

const CHECK_NAMES: Readonly<Record<JobCheck, string>> = {
  end: 'the end code',
  spindleOffAtEnd: 'the spindle stopped before the end',
  spindleSpeed: 'a spindle speed',
  spindleOnToCut: 'the spindle on while cutting',
  toolChangeOrder: 'T and M5 before a tool change',
};

/**
 * The note every result for a custom controller starts with, or null for a built-in one.
 * With checks off, "no problems found" means less than it does for a built-in
 * controller, so the interpreter and the transforms add this themselves: whatever shows
 * their diagnostics shows it.
 *
 * It says what's off, then every setting the document gives: one that isn't a check can
 * still quieten one (`toolChangeStopsSpindle`, a wider arc limit). The name comes last:
 * it's a stranger's text, and could otherwise pass for the toolkit's own words. Its
 * length is bounded: the settings are a fixed list, and a name has a limit.
 */
export function customNote(dialect: Dialect | undefined): Diagnostic | null {
  const custom = dialect?.custom;
  if (!custom) return null;
  const { base, baseChanged, changed, checksOff } = custom;
  const message = [
    `Read for a custom controller based on ${base.name}.`,
    checksOff.length
      ? `These whole-job checks are off: ${checksOff.map((k) => CHECK_NAMES[k]).join('; ')}.`
      : 'Every whole-job check is on.',
    changed.length
      ? `It has its own settings for: ${changed.join(', ')}.`
      : "It changes none of its base's settings.",
    ...(baseChanged ? ["Its base's rules have changed since it was saved."] : []),
    `Its name: ${dialect.name}`,
  ].join(' ');
  return { severity: 'info', code: 'CONTROLLER_CUSTOM', message, line: 0 };
}
