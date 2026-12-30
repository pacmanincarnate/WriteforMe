/**
 * @module domain/editing/passageDiff
 * What changed between a passage and its rewrite, word by word, so the change can be read as a
 * redline: the words taken out struck through, the words put in marked. A rewrite that shares
 * almost nothing with the original is not a redline but confetti, so that case reports `null`
 * and the two are read as whole passages instead.
 */

export interface PassageDiffPart {
    kind: 'same' | 'cut' | 'added';
    text: string;
}

/** Below this share of kept words a redline stops being readable. */
export const PASSAGE_DIFF_MIN_KEPT = 0.3;
/** The comparison table is words x words; past this it is not worth the wait. */
const MAX_CELLS = 6_000_000;

const TOKEN = /\s+|[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*|[^\s\p{L}\p{N}]/gu;
const isWord = (token: string): boolean => /[\p{L}\p{N}]/u.test(token);
const tokens = (text: string): string[] => String(text || '').match(TOKEN) || [];

type Op = { kind: PassageDiffPart['kind']; token: string };

/** The longest run of tokens both texts share in order, read back as keep / cut / add steps. */
function steps(a: string[], b: string[]): Op[] | null {
    let head = 0;
    while (head < a.length && head < b.length && a[head] === b[head]) head++;
    let tail = 0;
    while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
    const x = a.slice(head, a.length - tail);
    const y = b.slice(head, b.length - tail);
    const cols = y.length + 1;
    if ((x.length + 1) * cols > MAX_CELLS) return null;

    const table = new Uint16Array((x.length + 1) * cols);
    for (let i = x.length - 1; i >= 0; i--) {
        for (let j = y.length - 1; j >= 0; j--) {
            table[i * cols + j] =
                x[i] === y[j]
                    ? table[(i + 1) * cols + j + 1] + 1
                    : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
        }
    }

    const ops: Op[] = a.slice(0, head).map((token) => ({ kind: 'same', token }));
    let i = 0;
    let j = 0;
    while (i < x.length || j < y.length) {
        if (i < x.length && j < y.length && x[i] === y[j]) {
            ops.push({ kind: 'same', token: x[i] });
            i++;
            j++;
        } else if (j >= y.length || (i < x.length && table[(i + 1) * cols + j] >= table[i * cols + j + 1])) {
            ops.push({ kind: 'cut', token: x[i++] });
        } else {
            ops.push({ kind: 'added', token: y[j++] });
        }
    }
    for (const token of a.slice(a.length - tail)) ops.push({ kind: 'same', token });
    return ops;
}

/**
 * The rewrite as a redline against the original: the parts in reading order, each change given
 * as what was cut and then what replaced it. `null` when too little survived to read it that way.
 * Joining the `same` and `added` parts gives the rewrite; `same` and `cut` give the original.
 */
export function passageDiff(original: string, rewrite: string): PassageDiffPart[] | null {
    const a = tokens(original);
    const b = tokens(rewrite);
    const ops = steps(a, b);
    if (!ops) return null;

    const kept = ops.filter((op) => op.kind === 'same' && isWord(op.token)).length;
    const most = Math.max(a.filter(isWord).length, b.filter(isWord).length);
    if (most > 0 && kept / most < PASSAGE_DIFF_MIN_KEPT) return null;

    // Runs of kept tokens and runs of changed ones, in turn.
    const runs: { changed: boolean; ops: Op[] }[] = [];
    for (const op of ops) {
        const changed = op.kind !== 'same';
        const last = runs[runs.length - 1];
        if (last && last.changed === changed) last.ops.push(op);
        else runs.push({ changed, ops: [op] });
    }
    // A space or a comma left standing between two changes reads as noise, so it joins them: the
    // change is then shown as one phrase replaced by another. A kept word is never shown as changed.
    const island = (run: { ops: Op[] }): boolean => !run.ops.some((op) => isWord(op.token));
    const parts: PassageDiffPart[] = [];
    let cut = '';
    let added = '';
    const flush = (): void => {
        if (cut) parts.push({ kind: 'cut', text: cut });
        if (added) parts.push({ kind: 'added', text: added });
        cut = '';
        added = '';
    };
    runs.forEach((run, at) => {
        if (run.changed) {
            for (const op of run.ops) {
                if (op.kind === 'cut') cut += op.token;
                else added += op.token;
            }
            return;
        }
        const text = run.ops.map((op) => op.token).join('');
        if (at > 0 && at < runs.length - 1 && island(run)) {
            cut += text;
            added += text;
            return;
        }
        flush();
        parts.push({ kind: 'same', text });
    });
    flush();
    return parts;
}

/**
 * Only what changed, for a text so long that the rest of it would hide the changes: a redline for
 * each run of lines that is not the same. Empty when nothing but spaces and line breaks changed,
 * and `null` when almost nothing of the original is left.
 */
export function changedLines(original: string, rewrite: string): PassageDiffPart[][] | null {
    const ops = steps(original.split('\n'), rewrite.split('\n'));
    if (!ops) return null;
    const runs: { cut: string[]; added: string[] }[] = [{ cut: [], added: [] }];
    for (const { kind, token } of ops) {
        if (kind === 'same') runs.push({ cut: [], added: [] });
        else runs[runs.length - 1][kind].push(token);
    }
    const isAnyLineKept = ops.some((op) => op.kind === 'same' && op.token.trim());
    const found: PassageDiffPart[][] = [];
    for (const run of runs) {
        const cut = run.cut.join('\n').trim();
        const added = run.added.join('\n').trim();
        if (cut === added) continue;
        const parts = cut && added ? passageDiff(cut, added) : null;
        if (!parts && !isAnyLineKept) return null;
        const whole: PassageDiffPart[] = [
            { kind: 'cut', text: cut },
            { kind: 'added', text: added }
        ];
        found.push(parts ?? whole.filter(({ text }) => text));
    }
    return found;
}

/**
 * Where the change shows in the rewrite, as offsets into it: what to mark in the scene once the
 * rewrite is in place. New words are marked; where words were only taken out, the word on each
 * side of the gap is. With no readable redline the whole rewrite is the change.
 */
export function passageChangedSpans(original: string, rewrite: string): { start: number; end: number }[] {
    const parts = passageDiff(original, rewrite);
    if (!parts) return rewrite ? [{ start: 0, end: rewrite.length }] : [];
    const spans: { start: number; end: number }[] = [];
    const mark = (start: number, end: number): void => {
        const last = spans[spans.length - 1];
        if (last && start <= last.end) last.end = Math.max(last.end, end);
        else if (end > start) spans.push({ start, end });
    };
    let at = 0;
    parts.forEach((part, i) => {
        if (part.kind === 'cut') {
            if (parts[i + 1]?.kind === 'added') return;
            const before = /\S+\s*$/.exec(rewrite.slice(0, at));
            const after = /^\s*\S+/.exec(rewrite.slice(at));
            mark(at - (before ? before[0].length : 0), at + (after ? after[0].length : 0));
            return;
        }
        if (part.kind === 'added' && part.text.trim()) {
            const lead = part.text.length - part.text.trimStart().length;
            mark(at + lead, at + part.text.trimEnd().length);
        }
        at += part.text.length;
    });
    return spans;
}

/** Past this share of marked text a scene was not edited but rewritten, and marking it says nothing. */
export const SCENE_CHANGED_MAX_SHARE = 0.5;

/**
 * Where a whole scene differs from an earlier version of itself, as offsets into `after`: what
 * the Edits switch marks. Paragraphs that still match are skipped, and only the ones between
 * them are compared word by word, so a few edits in a long scene stay cheap. `null` when there
 * is nothing to mark, or when so much differs that this is a different scene.
 */
export function sceneChangedSpans(before: string, after: string): { start: number; end: number }[] | null {
    if (!before || !after || before === after) return null;
    const paragraphs = (text: string): string[] => text.split(/(\n\s*\n)/).filter(Boolean);
    const ops = steps(paragraphs(before), paragraphs(after));
    if (!ops) return null;

    const spans: { start: number; end: number }[] = [];
    let at = 0;
    let cut = '';
    let added = '';
    const flush = (): void => {
        if (added) {
            for (const span of passageChangedSpans(cut, added)) {
                spans.push({ start: at + span.start, end: at + span.end });
            }
        }
        at += added.length;
        cut = '';
        added = '';
    };
    for (const op of ops) {
        if (op.kind === 'cut') cut += op.token;
        else if (op.kind === 'added') added += op.token;
        else {
            flush();
            at += op.token.length;
        }
    }
    flush();

    const marked = spans.reduce((sum, span) => sum + span.end - span.start, 0);
    if (!marked || marked / after.length > SCENE_CHANGED_MAX_SHARE) return null;
    return spans;
}
