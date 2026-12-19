import { describe, expect, it } from 'vitest';
import {
    AUDIO_DRAMA_SURGICAL_MANDATE,
    AUDIO_DRAMA_SYNTAX_CONTRACT_CARD,
    PROMPTS,
    STRUCTURAL_EDIT_PROTOCOL,
    SURGICAL_EDIT_PROTOCOL,
    buildWritingSystemPrompt,
    getSurgicalPromptForMode,
    stripNarrativeLensSchemaLine
} from '@/prompts';
import { requiredTagsOf } from '@/prompts/overrides';

describe('Prompt Registry & Protocol Builders', () => {
    it('exports all 63 canonical prompt keys with non-empty strings', () => {
        const keys = Object.keys(PROMPTS);
        expect(keys).toHaveLength(63);
        for (const key of keys) {
            const val = PROMPTS[key as keyof typeof PROMPTS];
            expect(typeof val).toBe('string');
            expect(val.trim().length).toBeGreaterThan(20);
        }
    });

    it('preserves all legacy aliases and mode-specific writing system prompts', () => {
        expect(PROMPTS.storySoFarAgent).toBe(PROMPTS.sequenceCompressorAgent);
        expect(PROMPTS.sequenceCompressorAgent).toContain('<compressed_sequence_summary>');
        expect(PROMPTS.writing).toBe(PROMPTS.writingAgent);
        expect(PROMPTS.characterDeveloper).toBe(PROMPTS.characterDevelopment);
        expect(PROMPTS.storyArcPlanner).toBe(PROMPTS.storyArc);
        expect(PROMPTS.actDivisionPlanner).toBe(PROMPTS.actAgent);
        expect(PROMPTS.sequencePlanner).toBe(PROMPTS.sequenceAgent);
        expect(PROMPTS.sceneRosterPlanner).toBe(PROMPTS.scenePlannerAgent);
        expect(PROMPTS.sceneRosterAgent).toBe(PROMPTS.scenePlannerAgent);
        expect(PROMPTS.sceneRosterReview).toBe(PROMPTS.sceneReview);
        expect(PROMPTS.sceneExpanderAgent).toBe(PROMPTS.scenePlannerAgent);
        expect(PROMPTS.sceneExpanderReview).toBe(PROMPTS.sceneReview);
        expect(PROMPTS.surgicalEditorSceneExpansion).toBe(PROMPTS.surgicalEditorStructural);
        expect(PROMPTS.surgicalMRUChoreographer).toBe(PROMPTS.surgicalEditorStructural);
        expect(PROMPTS.editorialInvestigatorAgent).toBe(PROMPTS.editorialTribunalAgent);
        expect(requiredTagsOf(PROMPTS.scenePlannerAgent)).toEqual([]);
        expect(requiredTagsOf(PROMPTS.sceneReview)).toEqual([]);

        const proseSys = buildWritingSystemPrompt({ isAudioDrama: false });
        const dramaSys = buildWritingSystemPrompt({ isAudioDrama: true });
        expect(proseSys).toContain('<prose_text>');
        expect(dramaSys).not.toContain('CONVERSATIONAL COLLISION');
        expect(PROMPTS.audioDramaWritingAgent).toContain(PROMPTS.audioDramaWritingModifier);
    });

    it('exposes protocols, audio drama surgical wrapping, and lens schema stripping', () => {
        expect(SURGICAL_EDIT_PROTOCOL).toContain('<edits>');
        expect(STRUCTURAL_EDIT_PROTOCOL).toContain('<structural_edit>');
        expect(AUDIO_DRAMA_SYNTAX_CONTRACT_CARD).toContain('<audio_drama_syntax_contract>');

        const wrapped = getSurgicalPromptForMode('BASE', true);
        expect(wrapped).toContain(AUDIO_DRAMA_SURGICAL_MANDATE);
        expect(getSurgicalPromptForMode('BASE', false)).toBe('BASE');

        const stripped = stripNarrativeLensSchemaLine(
            '- <foo>: a\n- <story_position>: x\n- <scene_style>: b\n- <bar>: c'
        );
        expect(stripped).not.toContain('<scene_style>');
        expect(stripped).toContain('<story_position>');
        expect(stripped).toContain('<foo>');
        expect(stripped).toContain('<bar>');

        expect(PROMPTS.writingAgent).toContain('<story_position>');
        expect(PROMPTS.writingAgent).toContain('<scene_style>');
        expect(PROMPTS.audioDramaWritingAgent).toContain('<story_position>');
        expect(PROMPTS.audioDramaWritingAgent).toContain('<scene_style>');
        expect(PROMPTS.writingReview).toContain('<story_position>');
        expect(PROMPTS.writingReview).toContain('<scene_style>');
        expect(PROMPTS.writingReviewRelaxed).toContain('<story_position>');
        expect(PROMPTS.writingReviewRelaxed).toContain('<scene_style>');
        expect(PROMPTS.styleAndSensoryPolish).toContain('<story_position>');
        expect(PROMPTS.styleAndSensoryPolish).toContain('<scene_style>');
        expect(PROMPTS.scenePlannerAgent).toContain('<active_act_function>');
        expect(PROMPTS.scenePlannerAgent).toContain('<active_sequence_craft>');
        expect(PROMPTS.sceneReview).toContain('<active_act_function>');
        expect(PROMPTS.sceneReview).toContain('<active_sequence_craft>');
        expect(PROMPTS.actAgent).toContain('<act_function_craft_guide>');
        expect(PROMPTS.actReview).toContain('<act_function_craft_guide>');
        expect(PROMPTS.sequenceAgent).toContain('<sequence_form_guide>');
        expect(PROMPTS.sequenceReview).toContain('<sequence_form_guide>');

        const strippedWriting = stripNarrativeLensSchemaLine(PROMPTS.writingAgent);
        expect(strippedWriting).not.toContain('- <scene_style>:');
        expect(strippedWriting).toContain('<story_position>');
    });
});
