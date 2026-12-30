/**
 * @module domain/memory/canonKeyHelpers
 * Pure structured `primary_entity_id::facet` canon keys, Status Quo topic recognition,
 * and unique chunk topic derivation for multi-paragraph Status Quo Setting blocks.
 */

import { WORLD_SINGLETON_ID } from '@/config/entityRegistry';
import type { CanonFacet, UnifiedStoryMemory } from '@/types/memory';
import { splitStatusQuoParagraphs } from './entityLinker';

export const CANON_FACETS: readonly CanonFacet[] = [
    'layout',
    'routine',
    'rule',
    'history',
    'custom',
    'origin',
    'commute',
    'schedule',
    'item_trait'
];

const CANON_FACET_SET: ReadonlySet<string> = new Set(CANON_FACETS);

const STATUS_QUO_EXACT_TOPICS = new Set(['status quo setting', 'world bible setting']);
/** A part of the opening situation is joined to the one before it up to this many characters. */
const MAX_PART_LENGTH = 900;
const STATUS_QUO_PREFIX_RX = /^status quo\s*[—–-]\s+/i;

const FACET_TOPIC_LABELS: Readonly<Record<CanonFacet, string>> = {
    layout: 'Layout',
    routine: 'Daily routines',
    rule: 'Rules and norms',
    history: 'History',
    custom: 'Customs',
    origin: 'Origins',
    commute: 'Getting around',
    schedule: 'Schedules',
    item_trait: 'Key objects'
};

function followMergedLocal(memory: UnifiedStoryMemory, entityId: string): string {
    let cur = entityId;
    const seen = new Set<string>();
    while (cur && !seen.has(cur)) {
        seen.add(cur);
        const ent = memory.entities[cur];
        if (!ent || !ent.merged_into_id) return cur;
        cur = ent.merged_into_id;
    }
    return cur;
}

/** Type guard for the closed `CanonFacet` set. */
export function isCanonFacet(raw: unknown): raw is CanonFacet {
    return typeof raw === 'string' && CANON_FACET_SET.has(raw.trim().toLowerCase());
}

/**
 * Single shared check for Status Quo / World Bible canon or lore topics, covering
 * both legacy `"Status Quo Setting"` and split `"Status Quo — <Heading>"` chunks.
 */
export function isStatusQuoTopic(topic?: string | null): boolean {
    const clean = String(topic || '').trim().toLowerCase();
    if (!clean) return false;
    return STATUS_QUO_EXACT_TOPICS.has(clean) || STATUS_QUO_PREFIX_RX.test(clean);
}

/** Deterministically infers a closed `CanonFacet` from explicit value, category, topic, and text. */
export function inferCanonFacet(input: {
    facet?: string | null;
    category?: string | null;
    topic?: string | null;
    statement?: string | null;
}): CanonFacet {
    const explicit = String(input.facet || '').trim().toLowerCase();
    if (isCanonFacet(explicit)) return explicit;

    const category = String(input.category || '').trim().toLowerCase();
    const text = `${input.topic || ''} ${input.statement || ''}`.toLowerCase();

    if (category === 'entity_trait') return 'item_trait';
    if (/\b(?:commute|drive|miles?\s+away|minutes?\s+away|highway|train|station|ferry|corridor|route\s+between|distance|across\s+town|suburb|borough|turnpike)\b/.test(text)) {
        return 'commute';
    }
    if (/\b(?:schedule|every\s+(?:morning|evening|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|month|autumn)|opens?\s+at|closes?\s+at|hours?|shift|curfew|deadline|timer|calendar|semester)\b/.test(text)) {
        return 'schedule';
    }
    if (/\b(?:origin|founded|built\s+in|established\s+in|originally|began\s+as|came\s+from|inherited\s+from|legacy\s+of)\b/.test(text)) {
        return 'origin';
    }
    if (category === 'history' || /\b(?:years?\s+ago|decades?\s+ago|last\s+century|back\s+in\s+\d{4}|in\s+\d{4}|previously|used\s+to\s+be|history|war|fire\s+of|scandal)\b/.test(text)) {
        return 'history';
    }
    if (/\b(?:tradition|custom|etiquette|unspoken|taboo|holiday|greeting|dialect|slang|local\s+way)\b/.test(text)) {
        return 'custom';
    }
    if (/\b(?:habit|routine|ritual|always\s+locks?|never\s+leaves?|usually|tend\s+to|keeps?\s+the|every\s+time|trade\s+favors|pile\s+up|handles?\s+every)\b/.test(text)) {
        return 'routine';
    }
    if (category === 'culture') return 'custom';
    if (
        /\b(?:floor\s*plan|anchor\s+room|layout|adjacent|connects?\s+to|wing|courtyard|colonial|ranch|two-story|front\s+porch|back\s+deck)\b/.test(
            text
        )
    ) {
        return 'layout';
    }
    const roomZones = new Set(
        text.match(
            /\b(?:downstairs|upstairs|basement|attic|hallway|kitchen|bedroom|porch|driveway|garage|patio|mudroom|living\s+room|dining\s+room|building|district|harbor|ward)\b/g
        ) || []
    );
    if (roomZones.size >= 2) {
        return 'layout';
    }
    if (/\b(?:engraved|serial\s+number|material|brass|iron|leather|weight|artifact|heirloom|signature|device|weapon|key|ring|medallion|trait)\b/.test(text) && category !== 'world_rule') {
        return 'item_trait';
    }
    return 'rule';
}

/** Builds the canonical `${primary_entity_id}::${facet}` key. */
export function buildCanonKey(primaryEntityId: string, facet: CanonFacet): string {
    const cleanEntity = String(primaryEntityId || '').trim() || WORLD_SINGLETON_ID;
    return `${cleanEntity}::${facet}`;
}

/** Resolves `primary_entity_id`, closed `facet`, and composite `canon_key` for a canon record. */
export function resolveCanonSubjectAndFacet(
    memory: UnifiedStoryMemory,
    input: {
        primary_entity_id?: string | null;
        entity_ids?: readonly string[];
        facet?: string | null;
        category?: string | null;
        topic?: string | null;
        statement?: string | null;
    }
): { primaryEntityId: string; facet: CanonFacet; canonKey: string } {
    let primaryEntityId = WORLD_SINGLETON_ID;
    const explicit = String(input.primary_entity_id || '').trim();
    if (explicit && memory.entities[explicit]) {
        primaryEntityId = followMergedLocal(memory, explicit);
    } else if (Array.isArray(input.entity_ids)) {
        const firstNonWorld = input.entity_ids
            .map((id) => (id && memory.entities[id] ? followMergedLocal(memory, id) : id))
            .find((id) => id && id !== WORLD_SINGLETON_ID);
        if (firstNonWorld) primaryEntityId = firstNonWorld;
    }
    const facet = inferCanonFacet(input);
    return { primaryEntityId, facet, canonKey: buildCanonKey(primaryEntityId, facet) };
}

function extractLeadingHeading(chunk: string): string | null {
    const firstLine = chunk.trim().split('\n')[0]?.trim() || '';
    const mdHeading = /^#{1,4}\s+([^#]{3,38})$/.exec(firstLine);
    if (mdHeading) return mdHeading[1].replace(/[:*]+$/g, '').trim();

    const boldHeading = /^\*\*([^*:\n]{3,36}):?\*\*/.exec(chunk.trim());
    if (boldHeading) return boldHeading[1].trim();

    const lineHeading = /^([A-Z][A-Za-z0-9 '&/-]{2,34}):?\s*\n/.exec(chunk.trim());
    if (lineHeading && !lineHeading[1].includes('.')) return lineHeading[1].trim();

    const colonPrefix = /^([A-Z][A-Za-z0-9 '&/-]{2,30})\s*(?:[:—–]| - )\s+\S/.exec(chunk.trim());
    if (colonPrefix) {
        const candidate = colonPrefix[1].trim();
        const wordCount = candidate.split(/\s+/).length;
        if (wordCount <= 5) return candidate;
    }
    return null;
}

/**
 * Splits a Status Quo Setting block into paragraph chunks with unique concise topics
 * (e.g. `"Status Quo — Anchor Rooms"`) and inferred closed facets. Single-chunk inputs
 * retain the canonical `"Status Quo Setting"` topic for backward compatibility.
 */
export function splitStatusQuoChunksWithTopics(
    fullStatement: string
): Array<{ topic: string; statement: string; facet: CanonFacet }> {
    const chunks = splitStatusQuoParagraphs(fullStatement);
    if (chunks.length === 0) return [];
    if (chunks.length === 1) {
        return [
            {
                topic: 'Status Quo Setting',
                statement: chunks[0],
                facet: inferCanonFacet({ category: 'world_rule', topic: 'Status Quo Setting', statement: chunks[0] })
            }
        ];
    }

    // Paragraphs about the same thing that follow each other stay one fact while it is short enough to read.
    const parts: Array<{ heading: string; statement: string; facet: CanonFacet }> = [];
    for (const statement of chunks) {
        const facet = inferCanonFacet({ category: 'world_rule', statement });
        const ownHeading = extractLeadingHeading(statement);
        const last = parts[parts.length - 1];
        if (last && !ownHeading && last.facet === facet && last.statement.length + statement.length <= MAX_PART_LENGTH) {
            last.statement += `\n\n${statement}`;
        } else {
            parts.push({ heading: ownHeading || FACET_TOPIC_LABELS[facet], statement, facet });
        }
    }

    const usedCounts = new Map<string, number>();
    return parts.map(({ heading, statement, facet }) => {
        const baseTopic = `Status Quo — ${heading}`;
        const key = baseTopic.toLowerCase();
        const seen = usedCounts.get(key) || 0;
        usedCounts.set(key, seen + 1);
        return { topic: seen === 0 ? baseTopic : `${baseTopic} (${seen + 1})`, statement, facet };
    });
}

/** Formats a stored `entity_id::aspect` key using short prompt handles when available. */
export function formatScopedKeyForPrompt(
    key: string | undefined,
    formatEntity: (entityId: string) => string
): string | null {
    if (!key) return null;
    const sep = key.indexOf('::');
    if (sep <= 0) return key;
    const entityId = key.slice(0, sep);
    const aspect = key.slice(sep + 2);
    return `${formatEntity(entityId)}::${aspect}`;
}
