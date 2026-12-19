/**
 * @module pipeline/performanceSheetPipeline
 * Full-Cast Novel: one model call per scene that names the speaker of each quoted line the
 * prose leaves open and gives every line a delivery note. The call is handed the scene with
 * its quotes numbered and answers with numbers, names and notes only, so it has no way to
 * change the prose. A failed call leaves the rule-based speakers in place; it never stops a
 * scene from being written or voiced.
 */

import {
    assignSpeakersByRules,
    getVoiceDescriptionForCharacter,
    isFullCastStory,
    mergeSheetLines,
    numberedSceneForTagger,
    parseTaggerAnswer,
    splitProseIntoSpans,
    type AudioStoryLike,
    type PerformanceSheet,
    type SheetCastMember,
    type VoiceCastMember
} from '@/domain/audio';
import { SAFEGUARD_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import { escapeXml } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    extractErrorMessage,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';

export interface PerformanceTagResult {
    sheet: PerformanceSheet;
    quotes: number;
    voiced: number;
    /** False when the model call failed and only the rules were used. */
    tagged: boolean;
}

/** Builds a scene's performance sheet: rules first, then the tagger's answer laid over them. */
export async function tagScenePerformance(
    ctx: PipelineRuntimeContext,
    {
        proseText,
        story,
        seq,
        s
    }: { proseText: string; story: PipelineStory; seq: number; s: number }
): Promise<PerformanceTagResult | null> {
    const cast = asArray<SheetCastMember>(story.cast).filter(
        (member) => member && asString(member.name) && asString(member.name).toLowerCase() !== 'narrator'
    );
    const spans = splitProseIntoSpans(proseText);
    const quotes = spans.filter((span) => span.kind === 'quote');
    if (quotes.length === 0 || cast.length === 0) return null;

    const rules = assignSpeakersByRules(spans, cast);
    const mentioned = cast.filter((member) => {
        const first = asString(member.name).split(/\s+/)[0];
        return first && proseText.toLowerCase().includes(first.toLowerCase());
    });
    const listed = mentioned.length > 0 ? mentioned : cast;
    const castBlock = listed
        .map((member) => {
            const voice = getVoiceDescriptionForCharacter(
                member as VoiceCastMember,
                story as unknown as AudioStoryLike
            );
            return `<character name="${escapeXml(asString(member.name))}">${escapeXml(asString(voice))}</character>`;
        })
        .join('\n');
    const known = quotes
        .map((quote, idx) => {
            const line = quote.key ? rules[quote.key] : undefined;
            return line?.firm ? `L${idx + 1} | ${line.speaker}` : '';
        })
        .filter(Boolean)
        .join('\n');

    const prompt = `<cast>
${castBlock}
</cast>

<already_known>
${known || 'None.'}
</already_known>

<scene>
${numberedSceneForTagger(spans)}
</scene>

Return one row for each of the ${quotes.length} numbered lines.`;

    let lines = rules;
    let tagged = false;
    try {
        const answer = await ctx.callAI(
            prompt,
            SAFEGUARD_PROMPTS.performanceTagger,
            false,
            `Performance Tagger (Scene ${seq + 1}.${s + 1})`,
            'prose'
        );
        const model = parseTaggerAnswer(asString(answer), spans, cast);
        if (Object.keys(model).length > 0) {
            lines = mergeSheetLines(rules, model);
            tagged = true;
        }
    } catch (err) {
        if (isModelStop(err)) throw err;
        console.warn('[Performance Tagger] No answer; keeping the speakers the prose names:', err);
    }

    const voiced = quotes.filter((quote) => quote.key && lines[quote.key]?.speaker).length;
    return { sheet: { version: 1, lines }, quotes: quotes.length, voiced, tagged };
}

/** Writer menu action: tag one existing scene of a Full-Cast Novel and store its sheet. */
export async function handleTagScenePerformance(
    ctx: PipelineRuntimeContext,
    seq: number,
    s: number
): Promise<void> {
    const liveStory = ctx.getStory();
    if (!liveStory || !isFullCastStory(liveStory)) return;
    const sId = `${seq}-${s}`;
    const entry = asRecord(liveStory.prose)[sId];
    const rec = asOptionalRecord(entry);
    const proseText = typeof entry === 'string' ? entry : asString(rec?.final || rec?.draft);
    if (!proseText || proseText.trim().length < 80) {
        ctx.showToast('Write the scene first, then direct its voices.', 'info');
        return;
    }

    ctx.setIsDirectingVoices?.(true);
    ctx.setLoadingStep(`Casting the lines of Sequence ${seq + 1}, Scene ${s + 1}...`);
    try {
        const result = await tagScenePerformance(ctx, { proseText, story: liveStory, seq, s });
        if (!result) {
            ctx.showToast('This scene has no spoken lines to cast.', 'info');
            return;
        }
        const updated = ctx.setStory((prev) => ({
            ...prev,
            performance_sheets: { ...asRecord(prev.performance_sheets), [sId]: result.sheet }
        }));
        const updatedId = asString(updated?.id);
        if (updatedId) {
            try {
                await storyStore.saveStory(updatedId, updated);
            } catch (saveErr) {
                console.warn('[Performance Tagger] Failed saving the sheet:', saveErr);
            }
        }
        ctx.showToast(
            result.tagged
                ? `${result.voiced} of ${result.quotes} lines cast`
                : `The model gave no answer. ${result.voiced} of ${result.quotes} lines cast from the prose alone.`,
            result.tagged ? 'success' : 'info'
        );
    } catch (err) {
        if (!isModelStop(err)) {
            ctx.showToast(`Casting the lines failed: ${extractErrorMessage(err)}`, 'error');
        }
    } finally {
        ctx.setIsDirectingVoices?.(false);
    }
}
