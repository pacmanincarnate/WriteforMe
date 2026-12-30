import { describe, expect, it, vi } from 'vitest';
import {
    commitPinnedFlag,
    commitSlotUpdate,
    createEmptyUnifiedMemory,
    ensureCharacterRefEntity,
    inferCanonFacet,
    isAcceptableEntityAlias,
    parseTimeOfDay,
    parseTransition,
    parseWeekday,
    resolveOrCreateEntity,
    runDeterministicPull,
    validateTransitionClock
} from '@/domain/memory';
import { canAcceptPinnedFlag } from '@/pipeline/postSceneReconcile';
import { runPostWriteAudits } from '@/pipeline/prosePostWriteAudits';
import { buildScenePlannerPromptContext } from '@/pipeline/sceneBlueprintPromptBuilder';
import { assembleSceneMemoryContext } from '@/pipeline/sceneMemoryAssembly';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import { executeLocalTool } from '@/services/llm';
import { runDraftDiagnostics } from '@/services/llm/writingToolDraftDiagnostics';
import { extractAutomaticFactCues } from '@/services/rag/canonSearch';
import type { CanonEntry } from '@/types';

describe('live unified memory audit fixes', () => {
    it('keeps Status Quo accessible on-demand without forcing it into scenes or duplicating it in Scene Agent', async () => {
        const mem = createEmptyUnifiedMemory();
        const house = resolveOrCreateEntity(
            mem,
            { primitive: 'place', subtype: 'site', canonical_name: '27 Foundry Street (the Gardner house)', aliases: ['27 Foundry Street'] },
            '0.0'
        ).entity!;
        const darren = ensureCharacterRefEntity(mem, { id: 'char_c1', name: 'Darren Gardner' }, '0.0');

        const sqEntry: CanonEntry = {
            id: 'canon_sq_0',
            topic: 'Status Quo — Schedules & Timing',
            statement: 'Darren Gardner lives at 27 Foundry Street; his wife Veronica left Tuesday for Rome, and Thursday evenings are his beer run to Hollis & Vine.',
            entity_ids: [house.id, darren.id],
            primary_entity_id: house.id,
            facet: 'schedule',
            canon_key: `${house.id}::schedule`,
            category: 'world_rule',
            scope: 'global',
            authority: 'user_canon',
            salience: 1,
            created_coord: '0.0',
            valid_from_coord: '0.0',
            status: 'active'
        };
        const weddingEntry: CanonEntry = {
            id: 'canon_wedding',
            topic: 'Savannah wedding photo',
            statement: 'Darren and Veronica wedding photo hangs by the stairs at 27 Foundry Street.',
            entity_ids: [house.id],
            primary_entity_id: house.id,
            facet: 'history',
            canon_key: `${house.id}::history`,
            category: 'history',
            scope: 'local',
            authority: 'prose_derived',
            salience: 0.7,
            created_coord: '1.1',
            valid_from_coord: '1.1',
            status: 'active'
        };
        mem.canon_entries.push(sqEntry, weddingEntry);

        // Stage 2 deterministicPull must exclude Status Quo even on Sequence 1 scenes
        const pull = runDeterministicPull(
            mem,
            { settingId: house.id, presentCharacterIds: [darren.id], mentionedCharacterIds: [], groupIds: [], connectorIds: [] },
            { targetCoord: '1.2', effectiveStoryDay: 0, isContinuous: true, sceneTextBlob: 'Darren stands in the kitchen at 27 Foundry Street.' }
        );
        expect(pull.settingCanon.map((c) => c.id)).toEqual(['canon_wedding']);
        expect(pull.characterCanon).toEqual([]);

        const story: PipelineStory = {
            id: 's_sq_ondemand',
            status_quo: sqEntry.statement,
            cast: [{ id: 'char_c1', name: 'Darren Gardner', role: 'Protagonist' }],
            sequences: [{ number: 1, title: 'Wednesday', description: 'At 27 Foundry Street on Wednesday' }],
            memory: mem
        };
        const ctx = {
            getStory: () => story,
            getEmbeddingService: () => null,
            getVectorStore: () => null
        } as unknown as PipelineRuntimeContext;

        // Pre-draft assembly without explicit fact_requests excludes Status Quo even in Sequence 1
        const assembledPassive = await assembleSceneMemoryContext({
            ctx,
            story,
            scene: {
                number: '1.2',
                title: 'Kitchen',
                setting: '27 Foundry Street',
                setting_id: house.id,
                objective: 'Darren waits at 27 Foundry Street for Thursday.',
                scene_events: 'Darren makes chili at 27 Foundry Street.'
            } as never,
            sequenceData: { number: 1 },
            seqIdx: 0,
            sceneIdx: 1
        });
        expect(assembledPassive.relevantLoreContent).not.toContain('Status Quo — Schedules & Timing');
        expect(assembledPassive.relevantLoreContent).toContain('Savannah wedding photo');

        // Explicit <fact_requests> CAN still pull Status Quo when asked
        const assembledRequested = await assembleSceneMemoryContext({
            ctx,
            story,
            scene: {
                number: '1.2',
                title: 'Kitchen',
                setting: '27 Foundry Street',
                setting_id: house.id,
                fact_requests: [{ query: 'Thursday beer run Hollis Vine Veronica Rome', entities: ['27 Foundry Street'] }]
            } as never,
            sequenceData: { number: 1 },
            seqIdx: 0,
            sceneIdx: 1
        });
        expect(assembledRequested.relevantLoreContent).toContain('Status Quo — Schedules & Timing');

        // On-demand Author's-Desk lookup_world_bible retrieves Status Quo cleanly
        const toolRes = await executeLocalTool(
            'lookup_world_bible',
            { query: 'Hollis Vine Thursday beer run' },
            { story: story as never, currentCoord: '1.2', activeCast: story.cast as never }
        );
        expect(toolRes.ok).toBe(true);
        expect(JSON.stringify(toolRes)).toContain('Status Quo — Schedules & Timing');

        // Scene planner excludes Status Quo from <relevant_lore> because <opening_status_quo> already injects it
        const plannerCtx = await buildScenePlannerPromptContext({
            ctx,
            storyToUse: story,
            seqIdx: 0,
            currentSequence: { number: 1, title: 'Wednesday at 27 Foundry Street', description: 'Hollis & Vine Thursday beer run' },
            currentSeqNum: 1,
            allNarrativeModes: {}
        });
        expect(plannerCtx.sequenceLoreBlock).not.toContain('Status Quo — Schedules & Timing');
    });

    it('parses earliest weekday, ignores backward prop times, recognizes 1-3am spoken morning, and rolls overnight story_day', () => {
        // Earliest weekday in text order (not calendar order)
        expect(
            parseWeekday(
                'Opens Wednesday morning, 6:40 a.m., because Veronica left Tuesday without turning the deadbolt.'
            )
        ).toBe(3);

        // Ignore trailing "from noon" prop origin
        expect(
            parseTimeOfDay('Kitchen of 27 Foundry Street — ten to half past eleven Wednesday night; chili already in the pot from noon')
        ).toBe('night');

        // Spoken 1-3 a.m. stays late-night ('midnight'), not daytime 'morning'
        expect(parseTimeOfDay('Living-room rug, one to two o\'clock Wednesday morning')).toBe('midnight');
        expect(parseTimeOfDay('Living room, twenty minutes past two in the morning, Wednesday')).toBe('midnight');

        // Overnight continuous crossing from midnight into dawn/morning rolls story_day + weekday
        const dawnRollover = validateTransitionClock({
            prevClock: { story_day: 0, weekday: 3, time_of_day: 'midnight' },
            nextDay: 0,
            transitionText: 'moments later',
            settingText: 'Hollis & Vine bottle shop, half past five in the morning, Thursday, before dawn',
            timelineMode: 'linear'
        });
        expect(dawnRollover.ok).toBe(true);
        expect(dawnRollover.effectiveStoryDay).toBe(1);
        expect(dawnRollover.effectiveWeekday).toBe(4);
        expect(dawnRollover.effectiveTimeOfDay).toBe('dawn');

        // Continuous transition prose phrases recognized directly
        expect(parseTransition('Picks up in the exact instant of Point A — Darren standing in the hall.').isContinuous).toBe(true);
        expect(parseTransition('Continues from Vanessa placing her palm on his chest.').isContinuous).toBe(true);
    });

    it('blocks generic place aliases, prevents auto-cue poisoning, refines layout facet, deduplicates same-value slots and cross-entity flags', () => {
        expect(isAcceptableEntityAlias('the floor', 'Merritt Fabrication machine shop')).toBe(false);
        expect(isAcceptableEntityAlias('the shop', 'Merritt Fabrication machine shop')).toBe(false);
        expect(isAcceptableEntityAlias('Merritt Fabrication', 'Merritt Fabrication machine shop')).toBe(true);

        const mem = createEmptyUnifiedMemory();
        const shop = resolveOrCreateEntity(
            mem,
            { primitive: 'place', subtype: 'site', canonical_name: 'Merritt Fabrication machine shop', aliases: ['the floor'] },
            '1.1'
        ).entity!;
        // Simulate legacy save carrying generic alias "the floor"
        shop.aliases.push('the floor');
        const cues = extractAutomaticFactCues(
            { scene_events: 'The box spills across the floor beside the couch.' },
            mem.entities,
            4
        );
        expect(cues.some((c) => c.query.includes('Merritt'))).toBe(false);

        // Narrative fracture paragraph mentioning a single room must not be mis-labeled layout
        const fracture =
            'The hairline fracture is small and specific. On Tuesday, packing a bag for the airport, Darren stood in the guest room doorway and watched the curb from the kitchen sink.';
        expect(inferCanonFacet({ category: 'world_rule', statement: fracture })).not.toBe('layout');

        // Same-value slot update with revised detail_note updates in place without duplicating rows
        const box = resolveOrCreateEntity(
            mem,
            { primitive: 'object', subtype: 'container', canonical_name: 'cardboard box' },
            '2.1'
        ).entity!;
        const s1 = commitSlotUpdate(mem, { entity_id: box.id, slot_key: 'condition', value: 'opened', detail_note: 'Tipped on rug' }, '2.7', 0);
        const s2 = commitSlotUpdate(mem, { entity_id: box.id, slot_key: 'condition', value: 'opened', detail_note: 'Fully emptied on rug' }, '3.1', 0);
        expect(s2?.id).toBe(s1?.id);
        expect(mem.state_slots).toHaveLength(1);
        expect(mem.state_slots[0].detail_note).toBe('Fully emptied on rug');

        // Cross-entity duplicate scheduled commitment blocked cleanly
        const house = resolveOrCreateEntity(
            mem,
            { primitive: 'place', subtype: 'site', canonical_name: '27 Foundry Street' },
            '0.0'
        ).entity!;
        commitPinnedFlag(
            mem,
            {
                entity_id: shop.id,
                flag_key: 'thursday_grill_night',
                flag_kind: 'promise',
                statement: "Thursday night, six o'clock, at Aaron Franklin's yard — grill basket already in the truck."
            },
            '1.1'
        );
        const dupCheck = canAcceptPinnedFlag(
            mem,
            'Thursday is committed: Aaron brings the grill basket and chicken at the garage door.',
            0
        );
        expect(dupCheck.ok).toBe(false);
        expect(house.id).toBeTruthy();
    });

    it('feeds prose_derived setting canon to Continuity Auditor and surfaces verify hints in Pass-2 <author_self_check>', async () => {
        const mem = createEmptyUnifiedMemory();
        const house = resolveOrCreateEntity(
            mem,
            { primitive: 'place', subtype: 'site', canonical_name: '27 Foundry Street' },
            '0.0'
        ).entity!;
        mem.canon_entries.push({
            id: 'canon_wedding',
            topic: 'Savannah wedding photo',
            statement: 'Framed wedding photo hangs by the stairs at 27 Foundry Street.',
            entity_ids: [house.id],
            primary_entity_id: house.id,
            facet: 'history',
            canon_key: `${house.id}::history`,
            category: 'history',
            scope: 'local',
            authority: 'prose_derived',
            salience: 0.7,
            created_coord: '1.5',
            valid_from_coord: '1.5',
            status: 'active'
        });

        let auditorPrompt = '';
        const ctx = {
            setLoadingStep: vi.fn(),
            showToast: vi.fn(),
            logPipelineValidation: vi.fn(),
            callAI: vi.fn(async (prompt: string) => {
                auditorPrompt = prompt;
                return '<audit_status>PASS</audit_status>';
            })
        } as unknown as PipelineRuntimeContext;

        await runPostWriteAudits({
            ctx,
            storyToUse: {
                id: 's_audit',
                cast: [{ id: 'char_c1', name: 'Darren Gardner', role: 'Protagonist' }],
                memory: mem
            },
            scene: { number: '2.2', title: 'Hallway', setting: '27 Foundry Street', setting_id: house.id },
            scenesList: [{ number: '2.2', title: 'Hallway', setting: '27 Foundry Street' }],
            sequenceData: { number: 2, parent_act: 1 },
            seq: 1,
            s: 1,
            autoP: true,
            activeCast: [{ id: 'char_c1', name: 'Darren Gardner', role: 'Protagonist' }],
            previousScene: null,
            previousSceneProseText: null,
            fullPreviousSceneProseText: null,
            enableReview: true,
            isAudioDramaStory: false,
            slopConfig: { enableSlopAudit: false } as never,
            bannedPhrases: [],
            finalProseText: 'Darren glanced past the stairs in the quiet hallway of 27 Foundry Street. '.repeat(5)
        });
        expect(auditorPrompt).toContain('<setting_canon>');
        expect(auditorPrompt).toContain('Savannah wedding photo');

        const diag = runDraftDiagnostics(
            'Darren crossed the living room toward the kitchen arch.',
            { verifyViaToolHints: ['Check "living room layout" with lookup_world_bible before assuming.'] },
            false
        );
        expect(diag).toContain('<continuity_verification>');
        expect(diag).toContain('Check "living room layout" with lookup_world_bible before assuming.');
        expect(diag).toContain("You may also call an Author's-Desk tool first");
    });
});
