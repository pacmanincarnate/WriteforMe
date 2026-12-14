/**
 * @module domain/continuity/ledgerArchivistFormatting
 * Archivist prompt formatting: canonical world facts, active transient facts, and
 * per-character capped known-backstory snapshots.
 */

import type { CastMember } from '@/types';
import { tokenMatch } from '@/utils';
import { isLegacyValenceEntry } from '@/domain/story';
import { textTellsSecret } from './secretScrub';
import type { FactPersistence } from './ledgerTypes';
import type { ContinuityStoryState } from './ledgerTypes';

/**
 * Formats established permanent facts + relevant lore into `<canonical_world_facts>`
 * and active transient ledger entries into `<active_transient_facts>` for the Archivist.
 */
export function formatCanonicalWorldFactsForArchivist(
    storyState: ContinuityStoryState = {},
    activeCast: Array<CastMember | { name?: string } | string> = [],
    settingText = ''
): string {
    const ledger = Array.isArray(storyState.continuity_ledger) ? storyState.continuity_ledger : [];
    const activeLedger = ledger.filter(
        (e) => e && e.status !== 'resolved' && !e.resolved_at_scene && !isLegacyValenceEntry(e)
    );

    const canonicalLines: string[] = [];
    const transientLines: string[] = [];
    const permanentAppearanceKeys = new Set<string>();

    for (const entry of activeLedger) {
        const category = String(entry.category || 'Fact').trim();
        const key = String(entry.key || entry.fact || entry.name || 'Fact').trim();
        const value = String(entry.value ?? entry.detail ?? entry.description ?? '').trim();
        if (!key || !value) continue;

        const explicitPersistence =
            typeof entry.persistence === 'string' ? entry.persistence.trim().toLowerCase() : '';
        const persistence: FactPersistence =
            explicitPersistence === 'scene' ||
            explicitPersistence === 'sequence' ||
            explicitPersistence === 'permanent'
                ? (explicitPersistence as FactPersistence)
                : 'permanent';

        if (persistence === 'permanent') {
            canonicalLines.push(`- [${category}] ${key}: ${value}`);
            if (category.toLowerCase() === 'appearance') {
                permanentAppearanceKeys.add(value.toLowerCase());
            }
        } else {
            const tag = typeof entry.tracking_tag === 'string' && entry.tracking_tag ? ` (tag: ${entry.tracking_tag})` : '';
            transientLines.push(`- [${category} | ${persistence}] ${key}: ${value}${tag}`);
        }
    }

    const physicalCanonLines: string[] = [];
    const seenPhysicalCanonNames = new Set<string>();
    for (const member of activeCast) {
        if (!member || typeof member === 'string') continue;
        const charName = String(member.name || '').trim();
        const details = 'details' in member ? member.details : undefined;
        const appearance =
            details && typeof details === 'object' && 'appearance' in details && typeof details.appearance === 'string'
                ? details.appearance.trim()
                : '';
        if (!charName || !appearance) continue;
        const charKey = charName.toLowerCase();
        if (seenPhysicalCanonNames.has(charKey)) continue;
        seenPhysicalCanonNames.add(charKey);
        if (permanentAppearanceKeys.has(appearance.toLowerCase())) continue;
        physicalCanonLines.push(`- [Physical Canon] ${charName} Appearance: ${appearance}`);
    }
    if (physicalCanonLines.length > 0) {
        canonicalLines.unshift(...physicalCanonLines);
    }

    const loreList = Array.isArray(storyState.lore) ? storyState.lore : [];
    const castNames = activeCast
        .map((c) => (typeof c === 'string' ? c : c?.name || ''))
        .map((n) => n.trim().toLowerCase())
        .filter(Boolean);
    const allCastNames = Array.from(
        new Set([
            ...castNames,
            ...(Array.isArray(storyState.cast)
                ? storyState.cast.map((c) => String(c?.name || '').trim()).filter(Boolean)
                : [])
        ])
    );
    const unrevealedSecrets = (
        Array.isArray((storyState as Record<string, unknown>).secret_vault)
            ? ((storyState as Record<string, unknown>).secret_vault as Array<Record<string, unknown>>)
            : []
    ).filter(
        (sec) =>
            sec &&
            String(sec.status || '').toLowerCase() !== 'revealed' &&
            String(sec.truth || '').trim().length > 5
    );
    const settingClean = (settingText || '').trim().toLowerCase();

    const relevantLore: Array<{ topic: string; detail: string }> = [];
    const fallbackLore: Array<{ topic: string; detail: string }> = [];

    for (const rawLore of loreList) {
        if (!rawLore || typeof rawLore !== 'object') continue;
        const topic = String((rawLore as { topic?: unknown }).topic || '').trim();
        const detail = String((rawLore as { detail?: unknown }).detail || '').trim();
        if (!topic || !detail) continue;
        if (
            unrevealedSecrets.some((sec) =>
                textTellsSecret(`${topic}: ${detail}`, String(sec.truth || ''), allCastNames)
            )
        ) {
            continue;
        }

        const combined = `${topic} ${detail}`.toLowerCase();
        const matchesCast = castNames.some((n) => combined.includes(n) || tokenMatch(combined, n));
        const matchesSetting =
            Boolean(settingClean) &&
            (combined.includes(settingClean) ||
                settingClean.includes(topic.toLowerCase()) ||
                tokenMatch(combined, settingClean));

        if (matchesCast || matchesSetting) {
            relevantLore.push({ topic, detail });
        } else {
            fallbackLore.push({ topic, detail });
        }
    }

    const selectedLore =
        relevantLore.length > 0
            ? [...relevantLore, ...fallbackLore].slice(0, 20)
            : fallbackLore.slice(0, 20);

    for (const item of selectedLore) {
        canonicalLines.push(`- [Lore: ${item.topic}] ${item.detail}`);
    }

    const blocks: string[] = [];
    if (canonicalLines.length > 0) {
        blocks.push(`<canonical_world_facts>\n${canonicalLines.join('\n')}\n</canonical_world_facts>`);
    }
    if (transientLines.length > 0) {
        blocks.push(`<active_transient_facts>\n${transientLines.join('\n')}\n</active_transient_facts>`);
    }
    return blocks.join('\n');
}

/**
 * Formats a compact, per-character capped snapshot of existing `details.history` for active cast
 * so the Archivist avoids re-extracting or paraphrasing already-recorded pre-story backstory.
 */
export function formatKnownCharacterBackstoryForArchivist(
    activeCast: Array<CastMember | { name?: string; details?: { history?: unknown } } | string> = [],
    maxCharsPerChar = 400
): string {
    const lines: string[] = [];
    const seen = new Set<string>();
    const cap = Math.max(80, maxCharsPerChar);

    for (const raw of activeCast) {
        if (!raw || typeof raw === 'string') continue;
        const name = String(raw.name || '').trim();
        const history =
            typeof raw.details?.history === 'string'
                ? raw.details.history.replace(/\s+/g, ' ').trim()
                : '';
        if (!name || !history) continue;
        const key = name.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        const clipped = history.length > cap ? `${history.slice(0, cap - 1).trimEnd()}…` : history;
        lines.push(`- ${name}: ${clipped}`);
    }

    return lines.length > 0
        ? `<known_character_backstory>\n${lines.join('\n')}\n</known_character_backstory>`
        : '';
}
