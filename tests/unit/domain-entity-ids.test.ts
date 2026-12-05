import { describe, expect, it } from 'vitest';
import {
    ensureEpistemicGraph,
    findCastMember,
    resolveEntityDisplayName,
    resolveEntityId
} from '@/domain/continuity';
import type { ContinuityStoryState } from '@/domain/continuity';

const cast = [
    { name: 'Cassandra "Cass" Whitley' },
    { name: 'Jessica "Jess" Lynn Macmillan' },
    { id: 'char_17', name: 'Marisol Vega' },
    { name: 'Jess' }
];

const REMARK =
    'Marisol Vega (has guessed the contents from one glimpsed page and is waiting to see)';
const REMARK_ID =
    'char_marisol_vega_has_guessed_the_contents_from_one_glimpsed_page_and_is_waiting_to_see_';

function storyWithSecret(knownBy: string[]): ContinuityStoryState {
    return {
        cast,
        secret_vault: [
            {
                id: 'sec_1',
                title: 'Looney’s',
                truth: 'Cass slept with Tyler.',
                cover_story: 'Nothing happened.',
                known_by_characters: knownBy
            }
        ]
    } as unknown as ContinuityStoryState;
}

describe('findCastMember', () => {
    it('matches an id, a name, and the id a name normalizes to', () => {
        expect(findCastMember('char_17', cast)?.name).toBe('Marisol Vega');
        expect(findCastMember('marisol vega', cast)?.name).toBe('Marisol Vega');
        expect(findCastMember('char_cassandra_cass_whitley', cast)?.name).toBe(
            'Cassandra "Cass" Whitley'
        );
    });

    it('reads the name off the front of a remark', () => {
        expect(findCastMember(REMARK, cast)?.name).toBe('Marisol Vega');
        expect(findCastMember(REMARK_ID, cast)?.name).toBe('Marisol Vega');
        expect(findCastMember('Marisol Vega, probably', cast)?.name).toBe('Marisol Vega');
    });

    it('does not turn a relative or a longer name into the cast member', () => {
        expect(findCastMember("Marisol Vega's sister from Tucson", cast)).toBeUndefined();
        expect(findCastMember('Marisol Vega Ortiz', cast)).toBeUndefined();
        expect(findCastMember('Tyler Brandt', cast)).toBeUndefined();
    });

    it('accepts a shortened name only when one member fits', () => {
        expect(findCastMember('Cass Whitley', cast)?.name).toBe('Cassandra "Cass" Whitley');
        expect(findCastMember('Jess', cast)?.name).toBe('Jess');
        expect(
            findCastMember('Sam Lee', [{ name: 'Sam Arthur Lee' }, { name: 'Sam Lee Junior' }])
        ).toBeUndefined();
    });
});

describe('resolveEntityId', () => {
    it('returns the cast member id, or the normalized raw value', () => {
        expect(resolveEntityId(REMARK, cast)).toBe('char_17');
        expect(resolveEntityId('Tyler Brandt', cast)).toBe('char_tyler_brandt');
        expect(resolveEntityId('meta_reader', cast)).toBe('meta_reader');
    });
});

describe('ensureEpistemicGraph with remarks in known_by', () => {
    it('gives the belief to the cast member and no cover-story belief', () => {
        const graph = ensureEpistemicGraph(storyWithSecret([REMARK]));
        const holders = graph.holds_belief_edges
            .filter((e) => e.proposition_id === 'prop_sec_1_truth')
            .map((e) => e.holder_id);
        expect(holders).toEqual(['char_17']);
        expect(
            graph.holds_belief_edges.some(
                (e) => e.proposition_id === 'prop_sec_1_cover' && e.holder_id === 'char_17'
            )
        ).toBe(false);
        expect(graph.propositions.prop_sec_1_truth.subject_id).toBe('char_17');
    });

    it('repairs a graph an earlier build stored', () => {
        const story = storyWithSecret([REMARK]);
        const edge = (id: string, holder: string, prop: string, source: string) => ({
            id,
            holder_id: holder,
            proposition_id: prop,
            stance: 'BELIEVES_TRUE',
            confidence: 1,
            source_type: source,
            source_agent_id: source === 'TOLD_BY_AGENT' ? REMARK_ID : null,
            acquired_at_scene: '0.0',
            invalidated_at_scene: null,
            emotional_charge: 0
        });
        const proposition = (id: string) => ({ id, subject_id: REMARK_ID, object_id: 'sec_sec_1' });
        story.epistemic_graph = {
            version: 1,
            entities: {},
            propositions: {
                prop_sec_1_truth: proposition('prop_sec_1_truth'),
                prop_sec_1_cover: proposition('prop_sec_1_cover')
            },
            holds_belief_edges: [
                edge(`hb_sec_1_truth_${REMARK_ID}`, REMARK_ID, 'prop_sec_1_truth', 'DIRECT_OBSERVATION'),
                edge('hb_sec_1_cover_char_17', 'char_17', 'prop_sec_1_cover', 'TOLD_BY_AGENT'),
                edge('hb_sec_1_cover_char_jess', 'char_jess', 'prop_sec_1_cover', 'TOLD_BY_AGENT')
            ],
            second_order_edges: [
                {
                    id: `sob_sec_1_${REMARK_ID}_char_17`,
                    observer_id: REMARK_ID,
                    target_agent_id: 'char_17',
                    proposition_id: 'prop_sec_1_truth',
                    assumed_stance: 'UNAWARE',
                    acquired_at_scene: '0.0',
                    invalidated_at_scene: null,
                    archived: false
                },
                {
                    id: `sob_sec_1_${REMARK_ID}_char_jess`,
                    observer_id: REMARK_ID,
                    target_agent_id: 'char_jess',
                    proposition_id: 'prop_sec_1_truth',
                    assumed_stance: 'UNAWARE',
                    acquired_at_scene: '0.0',
                    invalidated_at_scene: null,
                    archived: false
                }
            ],
            cascade_log: []
        };

        const graph = ensureEpistemicGraph(story);
        const ids = graph.holds_belief_edges.map((e) => e.id);
        expect(ids).toContain('hb_sec_1_truth_char_17');
        expect(ids).not.toContain('hb_sec_1_cover_char_17');
        const jess = graph.holds_belief_edges.find((e) => e.id === 'hb_sec_1_cover_char_jess');
        expect(jess?.source_agent_id).toBe('char_17');
        expect(graph.propositions.prop_sec_1_truth.subject_id).toBe('char_17');
        expect(JSON.stringify(graph)).not.toContain('has_guessed');
        expect(graph.second_order_edges.some((e) => e.target_agent_id === 'char_17')).toBe(false);
        expect(graph.second_order_edges.map((e) => e.id)).toContain('sob_sec_1_char_17_char_jess');

        const again = ensureEpistemicGraph(story);
        expect(again.holds_belief_edges.map((e) => e.id).sort()).toEqual([...ids].sort());
    });
});

describe('resolveEntityDisplayName', () => {
    it('names the cast member behind a name-derived or remark-derived id', () => {
        const story = { cast } as unknown as ContinuityStoryState;
        expect(resolveEntityDisplayName('char_cassandra_cass_whitley', story)).toBe(
            'Cassandra "Cass" Whitley'
        );
        expect(resolveEntityDisplayName(REMARK_ID, story)).toBe('Marisol Vega');
        expect(resolveEntityDisplayName('char_tyler_brandt', story)).toBe('Tyler Brandt');
    });
});
