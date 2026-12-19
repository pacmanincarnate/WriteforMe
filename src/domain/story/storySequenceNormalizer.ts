/**
 * @module domain/story/storySequenceNormalizer
 * Form-driven sequence normalization, XML sequence parser, and intentional override normalization.
 */

import type {
    ActRelationshipShift,
    ActSetupPayoffItem,
    Sequence,
    StoryForm
} from '@/types';
import { extractTag, extractTagList } from '@/utils';
import {
    actForSequence,
    defaultSequenceFunction,
    parseActNumber
} from './storySequenceReindex';
import { formSequenceCount, type SequenceBatch } from './form';

export interface ThreadStorylineEntry {
    thread_id: string;
    storyline_advancement: string;
    weaving_interaction: string;
}

export interface NormalizedSequence extends Sequence {
    id: string;
    number: number;
    parent_act: number;
    title: string;
    sequence_function: string;
    dramatic_question: string;
    tactical_question: string;
    starting_state: string;
    canonical_locations: string[];
    four_corner_movement?: string;
    description: string;
    summary: string;
    sequence_objective: string;
    threads_advanced: string[];
    thread_storylines: ThreadStorylineEntry[];
    opposition_move: string;
    setups_and_payoffs: ActSetupPayoffItem[];
    relationship_shifts: ActRelationshipShift[];
    characters_in_focus: string[];
    sequence_climax: string;
    ending_hook: string;
    next_sequence_boundary_guard: string;
}

/**
 * Normalizes a raw sequence array into the complete set of sequences the story's form calls for,
 * filling any the array lacks from the form.
 */
export function normalizeSequences(rawSequences: unknown, form: StoryForm): NormalizedSequence[] {
    if (!rawSequences || !Array.isArray(rawSequences) || rawSequences.length === 0) {
        return [];
    }
    const result: NormalizedSequence[] = [];
    const count = formSequenceCount(form);
    for (let idx = 0; idx < count; idx++) {
        const seqNum = idx + 1;
        const defaultAct = actForSequence(seqNum, form);
        const defaultFn = defaultSequenceFunction(seqNum, form);

        let seq = rawSequences.find(
            (s) =>
                s &&
                typeof s === 'object' &&
                (parseInt(String((s as Record<string, unknown>).number), 10) === seqNum ||
                    parseInt(String((s as Record<string, unknown>).id), 10) === seqNum)
        ) as Record<string, unknown> | undefined;

        const atIdx = rawSequences[idx] as Record<string, unknown> | undefined;
        if (!seq && atIdx && (!atIdx.number || parseInt(String(atIdx.number), 10) === seqNum)) {
            seq = atIdx;
        }

        if (seq) {
            const parentAct = parseActNumber(
                seq.parent_act != null ? seq.parent_act : defaultAct,
                defaultAct
            );
            const desc =
                String(seq.description || seq.summary || '') ||
                `Narrative developments for Sequence ${seqNum} (${defaultFn}) in Act ${parentAct}.`;
            const summ =
                String(seq.summary || seq.description || '') ||
                `Narrative developments for Sequence ${seqNum} (${defaultFn}) in Act ${parentAct}.`;

            result.push({
                ...seq,
                id: String(seqNum),
                number: seqNum,
                parent_act: parentAct,
                title: String(seq.title || `Sequence ${seqNum}: ${defaultFn}`),
                sequence_function: String(seq.sequence_function || defaultFn),
                dramatic_question: String(
                    seq.dramatic_question ||
                        seq.tactical_question ||
                        `Will the protagonist navigate the challenges of Sequence ${seqNum}?`
                ),
                tactical_question: String(
                    seq.dramatic_question ||
                        seq.tactical_question ||
                        `Will the protagonist navigate the challenges of Sequence ${seqNum}?`
                ),
                starting_state: String(seq.starting_state || seq.entry_anchor || ''),
                canonical_locations: Array.isArray(seq.canonical_locations)
                    ? (seq.canonical_locations as string[])
                    : [],
                four_corner_movement: String(seq.four_corner_movement || seq.web_movement || ''),
                description: desc,
                summary: summ,
                sequence_objective: String(
                    seq.sequence_objective || `Advance the narrative through Sequence ${seqNum} in Act ${parentAct}.`
                ),
                threads_advanced:
                    Array.isArray(seq.threads_advanced) && seq.threads_advanced.length > 0
                        ? (seq.threads_advanced as string[])
                        : Array.isArray(seq.thread_storylines)
                          ? (seq.thread_storylines as ThreadStorylineEntry[])
                                .map((ts) => ts.thread_id)
                                .filter(Boolean)
                          : [],
                thread_storylines: Array.isArray(seq.thread_storylines)
                    ? (seq.thread_storylines as ThreadStorylineEntry[])
                    : [],
                opposition_move: String(seq.opposition_move || ''),
                setups_and_payoffs: Array.isArray(seq.setups_and_payoffs)
                    ? (seq.setups_and_payoffs as ActSetupPayoffItem[])
                    : [],
                relationship_shifts: Array.isArray(seq.relationship_shifts)
                    ? (seq.relationship_shifts as ActRelationshipShift[])
                    : [],
                characters_in_focus: Array.isArray(seq.characters_in_focus)
                    ? (seq.characters_in_focus as string[])
                    : [],
                sequence_climax: String(seq.sequence_climax || ''),
                ending_hook: String(seq.ending_hook || ''),
                next_sequence_boundary_guard: String(
                    seq.next_sequence_boundary_guard || seq.boundary_guard || ''
                )
            });
        } else {
            result.push({
                id: String(seqNum),
                number: seqNum,
                parent_act: defaultAct,
                title: `Sequence ${seqNum}: ${defaultFn}`,
                sequence_function: defaultFn,
                dramatic_question: `Will the protagonist navigate the challenges of Sequence ${seqNum} in Act ${defaultAct}?`,
                tactical_question: `Will the protagonist navigate the challenges of Sequence ${seqNum} in Act ${defaultAct}?`,
                starting_state: '',
                canonical_locations: [],
                description: `Narrative developments for Sequence ${seqNum} (${defaultFn}) in Act ${defaultAct}.`,
                summary: `Narrative developments for Sequence ${seqNum} (${defaultFn}) in Act ${defaultAct}.`,
                sequence_objective: `Advance the narrative through Sequence ${seqNum} in Act ${defaultAct}.`,
                threads_advanced: [],
                thread_storylines: [],
                opposition_move: '',
                setups_and_payoffs: [],
                relationship_shifts: [],
                characters_in_focus: [],
                sequence_climax: '',
                ending_hook: '',
                next_sequence_boundary_guard: ''
            });
        }
    }
    return result;
}

/** Parses Sequence Agent XML output and normalizes it to the sequences of the story's form. */
export function parseSequencesXML(
    text: string,
    form: StoryForm,
    batch?: SequenceBatch | null
): NormalizedSequence[] {
    // A reply for one batch numbers from the batch's first sequence, not from 1.
    const firstNumber = batch?.from ?? 1;
    if (!text || typeof text !== 'string') return [];
    const sequencesMatch = /<sequences(?:\s+[^>]*)?>([\s\S]*?)<\/sequences>/i.exec(text);
    const sequencesXML = sequencesMatch ? sequencesMatch[1] : text;

    const seqRegex = /<(?:sequence|seq)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:sequence|seq)>/gi;
    const parsedSequences: Array<Record<string, unknown>> = [];
    let match: RegExpExecArray | null;
    let idx = 0;

    const parseSingleSeq = (seqData: string, seqNumHint: number) => {
        const threadStorylinesMatch = /<thread_storylines(?:\s+[^>]*)?>([\s\S]*?)<\/thread_storylines>/i.exec(
            seqData
        );
        const parsedThreadStorylines: ThreadStorylineEntry[] = [];
        if (threadStorylinesMatch) {
            const tsRegex = /<thread_storyline(?:\s+[^>]*)?>([\s\S]*?)<\/thread_storyline>/gi;
            let tsMatch: RegExpExecArray | null;
            while ((tsMatch = tsRegex.exec(threadStorylinesMatch[1])) !== null) {
                parsedThreadStorylines.push({
                    thread_id: extractTag(tsMatch[1], 'thread_id') || '',
                    storyline_advancement: extractTag(tsMatch[1], 'storyline_advancement') || '',
                    weaving_interaction: extractTag(tsMatch[1], 'weaving_interaction') || ''
                });
            }
        }
        let threadsAdvanced = extractTagList(seqData, 'threads_advanced', 'thread');
        if (threadsAdvanced.length === 0 && parsedThreadStorylines.length > 0) {
            threadsAdvanced = parsedThreadStorylines.map((ts) => ts.thread_id).filter(Boolean);
        }

        const parsedNum = parseInt(extractTag(seqData, 'number'), 10) || seqNumHint;
        const defaultAct = actForSequence(parsedNum, form);
        const parsedAct = parseActNumber(extractTag(seqData, 'parent_act'), defaultAct);
        const defaultFn = defaultSequenceFunction(parsedNum, form);

        let canonicalLocations = extractTagList(seqData, 'canonical_locations', 'location');
        if (canonicalLocations.length === 0) {
            const rawLocs = extractTag(seqData, 'canonical_locations');
            if (rawLocs && !/<location/i.test(rawLocs)) {
                canonicalLocations = rawLocs
                    .split(/[,;\n]+/)
                    .map((s) => s.trim())
                    .filter(Boolean);
            }
        }

        const setupsMatch = /<setups_and_payoffs(?:\s+[^>]*)?>([\s\S]*?)<\/setups_and_payoffs>/i.exec(
            seqData
        );
        const setupsAndPayoffs: ActSetupPayoffItem[] = [];
        if (setupsMatch) {
            const spRegex = /<(plant|payoff)(?:\s+[^>]*)?>([\s\S]*?)<\/\1>/gi;
            let spMatch: RegExpExecArray | null;
            while ((spMatch = spRegex.exec(setupsMatch[1])) !== null) {
                const kind = spMatch[1].toLowerCase() === 'payoff' ? 'payoff' : 'plant';
                const detail = extractTag(spMatch[2], 'detail') || '';
                if (!detail) continue;
                setupsAndPayoffs.push({
                    kind,
                    target_id: extractTag(spMatch[2], 'target_id') || '',
                    detail,
                    benign_cover: extractTag(spMatch[2], 'benign_cover') || '',
                    expectation_vs_reality: extractTag(spMatch[2], 'expectation_vs_reality') || ''
                });
            }
        }

        const shiftsMatch = /<relationship_shifts(?:\s+[^>]*)?>([\s\S]*?)<\/relationship_shifts>/i.exec(
            seqData
        );
        const relationshipShifts: ActRelationshipShift[] = [];
        if (shiftsMatch) {
            const shRegex = /<shift(?:\s+[^>]*)?>([\s\S]*?)<\/shift>/gi;
            let shMatch: RegExpExecArray | null;
            while ((shMatch = shRegex.exec(shiftsMatch[1])) !== null) {
                const from = extractTag(shMatch[1], 'source_id') || extractTag(shMatch[1], 'from') || '';
                const to = extractTag(shMatch[1], 'target_id') || extractTag(shMatch[1], 'to') || '';
                const targetDynamic = extractTag(shMatch[1], 'target_dynamic') || '';
                if (!from && !to && !targetDynamic) continue;
                relationshipShifts.push({
                    from,
                    to,
                    target_dynamic: targetDynamic,
                    catalyst: extractTag(shMatch[1], 'catalyst') || ''
                });
            }
        }

        return {
            id: String(parsedNum),
            number: parsedNum,
            parent_act: parsedAct,
            title: extractTag(seqData, 'title') || `Sequence ${parsedNum}: ${defaultFn}`,
            sequence_function: extractTag(seqData, 'sequence_function') || defaultFn,
            dramatic_question:
                extractTag(seqData, 'dramatic_question') || extractTag(seqData, 'tactical_question') || '',
            tactical_question:
                extractTag(seqData, 'dramatic_question') || extractTag(seqData, 'tactical_question') || '',
            starting_state: extractTag(seqData, 'starting_state') || extractTag(seqData, 'entry_anchor') || '',
            canonical_locations: canonicalLocations,
            description: extractTag(seqData, 'description') || '',
            sequence_objective: extractTag(seqData, 'sequence_objective') || '',
            threads_advanced: threadsAdvanced,
            thread_storylines: parsedThreadStorylines,
            opposition_move: extractTag(seqData, 'opposition_move') || '',
            setups_and_payoffs: setupsAndPayoffs,
            relationship_shifts: relationshipShifts,
            characters_in_focus: extractTagList(seqData, 'characters_in_focus', 'character'),
            four_corner_movement:
                extractTag(seqData, 'four_corner_movement') || extractTag(seqData, 'web_movement') || '',
            sequence_climax: extractTag(seqData, 'sequence_climax') || '',
            ending_hook: extractTag(seqData, 'ending_hook') || '',
            next_sequence_boundary_guard:
                extractTag(seqData, 'next_sequence_boundary_guard') ||
                extractTag(seqData, 'boundary_guard') ||
                ''
        };
    };

    while ((match = seqRegex.exec(sequencesXML)) !== null) {
        parsedSequences.push(parseSingleSeq(match[1], firstNumber + idx));
        idx++;
    }

    if (parsedSequences.length === 0) {
        const numberedRegex = /<(?:sequence|seq)_?(\d+)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:sequence|seq)_?\1>/gi;
        while ((match = numberedRegex.exec(sequencesXML)) !== null) {
            const numHint = parseInt(match[1], 10) || firstNumber + idx;
            parsedSequences.push(parseSingleSeq(match[2], numHint));
            idx++;
        }
    }

    const all = normalizeSequences(parsedSequences, form);
    return batch ? all.filter((seq) => seq.number >= batch.from && seq.number <= batch.to) : all;
}

/** Normalizes intentional style/override rules from array, wrapper object, or JSON string. */
export function normalizeIntentionalOverrides(overrides: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(overrides)) return overrides as Array<Record<string, unknown>>;
    if (!overrides) return [];
    if (typeof overrides === 'string') {
        try {
            const parsed = JSON.parse(overrides);
            return normalizeIntentionalOverrides(parsed);
        } catch {
            return [];
        }
    }
    if (typeof overrides === 'object') {
        const rec = overrides as Record<string, unknown>;
        if (Array.isArray(rec.novelignore_rules)) {
            return rec.novelignore_rules as Array<Record<string, unknown>>;
        }
        if (Array.isArray(rec.rules)) return rec.rules as Array<Record<string, unknown>>;
        if (Array.isArray(rec.intentionalOverrides)) {
            return rec.intentionalOverrides as Array<Record<string, unknown>>;
        }
        if (Array.isArray(rec.overrides)) return rec.overrides as Array<Record<string, unknown>>;
        if (rec.rule_type || rec.pattern || rec.scope) {
            return [rec];
        }
        const values = Object.values(rec);
        if (
            values.length > 0 &&
            values.every(
                (v) =>
                    Boolean(v) &&
                    typeof v === 'object' &&
                    Boolean(
                        (v as Record<string, unknown>).rule_type ||
                            (v as Record<string, unknown>).pattern ||
                            (v as Record<string, unknown>).scope
                    )
            )
        ) {
            return values as Array<Record<string, unknown>>;
        }
    }
    return [];
}
