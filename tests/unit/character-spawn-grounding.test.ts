import { describe, expect, it, vi } from 'vitest';
import { sanitizeInterviewTranscript } from '@/domain/cast';
import { getCharacterDetails } from '@/pipeline/continuityCharacterSpawn';
import type { PipelineRuntimeContext } from '@/pipeline/context';

describe('Phase 3: Dynamic Character Spawn Grounding', () => {
    it('strips stray </comment> and XML tags in sanitizeInterviewTranscript', () => {
        const raw =
            'I am sixty-one, retired after thirty-one years out of Wyckoff.</comment>\n\n"Colleen sent it back."';
        const cleaned = sanitizeInterviewTranscript(raw);
        expect(cleaned).not.toContain('</comment>');
        expect(cleaned).toContain('sixty-one');
        expect(cleaned).toContain('"Colleen sent it back."');
    });

    it('inherits character_arcs, includes name-matched lore, normalizes <bullet> facts, and synthesizes age-aware voice', async () => {
        const callAI = vi.fn(async (prompt: string) => {
            expect(prompt).toContain('<core_flaw>Wanting things is how you end up alone.</core_flaw>');
            expect(prompt).toContain('<core_desire>He wants to be useful without needing anything back.</core_desire>');
            expect(prompt).toContain("Roy White's Residence and Routine");
            expect(prompt).toContain('sixty-one');
            return `<response>
  <character_registry>
    <id>C_Roy_White</id>
    <name>Roy White</name>
    <first_person_interview>I retired at sixty-one after thirty-one years.</comment> "Good morning."</first_person_interview>
    <canonical_facts><bullet>Roy White is 61, retired four years.</bullet><bullet>Lives four houses down on the corner.</bullet></canonical_facts>
    <core_yearning>To stay useful to the block without ever admitting he is lonely.</core_yearning>
  </character_registry>
</response>`;
        });

        const story = {
            concept: 'Domestic suspense in Midland Park.',
            status_quo: 'Quiet dead-end street.',
            cast: [
                {
                    id: 'C_dyn_roy_white',
                    name: 'Roy White',
                    role: 'Supporting Character',
                    core_flaw: 'Unspecified flaw',
                    core_desire: 'Unspecified desire'
                }
            ],
            character_arcs: [
                {
                    char_id: 'Roy White',
                    lie_believed: 'Wanting things is how you end up alone.',
                    truth_needed: 'He wants to be useful without needing anything back.'
                }
            ],
            lore: [
                {
                    topic: "Geography: Roy White's Residence and Routine",
                    detail: 'Roy White is sixty-one years old and lives four houses down from the Petersons.'
                }
            ],
            relationships: {}
        };

        const ctx = {
            getStory: () => story,
            setStory: vi.fn(),
            setLoadingStep: vi.fn(),
            retrieveContext: vi.fn(async () => []),
            callAI
        } as unknown as PipelineRuntimeContext;

        const mutableCast = [...story.cast] as Array<Record<string, unknown>>;
        const profile = await getCharacterDetails(ctx, 'Roy White', mutableCast as never);

        expect(profile).not.toContain('</comment>');
        const roy = mutableCast[0] as Record<string, unknown>;
        expect(roy.core_flaw).toBe('Wanting things is how you end up alone.');
        expect(roy.core_desire).toBe('To stay useful to the block without ever admitting he is lonely.');

        const details = roy.details as Record<string, unknown>;
        expect(String(details.history)).not.toContain('<bullet>');
        expect(String(details.history)).toContain('- Roy White is 61, retired four years.');
        expect(String(roy.vocal_cadence).toLowerCase()).not.toContain('twenties');
    });
});
