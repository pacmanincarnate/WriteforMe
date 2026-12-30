import { describe, expect, it } from 'vitest';
import {
    deleteProposition,
    ensureEpistemicGraph,
    saveBelief,
    saveProposition,
    type ContinuityStoryState,
    type EpistemicGraph
} from '@/domain/continuity';

const graphOf = (story: ContinuityStoryState) => story.epistemic_graph as EpistemicGraph;
const edgesFor = (story: ContinuityStoryState, propId: string) =>
    graphOf(story).holds_belief_edges.filter((e) => e.proposition_id === propId);

function storyWithProp(): ContinuityStoryState {
    return saveProposition({}, { id: 'p1', claim_text: 'The butler did it', subject_id: 'Butler' });
}

describe('epistemic graph edits (pure)', () => {
    it('creates a proposition with defaults and a generated id', () => {
        const next = saveProposition({}, {}, () => 42);
        const prop = graphOf(next).propositions.prop_42;
        expect(prop).toMatchObject({
            id: 'prop_42',
            claim_text: 'Unspecified proposition',
            predicate: 'FACT',
            objective_truth: 'TRUE',
            world_valid_from_scene: '0.0',
            world_valid_to_scene: null
        });
        expect(prop.subject_id).toContain('world');
        expect(graphOf(next).entities.meta_reader).toBeDefined();
    });

    it('normalises the predicate and entity ids, and leaves the input story without the proposition', () => {
        const story: ContinuityStoryState = {};
        const next = saveProposition(story, {
            id: ' p1 ',
            predicate: ' knows ',
            subject_id: 'Lady Ashe',
            object_id: 'The Vault'
        });
        const prop = graphOf(next).propositions.p1;
        expect(prop.predicate).toBe('KNOWS');
        expect(prop.subject_id).toMatch(/lady_ashe$/);
        expect(prop.object_id).toMatch(/the_vault$/);
        // ensureEpistemicGraph attaches an empty graph to the input (existing behaviour); the edit itself is copied.
        expect((story.epistemic_graph as EpistemicGraph | undefined)?.propositions?.p1).toBeUndefined();
    });

    it('merges into an existing proposition so untouched fields survive', () => {
        const base = storyWithProp();
        graphOf(base).propositions.p1.benign_behavioral_tell = 'polishes the silver';
        const next = saveProposition(base, { id: 'p1', claim_text: 'The butler lied' });
        expect(graphOf(next).propositions.p1.claim_text).toBe('The butler lied');
        expect(graphOf(next).propositions.p1.benign_behavioral_tell).toBe('polishes the silver');
        expect(graphOf(next).propositions).not.toBe(graphOf(base).propositions);
    });

    it('saving a belief adds an edge with clamped confidence and defaults', () => {
        const next = saveBelief(storyWithProp(), { holder_id: 'Ashe', proposition_id: 'p1', confidence: 7 });
        const [edge] = edgesFor(next, 'p1');
        expect(edge).toMatchObject({
            stance: 'BELIEVES_TRUE',
            confidence: 1,
            source_type: 'DIRECT_OBSERVATION',
            source_agent_id: null,
            acquired_at_scene: '1.1',
            invalidated_at_scene: null,
            emotional_charge: 0.5
        });
        expect(edge.holder_id).toMatch(/ashe$/);
        const defaulted = saveBelief(storyWithProp(), { proposition_id: 'p1', confidence: 'high' });
        expect(edgesFor(defaulted, 'p1')[0]).toMatchObject({ holder_id: 'meta_reader', confidence: 0.85 });
    });

    it('a newer belief closes the open one for the same holder and proposition', () => {
        const first = saveBelief(storyWithProp(), { holder_id: 'Ashe', proposition_id: 'p1' });
        const second = saveBelief(first, {
            holder_id: 'Ashe',
            proposition_id: 'p1',
            stance: 'BELIEVES_FALSE',
            acquired_at_scene: '1.3'
        });
        const edges = edgesFor(second, 'p1');
        expect(edges.map((e) => [e.stance, e.invalidated_at_scene])).toEqual([
            ['BELIEVES_TRUE', '1.3'],
            ['BELIEVES_FALSE', null]
        ]);
        expect(edgesFor(first, 'p1')[0].invalidated_at_scene).toBeNull();
    });

    it('an UNAWARE stance only closes the open belief', () => {
        const first = saveBelief(storyWithProp(), { holder_id: 'Ashe', proposition_id: 'p1' });
        const next = saveBelief(first, {
            holder_id: 'Ashe',
            proposition_id: 'p1',
            stance: 'UNAWARE',
            acquired_at_scene: '1.2'
        });
        expect(edgesFor(next, 'p1').map((e) => e.invalidated_at_scene)).toEqual(['1.2']);
    });

    /** Jo-like timeline: true from 1.1, doubted from 2.1. */
    function changedMind() {
        const first = saveBelief(storyWithProp(), { holder_id: 'Ashe', proposition_id: 'p1' });
        return saveBelief(first, { holder_id: 'Ashe', proposition_id: 'p1', stance: 'DOUBTS', acquired_at_scene: '2.1' });
    }
    const timeline = (story: ContinuityStoryState) =>
        edgesFor(story, 'p1')
            .map((e) => [e.stance, e.acquired_at_scene, e.invalidated_at_scene])
            .sort((a, b) => String(a[1]).localeCompare(String(b[1])));

    it('editing an early belief keeps its end and what they think later', () => {
        const story = changedMind();
        const edited = edgesFor(story, 'p1').find((e) => e.stance === 'BELIEVES_TRUE');
        const next = saveBelief(story, { ...edited, stance: 'SUSPECTS_TRUE', proposition_id: 'p1' }, edited);
        expect(timeline(next)).toEqual([
            ['SUSPECTS_TRUE', '1.1', '2.1'],
            ['DOUBTS', '2.1', null]
        ]);
    });

    it('moving a belief leaves nothing behind where it was', () => {
        const story = changedMind();
        const edited = edgesFor(story, 'p1').find((e) => e.stance === 'BELIEVES_TRUE');
        const next = saveBelief(story, { ...edited, acquired_at_scene: '1.2', proposition_id: 'p1' }, edited);
        expect(timeline(next)).toEqual([
            ['BELIEVES_TRUE', '1.2', '2.1'],
            ['DOUBTS', '2.1', null]
        ]);
    });

    it('a belief added between two ends where the later one starts', () => {
        const next = saveBelief(changedMind(), {
            holder_id: 'Ashe',
            proposition_id: 'p1',
            stance: 'SUSPECTS_TRUE',
            acquired_at_scene: '1.2'
        });
        expect(timeline(next)).toEqual([
            ['BELIEVES_TRUE', '1.1', '1.2'],
            ['SUSPECTS_TRUE', '1.2', '2.1'],
            ['DOUBTS', '2.1', null]
        ]);
    });

    it('a fact made from a secret or an arc follows it', () => {
        const story = {
            ...storyWithProp(),
            secret_vault: [{ id: 's1', truth: 'It was Ashe', cover_story: 'A burglar' }],
            character_arcs: [{ character_name: 'Ashe', lie_believed: 'Nobody helps' }]
        } as unknown as ContinuityStoryState;
        const claims = (from: ContinuityStoryState) =>
            Object.values(ensureEpistemicGraph(from).propositions).map((fact) => fact.claim_text);
        expect(claims(story)).toEqual(expect.arrayContaining(['It was Ashe', 'A burglar', 'Nobody helps']));
        const edited = {
            ...story,
            secret_vault: [{ id: 's1', truth: 'It was the butler', cover_story: 'A cat' }],
            character_arcs: [{ character_name: 'Ashe', lie_believed: 'Nobody can help' }]
        } as unknown as ContinuityStoryState;
        expect(claims(edited)).toEqual(expect.arrayContaining(['It was the butler', 'A cat', 'Nobody can help']));
        expect(claims(edited)).not.toContain('It was Ashe');
    });

    it('deleting a proposition removes its first- and second-order beliefs only', () => {
        let story = saveProposition(storyWithProp(), { id: 'p2', claim_text: 'other' });
        story = saveBelief(story, { holder_id: 'Ashe', proposition_id: 'p1' });
        story = saveBelief(story, { holder_id: 'Ashe', proposition_id: 'p2' });
        graphOf(story).second_order_edges.push(
            { proposition_id: 'p1' } as EpistemicGraph['second_order_edges'][number],
            { proposition_id: 'p2' } as EpistemicGraph['second_order_edges'][number]
        );
        const next = deleteProposition(story, 'p1');
        expect(Object.keys(graphOf(next).propositions)).toEqual(['p2']);
        expect(graphOf(next).holds_belief_edges.map((e) => e.proposition_id)).toEqual(['p2']);
        expect(graphOf(next).second_order_edges.map((e) => e.proposition_id)).toEqual(['p2']);
        expect(graphOf(story).propositions.p1).toBeDefined();
    });

    it('stores beliefs on holds_belief_edges without serializing first_order_edges', () => {
        const next = saveBelief(storyWithProp(), { holder_id: 'Ashe', proposition_id: 'p1' });
        expect(Array.isArray(graphOf(next).holds_belief_edges)).toBe(true);
        expect(graphOf(next).first_order_edges).toBeUndefined();
    });
});
