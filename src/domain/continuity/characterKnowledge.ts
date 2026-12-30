/**
 * @module domain/continuity/characterKnowledge
 * What one character knows and feels when a scene opens, read only from records that say whose
 * knowledge they are: beliefs (epistemic graph), story events, character state, relationships,
 * promises and objects in hand. World slots, canon and scene handoffs record no knower, so they
 * are left out: a character must not learn from them what they never saw.
 */

import type { CharacterBriefKnowledge } from '@/domain/cast/characterLines';
import {
    followMergedEntityId,
    getStoryDayAtCoord,
    NON_HELD_CUSTODY_VALUES,
    queryActivePinnedFlagsAt,
    queryActiveSlotsAt,
    queryCustodyHolderAt
} from '@/domain/memory';
import { describeTrustLevel, findRelationship } from '@/domain/story/entities';
import type { CastMember, SecretEntry } from '@/types';
import { findStateCastMember } from './characterStates';
import { resolveEntityId } from './entityIds';
import { ensureEpistemicGraph } from './epistemicGraph';
import type { EpistemicBeliefEdge, EpistemicProposition } from './epistemicGraphTypes';
import { resolveEntityDisplayName } from './epistemicGraphUtils';
import { selectActivePropositionsForPrompt } from './epistemicPropositionSelection';
import { compareSceneCoordinates, isBeliefActiveAt } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';
import { scrubSecretFromText, textTellsSecret } from './secretScrub';
import { isSecretRevealedBefore } from './secretTimeline';

export const CHARACTER_KNOWLEDGE_LIMITS = { beliefs: 8, secrets: 4, promises: 4, carrying: 4, eventsChars: 1800 } as const;

export interface CharacterKnowledgeResult {
    knowledge: CharacterBriefKnowledge;
    /** Unrevealed secrets this character does not know. */
    unknownSecrets: SecretEntry[];
    /** Takes what this character does not know out of any other text they are shown. */
    withoutUnknown: (text: string) => string;
}

/** Text the app writes when there is nothing to say yet. */
const FILLER =
    /^(?:active condition|composed|baseline .*|starting status quo|active scene|none(?: recorded)?|n\/a|null|resolved|identified in conceptual worldbuilding|newly added to cast\.?|initial scene events|standard baseline circumstances\.?)$/i;

const said = (value: unknown): string => {
    const text = typeof value === 'string' ? value.trim() : '';
    return FILLER.test(text) ? '' : text;
};
const sentence = (value: string): string => (/[.!?…]["”']?$/.test(value) ? value : `${value}.`);

function storyEvents(member: Partial<CastMember>, clean: (text: string) => string): string[] {
    const lines = String(member.details?.story_events || '')
        .split(/\r?\n/)
        .map((line) => clean(said(line.replace(/^\s*(?:-\s+|\[So far\]:\s*)/i, ''))))
        .filter(Boolean);
    const kept: string[] = [];
    let used = 0;
    for (const line of lines.reverse()) {
        if (kept.length > 0 && used + line.length > CHARACTER_KNOWLEDGE_LIMITS.eventsChars) break;
        kept.push(line);
        used += line.length;
    }
    return kept.reverse();
}

function beliefLine(edge: EpistemicBeliefEdge, claim: string, toldBy: string): string {
    const source = toldBy ? ` (${toldBy} told you)` : '';
    if (edge.stance === 'BELIEVES_FALSE') return `You do not believe this: ${claim}${source}`;
    if (edge.stance === 'DOUBTS') return `You doubt this: ${claim}${source}`;
    if (edge.stance === 'BELIEVES_TRUE' && edge.confidence >= 0.8) return `You are sure of this: ${claim}${source}`;
    return `You suspect this: ${claim}${source}`;
}

/**
 * What `member` knows and feels just before `coord`. Pass a story already projected to that point
 * (`projectStoryBeforeCoord`); beliefs and memory records carry their own coordinates and are
 * filtered here.
 */
export function characterKnowledgeAt(
    story: ContinuityStoryState,
    member: Partial<CastMember>,
    others: ReadonlyArray<Partial<CastMember>>,
    coord: string
): CharacterKnowledgeResult {
    const cast = (Array.isArray(story.cast) ? story.cast : []) as CastMember[];
    const castNames = [...cast, ...others].map((c) => String(c?.name || '')).filter(Boolean);
    const graph = ensureEpistemicGraph(story);
    const selfId = resolveEntityId(member.id || member.name, cast, story.memory);

    const held = new Map<string, EpistemicBeliefEdge>();
    graph.holds_belief_edges.forEach((edge) => {
        if (edge.holder_id !== selfId || edge.stance === 'UNAWARE') return;
        if (!isBeliefActiveAt(edge, coord, story, true)) return;
        const known = held.get(edge.proposition_id);
        if (!known || compareSceneCoordinates(edge.acquired_at_scene, known.acquired_at_scene, story) >= 0) {
            held.set(edge.proposition_id, edge);
        }
    });
    const heldProps = selectActivePropositionsForPrompt(graph, others as CastMember[], {
        limit: Number.MAX_SAFE_INTEGER,
        targetCoord: coord,
        strictBefore: true
    }).filter((prop) => held.has(prop.id));

    const hidden = ((story.secret_vault || []) as SecretEntry[]).filter(
        (secret) => secret && !isSecretRevealedBefore(secret, coord, story)
    );
    const hiddenIds = new Set(hidden.map((secret) => String(secret.id || '')).filter(Boolean));
    const isTruth = (prop: EpistemicProposition) => prop.predicate === 'SECRET_TRUTH';
    const knownProps = heldProps.filter((prop) => {
        const edge = held.get(prop.id);
        return isTruth(prop) && edge?.stance === 'BELIEVES_TRUE' && edge.confidence >= 0.8;
    });
    const knownIds = new Set(knownProps.map((prop) => prop.secret_id));
    const unknownSecrets = hidden.filter((secret) => !knownIds.has(String(secret.id || '')));

    const withoutUnknown = (text: string): string =>
        unknownSecrets
            .reduce((out, secret) => scrubSecretFromText(out, secret, { placeholder: '', ignoreWords: castNames }), text)
            .replace(/[ \t]{2,}/g, ' ')
            .trim();
    const tellsUnknown = (text: string): boolean =>
        unknownSecrets.some((secret) => textTellsSecret(text, String(secret.truth || ''), castNames));

    const secrets = knownProps
        .filter((prop) => hiddenIds.has(String(prop.secret_id)))
        .slice(0, CHARACTER_KNOWLEDGE_LIMITS.secrets)
        .map((prop) => ({
            truth: prop.claim_text,
            cover: said(graph.propositions[`prop_${prop.secret_id}_cover`]?.claim_text),
            keptFrom: others
                .filter((other) => {
                    const otherId = resolveEntityId(other.id || other.name, cast, story.memory);
                    return graph.second_order_edges.some(
                        (edge) =>
                            edge.observer_id === selfId &&
                            edge.target_agent_id === otherId &&
                            edge.proposition_id === prop.id &&
                            edge.assumed_stance === 'UNAWARE' &&
                            isBeliefActiveAt(edge, coord, story, true)
                    );
                })
                .map((other) => String(other.name))
        }));

    const beliefs = heldProps
        .filter((prop) => !(prop.predicate === 'PUBLIC_COVER' && knownIds.has(prop.secret_id)))
        .filter((prop) => !(knownIds.has(prop.secret_id) && hiddenIds.has(String(prop.secret_id))))
        // Seeded covers come after what the character has learned for themselves.
        .sort((a, b) => Number(a.predicate === 'PUBLIC_COVER') - Number(b.predicate === 'PUBLIC_COVER'))
        .map((prop) => {
            const edge = held.get(prop.id) as EpistemicBeliefEdge;
            if (isTruth(prop) && hiddenIds.has(String(prop.secret_id))) {
                // Suspecting a secret is not knowing it: name the accepted story, never the truth.
                const cover = said(graph.propositions[`prop_${prop.secret_id}_cover`]?.claim_text);
                return cover ? `You suspect this is not the whole story: ${cover}` : '';
            }
            const claim = said(prop.claim_text);
            if (!claim || tellsUnknown(claim)) return '';
            const toldBy =
                prop.predicate !== 'PUBLIC_COVER' && edge.source_type === 'TOLD_BY_AGENT' && edge.source_agent_id
                    ? resolveEntityDisplayName(edge.source_agent_id, story)
                    : '';
            return beliefLine(edge, claim, toldBy);
        })
        .filter((line, index, all) => line && all.indexOf(line) === index)
        .slice(0, CHARACTER_KNOWLEDGE_LIMITS.beliefs);

    const states = Object.entries(story.character_states || {}) as Array<[string, Record<string, unknown>]>;
    const state = states.find(
        ([key, entry]) => entry && findStateCastMember(entry.name || key, cast)?.name === member.name
    )?.[1];
    const flaw = said(member.core_flaw);
    const mood = (value: unknown): string => {
        const text = withoutUnknown(said(value));
        return text === flaw ? '' : text;
    };

    const relationships = Array.isArray(story.relationships) ? {} : story.relationships || {};
    const views: Record<string, string> = {};
    others.forEach((other) => {
        const rel = findRelationship(relationships as Record<string, Record<string, unknown>>, member, other, cast);
        if (!rel) return;
        const tension = withoutUnknown(said(rel.hidden_tension));
        const feeling = withoutUnknown(said(rel.current || rel.feeling));
        const hasTrust = rel.trust_level !== undefined && rel.trust_level !== null && rel.trust_level !== '';
        const view = [
            feeling ? sentence(feeling) : '',
            hasTrust ? `Trust: ${describeTrustLevel(rel.trust_level)}.` : '',
            tension ? `Unspoken: ${sentence(tension)}` : ''
        ].filter(Boolean);
        if (view.length > 0) views[String(other.name)] = view.join(' ');
    });

    return {
        knowledge: {
            beliefs,
            events: storyEvents(member, withoutUnknown),
            secrets,
            ...promisesAndObjects(story, selfId, coord, withoutUnknown),
            feeling: mood(state?.emotional_state),
            worry: mood(state?.unresolved_tension),
            body: mood(state?.physical_state),
            views
        },
        unknownSecrets,
        withoutUnknown
    };
}

/** What they have promised or owe, and what they have on them. */
function promisesAndObjects(
    story: ContinuityStoryState,
    selfId: string,
    coord: string,
    clean: (text: string) => string
): Pick<CharacterBriefKnowledge, 'promises' | 'carrying'> {
    const memory = story.memory;
    if (memory?.version !== 1) return { promises: [], carrying: [] };
    const own = followMergedEntityId(memory, selfId);
    const strict = { strictBefore: true };
    const storyDay = getStoryDayAtCoord(memory, coord, story);
    const promises = queryActivePinnedFlagsAt(memory, [own], coord, story, strict)
        .filter((flag) => followMergedEntityId(memory, flag.entity_id) === own)
        // A hazard or an unlabelled fact about someone may be one they have not noticed.
        .filter((flag) => flag.flag_kind && flag.flag_kind !== 'hazard')
        .sort((a, b) => compareSceneCoordinates(b.created_coord, a.created_coord, story))
        .map((flag) => clean(flag.statement))
        .filter(Boolean)
        .slice(0, CHARACTER_KNOWLEDGE_LIMITS.promises);
    const carrying = Object.values(memory.entities)
        .filter((entity) => entity.primitive === 'object' && !entity.merged_into_id)
        .filter((entity) => queryCustodyHolderAt(memory, entity.id, coord, story, strict) === own)
        .filter((entity) =>
            queryActiveSlotsAt(memory, [entity.id], storyDay, true, coord, story, strict).every(
                (slot) => slot.slot_key !== 'custody_state' || !NON_HELD_CUSTODY_VALUES.has(slot.value)
            )
        )
        .sort((a, b) =>
            compareSceneCoordinates(b.last_touched_coord || b.created_coord, a.last_touched_coord || a.created_coord, story)
        )
        .map((entity) => clean(entity.canonical_name))
        .filter(Boolean)
        .slice(0, CHARACTER_KNOWLEDGE_LIMITS.carrying);
    return { promises, carrying };
}
