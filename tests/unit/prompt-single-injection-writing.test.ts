import { describe, expect, it, vi } from 'vitest';
import { compileActiveState } from '@/domain/continuity';
import { buildProseContext, writeSceneProse, type CallAiFn } from '@/pipeline';
import { executeLocalTool } from '@/services/llm';
import { countOccurrences, makeFixtureStory, makeRuntimeContext } from './helpers/promptSingleInjectionFixtures';

describe('prompt single-injection deduplication: writing & polish', () => {
    it('5. Writing Prompt (buildProseContext) injects each field once, removes duplicate relationship/event blocks, and preserves Continuity Auditor chronology', () => {
        const story = makeFixtureStory();
        const seqObj = story.sequences?.[1] as Record<string, unknown>;
        const scene = story.scenes?.['1']?.[0] as Record<string, unknown>;
        const prevScene = story.scenes?.['0']?.[0] as Record<string, unknown>;
        const activeCast = (story.cast || []).slice(0, 2);

        type ProseParams = NonNullable<Parameters<typeof buildProseContext>[0]>;
        const prompt = buildProseContext({
            storyToUse: story as ProseParams['storyToUse'],
            scene: scene as ProseParams['scene'],
            sequenceData: seqObj as ProseParams['sequenceData'],
            s: 0,
            seq: 1,
            activeCast: activeCast as ProseParams['activeCast'],
            previousScene: prevScene as ProseParams['previousScene'],
            previousSceneProseText: 'Nora knelt by the baseboard.'
        });

        expect(countOccurrences(prompt, 'FLAW_NORA_HOARDS_RECEIPTS')).toBe(1);
        expect(countOccurrences(prompt, 'DESIRE_NORA_SAVE_HOMESTEAD')).toBe(1);
        expect(countOccurrences(prompt, 'CADENCE_NORA_CLIPPED_ACCOUNTANT')).toBe(0);
        expect(countOccurrences(prompt, 'INTERVIEW_NORA_I_COUNT_EVERY_NAIL_TWICE_BEFORE_SLEEP')).toBe(1);
        expect(countOccurrences(prompt, 'REL_DYNAMIC_NORA_CALEB_GUARDED_TRUCE')).toBe(1);
        expect(countOccurrences(prompt, 'HIDDEN_TENSION_NORA_CALEB_UNPAID_BOND')).toBe(1);

        expect(prompt).not.toContain('<relationship_friction_matrix>');
        expect(prompt).toContain('<character_dynamics>');
        expect(prompt).not.toContain('<recent_event_chronology>');
        expect(prompt).not.toContain('Lingering Exit Hook from Prior Scene:');

        const auditState = compileActiveState(
            story as Parameters<typeof compileActiveState>[0],
            scene,
            activeCast as Parameters<typeof compileActiveState>[2],
            { sequence: 2, scene: 1, includeRecentEvents: true }
        );
        expect(auditState).toContain('<recent_event_chronology>');
        expect(auditState).toContain(
            'Nora Halstead and Caleb Halstead argued over the pantry floorboards'
        );
    });

    it('6. lookup_character_dossier retrieves dossiers for both activeCast and off-scene cast without vocal_cadence', async () => {
        const story = makeFixtureStory();
        const activeCast = (story.cast || []).slice(0, 2);

        const onScene = (await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Nora Halstead' },
            { story: story as never, activeCast, sequenceData: { number: 2 }, sceneNumber: 1 }
        )) as { ok?: boolean; dossier?: Record<string, unknown> };
        expect(onScene.ok).toBe(true);
        expect(onScene.dossier?.name).toBe('Nora Halstead');
        expect(JSON.stringify(onScene)).not.toContain('vocal_cadence');

        const offScene = (await executeLocalTool(
            'lookup_character_dossier',
            { character_name: 'Mira Solis' },
            { story: story as never, activeCast, sequenceData: { number: 2 }, sceneNumber: 1 }
        )) as { ok?: boolean; dossier?: Record<string, unknown> };
        expect(offScene.ok).toBe(true);
        expect(offScene.dossier?.name).toBe('Mira Solis');
        expect(JSON.stringify(offScene)).not.toContain('vocal_cadence');
    });

    it('7. Phase 4B Style Polish masks secret-vault phrases via sanitizeActiveCast + buildCanonicalInterviewsBlock', async () => {
        const story = makeFixtureStory();
        // Put the unrevealed secret inside Caleb's deep_profile and also verify mask replacement.
        const caleb = story.cast?.[1] as Record<string, unknown> & { details?: Record<string, unknown> };
        if (caleb?.details) {
            caleb.details.deep_profile =
                'PUBLIC_NOTE_BEFORE_SECRET. SECRET_SENTINEL_CALEB_SIGNED_THE_FORGED_LIEN_IN_OCTOBER.';
        }

        const longDraft = Array.from(
            { length: 45 },
            () => 'Nora held the brass lantern steady while saltwater lapped the lower cedar step.'
        ).join(' ');

        let capturedPolishPrompt = '';
        const callAI: CallAiFn = vi.fn(async (prompt, _sys, _json, label) => {
            if (String(label).includes('Style & Sensory Polish')) {
                capturedPolishPrompt = prompt;
                return `<polished_prose>${longDraft}</polished_prose>`;
            }
            return `<prose_text>${longDraft}</prose_text>`;
        });

        const ctx = makeRuntimeContext(story, callAI);
        await writeSceneProse(ctx, 1, 0, '', false, story);

        expect(capturedPolishPrompt).not.toBe('');
        expect(capturedPolishPrompt).not.toContain('SECRET_SENTINEL_CALEB_SIGNED_THE_FORGED_LIEN_IN_OCTOBER');
        expect(capturedPolishPrompt).toContain('PUBLIC_MASK_CALEB_JUST_A_CARPENTER_PASSING_THROUGH');
    });
});
