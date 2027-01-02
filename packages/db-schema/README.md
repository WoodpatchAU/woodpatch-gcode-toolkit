<!--
SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
SPDX-License-Identifier: MIT
-->

# @woodpatch/gcode-db

The formats of stored documents (`docs/DECISIONS.md`), shared by the toolkit and the
applications that store them: the machine record (ADR-0041) and the custom controller
(ADR-0058). Its one dependency is the core.

- `readMachine(text)`: the whole path for a record's text as received: the
  16,384-byte cap, the strict parse, validation, and the content hash.
- `validateMachine(record)`: every rule of ADR-0041. Returns a list of problems (empty
  means valid); messages are printable ASCII. They never quote a value from the record,
  only a field name, escaped and shortened.
- `parseStrictJson(text)`: a JSON parser for untrusted records. It refuses repeated
  keys (compared after unescaping), lone surrogates, numbers that overflow and deep
  nesting, and builds null-prototype objects, so `__proto__` is an ordinary key.
- `contentHash(value)`: SHA-256 of the record's RFC 8785 (JCS) canonical form. Only the
  toolkit computes it; a storing application keeps the hash the server echoes.
- `schema/machine-record-v1.schema.json`: JSON Schema draft 2020-12 for other
  languages. It's a subset of `validateMachine`, which is authoritative.
- `examples/example-router.json`: a fictional, uncalibrated example record.
- Revisions: 2 adds `planner.rapidModel` (ADR-0048); 3 adds `positions` (`home`,
  `park`, `assumedWorkOffset`, ADR-0056). A record is validated strictly against the
  revision it states.
- `readController(text)`: the whole path for a custom controller's text: the 16,384-byte
  cap, the strict parse, and core's `customDialect`, which checks it and builds the
  dialect.

It stays `"private": true` until the release pipeline exists.
