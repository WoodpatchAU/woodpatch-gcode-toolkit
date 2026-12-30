// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
//
// The reader's worker script: the viewer's own entry, which answers its load requests.
// Transforms have a script of their own (transformWorker.ts), so that a page that only
// shows a program never downloads them (ADR-0038).
import '@woodpatch/gcode-viewer/worker';
