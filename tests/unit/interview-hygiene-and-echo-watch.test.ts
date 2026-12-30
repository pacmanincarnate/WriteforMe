import { describe, expect, it } from 'vitest';
import {
    auditInterviewQuality,
    buildOverusedWordingBlock,
    detectInterviewEchoesInProse
} from '@/domain/slop';
import { buildCanonicalInterviewsBlock } from '@/pipeline/proseCastBlocks';
import { PROMPTS } from '@/prompts';

describe('PR 5: full interview hygiene, fresh voice embodiment, and interview-to-prose echo watch', () => {
    it('flags internal 4+ word repetition in interviews while passing clean voice-driven transcripts', () => {
        const cleanInterview =
            '"Look, I open the bakery at five because the ovens take an hour to settle, and nobody else in this neighborhood remembers to grease the rye tins properly. My sister thinks I fuss too much over flour moisture, which is rich coming from someone who irons her aprons before a rainstorm. When the bells ring at seven, I pour myself a short espresso and listen to the delivery trucks rattle past the corner."';
        expect(auditInterviewQuality(cleanInterview).clean).toBe(true);

        const repetitiveInterview = [
            '"I always keep the brass compass spinning in my pocket whenever the weather turns sour."',
            '"Even at breakfast, I keep the brass compass spinning in my pocket while counting invoices."',
            '"Before stepping onto the ferry, I keep the brass compass spinning in my pocket and watch the pier."'
        ].join(' ');
        const audit = auditInterviewQuality(repetitiveInterview);
        expect(audit.clean).toBe(false);
        expect(audit.repeatedPhrases.some((p) => p.includes('brass compass spinning'))).toBe(true);
    });

    it('detects verbatim 4-6 word interview echoes in recent prose and injects them into <overused_wording>', () => {
        const interview =
            '"My grandmother always told me a cracked porcelain teacup still holds hot tea if you stop shaking your hands."';
        const echoingScene =
            'Elena stared at the counter and muttered that a cracked porcelain teacup still holds hot tea when the shop fell quiet.';
        const freshScene =
            'Elena set two mugs beside the register and let the steam fog her glasses while the rain drummed on the awning.';

        const echoes = detectInterviewEchoesInProse([interview], [echoingScene]);
        expect(echoes.length).toBeGreaterThan(0);
        expect(echoes[0]).toContain('cracked porcelain teacup');

        expect(detectInterviewEchoesInProse([interview], [freshScene])).toEqual([]);

        const block = buildOverusedWordingBlock({
            recentSceneTexts: [echoingScene],
            interviewTexts: [interview]
        });
        expect(block).toContain('Already-echoed interview phrasing');
        expect(block).toContain('cracked porcelain teacup');
    });

    it('preserves 100% full character interviews while adding fresh-phrasing voice embodiment guidance', () => {
        const longInterview = 'A'.repeat(1200) + ' distinctive voice marker at the very end.';
        const block = buildCanonicalInterviewsBlock(
            [
                {
                    name: 'Elena Vance',
                    details: { deep_profile: longInterview }
                }
            ],
            { povName: 'Elena Vance', povMode: 'close_third' }
        );
        expect(block).toContain(longInterview);
        expect(block).toContain('fresh phrasing for this scene rather than copying metaphors or lines verbatim');
        expect(PROMPTS.writingAgent).toContain('embody their voice in fresh phrasing');
        expect(PROMPTS.writingAgent.length).toBeLessThanOrEqual(8500);
    });
});
