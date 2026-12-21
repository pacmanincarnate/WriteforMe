/**
 * @module domain/memory/contextBudgeter
 * Stage 5 priority-ordered token/character budgeter rendering clean XML subsections
 * inside existing Tier 3 `<story_state>` and `<relevant_lore>` containers.
 */

import { MEMORY_LIMITS } from '@/config/entityRegistry';
import type { CanonEntry, UnifiedStoryMemory } from '@/types/memory';
import type { DeterministicPullResult } from './deterministicPull';
import { formatEntityDisplayLabel } from './entityNameHelpers';

export interface ContextBudgetInput {
    memory: UnifiedStoryMemory;
    pull: DeterministicPullResult;
    requestedHits?: CanonEntry[];
    verifyViaToolHints?: string[];
    unestablishedSafeToInvent?: string[];
    fallbackSweepHits?: CanonEntry[];
    maxStateChars?: number;
    maxLoreChars?: number;
}

export interface AssembledContextPacket {
    storyStateBlock: string;
    relevantLoreBlock: string;
    includedCanonIds: string[];
    trimmedSections: string[];
}

function formatCanonLine(entry: CanonEntry, maxStatementChars?: number): string {
    const tag = entry.authority === 'user_canon' ? 'Canon' : 'Established';
    const label = entry.topic ? `${entry.topic}: ` : '';
    const raw = entry.statement || '';
    const statement =
        maxStatementChars && raw.length > maxStatementChars
            ? `${raw.slice(0, maxStatementChars - 1).trimEnd()}…`
            : raw;
    return `- [${tag}] ${label}${statement}`;
}

function fitLines(lines: readonly string[], budget: number): { kept: string[]; dropped: number } {
    const kept: string[] = [];
    let used = 0;
    for (const line of lines) {
        const add = line.length + (kept.length > 0 ? 1 : 0);
        if (used + add > budget) {
            return { kept, dropped: lines.length - kept.length };
        }
        kept.push(line);
        used += add;
    }
    return { kept, dropped: 0 };
}

/**
 * Single shared priority-ordered formatter for `<story_state>` / `<continuity_facts>`.
 * Packs handoffs, active slots, and custody first, then pinned flags (tagging overdue
 * deadlines), dropping excess flags cleanly at line boundaries within `maxStateChars`.
 */
export function formatBudgetedPhysicalStateLines(
    memory: UnifiedStoryMemory,
    pull: DeterministicPullResult,
    options: {
        maskText?: (text: string) => string;
        maxStateChars?: number;
        handoffPrefix?: string;
    } = {}
): {
    handoffLines: string[];
    physicalLines: string[];
    flagLines: string[];
    allLines: string[];
    trimmed: boolean;
} {
    const mask = options.maskText || ((t: string) => t);
    const budget = options.maxStateChars ?? MEMORY_LIMITS.maxPreDraftStateChars;
    const isCrossBreak = Boolean(pull.handoffMeta?.isCrossBreak);
    const defaultPrefix = isCrossBreak && pull.handoffMeta
        ? `[Prior state, Scene ${pull.handoffMeta.coord}, Day ${pull.handoffMeta.storyDay}] `
        : options.handoffPrefix ?? '[Handoff] ';

    const rawHandoff = pull.handoffBullets.map((b) => `- ${defaultPrefix}${mask(b)}`);
    const slotLines = pull.stateFacts.map((slot) => {
        const entName = formatEntityDisplayLabel(memory, memory.entities[slot.entity_id], slot.entity_id);
        const note = slot.detail_note ? ` (${mask(slot.detail_note)})` : '';
        return `- ${entName} [${slot.slot_key}]: ${slot.value}${note}`;
    });
    const custodyLines = pull.custodyFacts.map(
        ({ object, holderName }) =>
            `- ${formatEntityDisplayLabel(memory, object)}: currently at ${holderName}`
    );
    const rawPhysical = [...slotLines, ...custodyLines];
    const rawFlags = pull.pinnedFlags.map((f) => {
        const entName = formatEntityDisplayLabel(memory, memory.entities[f.entity_id], f.entity_id);
        const overdue = typeof f.due_day === 'number' && f.due_day < pull.effectiveStoryDay;
        const kindTag = f.flag_kind ? `[${f.flag_kind}${overdue ? ' — overdue, resolve or update' : ''}] ` : overdue ? '[overdue — resolve or update] ' : '';
        return `- ${entName}: ${kindTag}${mask(f.statement)}`;
    });

    const fit = (lines: string[], rem: number) => fitLines(lines, Math.max(0, rem));
    const handoffBudget =
        rawHandoff.join('\n').length + rawPhysical.join('\n').length > budget
            ? Math.floor(budget * 0.5)
            : budget;
    const hRes = fit(rawHandoff, handoffBudget);
    let remaining = budget - hRes.kept.join('\n').length - (hRes.kept.length > 0 ? 2 : 0);
    const pRes = fit(rawPhysical, remaining);
    remaining -= pRes.kept.join('\n').length + (pRes.kept.length > 0 ? 2 : 0);
    const fRes = fit(rawFlags, remaining);

    return {
        handoffLines: hRes.kept,
        physicalLines: pRes.kept,
        flagLines: fRes.kept,
        allLines: [...hRes.kept, ...pRes.kept, ...fRes.kept],
        trimmed: hRes.dropped > 0 || pRes.dropped > 0 || fRes.dropped > 0
    };
}

/**
 * Packs pre-draft memory layers in strict priority order:
 * - `never_trim` (line-budgeted): continuous/cross-break handoff, active state slots, custody, pinned flags
 * - `trim_last`: direct setting canon & character canon
 * - `trim_mid`: requested facts / auto-cues, verify-via-tool hints, unestablished safe-to-invent
 * - `trim_first`: fallback keyword sweep (clipped per entry)
 */
export function assembleContextPacket(input: ContextBudgetInput): AssembledContextPacket {
    const {
        memory,
        pull,
        requestedHits = [],
        verifyViaToolHints = [],
        unestablishedSafeToInvent = [],
        fallbackSweepHits = [],
        maxStateChars = MEMORY_LIMITS.maxPreDraftStateChars,
        maxLoreChars = MEMORY_LIMITS.maxPreDraftLoreChars
    } = input;

    const trimmedSections: string[] = [];

    // --- Tier 3 <story_state> physical layer (line-boundary budgeted) ---
    const formattedState = formatBudgetedPhysicalStateLines(memory, pull, { maxStateChars });
    if (formattedState.trimmed) trimmedSections.push('story_state');
    const stateSections: string[] = [];
    if (formattedState.handoffLines.length > 0) {
        const heading = pull.handoffMeta?.isCrossBreak ? 'Prior State:' : 'Immediate Handoff:';
        stateSections.push(`${heading}\n${formattedState.handoffLines.join('\n')}`);
    }
    if (formattedState.physicalLines.length > 0) {
        stateSections.push('Physical State & Custody:\n' + formattedState.physicalLines.join('\n'));
    }
    if (formattedState.flagLines.length > 0) {
        stateSections.push('Persistent Conditions:\n' + formattedState.flagLines.join('\n'));
    }
    const storyStateBlock = stateSections.join('\n\n');

    // --- Tier 3 <relevant_lore> canon layer (priority budgeted) ---
    const seen = new Set<string>();
    const dedupe = (items: CanonEntry[]) =>
        items.filter((c) => {
            if (seen.has(c.id)) return false;
            seen.add(c.id);
            return true;
        });

    const settingList = dedupe(pull.settingCanon);
    const characterList = dedupe(pull.characterCanon || []);
    const requestedList = dedupe(requestedHits);
    const sweepList = dedupe(fallbackSweepHits);

    const includedCanonIds: string[] = [];
    const loreBlocks: string[] = [];
    let remaining = maxLoreChars;

    const tryPushBlock = (
        header: string,
        lines: string[],
        entries: CanonEntry[] | null,
        sectionName: string
    ) => {
        if (lines.length === 0) return;
        const overhead = header.length + 1 + (loreBlocks.length > 0 ? 2 : 0);
        if (remaining <= overhead) {
            trimmedSections.push(sectionName);
            return;
        }
        const { kept, dropped } = fitLines(lines, remaining - overhead);
        if (kept.length === 0) {
            trimmedSections.push(sectionName);
            return;
        }
        if (dropped > 0) trimmedSections.push(sectionName);
        loreBlocks.push(`${header}\n${kept.join('\n')}`);
        remaining -= overhead + kept.join('\n').length;
        if (entries) {
            for (let i = 0; i < kept.length; i++) {
                if (entries[i]) includedCanonIds.push(entries[i].id);
            }
        }
    };

    // Priority 1 (`trim_last`): Setting Canon & Character Canon
    tryPushBlock(
        'Setting Canon:',
        settingList.map((e) => formatCanonLine(e)),
        settingList,
        'setting_canon'
    );
    tryPushBlock(
        'Character Canon:',
        characterList.map((e) => formatCanonLine(e)),
        characterList,
        'character_canon'
    );

    // Priority 2 (`trim_mid`): Requested Facts / Auto-Cues, Verify-via-Tool Hints, Safe-to-Invent
    tryPushBlock(
        'Requested Facts:',
        requestedList.map((e) => formatCanonLine(e)),
        requestedList,
        'requested_facts'
    );
    tryPushBlock(
        'Verify With lookup_world_bible Before Assuming:',
        verifyViaToolHints.map((h) => `- ${h}`),
        null,
        'verify_hints'
    );
    tryPushBlock(
        'Unestablished (Safe to Invent):',
        unestablishedSafeToInvent.map((u) => `- ${u}`),
        null,
        'unestablished_safe_to_invent'
    );

    // Priority 3 (`trim_first`): Fallback Keyword Sweep (clipped per entry so no giant doc starves others)
    tryPushBlock(
        'Additional Relevant Canon:',
        sweepList.map((e) => formatCanonLine(e, MEMORY_LIMITS.maxFallbackCanonChars)),
        sweepList,
        'fallback_sweep'
    );

    return {
        storyStateBlock,
        relevantLoreBlock: loreBlocks.join('\n\n'),
        includedCanonIds,
        trimmedSections
    };
}
