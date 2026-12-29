/**
 * @module pipeline/bookendPipeline
 * Bookends outlining: one call fixes the closing scene, the first turn and the midpoint, then a
 * few short calls anchor the sequences from the ends inward. The act, sequence and scene planners
 * read the result from `story.bookends`. See `docs/BOOKENDS.md`.
 */

import {
    auditBookendEntriesAgainstSecrets,
    auditBookendSpineIntegrity,
    auditDestinationAgainstSecrets,
    bookendsShape,
    buildGenreToneBlocks,
    formatAudioDramaPlanningBlock,
    formActForSequence,
    formOf,
    formSecretDefaults,
    formatActForDownstreamPlanners,
    formatDestinationXml,
    formatFixedPointsXml,
    formatLockedSequencesXml,
    formatRoundTargetsXml,
    formatSecretsDueForRound,
    formatSpineXml,
    formatStoryFormXml,
    getAuthorNoteXml,
    lockedSequencePlans,
    parseDestination,
    parseSpineEntries,
    reconcileSecretVaultWithBookends,
    reconcileSpineSeams,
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

export interface BookendsContextOptions {
    /** Include `<acts>` when present. Disabled in `planDestination` so re-outlining ignores stale acts. */
    includeActs?: boolean;
}

function collectCastNamesWithAliases(story: PipelineStory): string[] {
    const names = new Set<string>();
    for (const c of asArray<Record<string, unknown>>(story?.cast)) {
        const name = asString(c.name).trim();
        if (name) names.add(name);
        for (const alias of asArray(c.aliases)) {
            const clean = asString(alias).trim();
            if (clean) names.add(clean);
        }
    }
    return [...names];
}

/** What every bookends call is shown first, so the calls after the first read it from cache. */
export function buildBookendsStoryContext(
    story: PipelineStory,
    options: BookendsContextOptions = {}
): string {
    const { includeActs = true } = options;
    const typed = story as Partial<Story> & Record<string, unknown>;
    const lines = (items: unknown[], render: (item: Record<string, unknown>) => string) =>
        items.map((item) => render(asRecord(item))).join('\n');
    const secrets = asArray(story.secret_vault).filter(
        (s) => asString(asRecord(s).status).toLowerCase() !== 'revealed'
    );
    const acts = includeActs ? asArray(story.acts) : [];
    const form = formOf(story);
    const defaultRevealSeq = formSecretDefaults(form).revealSequence;
    const audioDramaBlock = formatAudioDramaPlanningBlock(typed, 'arc');
    const worldPrimer = asString(story.world_primer).trim();
    const antiPatterns = asString(story.strict_anti_patterns).trim();
    return `${buildGenreToneBlocks(asRecord(story.style))}${antiPatterns ? `\n\n<strict_anti_patterns>\n${antiPatterns}\n</strict_anti_patterns>` : ''}

${formatStoryFormXml(form)}${audioDramaBlock ? `\n\n${audioDramaBlock}` : ''}

${formatFixedPointsXml(bookendsShape(form))}

${worldPrimer ? `<world_primer>${worldPrimer}</world_primer>\n\n` : ''}<concept>${asString(story.concept)}</concept>
${story.heart_of_the_dilemma ? `<heart_of_the_dilemma>${asString(story.heart_of_the_dilemma)}</heart_of_the_dilemma>\n` : ''}<status_quo>${asString(story.status_quo)}</status_quo>

${formatSeriesPlanningBlock(typed, 'act')}<story_arc>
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
        ? `\n<planned_secrets>\n${lines(secrets, (s) => {
              const held = isHiddenThisBook(s as Parameters<typeof isHiddenThisBook>[0], typed);
              const revealBook = asString(s.reveal_book);
              const revealLabel = held
                  ? `HELD for ${revealBook ? `Book ${revealBook}` : 'a later book'} — never disclose or confirm in this book`
                  : `planned reveal: sequence ${asString(asRecord(s.reveal_anchor).sequence_number) || asString(s.reveal_target_sequence) || String(defaultRevealSeq)}`;
              return `- ${asString(s.title)}: ${asString(s.truth)} (${revealLabel})${asString(s.climax_impact) ? ` — Climax impact: ${asString(s.climax_impact)}` : ''}`;
          })}\n</planned_secrets>\n`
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
    ctx.setLoadingStep('Deciding where the story ends');
    try {
        const story = ctx.getStory();
        const secrets = asArray(story?.secret_vault);
        const castNames = collectCastNamesWithAliases(story);
        const form = formOf(story);
        const shape = bookendsShape(form);
        const isHeldFn = (sec: Record<string, unknown>) =>
            isHiddenThisBook(sec as Parameters<typeof isHiddenThisBook>[0], asRecord(story));
        const context = buildBookendsStoryContext(story, { includeActs: false });
        const basePrompt = `${context}\n\nFIX THE CLOSING SCENE, THEN THE FIRST TURN, THEN THE MIDPOINT`;
        let secretTimingCorrection = '';
        const destination = await askTwice(async (attempt) => {
            const prompt = secretTimingCorrection
                ? `${basePrompt}\n\n${secretTimingCorrection}`
                : basePrompt;
            const found = parseDestination(
                await ctx.callAI(
                    prompt,
                    BOOKENDS_PROMPTS.bookendsDestination,
                    false,
                    attempt === 1 ? 'Bookends Destination' : 'Bookends Destination (Retry)',
                    'dev'
                )
            );
            if (!found) return null;
            if (secrets.length > 0) {
                const audit = auditDestinationAgainstSecrets(
                    found,
                    secrets,
                    castNames,
                    { first: shape.first, midpoint: shape.midpoint, closing: shape.count },
                    { totalSequences: shape.count, isHeldFn }
                );
                if (audit.premature.length > 0) {
                    const details = audit.premature
                        .map((m) =>
                            m.held
                                ? `"${m.title}" in Sequence ${m.sequenceNumber} (held for a later book)`
                                : `"${m.title}" in Sequence ${m.sequenceNumber} (scheduled for Sequence ${m.plannedSeq})`
                        )
                        .join('; ');
                    if (attempt === 1) {
                        secretTimingCorrection = `<secret_timing_correction>\nYour previous fixed points prematurely disclosed unrevealed secret(s): ${details}. Keep those fixed points free of the secret truth and revise.\n</secret_timing_correction>`;
                        return null;
                    }
                    console.warn(
                        `[Bookends] Premature secret disclosure in destination persisted after retry: ${details}`
                    );
                }
            }
            return found;
        });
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

function spineEntryFromLockedSequence(seq: Record<string, unknown>, number: number): SpineEntry | null {
    const desc = asString(seq.description).trim();
    const opens = asString(seq.starting_state).trim() || desc;
    const closes = asString(seq.ending_hook).trim() || asString(seq.sequence_climax).trim() || desc;
    if (!opens || !closes) return null;
    return {
        number,
        opens,
        closes,
        stakes: asString(seq.dramatic_question).trim() || asString(seq.sequence_objective).trim()
    };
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
    const castNames = collectCastNamesWithAliases(story);
    const form = formOf(story);
    const shape = bookendsShape(form);
    const isHeldFn = (sec: Record<string, unknown>) =>
        isHiddenThisBook(sec as Parameters<typeof isHiddenThisBook>[0], asRecord(story));
    const resolveActNumber = (seqNum: number) => formActForSequence(form, seqNum);
    const lockedMap = lockedSequencePlans<Record<string, unknown>>(story, form);
    const lockedEntries: SpineEntry[] = [];
    const lockedSet = new Set<number>();
    for (const [num, seq] of lockedMap.entries()) {
        const entry = spineEntryFromLockedSequence(seq, num);
        if (entry) {
            lockedEntries.push(entry);
            lockedSet.add(num);
        }
    }
    const lockedXml =
        lockedEntries.length > 0
            ? `${formatLockedSequencesXml(lockedEntries.map((e) => lockedMap.get(e.number)!))}\n\n`
            : '';
    const spine: SpineEntry[] = [...lockedEntries];
    try {
        const context = buildBookendsStoryContext(story);
        for (const rawRound of shape.rounds) {
            let remaining = rawRound.filter((n) => !lockedSet.has(n));
            if (remaining.length === 0) continue;
            ctx.setLoadingStep(`Anchoring Sequence ${remaining.join(', ')}`);
            let correctionBlock = '';
            const maxAttempts = 3;

            for (let attempt = 1; attempt <= maxAttempts && remaining.length > 0; attempt += 1) {
                const label = `Bookends Anchors (Sequence ${remaining.join(', ')})`;
                const secretsDueBlock = formatSecretsDueForRound(secrets, remaining, {
                    totalSequences: shape.count,
                    isHeldFn
                });
                const roundTargetsXml = formatRoundTargetsXml(remaining, spine, destination, shape);
                const basePrompt = `${context}
${formatDestinationXml(destination)}

${lockedXml}${formatSpineXml(spine)}

${secretsDueBlock}<anchor_these_sequences>${remaining.join(', ')}</anchor_these_sequences>
${roundTargetsXml ? `\n${roundTargetsXml}\n` : ''}
ANCHOR ONLY THE SEQUENCES ASKED FOR`;
                const prompt = correctionBlock
                    ? `${basePrompt}\n\n${correctionBlock}`
                    : basePrompt;
                const found = parseSpineEntries(
                    await ctx.callAI(
                        prompt,
                        BOOKENDS_PROMPTS.bookendsSpine,
                        false,
                        attempt === 1 ? label : `${label} (Retry)`,
                        'dev'
                    ),
                    remaining
                );
                if (found.length === 0) {
                    correctionBlock = `<spine_integrity_correction>\nNo valid <sequence_anchor> blocks were parsed for Sequence ${remaining.join(', ')}. Return one complete <sequence_anchor> with <number>, <opens>, <closes>, and <stakes> for each requested sequence.\n</spine_integrity_correction>`;
                    continue;
                }

                const badSeqNums = new Set<number>();
                const correctionParts: string[] = [];
                if (secrets.length > 0) {
                    const audit = auditBookendEntriesAgainstSecrets(found, secrets, castNames, {
                        totalSequences: shape.count,
                        isHeldFn
                    });
                    if (audit.premature.length > 0) {
                        const details = audit.premature
                            .map((m) => {
                                badSeqNums.add(m.sequenceNumber);
                                return m.held
                                    ? `"${m.title}" in Sequence ${m.sequenceNumber} (held for a later book)`
                                    : `"${m.title}" in Sequence ${m.sequenceNumber} (scheduled for Sequence ${m.plannedSeq})`;
                            })
                            .join('; ');
                        if (attempt < maxAttempts) {
                            correctionParts.push(
                                `<secret_timing_correction>\nYour previous anchors prematurely disclosed unrevealed secret(s): ${details}. Keep those sequences free of the secret truth and revise.\n</secret_timing_correction>`
                            );
                        } else {
                            console.warn(`[Bookends] Premature secret disclosure persisted after retry: ${details}`);
                        }
                    }
                }
                const integrityViolations = auditBookendSpineIntegrity(found, spine, destination, shape);
                if (integrityViolations.length > 0) {
                    integrityViolations.forEach((v) => badSeqNums.add(v.sequenceNumber));
                    const details = integrityViolations.map((v) => v.detail).join(' ');
                    if (attempt < maxAttempts) {
                        correctionParts.push(
                            `<spine_integrity_correction>\nYour previous anchors violated sequence progression: ${details} Revise every flagged sequence so each opens cleanly after its predecessor and closes distinctly before its successor.\n</spine_integrity_correction>`
                        );
                    } else {
                        console.warn(`[Bookends] Spine integrity violation persisted after retry: ${details}`);
                    }
                }

                // Salvage only clean entries; never force-commit broken anchors on final retry so
                // downstream Sequence Planners are never trapped by a looping or duplicating anchor.
                const cleanEntries = found.filter((e) => !badSeqNums.has(e.number));
                for (const entry of cleanEntries) {
                    if (!spine.some((s) => s.number === entry.number)) {
                        spine.push(entry);
                    }
                }
                const anchoredNow = new Set(spine.map((e) => e.number));
                remaining = remaining.filter((n) => !anchoredNow.has(n));
                if (remaining.length > 0 && attempt < maxAttempts) {
                    if (correctionParts.length === 0) {
                        correctionParts.push(
                            `<spine_integrity_correction>\nSequence ${remaining.join(', ')} was missing from your previous reply. Return one complete <sequence_anchor> for Sequence ${remaining.join(', ')}.\n</spine_integrity_correction>`
                        );
                    }
                    correctionBlock = correctionParts.join('\n\n');
                }
            }
            if (remaining.length > 0) {
                console.warn(
                    `[Bookends] Leaving sequence ${remaining.join(', ')} unanchored after retries; Sequence Planner will derive it from neighboring anchors.`
                );
            }
        }
    } catch (e) {
        if (isModelStop(e)) throw e;
        console.warn('[Bookends] Sequence anchoring failed; keeping the anchors made so far:', e);
    }
    const finalSpine = reconcileSpineSeams(spine, destination, shape);
    const reconciled =
        secrets.length > 0 && finalSpine.length > 0
            ? reconcileSecretVaultWithBookends(
                  secrets as Array<Record<string, unknown>>,
                  finalSpine,
                  castNames,
                  { totalSequences: shape.count, isHeldFn, resolveActNumber }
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
        { destination, spine: finalSpine },
        reconciled.shifts.length > 0 ? reconciled.secretVault : undefined
    );
    return finalSpine;
}
