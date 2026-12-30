// SPDX-FileCopyrightText: 2026 Promotional Notions Pty Ltd trading as Woodpatch House & Garden
// SPDX-License-Identifier: MIT
import { invalidOp, type Diagnostic, type TransformOp } from '@woodpatch/gcode-core';
import { ProgramLoader, type LoadedProgram } from '@woodpatch/gcode-viewer';
import { describeOp, parseRecipe, recipeJson, TransformHistory, unitsNote } from './history.js';
import type {
  TransformRequest,
  TransformResponse,
  TransformStep,
  TransformStepMessage,
} from './transformTypes.js';

/**
 * The transform panel (parcel 4e, ADR-0038). Transforms run in a worker (a script of
 * their own, fetched on first use), so a big file doesn't freeze the page. Each one
 * applied goes on a history: undo, redo, a recipe to save, and the original drawn
 * faintly behind the result. A transform the core refuses changes nothing, and its
 * reasons are listed with their lines.
 */
export interface PanelHost {
  /** The editor's text. */
  getText(): string;
  /** Replaces the editor's text without counting as an edit by hand, and reads it. */
  setText(text: string): void;
  /** The controller's id. */
  dialect(): string;
  /** Shows a program faintly behind the current one, or clears it. */
  setGhost(program: LoadedProgram | null): void;
  goToLine(n: number): void;
  /** The open file's name, for saved files. */
  fileName(): string;
}

export interface Panel {
  /** A new file: forget the history. */
  reset(): void;
  /** The text was edited by hand: the history no longer describes it. */
  handEdited(): void;
  /** The controller changed: redraw the original for it. */
  dialectChanged(): void;
}

/** A recipe file bigger than this isn't a recipe. */
const MAX_RECIPE = 1024 * 1024;
/** A transform taking longer than this is stopped (the core has its own limits too). */
const TIMEOUT_MS = 120_000;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** Starts a worker of each kind: one reads programs (the original), one transforms. */
export interface PanelWorkers {
  readonly reader: () => Worker;
  readonly transforms: () => Worker;
}

export function installTransformPanel(host: PanelHost, workers: PanelWorkers): Panel {
  const form = $<HTMLFormElement>('transform');
  const opSel = $<HTMLSelectElement>('op');
  const applyBtn = $<HTMLButtonElement>('apply');
  const undoBtn = $<HTMLButtonElement>('undo');
  const redoBtn = $<HTMLButtonElement>('redo');
  const ghostBox = $<HTMLInputElement>('ghost');
  const recipeList = $<HTMLOListElement>('recipe');
  const notes = $<HTMLOListElement>('transform-notes');
  const exportBtn = $<HTMLButtonElement>('export-recipe');
  const importInput = $<HTMLInputElement>('import-recipe');
  const saveBtn = $<HTMLButtonElement>('save-gcode');
  // The panel's own status line: the page's is overwritten by the re-read that follows
  // every transform, and the outcome would flash past unseen.
  const statusEl = $('transform-status');
  const say = (m: string) => (statusEl.textContent = m);

  const history = new TransformHistory();
  const runner = new TransformRunner(workers.transforms);
  const ghostLoader = new ProgramLoader(workers.reader);
  let busy = false;
  /**
   * What the ghost shows: the original's text and the dialect it was read in. Kept as two
   * fields, not joined into one key: joining copied the whole original on every refresh,
   * and comparing the same string object is instant.
   */
  let ghostKey: { readonly original: string; readonly dialect: string } | null = null;

  // ── The form ──
  const fieldsets = [...form.querySelectorAll<HTMLFieldSetElement>('fieldset[data-op]')];
  const showFields = () => {
    for (const f of fieldsets) f.hidden = f.dataset['op'] !== opSel.value;
  };
  opSel.addEventListener('change', showFields);
  showFields();

  /** The op the form describes. Empty optional fields are left out. */
  function readOp(): TransformOp {
    const v = (name: string) => {
      const el = form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement;
      return el.value.trim();
    };
    const num = (name: string, fallback?: number) => {
      const s = v(name);
      return s === '' ? fallback : Number(s);
    };
    switch (opSel.value) {
      case 'rotate':
        return {
          op: 'rotate',
          degrees: num('deg') as number,
          about: { x: num('rx', 0) as number, y: num('ry', 0) as number },
        };
      case 'mirror':
        return {
          op: 'mirror',
          axis: v('axis') === 'y' ? 'y' : 'x',
          about: num('mabout', 0) as number,
        };
      case 'scale': {
        const y = num('sy');
        const z = num('sz');
        return {
          op: 'scale',
          x: num('sx') as number,
          ...(y === undefined ? {} : { y }),
          ...(z === undefined ? {} : { z }),
          about: {
            x: num('ax', 0) as number,
            y: num('ay', 0) as number,
            z: num('az', 0) as number,
          },
        };
      }
      default:
        return {
          op: 'translate',
          x: num('tx', 0) as number,
          y: num('ty', 0) as number,
          z: num('tz', 0) as number,
        };
    }
  }

  // ── Applying ──
  /** Applies one op to the editor's text. True if it was applied. */
  async function apply(op: TransformOp): Promise<boolean> {
    const bad = invalidOp(op);
    if (bad) {
      showNotes([{ severity: 'error', code: 'TRANSFORM_BAD_OP', message: bad, line: 0 }]);
      return false;
    }
    const before = host.getText();
    const dialect = host.dialect();
    setBusy(true);
    say('Transforming…');
    let r: TransformResponse;
    try {
      r = await runner.run(before, [op], dialect);
    } catch (e) {
      say(`Transform failed: ${(e as Error).message}`);
      return false;
    } finally {
      setBusy(false);
    }
    // Typed into while it ran: the result is for text that's gone.
    if (host.getText() !== before) {
      say('The text changed while transforming; not applied');
      return false;
    }
    // Worked out for another controller (see applyRecipe).
    if (host.dialect() !== dialect) {
      say('The controller changed while transforming; not applied');
      return false;
    }
    showNotes(r.diagnostics);
    if (!r.ok) {
      say(`${describeOp(op)}: refused, nothing changed`);
      return false;
    }
    history.push(before, op, r.text);
    host.setText(r.text);
    say(
      `${describeOp(op)}: ${r.changedLines.toLocaleString()} lines changed${unitsNote(r.diagnostics)}`,
    );
    refresh();
    return true;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!busy) void apply(readOp());
  });
  undoBtn.addEventListener('click', () => step(history.undo()));
  redoBtn.addEventListener('click', () => step(history.redo()));
  function step(text: string | null): void {
    if (text === null) return;
    notes.replaceChildren();
    host.setText(text);
    refresh();
  }
  ghostBox.addEventListener('change', () => void updateGhost());

  // ── Recipes and files ──
  exportBtn.addEventListener('click', () =>
    download(recipeJson(history.ops, host.dialect()), `${stem(host.fileName())}.recipe.json`),
  );
  saveBtn.addEventListener('click', () => {
    const name = host.fileName();
    const dot = name.lastIndexOf('.');
    const out = history.canUndo
      ? `${stem(name)}-transformed${dot > 0 ? name.slice(dot) : '.nc'}`
      : name;
    download(host.getText(), out);
  });
  importInput.addEventListener('change', () => {
    const f = importInput.files?.[0];
    importInput.value = ''; // the same file can be chosen again
    if (f) void applyRecipe(f);
  });
  async function applyRecipe(f: File): Promise<void> {
    if (f.size > MAX_RECIPE) {
      say(`${f.name} is too big to be a recipe`);
      return;
    }
    const parsed = parseRecipe(await f.text());
    if (!parsed.ok) {
      showNotes([{ severity: 'error', code: 'RECIPE_INVALID', message: parsed.error, line: 0 }]);
      say(`${f.name}: not applied`);
      return;
    }
    const n = parsed.ops.length;
    // Steps up to the first malformed one run; that one stops the recipe, as it would
    // stop a single transform.
    const bad = parsed.ops.findIndex((op) => invalidOp(op) !== null);
    const ops = bad < 0 ? parsed.ops : parsed.ops.slice(0, bad);
    const before = host.getText();
    const dialect = host.dialect();
    let steps: readonly TransformStep[] = [];
    if (ops.length) {
      setBusy(true);
      say(`${f.name}: applying ${n} step${n === 1 ? '' : 's'}…`);
      let r: TransformResponse;
      try {
        // One request for the whole recipe: each step is still applied to the last
        // one's result, and recorded on its own, so it's undone a step at a time. The
        // editor and the views take the result once, not once a step.
        r = await runner.run(before, ops, dialect, {
          stepwise: true,
          onStep: (done) => {
            if (done < ops.length) say(`${f.name}: step ${done + 1} of ${n}…`);
          },
        });
      } catch (e) {
        say(`${f.name}: not applied: ${(e as Error).message}`);
        return;
      } finally {
        setBusy(false);
      }
      if (host.getText() !== before) {
        say(`${f.name}: the text changed while it was applied; not applied`);
        return;
      }
      // Steps worked out for another controller: dialectChanged() has already started
      // the history again, and a recipe saved now would claim the new one.
      if (host.dialect() !== dialect) {
        say(`${f.name}: the controller changed while it was applied; not applied`);
        return;
      }
      steps = r.steps ?? [];
    }
    let text = before;
    for (const [i, step] of steps.entries()) {
      if (!step.ok) break;
      history.push(text, ops[i] as TransformOp, step.text);
      text = step.text;
    }
    const done = steps.filter((s) => s.ok).length;
    if (done) host.setText(text);
    refresh();
    // The notes of the step that stopped it, or of the last step, as before.
    const stoppedAt = steps.at(-1)?.ok === false ? done : bad >= 0 ? bad : -1;
    if (stoppedAt === bad && bad >= 0) {
      const message = invalidOp(parsed.ops[bad] as TransformOp) as string;
      showNotes([{ severity: 'error', code: 'TRANSFORM_BAD_OP', message, line: 0 }]);
    } else showNotes(steps.at(-1)?.diagnostics ?? []);
    if (stoppedAt >= 0) {
      say(`${f.name}: stopped at step ${stoppedAt + 1} of ${n}`);
      return;
    }
    const other =
      parsed.dialect !== null && parsed.dialect !== host.dialect()
        ? ` (it was saved for ${parsed.dialect})`
        : '';
    say(
      `${f.name}: ${n} step${n === 1 ? '' : 's'} applied${other}${unitsNote(steps.flatMap((s) => s.diagnostics ?? []))}`,
    );
  }

  // ── Display ──
  function refresh(): void {
    undoBtn.disabled = busy || !history.canUndo;
    redoBtn.disabled = busy || !history.canRedo;
    exportBtn.disabled = !history.canUndo;
    recipeList.replaceChildren(
      ...history.ops.map((op) => {
        const li = document.createElement('li');
        li.textContent = describeOp(op);
        return li;
      }),
    );
    void updateGhost();
  }

  function setBusy(b: boolean): void {
    busy = b;
    applyBtn.disabled = b;
    importInput.disabled = b;
    refresh();
  }

  function showNotes(diags: readonly Diagnostic[]): void {
    notes.replaceChildren();
    for (const d of diags.slice(0, 200)) {
      const li = document.createElement('li');
      li.className = `diag diag-${d.severity}`;
      const where = document.createElement('button');
      where.type = 'button';
      where.textContent = d.line > 0 ? `Line ${d.line}` : 'Program';
      where.disabled = d.line < 1;
      where.addEventListener('click', () => host.goToLine(d.line));
      const msg = document.createElement('span');
      msg.textContent = `${d.message} (${d.code})`; // text, never HTML
      li.append(where, msg);
      notes.append(li);
    }
  }

  /** The original, drawn faintly, while transforms are in effect and the box is ticked. */
  async function updateGhost(): Promise<void> {
    const original = ghostBox.checked ? history.original : null;
    const key = original === null ? null : { original, dialect: host.dialect() };
    if (key?.original === ghostKey?.original && key?.dialect === ghostKey?.dialect) return;
    ghostKey = key;
    if (original === null) {
      host.setGhost(null);
      return;
    }
    try {
      const p = await ghostLoader.load(original, { dialect: host.dialect() });
      if (ghostKey === key) host.setGhost(p);
    } catch {
      // Superseded by a newer ghost, or too slow: the result alone is still right.
    }
  }

  return {
    reset() {
      history.reset();
      notes.replaceChildren();
      say('');
      refresh();
    },
    handEdited() {
      if (!history.canUndo && !history.canRedo) return;
      history.reset();
      notes.replaceChildren();
      refresh();
      say('Edited by hand: the transform history starts again from here');
    },
    dialectChanged() {
      // The steps were worked out for the old controller: a recipe saved now would claim
      // the new one. Start again, as after an edit by hand (review of #42).
      if (history.canUndo || history.canRedo) {
        history.reset();
        notes.replaceChildren();
        refresh();
        say('Controller changed: the transform history starts again from here');
      }
      ghostKey = null;
      void updateGhost();
    },
  };
}

/** Runs transforms in a worker, one at a time. */
class TransformRunner {
  private worker: Worker | null = null;
  private id = 0;

  constructor(private readonly make: () => Worker) {}

  /**
   * `stepwise`: a recipe, answered step by step (see `TransformRequest`), with `onStep`
   * told as each step is done. The time limit is for each step: every step restarts it.
   */
  run(
    text: string,
    ops: readonly TransformOp[],
    dialect: string,
    { stepwise = false, onStep }: { stepwise?: boolean; onStep?: (done: number) => void } = {},
  ): Promise<TransformResponse> {
    const worker = (this.worker ??= this.make());
    const id = ++this.id;
    const steps: TransformStep[] = [];
    return new Promise((resolve, reject) => {
      const drop = () => {
        // Only this request's worker: a newer one may have replaced it.
        worker.terminate();
        if (this.worker === worker) this.worker = null;
      };
      let timer: ReturnType<typeof setTimeout> | undefined;
      const arm = () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          // Stuck: the only way to stop it is to end the worker.
          drop();
          cleanup();
          reject(new Error('it took too long, and was stopped'));
        }, TIMEOUT_MS);
      };
      arm();
      const onMessage = (e: MessageEvent<TransformResponse | TransformStepMessage>) => {
        const m = e.data;
        if (m?.id !== id) return;
        if (m.kind === 'transform-step') {
          steps[m.index] = m.step;
          arm();
          onStep?.(m.index + 1);
          return;
        }
        if (m.kind !== 'transform') return;
        cleanup();
        // A stepwise answer: the steps carry the texts, and the last one is the result.
        const last = steps.at(-1);
        resolve(stepwise ? { ...m, ...(last ?? { text }), steps } : m);
      };
      const onError = (e: ErrorEvent) => {
        cleanup();
        drop();
        reject(new Error(e.message || 'the worker failed'));
      };
      const onMessageError = () => {
        cleanup();
        // End the worker too, as onError does: a recipe would otherwise run on through
        // its remaining steps, with the next run waiting behind it (review of #101).
        drop();
        reject(new Error("the worker's reply couldn't be read"));
      };
      const cleanup = () => {
        clearTimeout(timer);
        worker.removeEventListener('message', onMessage);
        worker.removeEventListener('error', onError);
        worker.removeEventListener('messageerror', onMessageError);
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', onError);
      worker.addEventListener('messageerror', onMessageError);
      const req: TransformRequest = {
        kind: 'transform',
        id,
        text,
        ops,
        dialect,
        ...(stepwise ? { stepwise } : {}),
      };
      worker.postMessage(req);
    });
  }
}

/** The name without its extension. */
function stem(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** Offers text as a file to save. Nothing leaves the browser. */
function download(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
