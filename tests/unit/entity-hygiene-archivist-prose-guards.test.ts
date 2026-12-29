import { describe, expect, it } from 'vitest';
import { syncWorldUpdateCast } from '@/domain/continuity/worldUpdateCastSync';
import { applyParsedEdits } from '@/domain/editing/surgicalEditApplier';
import { applyCascadingNameReplacements } from '@/domain/slop/nameAudit';
import { isCollectiveOrBackgroundName } from '@/domain/story/characterNameSanitizer';
import {
    parseWritingOutput,
    sanitizeAndAuditProseIntegrity
} from '@/domain/validation/proseQuality';
import { validateWritingAgentOutput } from '@/domain/validation/writingOutputValidator';
import { tryParseJsonWithSanitize } from '@/pipeline/postSceneVerify';

describe('PR 6: entity hygiene, Archivist JSON repair, and zero-LLM prose integrity guards', () => {
    it('expands unambiguous given-name and surname tokens in applyCascadingNameReplacements', () => {
        const text =
            "Julian Mercer closed the ledger. Julian's hand hovered over the brass bell while Mercer watched the rain, leaving Julianna untouched.";
        const replaced = applyCascadingNameReplacements(text, {
            'Julian Mercer': 'Arthur Hale'
        });
        expect(replaced).toBe(
            "Arthur Hale closed the ledger. Arthur's hand hovered over the brass bell while Hale watched the rain, leaving Julianna untouched."
        );
    });

    it('rejects collective/background group labels including The Mob and The Dockworkers from story.cast', () => {
        expect(isCollectiveOrBackgroundName('The Mob')).toBe(true);
        expect(isCollectiveOrBackgroundName('The Dockworkers')).toBe(true);
        expect(isCollectiveOrBackgroundName('A group of thugs')).toBe(true);
        expect(isCollectiveOrBackgroundName('The Sailors')).toBe(true);
        expect(isCollectiveOrBackgroundName('The Boss')).toBe(false);
        expect(isCollectiveOrBackgroundName('Arthur Hale')).toBe(false);

        const nextCast = syncWorldUpdateCast(
            { cast: [{ id: 'c1', name: 'Arthur Hale' }] },
            {
                new_characters: [
                    { name: 'The Mob', role: 'Antagonist' },
                    { name: 'The Dockworkers', role: 'Supporting' },
                    { name: 'Clara Benton', role: 'Supporting' }
                ]
            },
            '2.1'
        );
        expect(nextCast.map((c) => c.name)).toEqual(['Arthur Hale', 'Clara Benton']);
    });

    it('repairs unescaped interior double-quotes and raw newlines in Archivist JSON', () => {
        const brokenJson = `{
  "scene_synopsis": "Arthur said "not tonight" and locked the door.",
  "continuity_handoff": [
    "Arthur pocketed the "borrowed" brass key.
He stepped onto the pier."
  ],
}`;
        const parsed = tryParseJsonWithSanitize<{
            scene_synopsis: string;
            continuity_handoff: string[];
        }>(brokenJson);
        expect(parsed).not.toBeNull();
        expect(parsed?.scene_synopsis).toBe('Arthur said "not tonight" and locked the door.');
        expect(parsed?.continuity_handoff[0]).toContain('"borrowed" brass key.');
    });

    it('repairs mid-contraction linebreaks, removes consecutive duplicate paragraphs, and flags non-consecutive duplicates + aborted restarts', () => {
        const brokenProse = `Arthur couldn'\nt believe the harbor clock had stopped.\n\nThe rain hammered against the green canvas awning while Arthur counted the crates stacked beside the iron bollard.\n\nThe rain hammered against the green canvas awning while Arthur counted the crates stacked beside the iron bollard.`;
        const cleaned = parseWritingOutput(`<prose_text>${brokenProse}</prose_text>`).prose;
        expect(cleaned).toContain("couldn't believe");
        expect(cleaned.split('The rain hammered').length - 1).toBe(1);

        const audit = sanitizeAndAuditProseIntegrity(
            'Arthur reached for the lantern—\nArthur reached for the lantern on the shelf.\n\n' +
                'The salt wind rattled every loose shutter along the pier while the ferry horn echoed through the fog.\n\n' +
                'Nora checked her watch.\n\n' +
                'The salt wind rattled every loose shutter along the pier while the ferry horn echoed through the fog.'
        );
        expect(audit.abortedSentenceRestarts).toBe(1);
        expect(audit.nonConsecutiveDuplicateParagraphs).toBe(1);

        const errors: string[] = [];
        const warnings: string[] = [];
        validateWritingAgentOutput(
            {
                prose:
                    'The salt wind rattled every loose shutter along the pier while the ferry horn echoed through the fog.\n\n' +
                    'Nora checked her watch.\n\n' +
                    'The salt wind rattled every loose shutter along the pier while the ferry horn echoed through the fog.'
            },
            null,
            {},
            errors,
            warnings
        );
        expect(errors.some((e) => e.includes('verbatim duplicate paragraph'))).toBe(true);
    });

    it('rejects surgical patches that introduce malformed internal apostrophes while allowing valid contractions', () => {
        const original = 'Arthur stepped through the door and waited for the call.';
        const badReport = applyParsedEdits(original, [
            {
                index: 0,
                type: 'search_replace',
                search: 'through the door and waited for the call.',
                replace: "through the do'or and waited for the ca'll."
            }
        ]);
        expect(badReport.applied).toHaveLength(0);
        expect(badReport.failed[0].reason).toContain('malformed internal apostrophe');
        expect(badReport.text).toBe(original);

        const goodReport = applyParsedEdits(original, [
            {
                index: 0,
                type: 'search_replace',
                search: 'waited for the call.',
                replace: "didn't wait for the call."
            }
        ]);
        expect(goodReport.applied).toHaveLength(1);
        expect(goodReport.text).toContain("didn't wait");
    });
});
