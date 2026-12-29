import { describe, expect, it, vi } from 'vitest';
import { runTier01ConceptCall } from '@/pipeline/initStoryConceptPrompt';
import type { PipelineRuntimeContext, PipelineStory } from '@/pipeline';
import { PROMPTS } from '@/prompts';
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
        logPipelineValidation: () => {},
        callAI
    } as unknown as PipelineRuntimeContext;
    return { ctx, story };
}

describe('Tonal calibration & anti-dread pipeline guards', () => {
    it('PR 1: Tier 0.1 prompts balance pacing contrast, full-spectrum physicality, and romantic pairing fidelity without banning rest', async () => {
        expect(requiredTagsOf(PROMPTS.conceptualDevelopment)).toEqual([]);
        expect(PROMPTS.conceptualDevelopment).toContain('full human register');
        expect(PROMPTS.conceptualDevelopment).toContain('relationally available');
        expect(PROMPTS.conceptualDevelopment).toContain('artificial menace into moments of rest');

        let capturedPrompt = '';
        const callAI = vi.fn(async (prompt: string) => {
            capturedPrompt = prompt;
            return '<response><character_briefs></character_briefs></response>';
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

        expect(capturedPrompt).not.toContain('never add pacing cool-downs');
        expect(capturedPrompt).toContain('earned moments of wonder, warmth, humor, or breathing room');
        expect(capturedPrompt).toContain('ROMANCE & PAIRING FIDELITY');
        expect(capturedPrompt).toContain('full-spectrum emotional physicality');
    });
});
