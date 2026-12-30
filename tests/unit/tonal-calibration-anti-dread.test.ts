import { describe, expect, it, vi } from 'vitest';
import {
    DEFAULT_STORY_FORM,
    NARRATIVE_ACTS,
    NARRATIVE_MODES,
    NARRATIVE_SEQUENCES,
    STORY_FORM_SEQUENCE_GUIDES,
    inferNarrativeModeForScene
} from '@/config';
import { characterBrief } from '@/domain/cast';
import { createEmptyUnifiedMemory } from '@/domain/memory';
import { computeSequenceLengthPlan } from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import { formatSceneStoryFoundationXml } from '@/domain/story/scenePromptSections';
import { buildPostSceneFrozenPrefix } from '@/pipeline/postSceneExtraction';
import { actPlannerFormat, scenePlannerFormat, sequencePlannerFormat } from '@/pipeline/plannerFormats';
import { buildProseContext, sanitizeActiveCast } from '@/pipeline/proseContext';
import { runTier01ConceptCall } from '@/pipeline/initStoryConceptPrompt';
import { buildStoryArcGeneratorPrompt } from '@/pipeline/storyArcPromptsBuilder';
import { compressCompletedAct, compressCompletedSequence } from '@/pipeline/storySoFarCompression';
import type { CallAiFn, PipelineRuntimeContext, PipelineStory } from '@/pipeline';
import { BOOKENDS_PROMPTS, PROMPTS, SAFEGUARD_PROMPTS, STORY_FORM_PROMPTS } from '@/prompts';
import { requiredTagsOf } from '@/prompts/overrides';

function makeMinimalConceptCtx(callAI: ReturnType<typeof vi.fn>) {
    const story: PipelineStory = {
        id: 'tonal-1',
        title: 'Starlight Harbor',
        book_type: 'full_length',
        target_word_count: 80000,
        writing_mode: 'novel'
    };
    const ctx = {
        getStory: () => story,
        setActivePipelineWork: () => {},
        setLoadingStep: () => {},
        getSlopConfig: () => ({ enableNameBank: false }),
        getFeedbackLedger: () => ({}),
        setFeedbackLedger: () => {},
        getEnableReview: () => false,
        getApiProvider: () => 'gemini',
        logPipelineValidation: () => {},
        logPipelineError: () => {},
        logPipelineDelay: () => {},
        callAI
    } as unknown as PipelineRuntimeContext;
    return { ctx, story };
}

describe('Tonal calibration & anti-dread pipeline guards', () => {
    it('PR 1: Tier 0.1 prompts balance pacing contrast, full-spectrum physicality, and romantic pairing fidelity without banning rest', async () => {
        expect(requiredTagsOf(PROMPTS.conceptualDevelopment)).toEqual([
            'core_mandate',
            'output_contract',
            'system_role'
        ]);
        expect(PROMPTS.conceptualDevelopment).toContain('full human register');
        expect(PROMPTS.conceptEnsembleTask).toContain('relationally available');
        expect(PROMPTS.conceptDirectionTask).toContain('artificial menace into moments of rest');

        const capturedPrompts: string[] = [];
        const callAI = vi.fn(async (prompt: string, _sys: string, _j: boolean, logName: string) => {
            capturedPrompts.push(prompt);
            if (logName.includes('1/3')) {
                return '<response><genre_classification><primary_engine>Romantic Space Opera</primary_engine></genre_classification><heart_of_the_dilemma>Caution vs wonder.</heart_of_the_dilemma></response>';
            }
            if (logName.includes('2/3')) {
                return '<response><character_briefs><brief><id>C1</id><name>A</name><role>Protagonist</role></brief><brief><id>C2</id><name>B</name><role>Love Interest</role></brief></character_briefs></response>';
            }
            return '<response><status_quo>Observatory deck hums gently at orbital dawn.</status_quo></response>';
        });
        const { ctx, story } = makeMinimalConceptCtx(callAI);
        await runTier01ConceptCall({
            ctx,
            newStoryId: 'tonal-1',
            baselineStory: story,
            titleToUse: 'Starlight Harbor',
            conceptToUse: 'A tender, romantic space opera about charting a luminous nebula.',
            authorNoteToUse: 'Crisp wonder and buoyant curiosity.',
            loreTextToUse: ''
        });

        expect(capturedPrompts).toHaveLength(3);
        const combined = capturedPrompts.join('\n');
        expect(combined).not.toContain('never add pacing cool-downs');
        expect(capturedPrompts[0]).toContain('earned moments of wonder, warmth, humor, or breathing room');
        expect(capturedPrompts[0]).toContain('full-spectrum emotional physicality');
        expect(capturedPrompts[1]).toContain('ROMANCE & PAIRING FIDELITY');
    });

    it('PR 2: preserves dual desires (lasting + immediate pursuit) across prose, scene planner, and character lines while scrubbing secrets', () => {
        const member = {
            id: 'c1',
            name: 'Thomas Wagner',
            role: 'Protagonist',
            initial_core_desire: 'Build a quiet, joyful life with his partner.',
            core_desire: 'Calibrate the orbital reflector before sunset.',
            core_flaw: 'Over-plans every encounter.',
            details: { deep_profile: 'I always check the brass dial twice.' }
        };
        const story = {
            id: 's_dual',
            title: 'Luminous Orbit',
            concept: 'A tender romantic space opera.',
            author_note: 'Buoyant Verne-like curiosity and warmth.',
            style: { pov: 'Third Person, Close', tense: 'Past Tense', genre: 'Romantic Space Opera', mood: 'Wonder and warmth' },
            form: DEFAULT_STORY_FORM,
            cast: [member],
            sequences: [{ number: 1, parent_act: 1, title: 'Opening' }],
            scenes: {
                '0': [{ number: '1.1', title: 'Dome', pov_character: 'Thomas Wagner', characters_present: ['Thomas Wagner'], setting: 'Observatory' }]
            }
        };

        const prosePrompt = buildProseContext({
            storyToUse: story as never,
            seq: 0,
            s: 0,
            scene: story.scenes['0'][0] as never,
            activeCast: [member] as never
        });
        expect(prosePrompt).toContain('Core Desire: Build a quiet, joyful life with his partner.');
        expect(prosePrompt).toContain('Immediate Pursuit: Calibrate the orbital reflector before sunset.');

        const scenePrompt = buildSceneSharedContext({
            story: story as never,
            seqIdx: 0,
            currentSequence: story.sequences[0] as never,
            currentSeqNum: 1,
            allNarrativeModes: NARRATIVE_MODES,
            lengthPlan: computeSequenceLengthPlan(story as never, 0),
            sequenceLoreBlock: ''
        });
        expect(scenePrompt).toContain(
            'Yearning: Build a quiet, joyful life with his partner. (Immediate Pursuit: Calibrate the orbital reflector before sunset.)'
        );

        const brief = characterBrief({
            member,
            scene: { setting: 'Observatory' },
            others: ['Julianna'],
            storyRegister: 'Genre: Romantic Space Opera\nTone & Atmosphere: Wonder and warmth'
        });
        expect(brief).toContain('What you want most: Build a quiet, joyful life with his partner.');
        expect(brief).toContain('What you are after right now: Calibrate the orbital reflector before sunset.');
        expect(brief).toContain('<story_register>');
        expect(SAFEGUARD_PROMPTS.characterLines).not.toContain('outweighs who you were before it');
        expect(SAFEGUARD_PROMPTS.characterLines).toContain('<story_register>');

        // Secret privacy: initial_core_desire is scrubbed just like core_desire
        const scrubbed = sanitizeActiveCast(
            [{ ...member, initial_core_desire: 'Hide the forged orbital passcodes from the council.' }],
            [{ status: 'hidden', truth: 'The forged orbital passcodes came from the council vault.', title: 'Passcodes' }]
        );
        expect(scrubbed[0].initial_core_desire).not.toContain('forged orbital passcodes');
    });

    it('PR 2: injects <story_register> into Archivist frozen prefix and Story So Far sequence/act compressors', async () => {
        const memory = createEmptyUnifiedMemory();
        const storyState: PipelineStory = {
            id: 's_reg',
            title: 'Luminous Orbit',
            concept: 'A tender romantic space opera.',
            core_thematic_argument: 'Curiosity opens doors fear keeps shut.',
            author_note: 'Buoyant Verne-like wonder.',
            style: { genre: 'Romantic Space Opera', mood: 'Warm, curious, kinetic' },
            cast: [{ id: 'c1', name: 'Thomas Wagner', role: 'Protagonist' }],
            acts: [{ number: 1, title: 'Arrival', act_mandate: 'Establish the dome.' }],
            sequences: [{ number: 1, parent_act: 1, title: 'First Signal' }],
            scenes: { '0': [{ number: '1.1', title: 'Dome', summary: 'Thomas decodes the chime.' }] },
            prose: { '0-0': 'Thomas tuned the brass receiver and smiled.' },
            story_memory: {
                scenes: { '0-0': { key: '0-0', seqIdx: 0, sceneIdx: 0, sceneNumber: '1.1', title: 'Dome', synopsis: 'Thomas decoded the chime.', updatedAt: 1 } },
                sequences: { '0': { seqIdx: 0, seqNumber: 1, title: 'First Signal', parentAct: 1, summary: 'Thomas decoded the first signal and invited Julianna inside.', updatedAt: 1 } },
                acts: {}
            }
        };

        const { frozenPrefix } = buildPostSceneFrozenPrefix({
            storyState,
            scene: { title: 'Dome', description: 'Decode chime' },
            memory,
            activeCast: [{ id: 'c1', name: 'Thomas Wagner', role: 'Protagonist' }],
            sceneCoord: '1.1',
            effectiveStoryDay: 1,
            isContinuous: false,
            settingId: null,
            proseText: 'Thomas tuned the brass receiver and smiled.'
        });
        expect(frozenPrefix).toContain('<story_register>');
        expect(frozenPrefix).toContain('Genre: Romantic Space Opera');
        expect(frozenPrefix).toContain('Author Direction: Buoyant Verne-like wonder.');

        const seqCalls: string[] = [];
        const seqAi = vi.fn<CallAiFn>(async (prompt) => {
            seqCalls.push(String(prompt));
            return `<response><compressed_sequence_summary>${'Thomas decoded the luminous signal with Julianna in the observatory. '.repeat(2)}</compressed_sequence_summary></response>`;
        });
        const ctxSeq = makeMinimalConceptCtx(seqAi).ctx;
        await compressCompletedSequence(ctxSeq, storyState, 0);
        expect(seqCalls[0]).toContain('<story_register>');
        expect(seqCalls[0]).toContain('Romantic Space Opera');

        const actCalls: string[] = [];
        const actAi = vi.fn<CallAiFn>(async (prompt) => {
            actCalls.push(String(prompt));
            return `<response><compressed_summary>${'Act 1 establishes the observatory community and opens the luminous contact signal. '.repeat(2)}</compressed_summary></response>`;
        });
        const ctxAct = makeMinimalConceptCtx(actAi).ctx;
        await compressCompletedAct(ctxAct, storyState, 1);
        expect(actCalls[0]).toContain('<story_register>');
        expect(actCalls[0]).toContain('Buoyant Verne-like wonder.');
    });

    it('PR 3: calibrates storyFormChooser, DEFAULT_STORY_FORM, story_circle, and early-act craft without grimdark defaults', () => {
        expect(STORY_FORM_PROMPTS.storyFormChooser).toContain('genre-blended romances');
        expect(STORY_FORM_PROMPTS.storyFormChooser).toContain('romantic space opera');
        expect(STORY_FORM_PROMPTS.storyFormChooser).toContain('<author_direction>');

        const defaultGuidance = DEFAULT_STORY_FORM.acts
            .flatMap((a) => [a.title, a.function, ...a.sequences.map((s) => `${s.title} ${s.guidance || ''}`)])
            .join(' ');
        expect(defaultGuidance).not.toMatch(/pyrrhic victories|tragic irony|understated devastation|bittersweet aftermath/i);
        expect(defaultGuidance).toContain('mixed or consequential wins');

        const storyCircleText = JSON.stringify(STORY_FORM_SEQUENCE_GUIDES.story_circle);
        expect(storyCircleText).not.toMatch(/under relentless pressure|deeper trap|moral or personal guardrails/i);
        expect(storyCircleText).toContain('genuine breakthrough');

        expect(NARRATIVE_ACTS.ACT_1.prompt).not.toContain('gravity of Act 1');
        expect(NARRATIVE_SEQUENCES.SEQUENCE_3.prompt).not.toContain('competent failure');
        expect(NARRATIVE_SEQUENCES.SEQUENCE_3.prompt).toContain('partial breakthrough');
        expect(NARRATIVE_SEQUENCES.SEQUENCE_4.prompt).not.toContain('maximum emotional drop');
        expect(NARRATIVE_SEQUENCES.SEQUENCE_4.prompt).toContain('sharp dramatic contrast');
    });

    it('PR 4: reframes Story Arc, Act, Sequence, and Bookends schemas around consequential trade-offs without dropping XML tags', () => {
        const arcPrompt = buildStoryArcGeneratorPrompt({
            concept: 'A tender romantic space opera.',
            heartOfTheDilemma: 'Solitude vs. curiosity.',
            arcLoreBlocks: '',
            pillarsBlock: '',
            style: { genre: 'Romantic Space Opera', mood: 'Wonder' },
            statusQuo: 'Quiet orbital dome.',
            castList: [{ id: 'c1', name: 'Thomas', role: 'Protagonist' }],
            authorNoteStory: { form: DEFAULT_STORY_FORM }
        });
        expect(arcPrompt).toContain('<collision_tradeoff>');
        expect(arcPrompt).not.toContain('forces a real compromise or crisis');
        expect(arcPrompt).not.toContain('psychological battle');

        const actFmt = actPlannerFormat(
            DEFAULT_STORY_FORM,
            [{ id: 'T1', name: 'Contact' }, { id: 'T2', name: 'Courtship' }],
            ['Thomas', 'Julianna']
        );
        expect(actFmt).toContain('<irreversible_cost>');
        expect(actFmt).toContain('<point_of_no_return>');
        expect(actFmt).not.toContain('creates a crisis');
        expect(actFmt).not.toContain('Irreversible loss or closed escape route');
        expect(actFmt).not.toContain('Permanent price paid');

        const seqFmt = sequencePlannerFormat(
            DEFAULT_STORY_FORM,
            null,
            [{ id: 'T1', name: 'Contact' }],
            ['Thomas', 'Julianna']
        );
        expect(seqFmt).toContain('<four_corner_movement>');
        expect(seqFmt).toContain('test or stretch the lead\'s default habit');

        expect(BOOKENDS_PROMPTS.bookendsDestination).toContain('one-way commitment, realization, or closed fallback');
    });

    it('PR 5: surfaces authorial voice to Scene Planner, fixes secret_tension NONE, adds WONDER_AND_DISCOVERY, and stops stress misfires', () => {
        const { toneXml } = formatSceneStoryFoundationXml({
            synthesized_authorial_persona: 'Buoyant Jules Verne & Adrian Tchaikovsky narrator.',
            genre_pacing_and_dialogue_rules: 'Pair crisp dialogue propulsion with moments of genuine wonder.',
            style: {
                mood: 'Lucid curiosity and warmth',
                writing_guide: '<syntactic_rhythm>Brisk luminous clauses.</syntactic_rhythm><thematic_lexicon>Optics and brass.</thematic_lexicon>'
            }
        });
        expect(toneXml).toContain('<authorial_persona>Buoyant Jules Verne &amp; Adrian Tchaikovsky narrator.</authorial_persona>');
        expect(toneXml).toContain('<pacing_and_dialogue_rules>Pair crisp dialogue propulsion with moments of genuine wonder.</pacing_and_dialogue_rules>');
        expect(toneXml).toContain('<prose_rhythm>Brisk luminous clauses. Optics and brass.</prose_rhythm>');

        const sceneFmt = scenePlannerFormat({
            seqNumber: 2,
            idealScenes: 4,
            floor: 3,
            rangeMin: 3,
            rangeMax: 5,
            threads: [{ id: 'T1', name: 'Contact' }],
            castNames: ['Thomas', 'Julianna']
        });
        expect(sceneFmt).toContain('<secret_tension>NONE | LOW | MODERATE | HIGH</secret_tension>');
        expect(sceneFmt).toContain('Shared Discovery');

        expect(NARRATIVE_MODES.WONDER_AND_DISCOVERY.category).toBe('Discovery & World');
        expect(NARRATIVE_MODES.GRAND_SCALE.prompt).not.toContain('trembling hand');
        expect(NARRATIVE_MODES.QUIET_SLICE_OF_LIFE.prompt).not.toContain('everything the characters have endured');
        expect(inferNarrativeModeForScene({ goal: 'Take decisive action on the telescope calibration' })).toBe('CRAFT_AND_PROCESS');
        expect(inferNarrativeModeForScene({ goal: 'Take decisive action on the harbor schedule' })).toBe('BASELINE_NEUTRAL');
        expect(inferNarrativeModeForScene({ goal: 'Map the alien nebula frequencies with wonder' })).toBe('WONDER_AND_DISCOVERY');

        expect(PROMPTS.writingAgent.length).toBeLessThanOrEqual(8500);
        expect(PROMPTS.writingAgent).toContain('governs emotional temperature even during high-stakes beats');
        expect(PROMPTS.writingReview).toContain('adaptable spoken seeds');
        expect(requiredTagsOf(PROMPTS.scenePlannerAgent)).toEqual([]);
        expect(requiredTagsOf(PROMPTS.sceneReview)).toEqual([]);
    });
});

