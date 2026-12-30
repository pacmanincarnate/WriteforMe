import { describe, expect, it } from 'vitest';
import { sanitizeAndAuditProseIntegrity, validateStructuralOutput } from '@/domain/validation';

describe('Prose POV-lock, multi-paragraph block deduplication, and truncated-line guards', () => {
    it('strips contiguous near-verbatim multi-paragraph duplicate blocks (A..C followed by A\'..C\')', () => {
        const pA = 'The internal processor is a labyrinth of scorched silicon and weeping electrolyte across the circuit board beneath her magnifying loupe.';
        const pB = 'She picks up a fine-tipped probe with the careful rhythm of a watchmaker weaving new bypass pathways around the dead logic zones.';
        const pC = 'The soldering iron hisses against the board and sends a thin wisp of acrid smoke rising toward the flickering workshop lamp above.';
        const pA2 = '    The internal processor is a labyrinth of scorched silicon and weeping electrolyte across the landscape of the circuit board beneath her magnifying loupe.';
        const pB2 = '    She picks up a fine-tipped probe with the careful rhythm of a watchmaker weaving new bypass pathways around the dead logic zones.';
        const pC2 = '    The soldering iron hisses against the board and sends a thin wisp of acrid smoke rising toward the flickering workshop lamp above.';
        const ending = 'Suddenly the power grid stops and the workshop plunges into stillness.';

        const combined = [pA, pB, pC, pA2, pB2, pC2, ending].join('\n\n');
        const audit = sanitizeAndAuditProseIntegrity(combined);

        expect(audit.removedDuplicateBlocks).toBe(1);
        expect(audit.prose.split(/\n\s*\n/)).toHaveLength(4);
        expect(audit.prose).toContain(ending);

        const val = validateStructuralOutput('Writing Agent', { prose: combined }, { slopConfig: { enableSlopAudit: false } } as never);
        expect(val.errors.some((e) => /duplicate paragraph/i.test(e))).toBe(true);
    });

    it('flags truncated paragraphs ending mid-contraction (e.g. "Daniel doesn\'")', () => {
        const prose = [
            'Emily checks the copper shielding along the workbench while Michael traces the relay map with his thumb.',
            "Daniel doesn'",
            '"We need to move before four," Michael says, folding the chart back into his coat pocket.'
        ].join('\n\n');

        const audit = sanitizeAndAuditProseIntegrity(prose);
        expect(audit.truncatedParagraphs).toBe(1);

        const val = validateStructuralOutput('Writing Agent', { prose }, { slopConfig: { enableSlopAudit: false } } as never);
        expect(val.errors.some((e) => /truncated paragraph/i.test(e))).toBe(true);
    });

    it('rejects Third-Person stories that flip into First-Person narrative while allowing First-Person inside dialogue', () => {
        const thirdPersonStory = { style: { pov: 'Third Person, Close', tense: 'Present Tense' } };
        const flippedProse =
            'We are huddled in the basement chamber beneath the tavern while the vents rattle above us. ' +
            'I rest my hand on the cold metal of the cylinder and watch my own reflection in the grease-stained workbench. ' +
            'I do not look at Michael when I answer, because my composure is already slipping and we have no margin left. ' +
            'Brandon looks at me across the crate, searching my face for the woman I used to be before our plan began. ' +
            'I grip my wrench tighter and feel our breaths synchronize as I prepare myself for the final run down the corridor. ' +
            'We know our time is short, and I step forward to carry my share of the risk before the alarms wake the street.';

        const badVal = validateStructuralOutput(
            'Writing Agent',
            { prose: flippedProse },
            { story: thirdPersonStory, slopConfig: { enableSlopAudit: false } } as never
        );
        expect(badVal.errors.some((e) => /POV violation.*Third Person/i.test(e))).toBe(true);

        const validThirdProse =
            'Emily rests her hand on the cold metal of the cylinder and watches her reflection in the grease-stained workbench. ' +
            '"I am not going to let my shop burn for your plan," she tells Michael, her voice flat and even. ' +
            'Brandon watches her from across the crate, clasping his hands between his knees while she checks the cooling conduit. ' +
            '"We have four hours left and I need my tools," she adds, setting her wrench beside the copper shielding. ' +
            'She straightens her shoulders, checks her apron pocket, and nods once to Daniel before he unlocks the sublevel hatch. ' +
            'Her footsteps echo down the iron stairwell as she follows them into the quiet passage beneath the relay station.';

        const okVal = validateStructuralOutput(
            'Writing Agent',
            { prose: validThirdProse },
            { story: thirdPersonStory, slopConfig: { enableSlopAudit: false } } as never
        );
        expect(okVal.errors.some((e) => /POV violation/i.test(e))).toBe(false);
    });

    it('rejects First-Person stories whose narrative flips completely into Third Person', () => {
        const firstPersonStory = { style: { pov: 'First Person', tense: 'Past Tense' } };
        const flippedToThird =
            'Emily stepped into the wet alleyway and checked her coat pocket for the brass key she had hidden there. ' +
            'She heard footsteps behind her, so she ducked behind a stack of crates and held her breath while the patrol passed. ' +
            'Her fingers trembled against her wrench as she waited for the searchlight to sweep past her hiding place. ' +
            'When the street went quiet, she slipped toward the harbor gate, keeping her shoulders low beneath the dripping eaves. ' +
            'She knew her friend was already waiting inside the tavern, and she hurried across the slick cobblestones to reach him before dawn. ' +
            'She pushed the heavy timber door open and scanned the dim room for his familiar coat.';

        const val = validateStructuralOutput(
            'Writing Agent',
            { prose: flippedToThird },
            { story: firstPersonStory, slopConfig: { enableSlopAudit: false } } as never
        );
        expect(val.errors.some((e) => /POV violation.*First Person/i.test(e))).toBe(true);
    });
});
