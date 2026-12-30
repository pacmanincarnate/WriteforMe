import { describe, expect, it, vi } from 'vitest';
import {
    buildScenePlannerContinuityBlock,
    buildUpcomingBoundaryGuardInfo,
    compileActiveState,
    extractProseTextTail,
    formatArchivistBlueprintContext,
    formatSceneCharactersList,
    getSequenceScenesList,
    isPreCatalystSequenceOneScene,
    queryRecentSceneMemory,
    runContinuityAuditor,
    type ContinuityStoryState
} from '@/domain/continuity';
import { buildSequenceSharedContext, formOf, formSequenceCount } from '@/domain/story';
import { makeSampleStoryState } from './helpers/continuityTestFixtures';

describe('Continuity Domain: contextBuilders and activeState', () => {
    it('builds sequence, scene planner, boundary guard, beat history, cast profile, and archivist context', () => {
        const story = makeSampleStoryState();
        const storyForm = formOf(story as Parameters<typeof formOf>[0]);
        const seqCtx = buildSequenceSharedContext({
            story: story as Record<string, unknown>,
            form: storyForm,
            batch: { from: 1, to: formSequenceCount(storyForm) },
            relevantLore: [],
            actsOverride: story.acts as Array<Record<string, unknown>>,
            relationshipsOverride: {}
        });
        expect(seqCtx).not.toContain('<continuity_ledger>');
        expect(seqCtx).toContain('<story_scale>');

        expect(extractProseTextTail('One two three four five.', 3)).toContain('three four five.');
        expect(getSequenceScenesList(story, 0)).toHaveLength(2);
        expect(formatSceneCharactersList({ characters_present: ['Elena Vance', 'Marcus Cole'] })).toContain('Elena Vance');

        const plannerBlock = buildScenePlannerContinuityBlock(story, 1);
        expect(plannerBlock).toContain('Ash on Water');

        const boundary = buildUpcomingBoundaryGuardInfo({
            storyToUse: story,
            seq: 0,
            s: 0,
            scene: { number: '1.1', title: 'Ash on Water' }
        });
        expect(boundary.isSequenceBoundary).toBe(false);
        expect(boundary.xmlBlock).toContain('Locked Office');

        expect(
            formatArchivistBlueprintContext({
                hard_facts_introduced: [{ category: 'Prop', key: 'Key', fact: 'Brass customs key locked in safe.' }]
            })
        ).toContain('Brass customs key');
    });

    it('queries recent scene memory, compiles active state, and runs Continuity Auditor', async () => {
        const story = makeSampleStoryState();
        story.story_memory = {
            acts: {},
            sequences: {},
            scenes: {
                '1-1': {
                    key: '1-1',
                    seqIdx: 1,
                    sceneIdx: 1,
                    sceneNumber: '1.1',
                    title: 'Pier Four',
                    synopsis: 'Elena recovered a soaked shipping tag at Pier Four.',
                    updatedAt: 1
                }
            }
        };
        expect(queryRecentSceneMemory(story, { entityNames: ['Elena'] })).toHaveLength(1);

        const activeState = compileActiveState(story, { setting: 'Pier Four', characters_present: ['Elena Vance', 'Marcus Cole'] }, []);
        expect(activeState).toContain('<active_state>');

        const longDraft =
            'Elena stepped onto the slick timber of Pier Four with her right hand cradling her bruised ribs. The harbor fog curled tightly around the pilings while distant bells tolled midnight across the black inlet.';
        const patchAuditor = vi.fn(
            async () => `<surgical_patch>
<search>right hand cradling her bruised ribs</search>
<replace>right hand gripping the cold iron railing</replace>
</surgical_patch>`
        );

        const auditRes = await runContinuityAuditor({
            proseText: longDraft,
            activeStateBlock: activeState,
            scene: { number: '1.2', title: 'Locked Office', pov_character: 'Elena Vance', setting: 'Pier Four' },
            callAIFn: patchAuditor
        });
        expect(auditRes.status).toBe('PATCHED');
        expect(auditRes.patchesApplied).toBe(1);
        expect(auditRes.prose).toContain('gripping the cold iron railing');
    });

    it('includes <sequence_craft_elevation_guide> in sequence context and gates Sequence 1 pre-catalyst upcoming events', () => {
        const seq1Scenes = [
            {
                number: '1.1',
                title: 'Morning Ledger',
                pov_character: 'Elena Vance',
                setting: 'Harbor Customs Desk',
                scene_events: 'Elena reconciles routine shipping manifests before dawn.',
                exit_hook: 'A courier knocks on the frosted glass door.'
            },
            {
                number: '1.2',
                title: 'The Burned Manifest',
                pov_character: 'Elena Vance',
                setting: 'Pier Four Warehouse',
                scene_events: 'The inciting disruption strikes when Elena discovers a smuggled ledger naming her brother.',
                exit_hook: 'Heavy boots echo outside the warehouse.'
            }
        ];
        const seq2Scenes = [
            {
                number: '2.1',
                title: 'Refusal at the Quay',
                pov_character: 'Elena Vance',
                setting: 'Old Breakwater',
                scene_events: 'Elena debates burning the ledger before dawn.',
                exit_hook: 'Her brother signals from the trawler.'
            }
        ];

        const storyToUse: ContinuityStoryState = {
            title: 'The Salt Ledger',
            acts: [
                {
                    number: 1,
                    title: 'Act I: Ordinary Harbor',
                    description: 'Establish status quo and inciting disruption'
                }
            ],
            sequences: [
                {
                    number: 1,
                    parent_act: 1,
                    title: 'Status Quo & Inciting Incident',
                    summary: 'Elena works the customs desk until a burned manifest upends her routine.',
                    tension_arc: 'Calm routine shattered by sudden discovery',
                    scenes: seq1Scenes
                },
                {
                    number: 2,
                    parent_act: 1,
                    title: 'Predicament & Debate',
                    summary: 'Elena weighs hiding the ledger against confronting the syndicate.',
                    tension_arc: 'Mounting reluctance and impossible choice',
                    scenes: seq2Scenes
                }
            ],
            scenes: {
                '0': seq1Scenes,
                '1': seq2Scenes
            }
        };

        const formToUse = formOf(storyToUse as Parameters<typeof formOf>[0]);
        const seqContext = buildSequenceSharedContext({
            story: storyToUse as Record<string, unknown>,
            form: formToUse,
            batch: { from: 1, to: formSequenceCount(formToUse) },
            relevantLore: [],
            actsOverride: storyToUse.acts as Array<Record<string, unknown>>,
            relationshipsOverride: {}
        });
        expect(seqContext).toContain('<sequence_form_guide');
        expect(seqContext).toContain('Sequence 1');

        const sequences = storyToUse.sequences ?? [];
        expect(
            isPreCatalystSequenceOneScene({
                storyToUse,
                seq: 0,
                s: 0,
                effectiveScenes: seq1Scenes,
                effectiveSeqData: sequences[0]
            })
        ).toBe(true);

        expect(
            isPreCatalystSequenceOneScene({
                storyToUse,
                seq: 0,
                s: 1,
                effectiveScenes: seq1Scenes,
                effectiveSeqData: sequences[0]
            })
        ).toBe(false);

        expect(
            isPreCatalystSequenceOneScene({
                storyToUse,
                seq: 1,
                s: 0,
                effectiveScenes: seq2Scenes,
                effectiveSeqData: sequences[1]
            })
        ).toBe(false);

        const gatedGuard = buildUpcomingBoundaryGuardInfo({
            storyToUse,
            seq: 0,
            s: 0,
            scene: seq1Scenes[0],
            sequenceData: sequences[0],
            scenesList: seq1Scenes
        });
        expect(gatedGuard.isSequenceBoundary).toBe(false);
        expect(gatedGuard.xmlBlock).toContain('Pier Four Warehouse');
        expect(gatedGuard.xmlBlock).toContain('Elena Vance');
        expect(gatedGuard.xmlBlock).toContain('A courier knocks on the frosted glass door.');
        expect(gatedGuard.xmlBlock).not.toContain('inciting disruption strikes');

        const catalystGuard = buildUpcomingBoundaryGuardInfo({
            storyToUse,
            seq: 0,
            s: 1,
            scene: seq1Scenes[1],
            sequenceData: sequences[0],
            scenesList: seq1Scenes
        });
        expect(catalystGuard.isSequenceBoundary).toBe(true);
        expect(catalystGuard.xmlBlock).toContain('Elena debates burning the ledger before dawn.');
    });

    it('derives fallback sceneCoord from scopeOpts in compileActiveState when scene.number lacks a dot', () => {
        const story = makeSampleStoryState();
        (story.secret_vault![0] as Record<string, unknown>).reveal_anchor = {
            act_number: 2,
            sequence_number: 5,
            scene_number: 2,
            trigger_condition: 'Midnight dock confrontation'
        };
        story.scenes = {
            ...story.scenes,
            '4': [
                { title: 'Dock Approach', characters_present: ['Elena Vance', 'Marcus Cole'] },
                { title: 'Midnight Vault', characters_present: ['Elena Vance', 'Marcus Cole'] }
            ]
        };

        const bridgeSceneState = compileActiveState(
            story,
            {
                title: 'Bridge Scene Without Number',
                pov_character: 'Elena Vance',
                setting: 'Midnight Vault',
                dominant_narrative_mode: 'SUSPENSE',
                characters_present: ['Elena Vance', 'Marcus Cole']
            },
            [],
            { act: 2, sequence: 5, scene: 2 }
        );
        expect(bridgeSceneState).toContain('MANDATORY REVELATION EVENT');

        const earlySceneState = compileActiveState(
            story,
            {
                title: 'Bridge Opening',
                pov_character: 'Elena Vance',
                setting: 'Dock Approach',
                dominant_narrative_mode: 'SUSPENSE',
                characters_present: ['Elena Vance', 'Marcus Cole']
            },
            [],
            { act: 2, sequence: 5, scene: 1 }
        );
        expect(earlySceneState).not.toContain('MANDATORY REVELATION EVENT');
    });

    it('reuses precomputedPull and resolves travel connectors via previousScene in compileActiveState', () => {
        const memory = {
            version: 1 as const,
            entities: {
                world_main: { id: 'world_main', primitive: 'world' as const, subtype: 'global', canonical_name: 'World', aliases: [], created_coord: '0.0', merged_into_id: null },
                place_a: { id: 'place_a', primitive: 'place' as const, subtype: 'building', canonical_name: 'Old Pier', aliases: [], created_coord: '0.0', merged_into_id: null },
                place_b: { id: 'place_b', primitive: 'place' as const, subtype: 'building', canonical_name: 'Beacon Tower', aliases: [], created_coord: '0.0', merged_into_id: null },
                conn_bridge: { id: 'conn_bridge', primitive: 'connector' as const, subtype: 'bridge', canonical_name: 'North Drawbridge', aliases: [], connects_place_ids: ['place_a', 'place_b'], created_coord: '0.0', merged_into_id: null }
            },
            active_heads: { 'conn_bridge::access_state': 'slot_draw' },
            state_slots: [
                {
                    id: 'slot_draw',
                    entity_id: 'conn_bridge',
                    slot_key: 'access_state',
                    value: 'blocked',
                    created_coord: '1.1',
                    valid_from_coord: '1.1',
                    valid_until_coord: null,
                    valid_from_day: 0,
                    expires_at_day: null,
                    expires_on_break: false,
                    hidden_from_context: false
                }
            ],
            pinned_flags: [],
            canon_entries: [],
            scene_handoffs: [],
            world_clock: { story_day: 0, last_coord: '1.1' }
        };
        const story = { ...makeSampleStoryState(), memory };
        const withTravel = compileActiveState(
            story,
            { number: '1.2', setting_id: 'place_b', setting: 'Beacon Tower', characters_present: ['Elena Vance'] },
            [],
            {
                sequence: 1,
                scene: 2,
                proseMode: true,
                previousScene: { number: '1.1', setting_id: 'place_a', setting: 'Old Pier' }
            }
        );
        expect(withTravel).toContain('North Drawbridge [access_state]: blocked');

        const reused = compileActiveState(
            story,
            { number: '1.2', setting_id: 'place_b', setting: 'Beacon Tower', characters_present: ['Elena Vance'] },
            [],
            {
                sequence: 1,
                scene: 2,
                proseMode: true,
                precomputedPull: {
                    placeChainIds: ['place_b', 'world_main'],
                    attachedObjectIds: [],
                    stateFacts: [],
                    custodyFacts: [],
                    pinnedFlags: [],
                    settingCanon: [],
                    characterCanon: [],
                    handoffBullets: ['Precomputed handoff marker'],
                    effectiveStoryDay: 0,
                    seenStateIds: new Set<string>(),
                    seenCanonIds: new Set<string>()
                }
            }
        );
        expect(reused).toContain('[Handoff] Precomputed handoff marker');
        expect(reused).not.toContain('North Drawbridge [access_state]: blocked');
    });
});
