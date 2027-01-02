// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

import {
  customDialect,
  type ControllerDocument,
  type ControllerProblem,
  type Dialect,
} from '@woodpatch/gcode-core';
import { parseStrictJson } from './json.js';
import { utf8Length } from './machine.js';

/** The cap on a custom controller's text, in UTF-8 bytes, checked before it's parsed. */
export const MAX_CONTROLLER_BYTES = 16_384;

export interface ControllerTextProblem {
  readonly code: ControllerProblem['code'] | 'CONTROLLER_TOO_LARGE' | 'CONTROLLER_JSON';
  readonly path: string;
  readonly message: string;
}

export type ReadControllerResult =
  | { readonly ok: true; readonly document: ControllerDocument; readonly dialect: Dialect }
  | { readonly ok: false; readonly problems: readonly ControllerTextProblem[] };

/**
 * The whole path for a custom controller's text (ADR-0058), as it comes from a file
 * somebody opened: the size cap, the strict parse (repeated keys refused), then core's
 * `customDialect`, which checks every field and builds the dialect. Never throws.
 */
export function readController(text: string): ReadControllerResult {
  const refused = (code: ControllerTextProblem['code'], message: string) =>
    ({ ok: false, problems: [{ code, path: '', message }] }) as const;
  if (utf8Length(text) > MAX_CONTROLLER_BYTES)
    return refused('CONTROLLER_TOO_LARGE', `is over ${MAX_CONTROLLER_BYTES} bytes`);
  const parsed = parseStrictJson(text);
  if (!parsed.ok) {
    const e = parsed.error;
    return refused('CONTROLLER_JSON', `isn't valid JSON (${e.code}, at ${e.offset}): ${e.message}`);
  }
  const r = customDialect(parsed.value);
  if (!r.ok) return r;
  return {
    ok: true,
    document: parsed.value as unknown as ControllerDocument,
    dialect: r.dialect,
  };
}
