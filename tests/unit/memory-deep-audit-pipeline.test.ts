import { describe, expect, it, vi } from 'vitest';
import { runContinuityAuditor } from '@/domain/continuity';
import { createEmptyUnifiedMemory, resolveOrCreateEntity } from '@/domain/memory';
import { applyCanonConflictGate } from '@/pipeline/postSceneCanonGate';
import { runPostSceneMemoryUpdate } from '@/pipeline/postSceneCommit';
import { preScanEntitiesForScene } from '@/pipeline/postSceneExtraction';
import { updateCanonUsageFeedback } from '@/pipeline/postSceneVerify';
import { runPostWriteAudits } from '@/pipeline/prosePostWriteAudits';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline/context';
import type { CanonEntry } from '@/types';

describe('unified memory deep audit fixes — pipeline & auditor', () => {
    it('recalls objects via unique noun cues in preScanEntitiesForScene without matching generic nouns', () => {
        const memory = createEmptyUnifiedMemory();
        const wine = resolveOrCreateEntity(
            memory,
            {
                primitive: 'object',
                subtype: 'container',
                canonical_name: "Brenda's bottle of red wine",
                aliases: ['the red wine', 'the bottle']
            },
            '2.1'
        ).entity!;

        const hits = preScanEntitiesForScene(memory, 'Vanessa walked back toward the kitchen for the wine.', [], null);
        expect(hits.some((e) => e.id === wine.id)).toBe(true);
    });

    it('stops inflating times_referenced on generic narrative words and cast names', () => {
        const memory = createEmptyUnifiedMemory();
        const callRule: CanonEntry = {
            id: 'c_call',
            topic: 'Sunday-night call rule',
            statement:
                'Darren calls his mother-in-law Teresa Kennedy every Sunday night at eight and talks for forty minutes of nothing — never once first.',
            entity_ids: ['char_c1'],
            category: 'culture',
            scope: 'local',
            authority: 'prose_derived',
            salience: 0.55,
            created_coord: '1.5',
            status: 'active'
        };
        const wigWall: CanonEntry = {
            id: 'c_wig',
            topic: "Megan's wig-wall tenure",
            statement:
                'Megan has worked the wig wall at Rags & Raiment since at least August, and her funny voice runs around the house.',
            entity_ids: ['char_c_dyn_megan'],
            category: 'history',
            scope: 'local',
            authority: 'prose_derived',
            salience: 0.55,
            created_coord: '2.4',
            status: 'active'
        };
        memory.canon_entries.push(callRule, wigWall);

        const unrelatedProse =
            'Darren stood in the dark house for minutes with nothing to say. Megan kept her voice down around the room; nobody asked where they had gone since last night.';
        expect(
            updateCanonUsageFeedback(memory, ['c_call', 'c_wig'], unrelatedProse, '2.7', [
                'Darren Williams',
                'Teresa Kennedy',
                'Megan'
            ])
        ).toBe(0);
        expect(callRule.times_referenced || 0).toBe(0);
        expect(wigWall.times_referenced || 0).toBe(0);

        const realProse =
            'He stood at the wig wall at Rags & Raiment, remembering August and the funny joke she made there.';
        expect(
            updateCanonUsageFeedback(memory, ['c_wig'], realProse, '3.2', [
                'Darren Williams',
                'Teresa Kennedy',
                'Megan'
            ])
        ).toBe(1);
    });

    it('logs Canon Conflict Gate mode when evaluating candidates and passes current scene clock into Archivist', async () => {
        const memory = createEmptyUnifiedMemory();
        memory.world_clock = { story_day: 2, last_coord: '1.5', weekday: 0, time_of_day: 'evening' };
        const diagnostics: string[] = [];
        await applyCanonConflictGate({
            ctx: {
                callAI: vi.fn(async () => '{}'),
                getEmbeddingService: () => null,
                getVectorStore: () => null
            } as unknown as PipelineRuntimeContext,
            storyId: 's_gate',
            memory,
            candidates: [
                {
                    category: 'geography',
                    topic: 'Oak tree',
                    statement: 'An old oak stands at the far edge of the property.',
                    quote_evidence: 'an old oak stands at the far edge'
                }
            ],
            tempIdMap: new Map(),
            sceneCoord: '1.6',
            unrevealedSecrets: [],
            castNames: [],
            proseText: 'An old oak stands at the far edge of the property.',
            diagnostics
        });
        expect(diagnostics.some((d) => d.includes('Jaccard similarity'))).toBe(true);

        const story: PipelineStory = {
            id: 's_clock',
            style: { genre: 'Thriller' },
            cast: [{ id: 'char_c1', name: 'Darren Williams', role: 'Protagonist', details: { history: '', story_events: '' } }],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: {
                '0': [
                    {
                        number: '1.6',
                        title: 'Late Night',
                        setting: 'Thursday, 11:31 p.m. — the kitchen',
                        transition_from_prev: 'Four nights later — Thursday, 11:31 p.m.',
                        pov_character: 'Darren Williams',
                        characters_present: ['Darren Williams']
                    }
                ]
            },
            prose: { '0-0': { final: 'Darren stood in the kitchen at 11:31.' } },
            memory
        };

        let capturedPrompt = '';
        const ctx = {
            callAI: vi.fn(async (p: string, _s: string, _j: boolean, label: string) => {
                if (label === 'Archivist (1/2)') return JSON.stringify({ scene_synopsis: 'Darren stood in the kitchen.' });
                if (label === 'Archivist (2/2)') {
                    capturedPrompt = p;
                    return JSON.stringify({});
                }
                return '{}';
            }) as unknown as CallAiFn,
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            getSlopConfig: () => ({ enableSlopAudit: false, enableUpstreamNameAudit: false }),
            showToast: vi.fn(),
            logPipelineValidation: vi.fn()
        } as unknown as PipelineRuntimeContext;

        await runPostSceneMemoryUpdate(ctx, story, 0, 0);
        expect(capturedPrompt).toContain('<world_clock>Day 6 · Thu night</world_clock>');
    });

    it('passes compact user_canon <setting_canon> into Continuity Auditor', async () => {
        let auditorPrompt = '';
        const callAI = vi.fn(async (p: string) => {
            auditorPrompt = p;
            return '<audit_status>PASS</audit_status>';
        });
        await runContinuityAuditor({
            proseText: 'X'.repeat(120),
            activeStateBlock: '<active_state>ok</active_state>',
            settingCanonBlock: '- [Status Quo] The flat-screen sits in the sunken family room off the kitchen.',
            callAIFn: callAI
        });
        expect(auditorPrompt).toContain('<setting_canon>');
        expect(auditorPrompt).toContain('sunken family room off the kitchen');

        const memory = createEmptyUnifiedMemory();
        memory.canon_entries.push({
            id: 'c_user',
            topic: 'Status Quo Setting',
            statement: 'The flat-screen sits in the sunken family room off the kitchen.',
            entity_ids: ['world_main'],
            category: 'world_rule',
            scope: 'global',
            authority: 'user_canon',
            salience: 1,
            created_coord: '0.0',
            status: 'active'
        });
        let captured = '';
        await runPostWriteAudits({
            ctx: {
                callAI: vi.fn(async (p: string) => {
                    captured = p;
                    return '<audit_status>PASS</audit_status>';
                }) as unknown as CallAiFn,
                setLoadingStep: () => {},
                logPipelineValidation: () => {},
                showToast: () => {}
            } as unknown as PipelineRuntimeContext,
            storyToUse: { id: 's_aud', cast: [], memory, scenes: { '0': [{ title: 'Kitchen' }] }, sequences: [{ number: 1 }] },
            scene: { title: 'Kitchen', setting: 'Kitchen' },
            scenesList: [{ title: 'Kitchen' }],
            sequenceData: { number: 1 },
            seq: 0,
            s: 0,
            autoP: true,
            activeCast: [],
            previousScene: null,
            previousSceneProseText: null,
            fullPreviousSceneProseText: null,
            enableReview: true,
            isAudioDramaStory: false,
            slopConfig: { enableSlopAudit: false } as never,
            bannedPhrases: [],
            finalProseText:
                'Darren walked through the kitchen listening to the quiet house outside on Delane Road tonight and paused by the sink.'
        });
        expect(captured).toContain('<setting_canon>');
        expect(captured).toContain('sunken family room off the kitchen');
    });
});
