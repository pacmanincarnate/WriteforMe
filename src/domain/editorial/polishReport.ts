/**
 * @module domain/editorial/polishReport
 * What the Polish page shows: the last pass as a list of problems by scene, each with the text
 * before and after, in the author's words. Everything else the pass kept (waves, gates, rubric
 * scores, anchors) stays in the stored harness.
 */

import { isEditRuledOut, type EditCandidate } from './novelIgnore';

export type PolishState = 'edited' | 'suggested' | 'undone';

export interface PolishFinding {
    id: string;
    sceneId: string;
    problem: string;
    state: PolishState;
    before: string;
    /** The edited text; empty when nothing was changed. */
    after: string;
    /** The model's case for and against the edit. */
    reasons: PolishReason[];
}

export interface PolishReason {
    label: string;
    text: string;
}

/** A problem that ended without an edit: decided against, or tried and dropped. */
export interface PolishLeft {
    id: string;
    sceneId: string;
    problem: string;
    quote: string;
    why: string;
    /** Set when an edit was tried: the model may do better on another try. */
    canTry: boolean;
}

export interface PolishReport {
    findings: PolishFinding[];
    left: PolishLeft[];
}

/** The parts of a stored harness that the report reads. Every field can be missing in old stories. */
export interface PolishHarness {
    editPlan?: { waves?: Array<{ transactions?: unknown[] }> } | null;
    tribunalResult?: { tribunalCases?: unknown[] } | null;
    constitution?: { intentionalOverrides?: unknown; [key: string]: unknown };
}

interface Ticket {
    dossierId?: string;
    category?: string;
    summary?: string;
    sceneId?: string;
    startAnchor?: string;
    verbatimOriginal?: string;
}

interface Transaction {
    transactionId?: string;
    transaction_id?: string;
    sceneId?: string;
    startAnchor?: string;
    status?: string;
    verbatimOriginal?: string;
    beforeSpan?: string;
    afterSpan?: string;
    tickets?: Ticket[];
    gateResults?: unknown;
}

interface Case {
    dossierId?: string;
    verdict?: string;
    isArgued?: boolean;
    isExempt?: boolean;
    prosecutorArgument?: string;
    defenseArgument?: string;
    judicialRationale?: string;
    ticket?: Ticket;
}

/** Kinds of problem, for the rule "never edit this kind" and for passes stored without a summary. */
export const POLISH_PROBLEM_KINDS: Record<string, string> = {
    FORBIDDEN_SLOP_PHRASE: 'Stock wording',
    SCENE_CLOSER_SLOP: 'Stock scene endings',
    SOMATIC_CRUTCH_CLUSTER: 'Repeated body reactions',
    RHETORICAL_SLOP: 'Repeated sentence patterns',
    CADENCE_OR_ECHO_DEFECT: 'Rhythm and repeated words',
    VOICE_DRIFT: 'Characters out of voice',
    POV_HEAD_HOP: 'Changes of point of view',
    WHITE_ROOM_DISORIENTATION: 'Scenes without a place',
    UNEARNED_CAPITULATION: 'Turns that are not earned',
    SUBTEXT_UNDER_RENDERED: 'Things said out loud',
    CAUSAL_OR_SETUP_DEFECT: 'Clues that are easy to forget'
};

const GATE_NOTES: Array<[RegExp, string]> = [
    [/asked to keep/i, 'The edits dropped wording you asked to keep.'],
    [/gate 1/i, 'No edit fitted back into the scene.'],
    [/gate 2/i, 'The edits did not fix it, or brought in new stock wording.'],
    [/gate 3/i, 'The edits left a first-time reader more confused.'],
    [/gate 4/i, 'The edits were no better than your text.']
];

const paragraphOf = (anchor: unknown): number => Number(/:p(\d+)/.exec(String(anchor || ''))?.[1] || 0);

/** Model text names places by anchor (`sc_1_2:p4`) and kinds by code; say both in words. */
export function plainEditorialText(text: unknown): string {
    return String(text || '')
        .replace(/\bsc_\d+_\d+:p(\d+)(?::s\d+)?\b/g, 'paragraph $1')
        .replace(/\bsc_(\d+)_(\d+)\b/g, (_, sequence, scene) => `scene ${Number(sequence) + 1}.${Number(scene) + 1}`)
        .replace(/\b[A-Z]{2,}(?:_[A-Z]+)+\b/g, (code) => code.toLowerCase().replace(/_/g, ' '))
        .replace(/<\/?[A-Za-z][^>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function problemOf(tickets: Ticket[]): string {
    const names = tickets.map(
        (ticket) => ticket.summary || POLISH_PROBLEM_KINDS[ticket.category || ''] || 'A first-time reader may stumble here'
    );
    // "Stock scene ending" says nothing beside "Stock scene ending: “…”".
    const said = [...new Set(names)].filter((name, _, all) => !all.some((other) => other !== name && other.startsWith(name)));
    return said.join('. ') || 'Could read better';
}

const RULED_OUT = 'You asked to leave this as it is.';
const DROPPED = ['ROLLED_BACK', 'NO_OP_CLEAN', 'SKIPPED_STALE', 'SKIPPED_CONFLICT', 'SKIPPED_RULE'];

/** Why an edit that was tried did not end up in the text. */
export function whyDropped(tx: Pick<Transaction, 'status' | 'gateResults'>): string {
    if (tx.status === 'SKIPPED_RULE') return RULED_OUT;
    if (tx.status === 'SKIPPED_STALE') return 'The scene has changed since it was read.';
    if (tx.status === 'SKIPPED_CONFLICT') return 'You changed the scene while this ran.';
    if (tx.status === 'NO_OP_CLEAN') return 'No edit was found for it.';
    const gates = (tx.gateResults || []) as Array<{ gate?: string; passed?: boolean; details?: string }>;
    const failed = gates.find((gate) => !gate.passed);
    const said = `${failed?.gate} ${failed?.details}`;
    return GATE_NOTES.find(([note]) => note.test(said))?.[1] || 'No edit was good enough.';
}

function whyPassedOver(item: Case): string {
    if (item.isExempt) return RULED_OUT;
    // Turned down by the model: its own reason says more than the verdict.
    const reason = item.isArgued && item.verdict !== 'APPROVED_FOR_COMPILATION' ? plainEditorialText(item.judicialRationale) : '';
    if (reason) return reason;
    if (item.verdict === 'VETOED_LOW_PRIORITY') return 'Too small to risk an edit.';
    if (item.verdict === 'INFORMATIONAL_ONLY') return 'Worth knowing, not worth an edit.';
    if (item.verdict === 'APPROVED_FOR_COMPILATION') return 'Left for the next pass, because a scene is only edited a little at a time.';
    return 'It works as it is.';
}

const argumentsOf = (item: Case): PolishReason[] =>
    item.isArgued
        ? [
              { label: 'For', text: plainEditorialText(item.prosecutorArgument) },
              { label: 'Against', text: plainEditorialText(item.defenseArgument) },
              { label: 'Decision', text: plainEditorialText(item.judicialRationale) }
          ].filter((reason) => reason.text)
        : [];

/** The last pass, in reading order. `sceneOrder` lists the ids of the written scenes. */
export function buildPolishReport(harness: PolishHarness | null | undefined, sceneOrder: string[]): PolishReport {
    const cases = (harness?.tribunalResult?.tribunalCases || []) as Case[];
    const caseOf = new Map(cases.map((item) => [item.dossierId, item]));
    const place = (sceneId = '', anchor = ''): number => {
        const at = sceneOrder.indexOf(sceneId);
        return (at === -1 ? sceneOrder.length : at) * 10000 + paragraphOf(anchor);
    };

    const inOrder = <T extends { sceneId?: string; startAnchor?: string }>(items: T[]): T[] =>
        [...items].sort((a, b) => place(a.sceneId, a.startAnchor) - place(b.sceneId, b.startAnchor));

    // A rule added after the review takes its suggestions off the list at once.
    const rules = (harness?.constitution?.intentionalOverrides || []) as Array<Record<string, unknown>>;
    const transactions = (harness?.editPlan?.waves || [])
        .flatMap((wave) => (wave.transactions || []) as Transaction[])
        .map((tx) =>
            tx.status === 'PENDING' && isEditRuledOut(tx.tickets as EditCandidate[], rules) ? { ...tx, status: 'SKIPPED_RULE' } : tx
        );
    const idOf = (tx: Transaction): string => tx.transactionId || tx.transaction_id || '';
    const findings = inOrder(transactions.filter((tx) => !DROPPED.includes(tx.status || ''))).map((tx): PolishFinding => {
        const state = tx.status === 'COMMITTED' ? 'edited' : tx.status === 'REVERTED' ? 'undone' : 'suggested';
        const before = tx.beforeSpan || tx.verbatimOriginal || '';
        return {
            id: idOf(tx),
            sceneId: tx.sceneId || '',
            problem: problemOf(tx.tickets || []),
            state,
            before,
            after: state === 'edited' && tx.afterSpan !== before ? tx.afterSpan || '' : '',
            reasons: (tx.tickets || []).flatMap((ticket) => {
                const item = caseOf.get(ticket.dossierId);
                return item ? argumentsOf(item) : [];
            })
        };
    });

    const planned = new Set(transactions.flatMap((tx) => (tx.tickets || []).map((ticket) => ticket.dossierId)));
    const dropped = transactions
        .filter((tx) => DROPPED.includes(tx.status || ''))
        .map((tx) => ({
            id: idOf(tx),
            sceneId: tx.sceneId || '',
            startAnchor: tx.startAnchor,
            problem: problemOf(tx.tickets || []),
            quote: tx.verbatimOriginal || tx.beforeSpan || '',
            why: whyDropped(tx),
            canTry: !['SKIPPED_STALE', 'SKIPPED_RULE'].includes(tx.status || '')
        }));
    const passedOver = cases
        .filter((item) => !planned.has(item.dossierId))
        .map((item) => ({
            id: item.dossierId || '',
            sceneId: item.ticket?.sceneId || '',
            startAnchor: item.ticket?.startAnchor,
            problem: problemOf(item.ticket ? [item.ticket] : []),
            quote: item.ticket?.verbatimOriginal || '',
            why: whyPassedOver(item),
            canTry: false
        }));
    const left = inOrder([...dropped, ...passedOver]).map(
        ({ id, sceneId, problem, quote, why, canTry }): PolishLeft => ({ id, sceneId, problem, quote, why, canTry })
    );

    return { findings, left };
}

/** "8 edits made, 2 weak passages", counting only what there is. */
export function polishOutcome(findings: PolishFinding[], left: PolishLeft[] = []): string {
    const count = (state: PolishState): number => findings.filter((finding) => finding.state === state).length;
    const parts: Array<[number, string, string]> = [
        [count('edited'), 'edit made', 'edits made'],
        [count('suggested'), 'weak passage', 'weak passages'],
        [count('undone'), 'undone', 'undone']
    ];
    const text = parts
        .filter(([n]) => n > 0)
        .map(([n, one, many]) => `${n} ${n === 1 ? one : many}`)
        .join(', ');
    return text || (left.some((item) => item.canTry) ? 'No edits made' : 'Nothing to edit');
}

/** The measurements of one scene that the page can say in words. */
export interface SceneMeasures {
    sentenceLengthCV?: number;
    filterWordDensityPer1k?: number;
    lexicalEchoes?: unknown[];
    whiteRoomSpans?: unknown[];
    closerViolations?: unknown[];
    hardSlopViolations?: unknown[];
}

/** What stands out in a scene. Empty for a scene with nothing to mention. */
export function sceneNotes(measures: SceneMeasures | null | undefined): string[] {
    if (!measures) return [];
    const stock = (measures.hardSlopViolations?.length || 0) + (measures.closerViolations?.length || 0);
    const echoes = measures.lexicalEchoes?.length || 0;
    return [
        stock > 0 && `${stock} stock ${stock === 1 ? 'phrase' : 'phrases'}`,
        echoes > 0 && `${echoes} repeated ${echoes === 1 ? 'word' : 'words'}`,
        (measures.sentenceLengthCV ?? 1) < 0.22 && 'sentences all the same length',
        (measures.filterWordDensityPer1k || 0) > 4.5 && 'keeps the reader at a distance',
        (measures.whiteRoomSpans?.length || 0) > 0 && 'the place drops out of view'
    ].filter((note): note is string => Boolean(note));
}
