import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    createStoryEntityFromSetup,
    generateActsAndSequences,
    generateSequences,
    generateStoryArc,
    type PipelineStory
} from '@/pipeline';
import { bankStoryForm } from '@/config';
import { storySequenceCount } from '@/domain/story';
import { storyStore, logStore } from '@/services/storage';
import {
    EIGHT_SEQUENCES_XML,
    makeStructureTestContext,
    VALID_ACTS_XML,
    VALID_ARC_XML
} from './helpers/pipelineStructureFixtures';

describe('pipeline story structure orchestrators: setup, arc & acts', () => {
    beforeEach(() => {
        vi.spyOn(storyStore, 'loadStory').mockResolvedValue(null);
        vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined);
        vi.spyOn(storyStore, 'deleteStory').mockResolvedValue(undefined);
        vi.spyOn(logStore, 'saveLogs').mockResolvedValue(undefined);
    });

    it('createStoryEntityFromSetup creates and persists a structured story template', async () => {
        const callAI = vi.fn(async () => '');
        const { ctx, getStorySnapshot } = makeStructureTestContext({ id: 'story_default' }, callAI);

        const res = await createStoryEntityFromSetup(ctx);
        expect(res).not.toBeNull();
        expect(res?.story.title).toBe('Salt & Compass');
        expect(res?.story.concept).toContain('sinking coastal prison');
        expect(getStorySnapshot().id).toBe(res?.storyId);
        expect(storyStore.saveStory).toHaveBeenCalled();
    });

    it('createStoryEntityFromSetup makes a serial a series with a serial layer, and leaves other stories without one', async () => {
        const plain = makeStructureTestContext({ id: 'story_default' }, vi.fn(async () => ''));
        const solo = await createStoryEntityFromSetup(plain.ctx);
        expect(solo?.story.series).toBeUndefined();
        expect(solo?.story.serial).toBeUndefined();

        const { ctx } = makeStructureTestContext({ id: 'story_default' }, vi.fn(async () => ''));
        const draft = ctx.getSetupDraft?.() || {};
        ctx.getSetupDraft = () => ({ ...draft, inputSerial: true, inputSerialRotation: 'ensemble' });
        const res = await createStoryEntityFromSetup(ctx);
        expect(res?.story.series).toMatchObject({ book_number: 1 });
        expect(res?.story.open_threads).toEqual([]);
        expect(res?.story.serial).toMatchObject({ arc_first_episode: 1, policy: { cast: { rotation: 'ensemble' }, episodesPerSequence: 2 } });
    });

    it('createStoryEntityFromSetup defaults unpicked forms to Automatic and stores explicit picks as writer-chosen copies', async () => {
        const plain = makeStructureTestContext({ id: 'story_default' }, vi.fn(async () => ''));
        const plainRes = await createStoryEntityFromSetup(plain.ctx);
        expect(plainRes?.story.form).toBeUndefined();
        expect(plainRes?.story.form_choice).toBe('auto');

        const { ctx } = makeStructureTestContext({ id: 'story_default' }, vi.fn(async () => ''));
        const draft = ctx.getSetupDraft?.() || {};
        ctx.getSetupDraft = () => ({ ...draft, inputStoryForm: 'heros_journey' });
        const res = await createStoryEntityFromSetup(ctx);
        expect(storySequenceCount(res?.story)).toBe(12);
        expect(res?.story.form).toEqual({ ...bankStoryForm('heros_journey'), chosen_by: 'writer' });
        expect(res?.story.form).not.toBe(bankStoryForm('heros_journey'));

        ctx.getSetupDraft = () => ({ ...draft, inputStoryForm: 'eight_sequence' });
        const eightRes = await createStoryEntityFromSetup(ctx);
        expect(eightRes?.story.form).toEqual({ ...bankStoryForm('eight_sequence'), chosen_by: 'writer' });
        expect(eightRes?.story.form_choice).toBeUndefined();
    });

    it('generateStoryArc updates active story arc fields when review passes', async () => {
        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Solid.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) {
                return '<extracted_lore>NONE</extracted_lore>';
            }
            return VALID_ARC_XML;
        });
        const { ctx, getStorySnapshot } = makeStructureTestContext(
            {
                id: 'story_arc_1',
                concept: 'A cartographer maps a sinking prison.',
                status_quo: 'High tides threaten Tier Three.',
                cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
                lore: []
            },
            callAI
        );

        await generateStoryArc(ctx, null, true);
        const snap = getStorySnapshot();
        expect(snap.core_thematic_argument).toContain('Precision cannot substitute for mercy');
        expect((snap.threads as Array<{ id: string }>).length).toBe(3);
    });

    it('generateActsAndSequences & generateSequences weave 3 acts and 8 sequences', async () => {
        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Passes all checks.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) {
                return '<extracted_lore>NONE</extracted_lore>';
            }
            if (String(logName).includes('Act Agent')) {
                return VALID_ACTS_XML;
            }
            return EIGHT_SEQUENCES_XML;
        });

        const initial: PipelineStory = {
            id: 'story_seq_1',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [
                { id: 'T1', name: 'A-Story', description: 'Wall' },
                { id: 'T2', name: 'B-Story', description: 'Bond' },
                { id: 'T3', name: 'C-Story', description: 'Mercy' }
            ],
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);

        await generateActsAndSequences(ctx, initial, true);
        expect((getStorySnapshot().acts as unknown[]).length).toBe(3);
        expect((getStorySnapshot().sequences as unknown[]).length).toBe(8);

        await generateSequences(ctx, getStorySnapshot(), true);
        expect((getStorySnapshot().sequences as unknown[]).length).toBe(8);
    });

    it('shares identical Stages 1-4 context between Act Agent and Act Reviewer while keeping live story.relationships untouched', async () => {
        let actGenPrompt = '';
        let actRevPrompt = '';
        const callAI = vi.fn(async (prompt, _s, _j, logName) => {
            if (String(logName).startsWith('Act Agent (Attempt')) {
                actGenPrompt = prompt;
                return VALID_ACTS_XML;
            }
            if (String(logName).startsWith('Act Agent Reviewer')) {
                actRevPrompt = prompt;
                return '<response><critique_analysis>Passes.</critique_analysis><status>PASS</status></response>';
            }
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Passes.</critique_analysis><status>PASS</status></response>';
            }
            if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            return EIGHT_SEQUENCES_XML;
        });

        const initial: PipelineStory = {
            id: 'story_rel_preserve',
            concept: 'Sinking coastal prison.',
            heart_of_the_dilemma: 'Order vs. Mercy.',
            status_quo: 'Baseline.',
            author_note: 'Keep the tide timetable exact.',
            world_primer: 'Grayling Reef Prison.',
            target_word_count: 80000,
            cast: [
                { id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' },
                { id: 'C2', name: 'Nadia Mercer', role: 'Sister' }
            ],
            relationships: {
                'Hannah Mercer->Nadia Mercer': {
                    current: 'OPENING_ESTRANGED_SILENCE',
                    hidden_tension: 'Unspoken dockyard fire',
                    trust_level: 2,
                    history: []
                }
            },
            secret_vault: [
                {
                    id: 'sec_1',
                    title: 'Sabotage Fund',
                    truth: 'Warden signed the demolition order.',
                    status: 'hidden',
                    reveal_anchor: { act_number: 3, sequence_number: 7 }
                }
            ],
            threads: [
                { id: 'T1', name: 'A-Story', description: 'Wall' },
                { id: 'T2', name: 'B-Story', description: 'Bond' },
                { id: 'T3', name: 'C-Story', description: 'Mercy' }
            ],
            lore: [{ topic: 'Status Quo Setting', detail: 'Baseline.' }]
        };

        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);
        await generateActsAndSequences(ctx, initial, true);

        const genPrefix = actGenPrompt.split('<output_format_description>')[0];
        const revPrefix = actRevPrompt.split('<output_format_description>')[0];
        expect(genPrefix).toBe(revPrefix);
        expect(actGenPrompt).toContain('<secret_vault>');
        expect(actGenPrompt).toContain('<character_relationships>');
        expect(actGenPrompt).toContain('<heart_of_the_dilemma>');
        expect(actGenPrompt).toContain('<author_direction>');
        expect(actGenPrompt.indexOf('<author_direction>')).toBeLessThan(
            actGenPrompt.indexOf('<output_format_description>')
        );

        const snap = getStorySnapshot();
        const rel = (snap.relationships as Record<string, { current: string; history: unknown[] }>)[
            'Hannah Mercer->Nadia Mercer'
        ];
        expect(rel.current).toBe('OPENING_ESTRANGED_SILENCE');
        expect(rel.history).toEqual([]);
        const acts = snap.acts as Array<{ relationship_shifts?: Array<{ target_dynamic: string }> }>;
        expect(acts[0].relationship_shifts?.[0]?.target_dynamic).toBe('Guarded allies in Act 1');
    });

    it('generateActsAndSequences picks a form first for a story that left it to the outline', async () => {
        const order: string[] = [];
        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            order.push(String(logName));
            if (String(logName).includes('Story Form Chooser')) {
                return '<response><form_id>three_act</form_id><reason>A plain rise and fall.</reason></response>';
            }
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Passes.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) return '<extracted_lore>NONE</extracted_lore>';
            if (String(logName).includes('Act Agent')) return VALID_ACTS_XML;
            return EIGHT_SEQUENCES_XML.replace(/<number>3<\/number>\s*<parent_act>2<\/parent_act>/, '<number>3</number>\n      <parent_act>1</parent_act>');
        });
        const initial: PipelineStory = {
            id: 'story_auto_form',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            form_choice: 'auto',
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [{ id: 'T1', name: 'A-Story', description: 'Wall' }],
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);
        await generateActsAndSequences(ctx, initial, true);

        expect(order[0]).toBe('Story Form Chooser');
        const snap = getStorySnapshot();
        expect(snap.form).toMatchObject({ id: 'three_act', chosen_by: 'model', reason: 'A plain rise and fall.' });
        // The planners were given the picked form, not the default one.
        const actPrompt = String(callAI.mock.calls.find((call) => String(call[3]).includes('Act Agent'))?.[0]);
        expect(actPrompt).toContain('<story_form name="Three-Act Structure"');
        expect((snap.sequences as unknown[]).length).toBe(8);
    });

    it('generateActsAndSequences preserves existing thread_statuses when parsed acts return an empty list', async () => {
        const callAI = vi.fn(async (_p, _s, _j, logName) => {
            if (String(logName).includes('Reviewer')) {
                return '<response><critique_analysis>Passes all checks.</critique_analysis><status>PASS</status><deviation_reasons></deviation_reasons></response>';
            }
            if (String(logName).includes('Lore Extraction')) {
                return '<extracted_lore>NONE</extracted_lore>';
            }
            if (String(logName).includes('Act Agent')) {
                return VALID_ACTS_XML;
            }
            return EIGHT_SEQUENCES_XML;
        });

        const existingStatuses = [
            { id: 'T1', status: 'Active', note: 'Tracked prior to act generation' }
        ];
        const initial: PipelineStory = {
            id: 'story_thread_status_keep',
            concept: 'Sinking coastal prison.',
            status_quo: 'Baseline.',
            target_word_count: 80000,
            cast: [{ id: 'C1', name: 'Hannah Mercer', role: 'Protagonist' }],
            threads: [
                { id: 'T1', name: 'A-Story', description: 'Wall' },
                { id: 'T2', name: 'B-Story', description: 'Bond' },
                { id: 'T3', name: 'C-Story', description: 'Mercy' }
            ],
            thread_statuses: existingStatuses,
            lore: []
        };
        const { ctx, getStorySnapshot } = makeStructureTestContext(initial, callAI);

        await generateActsAndSequences(ctx, initial, true);

        const saveCalls = vi.mocked(storyStore.saveStory).mock.calls;
        const intermediateSave = saveCalls.find(
            ([, saved]) => ((saved as PipelineStory)?.acts as unknown[] | undefined)?.length === 3
        );
        expect(intermediateSave).toBeDefined();
        expect((intermediateSave?.[1] as PipelineStory).thread_statuses).toEqual(existingStatuses);
        expect(getStorySnapshot().thread_statuses).toEqual(existingStatuses);
    });

});
