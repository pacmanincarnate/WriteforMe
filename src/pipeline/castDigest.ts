/**
 * @module pipeline/castDigest
 * Condenses the story events of characters who have gathered enough new ones. Runs after a scene
 * is filed, beside the Story So Far compressors. See docs/CHARACTER_HISTORY.md.
 */

import { CAST_DIGEST } from '@/config';
import { applyEventsDigest, castDueForDigest, eventsDigestOf, undigestedEvents } from '@/domain/cast';
import { PROMPTS } from '@/prompts';
import type { CastMember, CastTimelineEntry } from '@/types';
import { countWords, decodeXmlEntities, extractTag } from '@/utils';
import { asArray, type PipelineRuntimeContext, type PipelineStory } from './context';
import { runAgentWithEscalation } from './escalation';

async function writeRecord(
    ctx: PipelineRuntimeContext,
    member: CastMember,
    events: ReadonlyArray<CastTimelineEntry>,
    isAutopilot: boolean
): Promise<string> {
    const promptBody = `
<character>${member.name}</character>

<record_so_far>
${eventsDigestOf(member.details)?.text || ''}
</record_so_far>

<new_events>
${events.map((e) => `- Scene ${e.coord}: ${e.text.trim()}`).join('\n')}
</new_events>
`;
    const res = await runAgentWithEscalation<{ record: string }>(ctx, {
        tierName: 'Character Record Keeper',
        isAutopilot,
        generatorPromptFn: () => promptBody,
        systemPrompt: PROMPTS.castEventsDigestAgent,
        parserFn: (raw) => {
            const rawStr = String(raw || '');
            return { record: decodeXmlEntities(extractTag(rawStr, 'character_record') || '').trim() };
        },
        validateFn: (data) => {
            if (data.record.length < 40) {
                return { valid: false, errors: ['Character record is missing or too short.'] };
            }
            if (countWords(data.record) > CAST_DIGEST.maxWords) {
                return { valid: false, errors: [`Character record is over ${CAST_DIGEST.maxWords} words; tighten to 70-130.`] };
            }
            return { valid: true };
        },
        modelSize: 'review',
        spawningContext: `${member.name}: story events`
    });
    return res?.parsedData?.record || '';
}

/**
 * Condenses the story events of up to `CAST_DIGEST.perScene` characters that are due, and returns
 * the story with their records updated. A failed call leaves that character as they were; the
 * events are still listed in full and the next scene tries again.
 */
export async function condenseDueCastEvents(
    ctx: PipelineRuntimeContext,
    story: PipelineStory,
    isAutopilot = false
): Promise<PipelineStory> {
    const cast = asArray<CastMember>(story.cast);
    const due = castDueForDigest(cast);
    if (due.length === 0) return story;

    const written = new Map<string, { text: string; covered: CastTimelineEntry[] }>();
    for (const name of due) {
        const member = cast.find((c) => c.name === name);
        if (!member) continue;
        const covered = undigestedEvents(member.details);
        try {
            ctx.setLoadingStep?.(`Condensing ${name}'s story so far...`);
            const text = await writeRecord(ctx, member, covered, isAutopilot);
            if (text) written.set(name, { text, covered });
        } catch (err) {
            console.warn(`[condenseDueCastEvents] Skipped ${name}:`, err);
        }
    }
    if (written.size === 0) return story;

    const apply = (members: CastMember[]): CastMember[] =>
        members.map((c) => {
            const done = written.get(c.name);
            return done ? { ...c, details: applyEventsDigest(c.details, done.text, done.covered) } : c;
        });

    const committed = ctx.setStory((prev) => ({ ...prev, cast: apply(asArray<CastMember>(prev.cast)) }));
    return { ...story, ...committed, cast: apply(cast) };
}
