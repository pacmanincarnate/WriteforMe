import { describe, expect, it, vi } from 'vitest';
import { bankStoryForm } from '@/config';
import {
    formatSecretBriefingForSequenceBatch,
    formatSecretVaultForActPlanner,
    normalizeSecretVault
} from '@/domain/story';
import { formatSecretBriefingForScene } from '@/domain/story/scenePromptContext';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline';
import { generateCharacterProfile, getCharacterDetails } from '@/pipeline/continuityCharacterSpawn';
import { commitAndArchiveSceneProse } from '@/pipeline/proseCommitAndArchive';
import { buildProseContext } from '@/pipeline/proseContext';
import { runProseContinuityBridge } from '@/pipeline/proseContinuityBridge';
import { prepareSceneDraftInputs } from '@/pipeline/prosePreDraftSetup';
import { runPostWriteAudits } from '@/pipeline/prosePostWriteAudits';
import { storyStore } from '@/services/storage';
import { createEmptyStoryMemory } from '@/domain/continuity';

describe('Pipeline data capture, persistence, and downstream handoff invariants', () => {
    it('passes normalized secret_vault fields through Act, Sequence, Scene, and cross-POV Bridge', async () => {
        const form = bankStoryForm('eight_sequence')!;
        const vault = normalizeSecretVault(
            [
                {
                    id: 'sec_forge',
                    title: 'Foundry Meltdown',
                    category: 'plot_mystery',
                    truth: 'Corso melted the original copperplate in the foundry.',
                    public_cover_story: 'The winter gale sank the survey barge.',
                    known_by: ['Corso'],
                    concealed_from: ['Mara Vance'],
                    reveal_target_sequence: 7,
                    climax_impact: 'Mara must choose between exposing Corso and saving Tomas.',
                    clue_schedule: [
                        {
                            sequence_number: 2,
                            behavioral_directive: 'Corso avoids the foundry hearth.',
                            benign_reason: 'Heat bothers his scarred wrist.'
                        }
                    ]
                }
            ],
            { form }
        );

        const story: PipelineStory = {
            id: 'handoff-1',
            form,
            secret_vault: vault,
            cast: [
                { id: 'C1', name: 'Mara Vance', role: 'Protagonist' },
                { id: 'C2', name: 'Corso', role: 'Antagonist' }
            ],
            sequences: [
                { number: 1, parent_act: 1, title: 'Seq 1' },
                { number: 2, parent_act: 1, title: 'Seq 2' }
            ],
            scenes: {
                '0': [
                    { id: '1.1', number: '1.1', title: 'S1', pov_character: 'Corso' },
                    { id: '1.2', number: '1.2', title: 'S2', pov_character: 'Mara Vance' }
                ]
            },
            prose: {
                '0-0': {
                    final: 'Corso bolted the foundry door. Corso melted the original copperplate in the foundry before dawn.'
                }
            }
        };

        const actVaultXml = formatSecretVaultForActPlanner(story as never);
        expect(actVaultXml).toContain('<public_cover_story>The winter gale sank the survey barge.</public_cover_story>');
        expect(actVaultXml).toContain('<known_by>Corso</known_by>');
        expect(actVaultXml).toContain('<concealed_from>Mara Vance</concealed_from>');

        const seqPreRevealXml = formatSecretBriefingForSequenceBatch(story as never, form, { from: 1, to: 2 });
        expect(seqPreRevealXml).toContain('<cover_reality>The winter gale sank the survey barge.</cover_reality>');
        expect(seqPreRevealXml).toContain('<who_believes_this>Mara Vance</who_believes_this>');

        const seqRevealXml = formatSecretBriefingForSequenceBatch(story as never, form, { from: 7, to: 8 });
        expect(seqRevealXml).toContain('<cover_story_overturned>The winter gale sank the survey barge.</cover_story_overturned>');
        expect(seqRevealXml).toContain('<who_knew>Corso</who_knew>');
        expect(seqRevealXml).toContain('<who_learns>Mara Vance</who_learns>');

        const scenePreRevealXml = formatSecretBriefingForScene(story as never, form, 2, 1);
        expect(scenePreRevealXml).toContain('<cover_reality>The winter gale sank the survey barge.</cover_reality>');
        expect(scenePreRevealXml).toContain('<who_believes_this>Mara Vance</who_believes_this>');

        const sceneRevealXml = formatSecretBriefingForScene(story as never, form, 7, 6);
        expect(sceneRevealXml).toContain('<who_knew>Corso</who_knew>');
        expect(sceneRevealXml).toContain('<who_learns>Mara Vance</who_learns>');

        // Cross-POV Continuity Bridge redacts unrevealed secret truth when POV shifts from Corso to Mara Vance.
        const ctx = {
            getStory: () => story,
            setStory: (u: PipelineStory | ((p: PipelineStory) => PipelineStory)) =>
                typeof u === 'function' ? u(story) : u,
            setActivePipelineWork: () => {},
            setLoadingStep: () => {},
            getSlopConfig: () => ({ enableSlopAudit: false }),
            getBannedPhrases: () => [],
            getEnableReview: () => false,
            getFeedbackLedger: () => ({}),
            setFeedbackLedger: () => {},
            logPipelineValidation: () => {},
            callAI: vi.fn(async () => '<continuity_handoff><synopsis>Corso locked up.</synopsis><narrative_gap_detected>false</narrative_gap_detected></continuity_handoff>')
        } as unknown as PipelineRuntimeContext;

        const scenes0 = (story.scenes as Record<string, Array<Record<string, unknown>>>)['0'];
        const seqs = story.sequences as Array<Record<string, unknown>>;
        const bridgeOut = await runProseContinuityBridge({
            ctx,
            storyToUse: story,
            scenesList: scenes0,
            scene: scenes0[1],
            sequenceData: seqs[0],
            actData: null,
            sequencesArr: seqs,
            scenesMap: story.scenes as Record<string, unknown>,
            seq: 0,
            s: 1,
            autoP: true,
            isManualOrForceRewrite: false,
            initSceneLabel: '1.2',
            initSceneTitle: 'S2',
            initialSceneSetting: '',
            initialSceneTransitionJump: '',
            initialSceneEntrance: '',
            initialSceneEvents: '',
            initialSceneObj: '',
            allNarrativeModes: {}
        });
        expect(bridgeOut.previousSceneProseText).not.toContain('melted the original copperplate');
    });

    it('preserves open_threads, series, serial, and pending_lore from Archivist on commitAndArchiveSceneProse', async () => {
        const saveSpy = vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined as never);
        let state: PipelineStory = {
            id: 'commit-1',
            title: 'Series Book',
            cast: [{ id: 'C1', name: 'Mara Vance', role: 'Protagonist' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: { '0': [{ id: '1.1', number: '1.1', title: 'S1', characters_present: ['Mara Vance'] }] },
            story_memory: createEmptyStoryMemory(),
            open_threads: [{ id: 'S1', title: 'Old Thread', status: 'open', promise: 'Keep open', kind: 'plot', owners: ['Mara Vance'], opened_in_book: 1, intent: 'advance' }]
        };

        const ctx = {
            getStory: () => state,
            setStory: (u: PipelineStory | ((p: PipelineStory) => PipelineStory)) => {
                state = typeof u === 'function' ? u(state) : u;
                return state;
            },
            setLoadingStep: () => {},
            setRagStatus: () => {},
            bumpRagIndexRevision: () => {},
            getRagEnabled: () => false,
            getEmbeddingService: () => null,
            getVectorStore: () => null,
            logPipelineValidation: () => {},
            showToast: () => {},
            retrieveContext: async () => [],
            getSlopConfig: () => ({ enableSlopAudit: false }),
            getBannedPhrases: () => [],
            getEnableReview: () => false,
            getFeedbackLedger: () => ({}),
            setFeedbackLedger: () => {},
            callAI: vi.fn(async (prompt: string, _sys?: string, _schema?: boolean, label?: string) => {
                if (label === 'Archivist (1/2)' || prompt.includes('BEGIN EXTRACTING SCENE ARCHIVE FACTS')) {
                    return JSON.stringify({
                        scene_synopsis: 'Mara Vance confronted Corso at the pier and seized the ledger.',
                        scene_importance: 7,
                        cast_updates: [],
                        new_characters: [],
                        character_state_updates: [],
                        relationship_updates: [],
                        epistemic_transitions: [],
                        open_thread_updates: [{ id: 'S1', change: 'advanced', note: 'Ledger seized.' }]
                    });
                }
                if (label === 'Archivist (2/2)') {
                    return JSON.stringify({ continuity_handoff: [], emergent_canon: [] });
                }
                return '<response><compressed_sequence_summary>Mara seized the ledger at the pier.</compressed_sequence_summary></response>';
            })
        } as unknown as PipelineRuntimeContext;

        // Simulate series/serial/pending_lore returned by runArchivistForScene by attaching them on state via series.id
        state.series = { id: 'series_1', title: 'Harbor', book_number: 1, total_books: 3, previous_books: [], returning_cast: [] };
        state.pending_lore = [{ id: 'pl_1', topic: 'Old Pending', detail: 'Pending fact', act: 1, scene: 1 }];

        const committed = await commitAndArchiveSceneProse({
            ctx,
            scene: { id: '1.1', number: '1.1', title: 'S1', characters_present: ['Mara Vance'] },
            scenesList: [{ id: '1.1', number: '1.1', title: 'S1', characters_present: ['Mara Vance'] }],
            sequenceData: { number: 1, parent_act: 1, title: 'Seq 1' },
            seq: 0,
            s: 0,
            sId: '0-0',
            autoP: true,
            beats: [],
            finalProseText: 'Mara Vance grabbed the ledger and ran.',
            rawDraft: 'Mara Vance grabbed the ledger and ran.',
            targetSceneWords: 1200,
            sceneTarget: {
                targetWords: 1200,
                minWords: 900,
                maxWords: 1500,
                pageCount: 4,
                register: { name: 'BALANCED', directive: 'Balanced' },
                sequenceBudget: 4000,
                remainingBudget: 4000,
                effectiveRemainingScenes: 3
            },
            proseMetrics: {} as never,
            performanceSheet: null
        });

        const committedThreads = committed.open_threads as Array<{ last_note?: string }>;
        const committedPending = committed.pending_lore as Array<unknown>;
        const committedSeries = committed.series as { book_number?: number };
        expect(committedThreads[0]?.last_note).toContain('Ledger seized.');
        expect(committedPending.length).toBe(1);
        expect(committedSeries.book_number).toBe(1);
        saveSpy.mockRestore();
    });

    it('wires planned scene relationship_shifts into Writing Agent <scene_brief>', () => {
        const prompt = buildProseContext({
            storyToUse: {
                concept: 'Harbor mystery',
                style: { pov: 'Third Person, Close', tense: 'Past Tense' },
                cast: [
                    { id: 'C1', name: 'Mara Vance', role: 'Protagonist' },
                    { id: 'C2', name: 'Tomas Reyes', role: 'Foil' }
                ]
            },
            scene: {
                id: '1.1',
                number: '1.1',
                title: 'Pier Confrontation',
                pov_character: 'Mara Vance',
                goal: 'Get the key',
                relationship_shifts: [
                    {
                        from: 'Mara Vance',
                        to: 'Tomas Reyes',
                        feeling: 'Reluctant alliance',
                        trigger: 'Tomas hands over the spare key'
                    }
                ]
            } as never,
            activeCast: [{ id: 'C1', name: 'Mara Vance', role: 'Protagonist' }]
        });
        expect(prompt).toContain('Planned Relationship Shifts:');
        expect(prompt).toContain('Mara Vance -> Tomas Reyes: Reluctant alliance (Trigger: Tomas hands over the spare key)');
    });

    it('aligns on-demand interviews and pre-fetch persistence (no TTS vocal_cadence, saves canonical_facts & reference_text)', async () => {
        const calls: string[] = [];
        let state: PipelineStory = {
            id: 'spawn-1',
            concept: 'Harbor mystery',
            status_quo: 'Pier Four at dawn.',
            writing_mode: 'novel',
            style: { pov: 'Third Person, Close', tense: 'Past Tense', genre: 'Mystery', mood: 'Taut' },
            cast: [
                { id: 'C1', name: 'Mara Vance', role: 'Protagonist', core_flaw: 'Guarded', core_desire: 'Truth' },
                { id: 'C3', name: 'Docks Foreman', role: 'Witness', core_flaw: 'Stubborn', core_desire: 'Quiet shift' }
            ],
            relationships: {
                'Mara Vance->Docks Foreman': { current: 'Distrust', hidden_tension: 'Past fine', trust_level: 3, history: [] }
            }
        };
        const ctx = {
            getStory: () => state,
            setStory: (u: PipelineStory | ((p: PipelineStory) => PipelineStory)) => {
                state = typeof u === 'function' ? u(state) : u;
                return state;
            },
            setLoadingStep: () => {},
            retrieveContext: async () => [],
            callAI: vi.fn(async (prompt: string) => {
                calls.push(prompt);
                return '<response><character_registry><first_person_interview>The foreman spat over the rail. "I keep my logbooks dry and my mouth shut, same as twenty years back when the north jetty still had timber pilings. Nobody on Pier Four asks questions after the fog horn blows, because the tide takes care of folks who meddle."</first_person_interview><canonical_facts>Twenty years on Pier Four; keeps dry logbooks.</canonical_facts><core_yearning>Wants his dock crew left in peace.</core_yearning></character_registry></response>';
            })
        } as unknown as PipelineRuntimeContext;

        const castArr = state.cast as Array<Record<string, unknown>>;
        const profile = await generateCharacterProfile(ctx, castArr[1], {
            ...state,
            relationships: '<relationship><from>Mara Vance</from><to>Docks Foreman</to><trust_level>3/10</trust_level></relationship>'
        });
        expect(calls[0]).not.toContain('<vocal_cadence>');
        expect(calls[0]).not.toContain('<audio_drama_format>');
        expect(calls[0]).toContain('<character_relationships>');
        expect(calls[0]).not.toContain('3/10');
        expect(calls[0]).toContain('<canonical_facts>');
        expect(profile.canonical_facts).toContain('Twenty years on Pier Four');

        const mutableCast = [...(state.cast as Array<Record<string, unknown>>)];
        await getCharacterDetails(ctx, 'Docks Foreman', mutableCast as never);
        expect((mutableCast[1].details as Record<string, unknown>).history).toContain('Twenty years on Pier Four');
        expect(typeof mutableCast[1].vocal_cadence).toBe('string');

        await prepareSceneDraftInputs({
            ctx,
            storyToUse: state,
            scene: { characters_present: ['Docks Foreman'] },
            seq: 0,
            s: 0,
            forceFullRewrite: false
        });
        const savedForeman = (state.cast as Array<Record<string, unknown>>)[1];
        expect((savedForeman.details as Record<string, unknown>).history).toContain('Twenty years on Pier Four');
        expect(String(savedForeman.reference_text || '')).toContain('logbooks dry');
    });

    it('protects off-screen story.cast names from bannedPhrases in runPostWriteAudits', async () => {
        const ctx = {
            setLoadingStep: () => {},
            showToast: () => {},
            logPipelineValidation: () => {}
        } as unknown as PipelineRuntimeContext;

        const res = await runPostWriteAudits({
            ctx,
            storyToUse: {
                cast: [{ name: 'Offscreen Thorne', role: 'Supporting' }]
            },
            scene: { title: 'S1' },
            scenesList: [],
            sequenceData: { number: 1, parent_act: 1 },
            seq: 0,
            s: 0,
            autoP: true,
            activeCast: [{ name: 'Mara Vance' }],
            previousScene: null,
            previousSceneProseText: null,
            fullPreviousSceneProseText: null,
            enableReview: false,
            isAudioDramaStory: false,
            slopConfig: { enableSlopAudit: false } as never,
            bannedPhrases: ['Thorne', 'cliché_word'],
            finalProseText: 'Mara Vance walked past the gate.'
        });
        expect(res.safeBannedPhrases).not.toContain('Thorne');
        expect(res.safeBannedPhrases).toContain('cliché_word');
    });
});
