import { describe, expect, it, vi } from 'vitest';
import { characterBrief } from '@/domain/cast';
import { cacheOrderProblems, CACHE_POINT } from '@/domain/prompt/cacheLayout';
import { DEFAULT_STORY_FORM } from '@/config/storyForms';
import { buildSequenceSharedContext } from '@/domain/story';
import { buildSceneSharedContext } from '@/domain/story/scenePromptContext';
import { gatherCharacterLines } from '@/pipeline/characterLinesPipeline';
import type { PipelineRuntimeContext } from '@/pipeline/context';
import { recoverTier01CharacterBriefs } from '@/pipeline/initStoryConceptPrompt';
import { buildProseContext } from '@/pipeline/proseContext';
import { BOOKENDS_PROMPTS, buildWritingSystemPrompt, PROMPTS, SAFEGUARD_PROMPTS } from '@/prompts';
import { normalizeFeatureOptions, useFeatureOptionsStore } from '@/stores';

describe('Author Note Priority & Enforcement (Items 1-4)', () => {
    const sampleStory = {
        id: 'story_an_1',
        title: 'Winter Pier',
        concept: 'A dock inspector uncovers forged manifests.',
        author_note: 'Keep every confrontation dry, terse, and grounded in physical labor.',
        strict_anti_patterns: 'Avoid melodrama.',
        style: { genre: 'Noir', tone: 'Spare', pov: 'Third Person Limited', tense: 'Past' },
        story_so_far: 'Mara arrived at Pier 4.',
        world_primer: 'Harbor rules.',
        cast: [
            { id: 'c1', name: 'Mara Vance', role: 'Protagonist', corner_role: 'MAIN_CHARACTER', core_flaw: 'Distrust', core_desire: 'Truth' },
            { id: 'c2', name: 'Dov Hale', role: 'Foil', corner_role: 'THE_CHALLENGER', core_flaw: 'Pride', core_desire: 'Safety' }
        ],
        acts: [{ number: 1, title: 'Act 1', act_mandate: 'Establish the pier.' }],
        sequences: [{ number: 1, parent_act: 1, title: 'Seq 1', description: 'Opening.' }],
        scenes: {
            '0': [
                {
                    number: 1,
                    title: 'Morning Ledger',
                    pov_character: 'Mara Vance',
                    objective: 'Check the manifest.',
                    characters_present: ['Mara Vance', 'Dov Hale']
                }
            ]
        },
        threads: [{ id: 'T1', name: 'Manifests', description: 'Forged cargo.' }],
        relationships: {},
        lore: [],
        secret_vault: [],
        form: DEFAULT_STORY_FORM
    };

    it('puts <author_note> first inside <story_boundaries> and echoes it inside <writing_anchor> before CACHE_POINT', () => {
        const prosePrompt = buildProseContext({
            storyToUse: sampleStory as never,
            seq: 0,
            s: 0,
            activeCast: sampleStory.cast as never
        });

        expect(cacheOrderProblems(prosePrompt)).toEqual([]);
        const noteIdx = prosePrompt.indexOf('<author_note>');
        const avoidIdx = prosePrompt.indexOf('<avoid>');
        expect(noteIdx).toBeGreaterThan(-1);
        expect(avoidIdx).toBeGreaterThan(-1);
        expect(noteIdx).toBeLessThan(avoidIdx);

        const anchorStart = prosePrompt.indexOf('<writing_anchor>');
        const cacheIdx = prosePrompt.indexOf(CACHE_POINT);
        expect(anchorStart).toBeGreaterThan(-1);
        expect(cacheIdx).toBeGreaterThan(anchorStart);
        const anchorSlice = prosePrompt.slice(anchorStart, cacheIdx);
        expect(anchorSlice).toContain(
            "Author's Priority Mandate (overrides defaults): Keep every confrontation dry, terse, and grounded in physical labor."
        );

        const seqPrompt = buildSequenceSharedContext({
            story: sampleStory as never,
            batch: { from: 1, to: 4 }
        });
        expect(seqPrompt.indexOf('<author_note>')).toBeGreaterThan(-1);
        expect(seqPrompt.indexOf('<author_note>')).toBeLessThan(seqPrompt.indexOf('<avoid>'));

        const scenePrompt = buildSceneSharedContext({
            story: sampleStory as never,
            seqIdx: 0,
            currentSequence: sampleStory.sequences[0] as never,
            currentSeqNum: 1,
            allNarrativeModes: {},
            lengthPlan: {
                idealScenes: 5,
                rangeMin: 3,
                rangeMax: 6,
                sceneWordMin: 1100,
                sceneWordMax: 1900,
                sceneWordTarget: 1500,
                sceneRegister: { name: 'MEASURED', directive: 'Measured.' }
            } as never,
            sequenceLoreBlock: ''
        });
        expect(scenePrompt.indexOf('<author_note>')).toBeGreaterThan(-1);
        expect(scenePrompt.indexOf('<author_note>')).toBeLessThan(scenePrompt.indexOf('<avoid>'));
    });

    it('enforces <author_note> in system prompts, reviewers, surgical editors, and bookends', () => {
        expect(buildWritingSystemPrompt({ isAudioDrama: false })).toContain('Honor <author_note> Above Defaults');
        expect(buildWritingSystemPrompt({ isAudioDrama: true })).toContain('Honor <author_note> Above Defaults');

        expect(PROMPTS.writingReview).toContain("Author's Note & Story Boundaries Compliance");
        expect(PROMPTS.writingReviewRelaxed).toContain('<author_note>');
        expect(PROMPTS.styleAndSensoryPolish).toContain('<author_note>');
        expect(PROMPTS.audioDramaWritingReview).toContain("Author's Note & Story Boundaries Compliance");
        expect(PROMPTS.sceneReview).toContain('contradict <author_note>');
        expect(PROMPTS.sequenceReview).toContain('<author_note>');
        expect(PROMPTS.actReview).toContain('<author_note>');
        expect(PROMPTS.arcReview).toContain('<author_note>');
        expect(PROMPTS.surgicalEditorProse).toContain('<author_note>');
        expect(PROMPTS.audioDramaSurgicalEditorProse).toContain('<author_note>');
        expect(PROMPTS.surgicalEditorStructural).toContain('<author_note>');

        expect(BOOKENDS_PROMPTS.bookendsDestination).toContain('<author_note>');
        expect(BOOKENDS_PROMPTS.bookendsSpine).toContain('<author_note>');
        expect(SAFEGUARD_PROMPTS.characterLines).toContain('<author_note>');
    });

    it('passes <author_note> to Character Lines and Tier 0.1 Cast Recovery when non-empty', async () => {
        const withNote = characterBrief({
            member: sampleStory.cast[0],
            scene: sampleStory.scenes['0'][0],
            others: ['Dov Hale'],
            views: {},
            authorNote: sampleStory.author_note
        });
        expect(withNote).toContain(`<author_note>\n${sampleStory.author_note}\n</author_note>`);

        const withoutNote = characterBrief({
            member: sampleStory.cast[0],
            scene: sampleStory.scenes['0'][0],
            others: ['Dov Hale'],
            views: {}
        });
        expect(withoutNote).not.toContain('<author_note>');

        const prevOpts = useFeatureOptionsStore.getState().options;
        useFeatureOptionsStore.setState({
            options: normalizeFeatureOptions({ ...prevOpts, characterLines: 'all' })
        });
        try {
            const seenPrompts: string[] = [];
            const ctx = {
                setLoadingStep: vi.fn(),
                callAI: vi.fn(async (prompt: string) => {
                    seenPrompts.push(prompt);
                    return '<wants>Check the manifest.</wants><line>Show me the sheet.</line>';
                })
            } as unknown as PipelineRuntimeContext;

            await gatherCharacterLines(ctx, {
                story: sampleStory as never,
                scene: sampleStory.scenes['0'][0],
                seq: 0,
                s: 0,
                scenesInSequence: 1,
                sequenceNumber: 1,
                activeCast: sampleStory.cast as never
            });
            expect(seenPrompts.length).toBe(2);
            expect(seenPrompts[0]).toContain(sampleStory.author_note);

            seenPrompts.length = 0;
            await recoverTier01CharacterBriefs({
                ctx,
                conceptToUse: sampleStory.concept,
                authorNote: sampleStory.author_note,
                heartOfTheDilemma: 'Duty vs trust',
                statusQuo: 'Pier 4 at dawn.',
                genre: 'Noir',
                toneAtmosphere: 'Spare',
                seriesReturningCast: []
            });
            expect(seenPrompts[0]).toContain(`<author_note>\n${sampleStory.author_note}\n</author_note>`);
        } finally {
            useFeatureOptionsStore.setState({ options: prevOpts });
        }
    });
});
