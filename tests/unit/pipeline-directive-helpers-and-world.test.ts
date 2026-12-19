import 'fake-indexeddb/auto';

import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyWorldUpdates, type WorldUpdateStoryState } from '@/domain/continuity';
import {
    appendPersistedMandate,
    canonicalizeModalityHand,
    clearDirectivePlanResults,
    countStoryWords,
    getSceneActiveCast,
    parseDirectivePlan,
    resolveSceneCastFields,
    serializeDirectivePlan
} from '@/domain/story';
import {
    buildDirectiveReviewContext,
    buildProseContext,
    directiveReviewFailure,
    parseDirectiveReview
} from '@/pipeline';

describe('Phase 5B: directive helpers, world updates, and prose context', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it('handles directive planning helpers, round-trip XML serialization, review parsing, and word counting', () => {
        const cast = [
            { id: 'c1', name: 'Maren Vance', role: 'Lead' },
            { id: 'c2', name: 'Jorah Bell', role: 'Ally' }
        ];
        expect(getSceneActiveCast({ title: 'S1', cast_names: ['Maren Vance'] }, cast)).toHaveLength(1);
        expect(getSceneActiveCast({ title: 'S2', objective: 'Meet Jorah at dawn' }, cast)[0]?.id).toBe('c2');

        expect(canonicalizeModalityHand(['dialogue', 'sensory'], [])).toEqual(['Sensory Anchoring']);
        expect(resolveSceneCastFields('Maren Vance, Stranger', cast)).toEqual({
            cast_ids: ['c1', 'Stranger'],
            characters_present: ['Maren Vance', 'Stranger']
        });

        expect(appendPersistedMandate('Base note', 'Keep ring hidden', 'Act 2')).toContain(
            '- **DIRECTIVE MANDATE (Act 2):** Keep ring hidden'
        );

        const xml = `<response>
<evaluation>Needs sharper turn</evaluation>
<scope_kind>arc</scope_kind>
<consistency_notes>Check clock chime</consistency_notes>
<actions>
  <action>
    <action_type>EDIT_PROSE_LINES</action_type>
    <target_act_idx>0</target_act_idx>
    <target_sequence_idx>1</target_sequence_idx>
    <target_scene_idx>0</target_scene_idx>
    <description>Tighten closing line</description>
    <allow_large_change>false</allow_large_change>
    <details>
      <instructions>Replace weak verb</instructions>
      <line_edits><edit><find>walked slowly</find><replace>crossed</replace></edit></line_edits>
    </details>
  </action>
</actions>
</response>`;
        const parsed = parseDirectivePlan(xml);
        expect(parsed.scope_kind).toBe('arc');
        expect(parsed.actions).toHaveLength(1);
        expect(parsed.actions[0]?.details.line_edits).toEqual([
            { find: 'walked slowly', replace: 'crossed' }
        ]);
        const reserialized = serializeDirectivePlan(parsed);
        const reparsed = parseDirectivePlan(reserialized);
        expect(reparsed.actions[0]?.details.line_edits).toEqual([
            { find: 'walked slowly', replace: 'crossed' }
        ]);
        const cleared = clearDirectivePlanResults({
            ...parsed,
            actions: [{ ...parsed.actions[0]!, result: { ok: true } }]
        });
        expect(cleared.actions[0]?.result).toBeUndefined();

        const reviewPrompt = buildDirectiveReviewContext(
            {
                cast,
                sequences: [{ number: 1, title: 'Opening', parent_act: 1 }],
                scenes: { '0': [{ title: 'Pier Watch', pov_character: 'Maren Vance' }] },
                prose: { '0-0': { final: 'Waves struck the pilings.' } }
            },
            0,
            0
        );
        expect(reviewPrompt).toContain('Waves struck the pilings.');
        expect(parseDirectiveReview('<response><status>PASS</status><critique_analysis>Solid</critique_analysis></response>').status).toBe('PASS');
        expect(directiveReviewFailure(new Error('Network down')).error).toBe(true);

        expect(
            countStoryWords({
                sequences: [{ number: 1, scenes: [{ number: 1, prose: 'One two three four' }] }]
            })
        ).toBe(4);
    });

    it('applies world updates while honoring user_edited locks and compiles 4-tier prose context', () => {
        const updatedStory = applyWorldUpdates<WorldUpdateStoryState>(
            {
                cast: [
                    {
                        id: 'c1',
                        name: 'Maren Vance',
                        role: 'Lead',
                        details: { history: 'Harbor clerk', goals: 'User locked goal', story_events: '' }
                    }
                ],
                user_edited: { 'cast.0.goals': true },
                lore: [{ topic: 'Fog Bell', detail: 'Rings at ebb tide' }],
                continuity_ledger: [
                    { key: 'Valence (1.1)', value: 'shift', category: 'Valence Shift' }
                ],
                relationships: {}
            },
            {
                cast_updates: [
                    {
                        name: 'Maren Vance',
                        append_history: 'Found stamped crate',
                        update_goals: 'Overwritten goal'
                    }
                ],
                new_characters: [{ name: 'Tamsin Grey', role: 'Smuggler' }],
                relationship_updates: [
                    { from: 'Maren Vance', to: 'Tamsin Grey', new_feeling: 'Wary', trigger: 'Ledger trade' }
                ],
                continuity_facts: [{ key: 'Pier Lantern', value: 'Broken glass on east post', category: 'Object' }],
                character_state_updates: [{ name: 'Maren Vance', emotional_state: 'Alert', location: 'East Pier' }]
            },
            [{ topic: 'East Pier', detail: 'Abandoned timber wharf' }],
            1,
            '1.1'
        );

        expect(updatedStory.cast?.[0]?.core_desire).toBeUndefined();
        expect(updatedStory.cast?.[0]?.details?.goals).toBe('User locked goal');
        expect(updatedStory.cast?.[0]?.details?.history).toContain('Found stamped crate');
        expect(updatedStory.cast).toHaveLength(2);
        expect(updatedStory.continuity_ledger).toHaveLength(1);
        expect(updatedStory.continuity_ledger?.[0]?.key).toBe('Pier Lantern');
        expect(updatedStory.character_states?.['Maren Vance']?.location).toBe('East Pier');

        const ctx = buildProseContext({
            storyToUse: {
                writing_mode: 'novel',
                world_primer: 'A wet port city.',
                story_so_far: 'Maren arrived at Pier Seven.',
                acts: [{ number: 1, title: 'Tide', act_mandate: 'Secret truth revealed in Act 3' }],
                secret_vault: [
                    {
                        status: 'active',
                        truth: 'Secret truth revealed',
                        title: 'Harbor Betrayal',
                        reveal_anchor: { act_number: 3, sequence_number: 7 },
                        cover_story: {
                            character_masks: {
                                'Maren Vance': { history_mask: 'Ordinary clerk' }
                            }
                        }
                    }
                ],
                relationships: updatedStory.relationships
            },
            scene: {
                title: 'Night Watch',
                pov_character: 'Maren Vance',
                characters_present: ['Maren Vance', 'Tamsin Grey'],
                objective: 'Inspect the crate',
                value_shift: 'Calm -> Dread'
            },
            sequenceData: { number: 1, title: 'Harbor', parent_act: 1 },
            s: 0,
            seq: 0,
            activeCast: updatedStory.cast,
            loreContext: [{ text: 'East Pier: Abandoned wharf' }],
            forceFullRewrite: true
        });

        expect(ctx).toContain('<author_voice>');
        expect(ctx).not.toContain('Secret truth revealed');
        expect(ctx).not.toContain('Harbor Betrayal');
        expect(ctx).toContain('<fresh_rewrite_mandate>');
        expect(ctx).toContain('Balanced Scene (Maren Vance, Tamsin Grey)');
    });
});
