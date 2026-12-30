import { describe, expect, it } from 'vitest';
import { buildRolledBackStoryState, type RollbackStoryState } from '@/domain/lifecycle';
import { computeSequenceLengthPlan } from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import { resetMemoryToBaseline } from '@/domain/memory';
import type { Story } from '@/types';
import { makeCompletedNovelFixture } from './fixtures/completedNovelFixture';

describe('Step Back in Time — Scenario 1: Duplicate + Full Stage Reset (scenes)', () => {
    it('purges all 7 future-data leakage vectors and keeps Sequence 1 prompts clean', () => {
        const completed = makeCompletedNovelFixture() as unknown as RollbackStoryState;
        const { nextStory, removedCharIds } = buildRolledBackStoryState(completed, 'scenes');

        // 1. Dynamically spawned characters with C7 / char_9 / deep_profile are removed
        expect(removedCharIds).toEqual(expect.arrayContaining(['C7', 'char_9']));
        expect(nextStory.cast?.map((c) => c.name)).toEqual(['Elena Vance', 'Marcus Cole']);
        expect((nextStory.cast_board as { sides: Array<{ members: string[] }> }).sides[0].members).toEqual(['C1']);
        expect(nextStory.user_edited).not.toHaveProperty('cast:C7:core_desire');
        expect(nextStory.user_edited).not.toHaveProperty('cast:Inspector Mercer:role');
        expect(nextStory.user_edited).toHaveProperty('cast:C1:core_flaw', true);

        // 2. core_desire restored from initial_core_desire; legacy un-snapshotted core_desire cleared safely
        const elena = nextStory.cast![0];
        const marcus = nextStory.cast![1];
        expect(elena.core_desire).toBe('Keep the Saltmarch archives orderly and quiet');
        expect(elena.aliases).toEqual(['Elena']);
        expect(marcus.core_desire).toBe('');

        // 3. Legacy 0.0/init backfilled entries & story_events_digest purged while user entries survive
        expect(elena.details?.history).toContain('Born in Saltmarch.');
        expect(elena.details?.history).toContain('User pinned family crest');
        expect(elena.details?.history).not.toContain('LEGACY_BACKFILLED_PROSE_HISTORY');
        expect(elena.details?.history).not.toContain('FUTURE_SEQ8_HISTORY');
        expect(elena.details?.story_events_digest).toBeUndefined();
        expect(elena.details?.story_events).toContain('User added harbor oath');
        expect(elena.details?.story_events).not.toContain('LEGACY_BACKFILLED_EVENT');
        expect(elena.details?.desire_entries).toBeUndefined();
        expect(marcus.details?.story_events_digest).toBeUndefined();

        // 4. Relationships restore hidden_tension & trust_level (and safely clean legacy un-snapshotted pairs)
        const elenaToMarcus = nextStory.relationships?.['Elena Vance->Marcus Cole'];
        expect(elenaToMarcus?.current).toBe('Polite professional distance');
        expect(elenaToMarcus?.hidden_tension).toBe('He avoids her questions about the night shift');
        expect(elenaToMarcus?.trust_level).toBe(6);

        const marcusToElena = nextStory.relationships?.['Marcus Cole->Elena Vance'];
        expect(marcusToElena?.current).toBe('Charming deflection');
        expect(marcusToElena?.hidden_tension).toBeUndefined();
        expect(marcusToElena?.trust_level).toBe(5);
        expect(nextStory.relationships?.['Elena Vance->Captain Harrow']).toBeUndefined();

        // 5. Unified memory baseline reset reverts prose aliases, custody, last_touched_coord, user_canon counters
        const mem = nextStory.memory!;
        expect(mem.entities.char_elena.aliases).toEqual(['Elena']);
        expect(mem.entities.place_lighthouse.aliases).toEqual(['Lighthouse']);
        expect(mem.entities.place_lighthouse.last_touched_coord).toBeUndefined();
        expect(mem.entities.obj_brass_key.attached_to).toBe('char_elena');
        expect(mem.entities.place_seq7_vault).toBeUndefined();
        expect(mem.selected_slot_keys).toEqual(['season', 'weather', 'injury_status']);
        expect(mem.state_slots).toHaveLength(1);
        expect(mem.state_slots[0].slot_key).toBe('season');
        const userCanon = mem.canon_entries.find((c) => c.id === 'canon_user_1')!;
        expect(userCanon.status).toBe('active');
        expect(userCanon.times_injected).toBeUndefined();
        expect(userCanon.last_used_coord).toBeUndefined();
        expect(userCanon.entity_ids).toEqual(['world_main']);
        expect(userCanon.primary_entity_id).toBe('world_main');

        // 6. Unreset story fields cleaned
        expect(nextStory.performance_sheets).toEqual({});
        expect((nextStory.sequences?.[0] as Record<string, unknown>).scenes).toBeUndefined();
        const seriesRec = nextStory.series as {
            contract_violations: unknown[];
            plan: { secrets: Array<{ seeded_clues: unknown[]; layers: Array<{ status: string }> }> };
        };
        expect(seriesRec.contract_violations).toEqual([]);
        expect(seriesRec.plan.secrets[0].seeded_clues).toHaveLength(1);
        expect(seriesRec.plan.secrets[0].layers[0].status).toBe('hidden');
        expect(nextStory.open_threads).toHaveLength(1);
        expect((nextStory.open_threads![0] as { status: string }).status).toBe('open');
        expect((nextStory.open_threads![0] as { last_note: string }).last_note).toBe('Book 1 touch kept');

        // 7. Sequence 1 Scene Planner prompt contains ZERO prior-run leakage
        const plannerPrompt = buildSceneSharedContext({
            story: nextStory as unknown as Partial<Story> & Record<string, unknown>,
            seqIdx: 0,
            currentSequence: nextStory.sequences![0] as Record<string, unknown>,
            currentSeqNum: 1,
            allNarrativeModes: {},
            lengthPlan: computeSequenceLengthPlan(nextStory as unknown as Partial<Story> & Record<string, unknown>, 0),
            sequenceLoreBlock: ''
        });
        expect(plannerPrompt).not.toContain('FUTURE_SEQ8');
        expect(plannerPrompt).not.toContain('LEGACY_BACKFILLED');
        expect(plannerPrompt).not.toContain('Inspector Mercer');
        expect(plannerPrompt).not.toContain('Captain Harrow');
        expect(plannerPrompt).not.toContain('Submerged Radio Bunker');
        expect(plannerPrompt).not.toContain('Sunken Cathedral Vault');
        expect(plannerPrompt).not.toContain('opium crates');
    });

    it('resetMemoryToBaseline keeps empty state_slots when no 0.0 slots exist', () => {
        const res = resetMemoryToBaseline(undefined, []);
        expect(res.state_slots).toEqual([]);
        expect(res.active_heads).toEqual({});
    });
});
