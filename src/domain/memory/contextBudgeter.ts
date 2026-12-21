/**
 * @module domain/memory/contextBudgeter
 * Stage 5 priority-ordered token/character budgeter rendering clean XML subsections
 * inside existing Tier 3 `<story_state>` and `<relevant_lore>` containers.
 */

import { MEMORY_LIMITS } from '@/config/entityRegistry';
import type { CanonEntry, UnifiedStoryMemory } from '@/types/memory';
import type { DeterministicPullResult } from './deterministicPull';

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

function formatCanonLine(entry: CanonEntry): string {
    const tag = entry.authority === 'user_canon' ? 'Canon' : 'Established';
    const label = entry.topic ? `${entry.topic}: ` : '';
    return `- [${tag}] ${label}${entry.statement}`;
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
 * Packs pre-draft memory layers in strict priority order:
 * - `never_trim`: continuous handoff, active state slots, custody, pinned flags
 * - `trim_last`: direct setting canon
 * - `trim_mid`: requested facts, verify-via-tool hints, unestablished safe-to-invent
 * - `trim_first`: fallback keyword sweep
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

    // --- Tier 3 <story_state> physical layer (never_trim) ---
    const stateSections: string[] = [];
    if (pull.handoffBullets.length > 0) {
        stateSections.push(
            'Immediate Handoff:\n' + pull.handoffBullets.map((b) => `- ${b}`).join('\n')
        );
    }
    const slotLines = pull.stateFacts.map((slot) => {
        const entName = memory.entities[slot.entity_id]?.canonical_name || slot.entity_id;
        const note = slot.detail_note ? ` (${slot.detail_note})` : '';
        return `- ${entName} [${slot.slot_key}]: ${slot.value}${note}`;
    });
    const custodyLines = pull.custodyFacts.map(
        ({ object, holderName }) => `- ${object.canonical_name}: held/located at ${holderName}`
    );
    const physicalLines = [...slotLines, ...custodyLines];
    if (physicalLines.length > 0) {
        stateSections.push('Physical State & Custody:\n' + physicalLines.join('\n'));
    }
    if (pull.pinnedFlags.length > 0) {
        stateSections.push(
            'Persistent Conditions:\n' +
                pull.pinnedFlags
                    .map((f) => {
                        const entName = memory.entities[f.entity_id]?.canonical_name || f.entity_id;
                        return `- ${entName}: ${f.statement}`;
                    })
                    .join('\n')
        );
    }
    const storyStateBlock = stateSections.join('\n\n').slice(0, Math.max(maxStateChars, stateSections.join('\n\n').length));

    // --- Tier 3 <relevant_lore> canon layer (priority budgeted) ---
    const seen = new Set<string>();
    const dedupe = (items: CanonEntry[]) =>
        items.filter((c) => {
            if (seen.has(c.id)) return false;
            seen.add(c.id);
            return true;
        });

    const settingList = dedupe(pull.settingCanon);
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

    // Priority 1 (`trim_last`): Setting Canon
    tryPushBlock(
        'Setting Canon:',
        settingList.map(formatCanonLine),
        settingList,
        'setting_canon'
    );

    // Priority 2 (`trim_mid`): Requested Facts, Verify-via-Tool Hints, Safe-to-Invent
    tryPushBlock(
        'Requested Facts:',
        requestedList.map(formatCanonLine),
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

    // Priority 3 (`trim_first`): Fallback Keyword Sweep
    tryPushBlock(
        'Additional Relevant Canon:',
        sweepList.map(formatCanonLine),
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
