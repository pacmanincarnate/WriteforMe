/**
 * @module domain/story/sequencePromptContext
 * Cache-ordered 5-stage context compiler for the Sequence Agent, Sequence Reviewer,
 * and Sequence Surgical Editor — featuring plain-language story scale, blind-until-reveal
 * secret batching, per-form sequence guides, and clean downstream handoff formatting.
 */

import { formatSequenceFormGuideXml } from '@/config/storyFormSequenceGuides';
import { MAX_SEQUENCES_PER_BATCH, SHORT_FORM_SINGLE_PASS_MAX } from '@/config/storyForms';
import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import { formatSeriesPlanningBlock, isHiddenThisBook } from '@/domain/series';
import type { CastMember, Sequence, Story, StoryForm } from '@/types';
import { stripXmlTags } from '@/utils';
import { formatMacroContentLimitsXml } from './actPromptContext';
import { formatAudioDramaPlanningBlock } from './audioDramaPlanning';
import { sequencePlannerBookendsBlock } from './bookends';
import { LENGTH_CONTROL, sequenceSceneFloor, storyTargetWords } from './bookLengthSpecs';
import {
    buildCharacterArcsBlock,
    buildRelationshipFrictionBlock,
    describeTrustLevel
} from './entities';
import {
    formOf,
    formSequenceCount,
    formSequenceWeights,
    reindexSubActBatches,
    splitActIntoSubBatches,
    type SequenceBatch
} from './form';
import { formatStoryFormXml } from './formPrompt';
import {
    activeBookSecrets,
    applyBatchCharacterMasks,
    formatActForSequencePlanner,
    formatLockedSequencesXml,
    formatPlannedSequencesXml,
    formatSecretBriefingForSequenceBatch,
    getRevealSeq,
    scrubSecretCleanly
} from './sequencePromptSections';
import {
    formatLoreForPrompt,
    parseStructuredGenre,
    parseStructuredStyle,
    parseStructuredTone
} from './storyStyleBlocks';

export {
    activeBookSecrets,
    formatActForSequencePlanner,
    formatLockedSequencesXml,
    formatPlannedSequencesXml,
    formatSecretBriefingForSequenceBatch,
    getRevealSeq,
    scrubSecretCleanly
};

const str = (val: unknown): string =>
    typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim();

function humanizeCornerRole(raw: unknown): string {
    const clean = str(raw);
    if (!clean) return '';
    return clean
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (m) => m.toUpperCase());
}

/**
 * Plans Sequence Agent batches. Compact short forms (`<= 5` sequences) with zero active secrets
 * run in one pass. All other forms run act-by-act with Midpoint-aware sub-act splits capped at
 * `MAX_SEQUENCES_PER_BATCH` (3), and split right before any secret reveal sequence so pre-reveal
 * batches never see `<truth>`.
 */
export function planSequenceBatches(
    form: StoryForm,
    story: (Partial<Story> & Record<string, unknown>) | null | undefined
): SequenceBatch[] {
    const total = formSequenceCount(form);
    const secrets = story ? activeBookSecrets(story) : [];
    const revealSeqs = [...new Set(secrets.map((sec) => getRevealSeq(sec, form)))].sort(
        (a, b) => a - b
    );

    if (total <= SHORT_FORM_SINGLE_PASS_MAX && revealSeqs.length === 0) {
        return [{ from: 1, to: total }];
    }

    let batches: SequenceBatch[] = form.acts.flatMap((act) =>
        splitActIntoSubBatches(act, MAX_SEQUENCES_PER_BATCH)
    );

    for (const r of revealSeqs) {
        const next: SequenceBatch[] = [];
        for (const b of batches) {
            if (b.from < r && r <= b.to) {
                next.push({ from: b.from, to: r - 1, ...(b.actNumber !== undefined ? { actNumber: b.actNumber } : {}) });
                next.push({ from: r, to: b.to, ...(b.actNumber !== undefined ? { actNumber: b.actNumber } : {}) });
            } else {
                next.push(b);
            }
        }
        batches = next;
    }
    return reindexSubActBatches(batches);
}

function runwayLabel(idealScenes: number, weight: number, evenWeight: number): string {
    const ratio = weight / Math.max(0.01, evenWeight);
    const sceneRange =
        idealScenes <= 2
            ? idealScenes === 1
                ? 'a single scene'
                : 'roughly 2 scenes'
            : `roughly ${Math.max(2, idealScenes - 1)}–${idealScenes + 1} scenes`;
    if (ratio >= 1.2) {
        return `Expansive centerpiece stretch (${sceneRange}) — ample runway to braid subplots, deepen friction, and let turns land`;
    }
    if (ratio <= 0.8) {
        return `Compact, focused stretch (${sceneRange}) — keep momentum tight around one decisive turn`;
    }
    if (idealScenes >= 5) {
        return `Full, unhurried stretch (${sceneRange}) — room for complications and relationship shifts to breathe`;
    }
    return `Focused stretch (${sceneRange}) — steady forward pace toward a sharp turning point`;
}

/**
 * Translates target word count, book format, and sequence length weights into concrete,
 * plain-language pacing guidance with zero abstract percentages.
 */
export function formatSequenceStoryScale(
    story: Partial<Story> & Record<string, unknown>,
    form: StoryForm,
    batch?: SequenceBatch | null
): string {
    const wordTarget = storyTargetWords(story);
    const bookKey = str(story.book_type) || 'popular';
    const bookSpec = LENGTH_CONTROL.BOOK_TYPES[bookKey] || LENGTH_CONTROL.BOOK_TYPES.popular;
    const weights = formSequenceWeights(form);
    const total = formSequenceCount(form);
    const evenWeight = 1 / Math.max(1, total);

    const from = batch?.from ?? 1;
    const to = batch?.to ?? total;
    const seqLines = form.acts
        .flatMap((act) => act.sequences)
        .filter((seq) => seq.number >= from && seq.number <= to)
        .map((seq) => {
            const w = weights[seq.number - 1] ?? evenWeight;
            const budgetWords = wordTarget * w;
            const ideal = Math.max(
                sequenceSceneFloor({ form, sequenceNumber: seq.number, bookType: bookKey, budgetWords }),
                Math.round(budgetWords / LENGTH_CONTROL.NOMINAL_SCENE_WORDS)
            );
            return `- Sequence ${seq.number} (${seq.title}): ${runwayLabel(ideal, w, evenWeight)}.`;
        })
        .join('\n');

    return `<story_scale>
${bookSpec.label} book (~${wordTarget.toLocaleString()} words) structured across ${form.acts.length} acts and ${total} sequences.
${seqLines}
</story_scale>`;
}

export interface BuildSequenceSharedContextParams {
    story: Partial<Story> & Record<string, unknown>;
    form?: StoryForm;
    batch?: SequenceBatch | null;
    plannedBefore?: ReadonlyArray<Partial<Sequence> & Record<string, unknown>>;
    lockedSequences?: ReadonlyArray<Partial<Sequence> & Record<string, unknown>>;
    loreBlocks?: string;
    relevantLore?: unknown;
    actsOverride?: ReadonlyArray<Record<string, unknown>> | null;
    relationshipsOverride?: Record<string, Record<string, unknown>> | null;
}

/**
 * Builds the 5-stage cache-ordered shared context for Sequence Agent, Sequence Reviewer,
 * and Sequence Surgical Editor, ending with `CACHE_POINT`.
 */
export function buildSequenceSharedContext({
    story,
    form: formArg,
    batch: batchArg,
    plannedBefore = [],
    lockedSequences = [],
    loreBlocks: loreBlocksArg,
    relevantLore = null,
    actsOverride = null,
    relationshipsOverride = null
}: BuildSequenceSharedContextParams): string {
    const form = formArg || formOf(story);
    const total = formSequenceCount(form);
    const batch = batchArg || { from: 1, to: total };
    const cast = (Array.isArray(story.cast) ? story.cast : []) as Array<
        CastMember & Record<string, unknown>
    >;
    const castNames = cast.map((c) => str(c.name)).filter(Boolean);
    const relationships =
        relationshipsOverride ||
        (story.relationships as Record<string, Record<string, unknown>> | undefined) ||
        {};
    const acts = (
        actsOverride && actsOverride.length > 0 ? actsOverride : story.acts || []
    ) as Array<Record<string, unknown>>;
    const threads = Array.isArray(story.threads)
        ? (story.threads as Array<Record<string, unknown>>)
        : [];
    const styleObj = ((story.style as Record<string, unknown> | undefined) || {}) as Record<
        string,
        unknown
    >;

    // Secrets whose reveal lies strictly AFTER this batch (or in a later series book) stay hidden.
    const allVault = Array.isArray(story.secret_vault)
        ? (story.secret_vault as Array<Record<string, unknown>>)
        : [];
    const futureSecrets = allVault.filter((sec) => {
        if (!sec || str(sec.status).toLowerCase() === 'revealed') return false;
        if (isHiddenThisBook(sec as Parameters<typeof isHiddenThisBook>[0], story as Partial<Story>)) {
            return true;
        }
        return getRevealSeq(sec, form) > batch.to;
    });

    // Stage 1: Immutable story identity, static book scale, boundaries, genre, tone
    const wordTarget = storyTargetWords(story);
    const bookKey = str(story.book_type) || 'popular';
    const bookSpec = LENGTH_CONTROL.BOOK_TYPES[bookKey] || LENGTH_CONTROL.BOOK_TYPES.popular;
    const overallInfo = `<overall_story_information>
<concept>${str(story.concept)}</concept>
${str(story.heart_of_the_dilemma) ? `<heart_of_the_dilemma>${str(story.heart_of_the_dilemma)}</heart_of_the_dilemma>\n` : ''}<status_quo>${str(story.status_quo)}</status_quo>
<book_scale>${bookSpec.label} book (~${wordTarget.toLocaleString()} words) structured across ${form.acts.length} acts and ${total} sequences.</book_scale>
</overall_story_information>`;
    const audioDramaBlock = formatAudioDramaPlanningBlock(story, 'sequence');

    const parsedStyle = parseStructuredStyle(styleObj.style_raw || styleObj.writing_guide, styleObj);
    const avoidText = [str(story.strict_anti_patterns), parsedStyle.antiPatterns]
        .filter(Boolean)
        .join(' ');
    const authorNoteText = str(story.author_note);
    const macroLimits = formatMacroContentLimitsXml(story.content_dial);
    const boundaryParts = [
        authorNoteText ? `<author_note>\n${authorNoteText}\n</author_note>` : '',
        macroLimits,
        avoidText ? `<avoid>\n${avoidText}\n</avoid>` : ''
    ].filter(Boolean);
    const boundariesBlock =
        boundaryParts.length > 0 ? `<story_boundaries>\n${boundaryParts.join('\n')}\n</story_boundaries>` : '';

    const parsedGenre = parseStructuredGenre(styleObj.genre_raw || styleObj.genre, styleObj);
    const parsedTone = parseStructuredTone(styleObj.tone_raw || styleObj.mood, styleObj);
    const primaryEngine =
        parsedGenre.primaryEngine || (styleObj.genre ? stripXmlTags(styleObj.genre) : 'Fiction');
    const genreBlock = `<genre_classification>
  <primary_engine>${primaryEngine}</primary_engine>
  <played_straight>${parsedGenre.playedStraight || 'Standard genre conventions'}</played_straight>
  <ruthlessly_subverted>${parsedGenre.ruthlesslySubverted || 'Subvert predictable clichés'}</ruthlessly_subverted>
  <boundaries>${parsedGenre.boundaries || 'No arbitrary immersion breaks'}</boundaries>
</genre_classification>`;
    const triangulation =
        parsedTone.authorialTriangulation ||
        (styleObj.mood ? stripXmlTags(styleObj.mood) : 'Evocative and grounded');
    const toneBlock = `<tone_and_atmosphere>
  <authorial_triangulation>${triangulation}</authorial_triangulation>
</tone_and_atmosphere>`;

    // Stage 2: World, Series, Bookends, Locked Sequences, Story Form (static across batches)
    const loreText =
        typeof loreBlocksArg === 'string'
            ? loreBlocksArg
            : formatLoreForPrompt(str(story.world_primer) || null, relevantLore);
    const seriesBlock = formatSeriesPlanningBlock(story as Partial<Story>, 'sequence').trim();
    const bookendsBlock = sequencePlannerBookendsBlock(story, {
        batchTo: batch.to,
        futureSecrets,
        castNames
    }).trim();
    const lockedBlock = formatLockedSequencesXml(lockedSequences);
    const formXml = formatStoryFormXml(form);

    // Stage 3: Cast, Relationships, Story Arc, Threads (static across pre-reveal batches)
    const maskedCast = applyBatchCharacterMasks(cast, futureSecrets);
    const castLines = maskedCast
        .map((c) => {
            const roleBadge = c.corner_role ? ` [${humanizeCornerRole(c.corner_role)}]` : '';
            const detailsObj = (c.details || {}) as Record<string, unknown>;
            const rawHistory = str(detailsObj.history).replace(/\s+/g, ' ').trim();
            const canonicalFacts =
                rawHistory && futureSecrets.length > 0
                    ? scrubSecretCleanly(rawHistory, futureSecrets, castNames)
                    : rawHistory;
            const rawSummary = str(c.summary);
            const cleanSummary =
                rawSummary && futureSecrets.length > 0
                    ? scrubSecretCleanly(rawSummary, futureSecrets, castNames)
                    : rawSummary;
            const details = [
                cleanSummary ? `Summary: ${cleanSummary}` : '',
                c.why_it_makes_sense ? `Why it makes sense: ${str(c.why_it_makes_sense)}` : '',
                c.what_it_costs_them ? `Cost: ${str(c.what_it_costs_them)}` : '',
                c.way_of_living ? `Way of living: ${str(c.way_of_living)}` : '',
                c.why_it_is_appealing ? `Why it is appealing: ${str(c.why_it_is_appealing)}` : '',
                c.shared_outlook ? `Shared outlook: ${str(c.shared_outlook)}` : '',
                c.why_they_are_tempting ? `Why they are tempting: ${str(c.why_they_are_tempting)}` : '',
                c.the_hidden_trap ? `Hidden trap: ${str(c.the_hidden_trap)}` : '',
                c.how_they_ended_up ? `How they ended up: ${str(c.how_they_ended_up)}` : '',
                c.human_sympathy ? `Human sympathy: ${str(c.human_sympathy)}` : '',
                c.the_wake_up_call ? `Wake-up call: ${str(c.the_wake_up_call)}` : '',
                canonicalFacts ? `Canonical Facts: ${canonicalFacts}` : ''
            ]
                .filter(Boolean)
                .join(' | ');
            return `- ${c.name} (${c.role || 'Character'}${roleBadge}): Safety Habit / Flaw: ${str(c.core_flaw) || 'None'}, Core Yearning: ${str(c.core_desire) || 'None'}${details ? ` (${details})` : ''}`;
        })
        .join('\n');
    const castBlock = `<active_character_profiles>\n${castLines}\n</active_character_profiles>`;

    // Format relationships using plain editorial trust labels (zero numeric X/10 scores)
    const relsRawXml = buildRelationshipFrictionBlock(maskedCast, relationships);
    const relsBlock = `<character_relationships>\n${relsRawXml.replace(
        /<trust_level>([^<]+)\/10<\/trust_level>/g,
        (_m, n) => `<trust_level>${describeTrustLevel(n)}</trust_level>`
    )}\n</character_relationships>`;

    const arcStory =
        futureSecrets.length > 0
            ? {
                  ...story,
                  major_surprises_and_twists: scrubSecretCleanly(
                      str(story.major_surprises_and_twists),
                      futureSecrets,
                      castNames
                  ),
                  counterforce_engine: scrubSecretCleanly(
                      str(story.counterforce_engine),
                      futureSecrets,
                      castNames
                  ),
                  foundational_payoffs: scrubSecretCleanly(
                      str(story.foundational_payoffs),
                      futureSecrets,
                      castNames
                  ),
                  character_arcs: Array.isArray(story.character_arcs)
                      ? (story.character_arcs as Array<Record<string, unknown>>).map((arc) => {
                            const cloned = { ...arc };
                            for (const f of [
                                'description',
                                'lie_believed',
                                'truth_needed',
                                'arc_catalyst',
                                'web_pressure'
                            ]) {
                                if (typeof cloned[f] === 'string') {
                                    cloned[f] = scrubSecretCleanly(
                                        cloned[f] as string,
                                        futureSecrets,
                                        castNames
                                    );
                                }
                            }
                            return cloned;
                        })
                      : story.character_arcs
              }
            : story;

    const arcBlock = `<story_arc>
<core_thematic_argument>${str(story.core_thematic_argument)}</core_thematic_argument>
<starting_value_state>${str(story.starting_value_state)}</starting_value_state>
<ending_value_state>${str(story.ending_value_state)}</ending_value_state>
<inciting_incident>${str(story.inciting_incident)}</inciting_incident>${str(arcStory.counterforce_engine) ? `\n<counterforce_engine>${str(arcStory.counterforce_engine)}</counterforce_engine>` : ''}
<major_surprises_and_twists>${str(arcStory.major_surprises_and_twists)}</major_surprises_and_twists>${str(arcStory.foundational_payoffs) ? `\n<foundational_payoffs>${str(arcStory.foundational_payoffs)}</foundational_payoffs>` : ''}
${buildCharacterArcsBlock(arcStory, { includeCornerRole: false })}
</story_arc>`;

    const threadsBlock = `<narrative_threads>\n${threads
        .map((t) => {
            const rawTradeoff = str(t.collision_tradeoff);
            const cleanTradeoff =
                rawTradeoff && futureSecrets.length > 0
                    ? scrubSecretCleanly(rawTradeoff, futureSecrets, castNames)
                    : rawTradeoff;
            return `<thread><thread_id>${str(t.id)}</thread_id><name>${str(t.name)}</name><description>${str(t.description)}</description>${cleanTradeoff ? `<collision_tradeoff>${cleanTradeoff}</collision_tradeoff>` : ''}</thread>`;
        })
        .join('\n')}\n</narrative_threads>`;

    // Stage 4: Batch-scoped scale, Bookends, focused Acts, Secret Briefing, Per-Form Guide, Planned Sequences
    const batchScaleBlock = formatSequenceStoryScale(story, form, batch);
    const isSubsetBatch = batch.from > 1 || batch.to < total;
    const activeActNum = isSubsetBatch
        ? (batch.actNumber ??
              form.acts.find(
                  (a) =>
                      a.sequences.length > 0 &&
                      batch.from >= a.sequences[0].number &&
                      batch.to <= a.sequences[a.sequences.length - 1].number
              )?.number)
        : undefined;

    const actsBlock = `<act_descriptions>\n${acts
        .map((a) => {
            const actNum = Number(a.number || 1);
            const actSecretsToScrub = allVault.filter((sec) => {
                if (!sec || str(sec.status).toLowerCase() === 'revealed') return false;
                if (
                    isHiddenThisBook(
                        sec as Parameters<typeof isHiddenThisBook>[0],
                        story as Partial<Story>
                    )
                ) {
                    return true;
                }
                const revSeq = getRevealSeq(sec, form);
                const revAct = Number(
                    (sec.reveal_anchor as Record<string, unknown> | undefined)?.act_number ||
                        sec.reveal_target_act ||
                        form.acts.length
                );
                return revSeq > batch.to || revAct > actNum;
            });
            const focus =
                activeActNum !== undefined
                    ? actNum === activeActNum
                        ? 'active'
                        : actNum < activeActNum
                          ? 'completed'
                          : 'horizon'
                    : undefined;
            return formatActForSequencePlanner(a, form, actSecretsToScrub, castNames, {
                focus,
                batch: activeActNum === actNum ? batch : null
            });
        })
        .join('\n\n')}\n</act_descriptions>`;

    const secretBriefing = formatSecretBriefingForSequenceBatch(story, form, batch, plannedBefore);
    const formGuide = formatSequenceFormGuideXml(form, batch.from === 1 && batch.to === total ? null : batch);
    const plannedBlock = formatPlannedSequencesXml(plannedBefore);

    const sections = [
        overallInfo,
        audioDramaBlock,
        boundariesBlock,
        genreBlock,
        toneBlock,
        loreText,
        seriesBlock,
        lockedBlock,
        formXml,
        castBlock,
        relsBlock,
        arcBlock,
        threadsBlock,
        batchScaleBlock,
        bookendsBlock,
        actsBlock,
        secretBriefing,
        formGuide,
        plannedBlock
    ].filter((s) => Boolean(s && s.trim()));

    return `${sections.join('\n\n')}${CACHE_POINT}`;
}
