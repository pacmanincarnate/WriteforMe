import { describe, expect, it } from 'vitest';
import {
    projectStoryBeforeCoord,
    rollbackStoryForSequence,
    rollbackStoryFromCoord,
    type RollbackStoryState
} from '@/domain/lifecycle';
import {
    compileActiveState,
    renderStorySoFarBefore,
    syncWorldUpdateCast,
    syncWorldUpdateCharacterStates,
    syncWorldUpdateRelationships,
    type ContinuityStoryState,
    type WorldUpdateStoryState
} from '@/domain/continuity';
import { computeSequenceLengthPlan, getActiveClueDirectivesForScene } from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import { buildProseContext } from '@/pipeline/proseContext';
import {
    buildLocalToolExecContext,
    handleLookupCharacterDossier,
    handleLookupWorldBible,
    handleSearchStoryRecord
} from '@/services/llm';
import type { Story } from '@/types';
import { makeCompletedNovelFixture } from './fixtures/completedNovelFixture';

describe('Step Back in Time — Scenario 2: Re-Weave Sequence 3 Inside Completed 8-Sequence Story', () => {
    it('projects Scene Planner strictly before 3.1 (zero Seq 3 old scenes, zero Seq 4..8 future state)', () => {
        const story = makeCompletedNovelFixture();
        const projected = projectStoryBeforeCoord(story, '3.1', { mode: 'scene_plan' });

        expect(projected.cast?.map((c) => c.name)).toEqual(['Elena Vance', 'Marcus Cole']);
        expect(projected.cast?.[0].core_desire).toBe('STALE_SCENE_23_DESIRE');
        expect(projected.cast?.[0].aliases).toEqual(['Elena']);
        expect(projected.cast?.[0].details?.history).not.toContain('FUTURE_SEQ8_HISTORY');
        expect(projected.cast?.[0].details?.story_events).not.toContain('OLD_SEQ3_EVENT');

        expect(projected.story_so_far).not.toContain('OLD_SEQ3');
        expect(projected.story_so_far).not.toContain('FUTURE_ACT2');
        expect(projected.story_so_far).not.toContain('FUTURE_SEQ7');

        expect(projected.secret_vault?.[0].status).toBe('seeded');
        expect(projected.secret_vault?.[0].revealed_in_scene).toBeUndefined();
        expect((projected.sequences?.[2] as Record<string, unknown>).scenes).toBeUndefined();

        const plannerPrompt = buildSceneSharedContext({
            story: story as Partial<Story> & Record<string, unknown>,
            seqIdx: 2,
            currentSequence: story.sequences![2] as Record<string, unknown>,
            currentSeqNum: 3,
            allNarrativeModes: {},
            lengthPlan: computeSequenceLengthPlan(story as Partial<Story> & Record<string, unknown>, 2),
            sequenceLoreBlock: ''
        });
        expect(plannerPrompt).not.toContain('OLD_SEQ3_');
        expect(plannerPrompt).not.toContain('FUTURE_SEQ7');
        expect(plannerPrompt).not.toContain('FUTURE_SEQ8');
        expect(plannerPrompt).not.toContain('Inspector Mercer');
        expect(plannerPrompt).not.toContain('Captain Harrow');
        expect(plannerPrompt).not.toContain('Submerged Radio Bunker');
        expect(plannerPrompt).not.toContain('Sunken Cathedral Vault');
        expect(plannerPrompt).not.toContain('opium crates');
        expect(plannerPrompt).toContain('The harbor ledger is missing page twelve');
    });

    it('rollbackStoryForSequence cleans only Sequence 3 while preserving Sequences 1..2 and 4..8', () => {
        const story = makeCompletedNovelFixture() as unknown as RollbackStoryState & Record<string, unknown>;
        const cleaned = rollbackStoryForSequence(story, 2);

        expect((cleaned.prose as Record<string, unknown>)['2-0']).toBeUndefined();
        expect((cleaned.beats as Record<string, unknown>)['2-0']).toBeUndefined();
        expect((cleaned.performance_sheets as Record<string, unknown>)['2-0']).toBeUndefined();
        expect((cleaned.prose as Record<string, unknown>)['1-1']).toBeDefined();
        expect((cleaned.prose as Record<string, unknown>)['7-0']).toBeDefined();
        expect(cleaned.cast?.map((c) => c.name)).toEqual(['Elena Vance', 'Marcus Cole', 'Captain Harrow']);
        expect(cleaned.memory?.entities.place_seq3_bunker).toBeUndefined();
        expect(cleaned.memory?.entities.place_seq7_vault).toBeDefined();
        expect((cleaned.epistemic_graph as { propositions: Record<string, unknown> }).propositions.prop_emergent_31).toBeUndefined();
        expect((cleaned.epistemic_graph as { propositions: Record<string, unknown> }).propositions.prop_emergent_72).toBeDefined();
        expect(cleaned.cast?.[0].core_desire).toBe('FUTURE_SEQ8_CLIMAX_DESIRE_FORGIVE_MARCUS');
    });

    it('rollbackStoryFromCoord rewinds cleanly to 3.1, deleting Sequences 3..8 and preserving 1..2', () => {
        const story = makeCompletedNovelFixture() as unknown as RollbackStoryState & Record<string, unknown>;
        const rewound = rollbackStoryFromCoord(story, '3.1', { includeScenesFromCoord: true });

        expect(rewound.scenes?.['0']).toHaveLength(1);
        expect(rewound.scenes?.['1']).toHaveLength(4);
        expect(rewound.scenes?.['2']).toBeUndefined();
        expect(rewound.scenes?.['7']).toBeUndefined();
        expect((rewound.prose as Record<string, unknown>)['2-0']).toBeUndefined();
        expect((rewound.prose as Record<string, unknown>)['7-0']).toBeUndefined();
        expect((rewound.prose as Record<string, unknown>)['1-2']).toBeDefined();
        expect(rewound.cast?.map((c) => c.name)).toEqual(['Elena Vance', 'Marcus Cole']);
        expect(rewound.memory?.entities.place_seq3_bunker).toBeUndefined();
        expect(rewound.memory?.entities.place_seq7_vault).toBeUndefined();
        expect(rewound.secret_vault?.[0].status).toBe('seeded');
        expect(rewound.secret_vault?.[0].revealed_in_scene).toBeUndefined();
        expect(String(rewound.story_so_far)).not.toContain('OLD_SEQ3');
        expect(String(rewound.story_so_far)).not.toContain('FUTURE_SEQ7');
    });
});

describe('Step Back in Time — Scenario 3: Rewrite Random Scene 2.3 Inside Completed 8-Sequence Story', () => {
    it('renderStorySoFarBefore expands Act 1 / Sequence 2 down to strictly earlier scenes (< 2.3)', () => {
        const story = makeCompletedNovelFixture();
        const soFar = renderStorySoFarBefore(story.story_memory, story, { seqIdx: 1, sceneIdx: 2 });
        expect(soFar).toContain('Elena arrived at Saltmarch Lighthouse.');
        expect(soFar).toContain('Scene 2.1');
        expect(soFar).toContain('Scene 2.2');
        expect(soFar).not.toContain('ACT1_FULL_SUMMARY_INCLUDING_SCENE_24_SPOILER');
        expect(soFar).not.toContain('SEQ2_FULL_SUMMARY_INCLUDING_SCENE_24');
        expect(soFar).not.toContain('STALE_SCENE_23_SYNOPSIS');
        expect(soFar).not.toContain('FUTURE_SCENE_24_SYNOPSIS');
        expect(soFar).not.toContain('FUTURE_SEQ7');
    });

    it('Writing Agent prompt and compileActiveState at Scene 2.3 exclude both Scene 2.3 stale draft AND Scenes 2.4..8.6', () => {
        const story = makeCompletedNovelFixture();
        const scene23 = story.scenes!['1'][2];
        const prosePrompt = buildProseContext({
            storyToUse: story as never,
            scene: scene23 as never,
            sequenceData: story.sequences![1] as never,
            seq: 1,
            s: 2,
            activeCast: story.cast!.slice(0, 2) as never
        });

        expect(prosePrompt).toContain('Track down the missing tide manifest');
        expect(prosePrompt).toContain('Sprained wrist on pier');
        expect(prosePrompt).toContain('Wary partnership');
        expect(prosePrompt).toContain('Saltmarch Pier');
        expect(prosePrompt).toContain('Overly cautious during winter squalls.');
        expect(prosePrompt).toContain('2019 reef chart');

        expect(prosePrompt).not.toContain('STALE_SCENE_23');
        expect(prosePrompt).not.toContain('FUTURE_SCENE_24');
        expect(prosePrompt).not.toContain('OLD_SEQ3');
        expect(prosePrompt).not.toContain('FUTURE_SEQ7');
        expect(prosePrompt).not.toContain('FUTURE_SEQ8');
        expect(prosePrompt).not.toContain('opium crates');

        const clues = getActiveClueDirectivesForScene(story as Partial<Story>, 2, 3);
        expect(clues.some((c) => String(c.directive || '').includes('2019 reef chart'))).toBe(true);

        const activeXml = compileActiveState(
            projectStoryBeforeCoord(story, '2.3', { mode: 'prose' }) as unknown as ContinuityStoryState,
            scene23 as Record<string, unknown>,
            story.cast!.slice(0, 2),
            { sequence: 2, scene: 3, includeRecentEvents: true }
        );
        expect(activeXml).toContain('hurt her wrist on the pier ladder');
        expect(activeXml).not.toContain('STALE_SCENE_23');
        expect(activeXml).not.toContain('FUTURE_SEQ8');
    });

    it("Author's Desk tools at Scene 2.3 strictly obey < 2.3 time-travel (world bible, dossier, custody, story record)", async () => {
        const story = makeCompletedNovelFixture();
        const execCtx = buildLocalToolExecContext({
            story: story as never,
            currentScene: story.scenes!['1'][2] as never,
            sequenceData: story.sequences![1] as never,
            sceneNumber: 3,
            currentCoord: '2.3',
            forceFullRewrite: true,
            activeCast: story.cast!.slice(0, 2) as never
        });

        const bibleRes = await handleLookupWorldBible({ query: 'Dock Nine Cipher Vault Explosion' }, execCtx);
        const bibleJson = JSON.stringify(bibleRes);
        expect(bibleJson).toContain('Dock Nine');
        expect(bibleJson).not.toContain('STALE_SCENE_23_CIPHER_NOTE');
        expect(bibleJson).not.toContain('FUTURE_SEQ7_VAULT_EXPLOSION_CANON');

        const elenaDossier = handleLookupCharacterDossier({ character_name: 'Elena Vance' }, execCtx);
        const dossierJson = JSON.stringify(elenaDossier);
        expect(dossierJson).toContain('Brass Harbor Key');
        expect(dossierJson).toContain('Sprained left wrist');
        expect(dossierJson).toContain('Wary partnership');
        expect(dossierJson).not.toContain('Waterlogged Ledger');
        expect(dossierJson).not.toContain('Red Signal Flare');
        expect(dossierJson).not.toContain('STALE_SCENE_23');
        expect(dossierJson).not.toContain('FUTURE_SEQ8');

        const priorRecord = handleSearchStoryRecord({ query: 'Pier Ladder' }, execCtx);
        expect(JSON.stringify(priorRecord)).toContain('2.2');
        const futureRecord = handleSearchStoryRecord({ query: 'FUTURE_SEQ7' }, execCtx) as {
            events: unknown[];
            continuity_facts: unknown[];
            epistemic_notes: unknown[];
        };
        expect(futureRecord.events).toEqual([]);
        expect(futureRecord.continuity_facts).toEqual([]);
        expect(futureRecord.epistemic_notes).toEqual([]);
        const staleRecord = handleSearchStoryRecord({ query: 'STALE_SCENE_23' }, execCtx) as {
            events: unknown[];
            continuity_facts: unknown[];
            epistemic_notes: unknown[];
        };
        expect(staleRecord.events).toEqual([]);
        expect(staleRecord.continuity_facts).toEqual([]);
        expect(staleRecord.epistemic_notes).toEqual([]);
    });

    it('in-place post-scene sync at 2.3 updates 2.3 snapshots without clobbering Sequence 8 head values', () => {
        const story = makeCompletedNovelFixture();
        const nextCast = syncWorldUpdateCast(
            story as unknown as WorldUpdateStoryState,
            { cast_updates: [{ name: 'Elena Vance', update_goals: 'REWRITTEN_23_DESIRE' }] },
            '2.3'
        );
        const elena = nextCast[0];
        expect(elena.details?.desire_entries?.find((d) => d.coord === '2.3')?.text).toBe('REWRITTEN_23_DESIRE');
        expect(elena.core_desire).toBe('FUTURE_SEQ8_CLIMAX_DESIRE_FORGIVE_MARCUS');

        const nextStates = syncWorldUpdateCharacterStates(
            story as unknown as WorldUpdateStoryState,
            { character_state_updates: [{ name: 'Elena Vance', location: 'REWRITTEN_23_DOCK', physical_state: 'Cold hands' }] },
            nextCast,
            '2.3'
        );
        expect(nextStates['Elena Vance'].snapshots?.['2.3']?.location).toBe('REWRITTEN_23_DOCK');
        expect(nextStates['Elena Vance'].last_updated_scene).toBe('8.1');
        expect(nextStates['Elena Vance'].location).toBe('FUTURE_SEQ8_BURNED_DOCK');

        const nextRels = syncWorldUpdateRelationships(
            story as unknown as WorldUpdateStoryState,
            [{ from: 'Elena Vance', to: 'Marcus Cole', new_feeling: 'REWRITTEN_23_TRUST', trigger: 'Shared lantern', trust_level: 8, hidden_tension: 'REWRITTEN_23_TENSION' }],
            nextCast,
            1,
            '2.3'
        );
        const pair = nextRels['Elena Vance->Marcus Cole'];
        expect(pair.history.find((h) => h.coord === '2.3')?.feeling).toBe('REWRITTEN_23_TRUST');
        expect(pair.current).toBe('FUTURE_SEQ8_BROKEN_ALLIANCE');
        expect(pair.trust_level).toBe(1);
    });
});
