// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
//
// The transform panel's worker script (parcel 4e, ADR-0038). It's apart from the reader's
// (worker.ts), so opening a program doesn't download the transforms: the browser fetches
// this one when the first transform runs. A long transform never holds up reading.
import { DIALECTS, GENERIC, transformText, type TransformOp } from '@woodpatch/gcode-core';
import type {
  TransformRequest,
  TransformResponse,
  TransformStep,
  TransformStepMessage,
} from './transformTypes.js';

interface Scope {
  onmessage: ((e: MessageEvent<unknown>) => void) | null;
  postMessage(message: unknown): void;
}
const scope = globalThis as unknown as Scope;

function transformOne(req: TransformRequest): TransformResponse {
  if (req.stepwise) return transformSteps(req, (m) => scope.postMessage(m));
  return { kind: 'transform', id: req.id, ...step(req.text, req.ops, req.dialect) };
}

/**
 * A recipe: each op applied to the last one's result, as the panel used to do with one
 * request per op, stopping at the first refusal. The editor only stores text with `\n`
 * line breaks, so each step's input is normalised as the editor would have it.
 */
export function transformSteps(
  req: TransformRequest,
  post: (m: TransformStepMessage) => void,
): TransformResponse {
  let text = req.text;
  for (const [index, op] of req.ops.entries()) {
    const s = step(text, [op], req.dialect);
    post({ kind: 'transform-step', id: req.id, index, step: s });
    if (!s.ok) break;
    text = s.text.includes('\r') ? s.text.replace(/\r\n?/g, '\n') : s.text;
  }
  // Finished. The steps carry the texts; this says only that there are no more.
  return { kind: 'transform', id: req.id, ok: true, text: '', changedLines: 0, diagnostics: [] };
}

function step(text: string, ops: readonly TransformOp[], dialectId: string): TransformStep {
  try {
    const dialect = DIALECTS.find((d) => d.id === dialectId) ?? GENERIC;
    return transformText(text, ops as TransformOp[], { dialect });
  } catch (e) {
    // The core refuses rather than throws; this is for a genuine bug.
    return {
      ok: false,
      text,
      changedLines: 0,
      diagnostics: [
        {
          severity: 'error',
          code: 'TRANSFORM_FAILED',
          message: e instanceof Error ? e.message : String(e),
          line: 0,
        },
      ],
    };
  }
}

scope.onmessage = (e) => {
  const data: unknown = e.data;
  if (typeof data !== 'object' || data === null) return; // not ours: ignore
  if ((data as { kind?: unknown }).kind !== 'transform') return;
  scope.postMessage(transformOne(data as TransformRequest));
};
