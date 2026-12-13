/**
 * @module pipeline/bookendPipeline
 * Bookends outlining: one call fixes the closing scene, the first turn and the midpoint, then a
 * few short calls anchor the sequences from the ends inward. The act, sequence and scene planners
 * read the result from `story.bookends`. See `docs/BOOKENDS.md`.
 */

import {
    auditBookendEntriesAgainstSecrets,
    bookendsShape,
    buildGenreToneBlocks,
    formatAudioDramaPlanningBlock,
    formOf,
    formatActForDownstreamPlanners,
    formatDestinationXml,
    formatFixedPointsXml,
    formatSecretsDueForRound,
    formatSpineXml,
    formatStoryFormXml,
    getAuthorNoteXml,
    parseDestination,
    parseSpineEntries,
    reconcileSecretVaultWithBookends,
    storyBookends,
    type SpineEntry,
    type StoryBookends,
    type StoryDestination
} from '@/domain/story';
import { formatSeriesPlanningBlock, isHiddenThisBook } from '@/domain/series';
import { BOOKENDS_PROMPTS } from '@/prompts';
import { isModelStop } from '@/services/llm';
import { storyStore } from '@/services/storage';
import { getFeatureOptions } from '@/stores';
import type { Story } from '@/types';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';

/** Whether the next outline should be planned with bookends. Read when acts or sequences are planned. */
export function bookendsWanted(): boolean {
    return getFeatureOptions().bookendsOutline;
}

/** What every bookends call is shown first, so the calls after the first read it from cache. */
export function buildBookendsStoryContext(story: PipelineStory): string {
    const typed = story as Partial<Story> & Record<string, unknown>;
    const lines = (items: unknown[], render: (item: Record<string, unknown>) => string) =>
        items.map((item) => render(asRecord(item))).join('\n');
    const secrets = asArray(story.secret_vault);
    const acts = asArray(story.acts);
    const form = formOf(story);
    const audioDramaBlock = formatAudioDramaPlanningBlock(typed, 'arc');
    return `${buildGenreToneBlocks(asRecord(story.style))}

${formatStoryFormXml(form)}${audioDramaBlock ? `\n\n${audioDramaBlock}` : ''}

${formatFixedPointsXml(bookendsShape(form))}

<concept>${asString(story.concept)}</concept>
${story.heart_of_the_dilemma ? `<heart_of_the_dilemma>${asString(story.heart_of_the_dilemma)}</heart_of_the_dilemma>\n` : ''}<status_quo>${asString(story.status_quo)}</status_quo>

${formatSeriesPlanningBlock(typed)}<story_arc>
<core_thematic_argument>${asString(story.core_thematic_argument)}</core_thematic_argument>
<starting_value_state>${asString(story.starting_value_state)}</starting_value_state>
<ending_value_state>${asString(story.ending_value_state)}</ending_value_state>
<inciting_incident>${asString(story.inciting_incident)}</inciting_incident>
${asString(story.counterforce_engine) ? `<counterforce_engine>${asString(story.counterforce_engine)}</counterforce_engine>\n` : ''}<major_surprises_and_twists>${asString(story.major_surprises_and_twists)}</major_surprises_and_twists>${asString(story.foundational_payoffs) ? `\n<foundational_payoffs>${asString(story.foundational_payoffs)}</foundational_payoffs>` : ''}
</story_arc>

<narrative_threads>
${lines(asArray(story.threads), (t) => `- [${asString(t.id)}] ${asString(t.name)}: ${asString(t.description)}${asString(t.collision_tradeoff) ? ` (Trade-off: ${asString(t.collision_tradeoff)})` : ''}`)}
</narrative_threads>

<cast_list>
${lines(asArray(story.cast), (c) => `- ${asString(c.name)} (${asString(c.role)}): Flaw: ${asString(c.core_flaw) || 'None'}, Desire: ${asString(c.core_desire) || 'None'}`)}
</cast_list>

<character_arcs>
${lines(asArray(story.character_arcs), (a) => `- ${asString(a.char_id)}: from "${asString(a.lie_believed)}" to "${asString(a.truth_needed)}"`)}
</character_arcs>
${
    secrets.length > 0
        ? `\n<planned_secrets>\n${lines(secrets, (s) => `- ${asString(s.title)}: ${asString(s.truth)} (planned reveal: sequence ${asString(asRecord(s.reveal_anchor).sequence_number) || asString(s.reveal_target_sequence) || '7'})${asString(s.climax_impact) ? ` — Climax impact: ${asString(s.climax_impact)}` : ''}`)}\n</planned_secrets>\n`
        : ''
}${getAuthorNoteXml(typed)}${
        acts.length > 0
            ? `\n<acts>\n${lines(acts, (a) => `<act number="${asString(a.number)}">\n${formatActForDownstreamPlanners(a)}\n</act>`)}\n</acts>\n`
            : ''
    }`;
}

async function saveBookends(
    ctx: PipelineRuntimeContext,
    bookends: StoryBookends | null,
    reconciledSecretVault?: unknown[]
): Promise<PipelineStory> {
    const updated = ctx.setStory((prev) => ({
        ...prev,
        bookends,
        ...(reconciledSecretVault ? { secret_vault: reconciledSecretVault } : {})
    }));
    const id = asString(updated.id);
    if (id) await storyStore.saveStory(id, updated);
    return updated;
}

/** Removes the bookends of a story that is being outlined front to back again. */
export async function clearBookends(ctx: PipelineRuntimeContext): Promise<void> {
    if (ctx.getStory()?.bookends) await saveBookends(ctx, null);
}

async function askTwice<T>(ask: (attempt: number) => Promise<T | null>): Promise<T | null> {
    return (await ask(1)) ?? (await ask(2));
}

/**
 * Fixes the closing scene, the first turn and the midpoint, and stores them on the story with an
 * empty spine. Returns nothing, and leaves the story without bookends, when the model does not
 * answer in a usable form twice: the outline then goes ahead front to back.
 */
export async function planDestination(ctx: PipelineRuntimeContext): Promise<StoryDestination | null> {
    ctx.setLoadingStep('Deciding where the story ends...');
    try {
        const context = buildBookendsStoryContext(ctx.getStory());
        const destination = await askTwice(async (attempt) =>
            parseDestination(
                await ctx.callAI(
                    `${context}\n\nFIX THE CLOSING SCENE, THEN THE FIRST TURN, THEN THE MIDPOINT`,
                    BOOKENDS_PROMPTS.bookendsDestination,
                    false,
                    attempt === 1 ? 'Bookends Destination' : 'Bookends Destination (Retry)',
                    'dev'
                )
            )
        );
        if (!destination) throw new Error('The reply held no closing scene, first turn and midpoint.');
        await saveBookends(ctx, { destination, spine: [] });
        return destination;
    } catch (e) {
        if (isModelStop(e)) throw e;
        console.warn('[Bookends] Destination planning failed; outlining front to back:', e);
        await saveBookends(ctx, null);
        ctx.showToast('Bookends could not fix an ending. Outlining front to back.', 'warning');
        return null;
    }
}

/**
 * Anchors the sequences from the first turn on, from the ends inward, one short call per round, each shown the
 * anchors fixed before it. A story without a destination is left alone. A round that fails twice
 * stops the spine there: the sequence planner is still held to the anchors that were made.
 */
export async function planSpine(ctx: PipelineRuntimeContext): Promise<SpineEntry[]> {
    const current = storyBookends(ctx.getStory());
    if (!current) return [];
    const { destination } = current;
    const story = ctx.getStory();
    const secrets = asArray(story?.secret_vault);
    const castNames = asArray<Record<string, unknown>>(story?.cast)
        .map((c) => asString(c.name))
        .filter(Boolean);
    const form = formOf(story);
    const shape = bookendsShape(form);
    const isHeldFn = (sec: Record<string, unknown>) =>
        isHiddenThisBook(sec as Parameters<typeof isHiddenThisBook>[0], asRecord(story));
    const spine: SpineEntry[] = [];
    try {
        const context = buildBookendsStoryContext(story);
        for (const round of shape.rounds) {
            ctx.setLoadingStep(`Anchoring Sequence ${round.join(', ')} from the ends inward...`);
            const label = `Bookends Anchors (Sequence ${round.join(', ')})`;
            const secretsDueBlock = formatSecretsDueForRound(secrets, round, {
                totalSequences: shape.count,
                isHeldFn
            });
            const basePrompt = `${context}
${formatDestinationXml(destination)}

${formatSpineXml(spine)}

${secretsDueBlock}<anchor_these_sequences>${round.join(', ')}</anchor_these_sequences>

ANCHOR ONLY THE SEQUENCES ASKED FOR`;
            let secretTimingCorrection = '';
            const entries = await askTwice(async (attempt) => {
                const prompt = secretTimingCorrection
                    ? `${basePrompt}\n\n${secretTimingCorrection}`
                    : basePrompt;
                const found = parseSpineEntries(
                    await ctx.callAI(
                        prompt,
                        BOOKENDS_PROMPTS.bookendsSpine,
                        false,
                        attempt === 1 ? label : `${label} (Retry)`,
                        'dev'
                    ),
                    round
                );
                if (found.length !== round.length) return null;
                if (secrets.length > 0) {
                    const audit = auditBookendEntriesAgainstSecrets(found, secrets, castNames, {
                        totalSequences: shape.count,
                        isHeldFn
                    });
                    if (audit.premature.length > 0) {
                        const details = audit.premature
                            .map((m) =>
                                m.held
                                    ? `"${m.title}" in Sequence ${m.sequenceNumber} (held for a later book)`
                                    : `"${m.title}" in Sequence ${m.sequenceNumber} (scheduled for Sequence ${m.plannedSeq})`
                            )
                            .join('; ');
                        if (attempt === 1) {
                            secretTimingCorrection = `<secret_timing_correction>\nYour previous anchors prematurely disclosed unrevealed secret(s): ${details}. Keep those sequences free of the secret truth and revise.\n</secret_timing_correction>`;
                            return null;
                        }
                        console.warn(`[Bookends] Premature secret disclosure persisted after retry: ${details}`);
                    }
                }
                return found;
            });
            if (!entries) {
                console.warn(`[Bookends] No usable anchors for sequence ${round.join(', ')}; stopping the spine there.`);
                break;
            }
            spine.push(...entries);
        }
    } catch (e) {
        if (isModelStop(e)) throw e;
        console.warn('[Bookends] Sequence anchoring failed; keeping the anchors made so far:', e);
    }
    spine.sort((a, b) => a.number - b.number);
    const reconciled =
        secrets.length > 0 && spine.length > 0
            ? reconcileSecretVaultWithBookends(
                  secrets as Array<Record<string, unknown>>,
                  spine,
                  castNames,
                  { totalSequences: shape.count, isHeldFn }
              )
            : { secretVault: secrets, shifts: [] };
    if (reconciled.shifts.length > 0) {
        console.info(
            '[Bookends] Reconciled secret_vault reveal sequences with spine anchors:',
            reconciled.shifts
        );
    }
    await saveBookends(
        ctx,
        { destination, spine },
        reconciled.shifts.length > 0 ? reconciled.secretVault : undefined
    );
    return spine;
}
