// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT

/**
 * @woodpatch/gcode-db: the formats of stored documents, shared by the toolkit and the
 * applications that store them: the machine record (ADR-0041) and the custom controller
 * (ADR-0058). Its one dependency is the core.
 */

export {
  MAX_CONTROLLER_BYTES,
  readController,
  type ControllerTextProblem,
  type ReadControllerResult,
} from './controller.js';
export {
  MAX_DEPTH,
  MAX_QUOTED_KEY,
  hasLoneSurrogate,
  parseStrictJson,
  quoteKey,
  type JsonError,
  type JsonErrorCode,
  type JsonObject,
  type JsonResult,
  type JsonValue,
} from './json.js';
export { CanonicalJsonError, canonicalJson, contentHash, sha256Hex, utf8 } from './jcs.js';
export {
  MACHINE_DIALECTS,
  MACHINE_FIELDS,
  MACHINE_FORMAT,
  MACHINE_REVISION,
  MACHINE_VERSION,
  MAX_RECORD_BYTES,
  RAPID_MODELS,
  RAPID_MODEL_SOURCES,
  SINCE_REVISION,
  SOURCES,
  readMachine,
  utf8Length,
  validateMachine,
  type Calibrated,
  type FieldSet,
  type LinearAxis,
  type MachinePoint,
  type MachineDialect,
  type MachineProblem,
  type MachineProblemCode,
  type MachineRecord,
  type MachineResult,
  type P,
  type RapidModel,
  type RapidModelField,
  type RotaryAxis,
  type Source,
} from './machine.js';
