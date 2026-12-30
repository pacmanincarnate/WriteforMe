/**
 * @module domain/continuity/beliefReport
 * "Secrets and beliefs" on the Overview, in the author's words: who knows what at a scene, the
 * secrets with their clues, and how beliefs changed. The graph's own codes (stances, predicates,
 * ids) stop here.
 */

import { isSceneWritten } from '@/domain/story/nextStep';
import type { ContinuityStoryState } from './ledgerTypes';
import { ensureEpistemicGraph, normalizeEntityId, resolveEntityDisplayName, resolveEntityId } from './epistemicGraph';
import type { EpistemicBeliefEdge, EpistemicProposition } from './epistemicGraph';
import { compareSceneCoordinates, formatSceneCoord, isBeliefActiveAt } from './ledgerCoordinates';

export const READER_ID = 'meta_reader';

/** Holds from the start: no scene brought it. */
export const BEFORE_THE_STORY = '0.0';

export interface MenuChoice {
    value: string;
    label: string;
}

/** The graph has no stance for this one: it is a belief held with little confidence. */
const HALF_BELIEVES = 'HALF_BELIEVES';

/** How a stance reads after one name and after several. */
const STANCES: Record<string, [one: string, several: string]> = {
    BELIEVES_TRUE: ['believes it', 'believe it'],
    [HALF_BELIEVES]: ['half believes it', 'half believe it'],
    SUSPECTS_TRUE: ['suspects it', 'suspect it'],
    DOUBTS: ['doubts it', 'doubt it'],
    BELIEVES_FALSE: ['thinks it is false', 'think it is false'],
    UNAWARE: ['does not know', 'do not know']
};

/** Being right about something is knowing it. */
const KNOWS: Record<string, Record<string, [one: string, several: string]>> = {
    TRUE: { BELIEVES_TRUE: ['knows it', 'know it'] },
    FALSE: { BELIEVES_FALSE: ['knows it is false', 'know it is false'] }
};

export const TRUTHS: MenuChoice[] = [
    { value: 'TRUE', label: 'True' },
    { value: 'FALSE', label: 'Not true' },
    { value: 'UNRESOLVED', label: 'Not settled' }
];

const capital = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

/** A code that has no words of its own yet, readable all the same. */
const plainCode = (code: unknown): string => String(code || '').replace(/_/g, ' ').trim().toLowerCase();

const truthLabel = (code: unknown): string => TRUTHS.find(({ value }) => value === code)?.label || capital(plainCode(code));

const stanceWords = (choice: string, truth: unknown, people = 1): string => {
    const words = KNOWS[String(truth)]?.[choice] || STANCES[choice];
    return words ? words[people > 1 ? 1 : 0] : plainCode(choice);
};

/** What someone can think of a fact, for a menu. */
export const stanceChoices = (truth: unknown): MenuChoice[] =>
    Object.keys(STANCES).map((value) => ({ value, label: capital(stanceWords(value, truth)) }));

/** Which of `STANCES` a belief is. Older stories store "BELIEVES" and "SUSPECTS". */
export function stanceChoice(belief: Pick<EpistemicBeliefEdge, 'stance' | 'confidence'>): string {
    const stance = String(belief.stance || '').replace(/^(BELIEVES|SUSPECTS)$/, '$1_TRUE');
    return stance === 'BELIEVES_TRUE' && (belief.confidence ?? 1) < 0.6 ? HALF_BELIEVES : stance;
}

/** The other way round: what the graph stores for a picked stance. */
export const storedStance = (choice: string): Pick<EpistemicBeliefEdge, 'stance' | 'confidence'> =>
    choice === HALF_BELIEVES ? { stance: 'BELIEVES_TRUE', confidence: 0.5 } : { stance: choice, confidence: 0.85 };

/** The name in the cast comes first: the graph keeps the one a character had when it met them. */
export function holderName(id: unknown, story: ContinuityStoryState): string {
    if (id === READER_ID) return 'The reader';
    const member = (story.cast || []).find((one) => normalizeEntityId(one.id || one.name) === id);
    return String(member?.name || resolveEntityDisplayName(id, story));
}

/** People who think the same of a fact and came to it the same way. */
export interface FactHolders {
    people: Array<{ name: string; belief: EpistemicBeliefEdge }>;
    /** "believes it", or "believe it" for several. */
    stance: string;
    stanceOfOne: string;
    /** "told by Hubert in Scene 1.2". Empty when the graph does not say. */
    how: string;
}

export interface KnownFact {
    id: string;
    text: string;
    /** Empty for a true fact, which is what a fact is unless something else is said. */
    truth: string;
    /** "From Scene 2.1". Empty when it holds for the whole story. */
    when: string;
    holders: FactHolders[];
    /** Names of the characters who have it wrong while the reader has it right. */
    fooled: string[];
    /** The secret this is the truth or the cover of. It is edited there. */
    secretId: string;
    /** Follows a character's arc, and is edited there. */
    isFromArc: boolean;
    fact: EpistemicProposition;
}

const isRight = (stance: unknown, truth: unknown): boolean | null => {
    if (truth !== 'TRUE' && truth !== 'FALSE') return null;
    const believes = /^(BELIEVES|SUSPECTS)(_TRUE)?$/.test(String(stance));
    const rejects = stance === 'BELIEVES_FALSE' || stance === 'DOUBTS';
    if (!believes && !rejects) return null;
    return believes === (truth === 'TRUE');
};

/** How a belief is stored: the kind of source, and who it came from. */
const sourceCode = (type: unknown, agent?: unknown): string => [type, agent].filter(Boolean).join('|');

/** Finding out a liar makes everything they said doubtful. The graph marks those beliefs by id only. */
const CAUGHT_LYING = 'CAUGHT_LYING';

/** The graph names the world where nobody in particular told it. */
const NO_ONE = /^(entity_world|world_main)$/;

export function beliefSource({ id, source_type, source_agent_id }: Partial<EpistemicBeliefEdge>): string {
    const agent = NO_ONE.test(String(source_agent_id)) ? '' : source_agent_id;
    const isCaught = agent && source_type === 'INFERRED' && String(id).startsWith('hb_cascade_');
    return sourceCode(source_type, agent) + (isCaught ? `|${CAUGHT_LYING}` : '');
}

/** The other way round, for saving a picked source. */
export function storedSource(code: string): { source_type: string; source_agent_id: string } {
    const [source_type, source_agent_id = ''] = code.split('|');
    return { source_type, source_agent_id };
}

const FIRST_HAND = 'first hand';
const WAS_TOLD = 'was told';

function sourceWords(code: string, story: ContinuityStoryState): string {
    const { source_type, source_agent_id } = storedSource(code);
    const teller = source_agent_id && holderName(source_agent_id, story);
    if (teller && code.endsWith(CAUGHT_LYING)) return `caught ${teller} lying`;
    if (source_type === 'DIRECT_OBSERVATION') return FIRST_HAND;
    if (source_type === 'TOLD_BY_AGENT') return teller ? `told by ${teller}` : WAS_TOLD;
    if (source_type === 'INFERRED') return teller ? `worked it out from what ${teller} said` : 'worked it out';
    return source_type === 'CORE_LIE' ? 'always believed it' : plainCode(source_type);
}

/** How someone can have come to a belief, for a menu. */
export function sourceChoices(story: ContinuityStoryState, stored: string): MenuChoice[] {
    const told = castChoices(story).map(({ value }) => sourceCode('TOLD_BY_AGENT', value));
    const codes = ['DIRECT_OBSERVATION', 'INFERRED', 'CORE_LIE', ...told, 'TOLD_BY_AGENT'];
    if (stored && !codes.includes(stored)) codes.push(stored);
    return codes.map((value) => ({ value, label: capital(sourceWords(value, story)) }));
}

function howOf(belief: EpistemicBeliefEdge, story: ContinuityStoryState): string {
    const scene = belief.acquired_at_scene;
    const since = scene && scene !== BEFORE_THE_STORY ? `Scene ${scene}` : '';
    const how = sourceWords(beliefSource(belief), story);
    // First hand is also what the graph stores when nobody said how, so it is not worth a claim.
    if (belief.holder_id === READER_ID || !how || how === FIRST_HAND || how === WAS_TOLD) return since && `since ${since}`;
    return since ? `${how} in ${since}` : how;
}

function groupHolders(beliefs: EpistemicBeliefEdge[], truth: unknown, story: ContinuityStoryState): FactHolders[] {
    const groups = new Map<string, FactHolders>();
    for (const belief of beliefs) {
        const how = howOf(belief, story);
        const choice = stanceChoice(belief);
        const key = `${choice} ${how}`;
        const people = [...(groups.get(key)?.people || []), { name: holderName(belief.holder_id, story), belief }];
        groups.set(key, {
            people,
            how,
            stance: stanceWords(choice, truth, people.length),
            stanceOfOne: stanceWords(choice, truth)
        });
    }
    return [...groups.values()];
}

function whenOf(fact: EpistemicProposition): string {
    const from = fact.world_valid_from_scene;
    const parts = [
        from && from !== BEFORE_THE_STORY && `From Scene ${from}`,
        fact.world_valid_to_scene && `until Scene ${fact.world_valid_to_scene}`
    ].filter(Boolean);
    return capital(parts.join(' '));
}

export interface FactFilter {
    /** Scene number such as "2.1". */
    at: string;
    /** One of `castChoices`, the reader, or '' for everyone. */
    holder?: string;
    query?: string;
}

const ARC_LIE = 'prop_core_lie_';
const ARC_TRUTH = 'prop_truth_needed_';

/** Stored for a secret without a cover story; it says nothing. */
const NO_COVER = 'Standard baseline circumstances.';

/** The facts that hold at a scene, newest first, each with who knows or believes what about it. */
export function buildKnownFacts(story: ContinuityStoryState, { at, holder = '', query = '' }: FactFilter): KnownFact[] {
    const graph = ensureEpistemicGraph(story);
    const words = query.trim().toLowerCase();
    const vault = (Array.isArray(story.secret_vault) ? story.secret_vault : []) as Array<{ id?: unknown } | null>;
    const secretIds = new Set(vault.flatMap((secret) => (secret?.id ? [String(secret.id)] : [])));
    return Object.values(graph.propositions || {})
        .filter((fact) => {
            if (!fact || typeof fact !== 'object' || !fact.claim_text || fact.claim_text === NO_COVER) return false;
            // What a character has still to learn. It becomes a fact here once someone thinks something of it.
            if (fact.id.startsWith(ARC_TRUTH) && !graph.holds_belief_edges.some((e) => e.proposition_id === fact.id)) return false;
            const holds =
                compareSceneCoordinates(fact.world_valid_from_scene || BEFORE_THE_STORY, at, story) <= 0 &&
                (!fact.world_valid_to_scene || compareSceneCoordinates(fact.world_valid_to_scene, at, story) > 0);
            const names = [fact.subject_id, fact.object_id].map((id) => (id ? resolveEntityDisplayName(id, story) : ''));
            return holds && (!words || [fact.claim_text, ...names].join(' ').toLowerCase().includes(words));
        })
        .map((fact): KnownFact => {
            const beliefs = graph.holds_belief_edges.filter(
                (belief) => belief.proposition_id === fact.id && isBeliefActiveAt(belief, at, story)
            );
            const nameOf = (belief: EpistemicBeliefEdge): string => holderName(belief.holder_id, story);
            const readerIsRight = beliefs.some(
                (belief) => belief.holder_id === READER_ID && isRight(belief.stance, fact.objective_truth)
            );
            return {
                id: fact.id,
                text: fact.claim_text,
                truth: fact.objective_truth === 'TRUE' ? '' : truthLabel(fact.objective_truth),
                when: whenOf(fact),
                holders: groupHolders(
                    beliefs.filter((belief) => !holder || belief.holder_id === holder),
                    fact.objective_truth,
                    story
                ),
                fooled: readerIsRight
                    ? beliefs
                          .filter((belief) => belief.holder_id !== READER_ID && isRight(belief.stance, fact.objective_truth) === false)
                          .map(nameOf)
                    : [],
                secretId: secretIds.has(String(fact.secret_id)) ? String(fact.secret_id) : '',
                isFromArc: fact.id.startsWith(ARC_LIE) || fact.id.startsWith(ARC_TRUTH),
                fact
            };
        })
        .filter((fact) => !holder || fact.holders.length > 0)
        .sort((a, b) =>
            compareSceneCoordinates(
                b.fact.world_valid_from_scene || BEFORE_THE_STORY,
                a.fact.world_valid_from_scene || BEFORE_THE_STORY,
                story
            )
        );
}

/** The cast for a menu, by the ids the graph uses. */
export const castChoices = (story: ContinuityStoryState): MenuChoice[] =>
    (story.cast || []).map(({ id, name }) => ({
        value: resolveEntityId(id || name, story.cast),
        label: String(name || id)
    }));

/** Every scene for a menu, from before the story on. */
export function sceneChoices(story: ContinuityStoryState): MenuChoice[] {
    const scenes = (story.scenes || {}) as Record<string, Array<{ title?: unknown }> | undefined>;
    const choices = ((story.sequences || []) as unknown[]).flatMap((_, seq) =>
        (scenes[String(seq)] || []).map((scene, at) => {
            const value = formatSceneCoord(seq + 1, at + 1);
            const title = String(scene?.title || '');
            return { value, label: title && !/^scene \d/i.test(title) ? `Scene ${value} · ${title}` : `Scene ${value}` };
        })
    );
    return [{ value: BEFORE_THE_STORY, label: 'Before the story' }, ...choices];
}

/** The last scene that is written, or the start of the story. */
export function latestWrittenScene(story: ContinuityStoryState): string {
    const written = sceneChoices(story).filter(({ value }) => {
        const [sequence, scene] = value.split('.').map((number) => Number(number) - 1);
        return isSceneWritten(story, { sequence, scene });
    });
    return written.at(-1)?.value || BEFORE_THE_STORY;
}

export interface BeliefChange {
    scene: string;
    text: string;
    /** The thought itself, when there is one to quote. */
    quote: string;
}

/** Lies found out and conclusions drawn between scenes, in the order they happened. */
export function beliefChanges(story: ContinuityStoryState): BeliefChange[] {
    const graph = ensureEpistemicGraph(story);
    const name = (id: unknown): string => holderName(id, story);
    const older = (graph as { sleep_cycle_log?: unknown }).sleep_cycle_log;
    const entries = [...(Array.isArray(older) ? older : []), ...(graph.cascade_log || [])] as Array<Record<string, unknown>>;
    return entries
        .filter((entry) => entry && typeof entry === 'object')
        .map((entry): BeliefChange => {
            const scene = String(entry.scene_coord || entry.scene || '');
            const liar = entry.liar_agent_id || entry.exposed_liar_id;
            if (liar) {
                const count = Number(entry.downgraded_edges_count ?? entry.affected_count ?? 0);
                const doubts = `now doubts ${count} ${count === 1 ? 'thing' : 'things'} ${name(liar)} said`;
                return { scene, text: `${name(entry.holder_id)} caught ${name(liar)} lying${count > 0 ? ` and ${doubts}` : ''}`, quote: '' };
            }
            const isExcuse = /RATIONAL/i.test(String(entry.operation || ''));
            return {
                scene,
                text: `${name(entry.char_id || entry.character)} ${isExcuse ? 'explained it away' : 'worked something out'}`,
                quote: String(entry.claim_text || entry.claim || '')
            };
        })
        .sort((a, b) => compareSceneCoordinates(a.scene || BEFORE_THE_STORY, b.scene || BEFORE_THE_STORY, story));
}
