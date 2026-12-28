/**
 * @module domain/story/actPromptContext
 * Shared-prefix 5-stage cognitive funnel context builder for Act Agent, Act Reviewer,
 * and Story-Aware Structural Surgical Editor, plus unified downstream Act formatting.
 */

import { isStatusQuoTopic } from '@/domain/memory/canonKeyHelpers';
import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import { isHiddenThisBook } from '@/domain/series';
import type {
    ActKnot,
    ActRelationshipShift,
    ActSetupPayoffItem,
    ActThreadPosition,
    CastMember,
    LoreItem,
    Story,
    StoryForm
} from '@/types';
import { safeEscapeRegex, stripXmlTags } from '@/utils';
import {
    formatAudioDramaPlanningBlock,
    formatBookTypeLabel
} from './audioDramaPlanning';
import { actPlannerBookendsBlock } from './bookends';
import {
    CONTENT_CATEGORIES,
    CONTENT_CATEGORY_LABELS,
    CONTENT_LEVELS,
    CONTENT_VEIL_TOPICS,
    normalizeContentDial
} from './contentDial';
import {
    buildCharacterArcsBlock,
    buildRelationshipFrictionBlock,
    describeTrustLevel
} from './entities';
import { formSequenceCount, formSequenceWeights } from './form';
import { formatActFunctionGuideXml, formatStoryFormXml } from './formPrompt';
import { parseStructuredGenre, parseStructuredTone } from './storyStyleBlocks';

const str = (val: unknown): string => (typeof val === 'string' ? val.trim() : val == null ? '' : String(val).trim());

/** Excludes Status Quo / World Bible duplicate entries from Act-level lore retrieval. */
export function filterActLoreItems<T extends Partial<LoreItem>>(lore: ReadonlyArray<T>): T[] {
    return (lore || []).filter((item) => {
        if (!item) return false;
        return !isStatusQuoTopic(str(item.topic));
    });
}

/** Concise macro-planning content limits without scene-drafting prose copy. */
export function formatMacroContentLimitsXml(rawDial: unknown): string {
    const dial = normalizeContentDial(rawDial);
    if (!dial) return '';
    const activeCategories = CONTENT_CATEGORIES.filter((category) => typeof dial.levels[category] === 'number');
    if (activeCategories.length === 0 && dial.veils.length === 0) return '';
    const lines = activeCategories.map(
        (category) => `- ${CONTENT_CATEGORY_LABELS[category]}: ${CONTENT_LEVELS[dial.levels[category]!]}.`
    );
    if (dial.veils.length > 0) {
        const named = dial.veils.map(
            (id) => CONTENT_VEIL_TOPICS.find((t) => t.id === id)?.label.toLowerCase() || id
        );
        lines.push(`- Fade to black: ${named.join(', ')}.`);
    }
    lines.push('- Every character in a sexual or romantic relationship is an adult.');
    return `<content_limits>\n[Author content boundaries — honor these across every story decision:]\n${lines.join('\n')}\n</content_limits>`;
}

/** Renders `<secret_vault>` for Act planning with cover stories, knowledge boundaries, and clue schedules. */
export function formatSecretVaultForActPlanner(
    story: Partial<Story> & Record<string, unknown>
): string {
    const vault = Array.isArray(story.secret_vault) ? (story.secret_vault as Array<Record<string, unknown>>) : [];
    const activeSecrets = vault.filter((s) => s && str(s.status).toLowerCase() !== 'revealed');
    if (activeSecrets.length === 0) return '';

    const blocks = activeSecrets.map((sec) => {
        const revealAnchor = (sec.reveal_anchor as Record<string, unknown> | undefined) || {};
        const targetAct = str(revealAnchor.act_number || sec.reveal_target_act || '');
        const targetSeq = str(revealAnchor.sequence_number || sec.reveal_target_sequence || '');
        const hiddenForBook = isHiddenThisBook(
            sec as Parameters<typeof isHiddenThisBook>[0],
            story as Partial<Story>
        );
        const rawKnownBy = sec.known_by_characters ?? sec.known_by;
        const knownBy = Array.isArray(rawKnownBy)
            ? rawKnownBy.map(str).filter(Boolean).join(', ')
            : str(rawKnownBy);
        const rawConcealedFrom = sec.concealed_from_characters ?? sec.concealed_from;
        const concealedFrom = Array.isArray(rawConcealedFrom)
            ? rawConcealedFrom.map(str).filter(Boolean).join(', ')
            : str(rawConcealedFrom);
        const coverObj = (sec.cover_story as Record<string, unknown> | undefined) || {};
        const publicCover = str(
            sec.public_cover_story ||
                coverObj.public_belief ||
                coverObj.public_story ||
                (typeof sec.cover_story === 'string' ? sec.cover_story : '')
        );
        const clues = Array.isArray(sec.clue_schedule)
            ? (sec.clue_schedule as Array<Record<string, unknown>>)
            : [];
        const clueLines = clues
            .map((cl) => {
                const seq = str(cl.sequence_number || cl.sequence || '');
                const dir = str(cl.behavioral_directive);
                const benign = str(cl.benign_reason);
                if (!dir) return '';
                return `      <clue${seq ? ` sequence="${seq}"` : ''}>\n        <behavioral_directive>${dir}</behavioral_directive>${benign ? `\n        <benign_reason>${benign}</benign_reason>` : ''}\n      </clue>`;
            })
            .filter(Boolean)
            .join('\n');

        return `  <secret id="${str(sec.id || sec.title)}" category="${str(sec.category || 'plot_mystery')}">
    <title>${str(sec.title)}</title>
    <truth>${str(sec.truth)}</truth>${publicCover ? `\n    <public_cover_story>${publicCover}</public_cover_story>` : ''}${knownBy ? `\n    <known_by>${knownBy}</known_by>` : ''}${concealedFrom ? `\n    <concealed_from>${concealedFrom}</concealed_from>` : ''}${str(sec.climax_impact) ? `\n    <climax_impact>${str(sec.climax_impact)}</climax_impact>` : ''}
    <reveal_policy>${
        hiddenForBook
            ? `HELD for Book ${str(sec.reveal_book)}: never disclose or confirm in this book.`
            : `Reveal in Act ${targetAct || 'final'}${targetSeq ? ` (Sequence ${targetSeq})` : ''}. Keep <truth> undisclosed in all earlier acts.`
    }</reveal_policy>${clueLines ? `\n    <clue_schedule>\n${clueLines}\n    </clue_schedule>` : ''}
  </secret>`;
    });

    return `<secret_vault>\n${blocks.join('\n')}\n</secret_vault>`;
}

export interface BuildActSharedContextParams {
    story: Partial<Story> & Record<string, unknown>;
    form: StoryForm;
    actLoreBlocks?: string;
    seriesBlock?: string;
}

/**
 * Builds the identical Stages 1–4 shared context prefix for Act Generator, Act Reviewer,
 * and Story-Aware Structural Surgical Editor, ending with `CACHE_POINT`.
 */
export function buildActSharedContext({
    story,
    form,
    actLoreBlocks = '',
    seriesBlock = ''
}: BuildActSharedContextParams): string {
    const styleObj = ((story.style as Record<string, unknown> | undefined) || {}) as Record<string, unknown>;
    const parsedGenre = parseStructuredGenre(styleObj.genre_raw || styleObj.genre, styleObj);
    const parsedTone = parseStructuredTone(styleObj.tone_raw || styleObj.mood, styleObj);
    const cast = (Array.isArray(story.cast) ? story.cast : []) as Array<CastMember & Record<string, unknown>>;
    const threads = Array.isArray(story.threads) ? (story.threads as Array<Record<string, unknown>>) : [];
    const relationships = (story.relationships || {}) as Record<string, Record<string, unknown>>;

    // Stage 1: Mission, Scale, Author Direction & Macro Lens
    const wordTarget = Number(story.target_word_count) || 80000;
    const bookTypeLabel = formatBookTypeLabel(story.book_type);
    const weights = formSequenceWeights(form);
    const actShares = form.acts
        .map((act) => {
            const share = act.sequences.reduce((sum, s) => sum + (weights[s.number - 1] || 0), 0);
            return `Act ${act.number} (~${Math.round(share * 100)}%, ${act.sequences.length} seq)`;
        })
        .join(', ');

    const overallInfo = `<overall_story_information>
<concept>${str(story.concept)}</concept>
${str(story.heart_of_the_dilemma) ? `<heart_of_the_dilemma>${str(story.heart_of_the_dilemma)}</heart_of_the_dilemma>\n` : ''}<status_quo>${str(story.status_quo)}</status_quo>
<story_scale>${wordTarget} words (${bookTypeLabel}) across ${form.acts.length} acts and ${formSequenceCount(form)} sequences (${actShares}).</story_scale>
</overall_story_information>`;
    const audioDramaBlock = formatAudioDramaPlanningBlock(story, 'act');

    const authorNote = str(story.author_note);
    const macroLimits = formatMacroContentLimitsXml(story.content_dial);
    const authorDirectionParts = [
        authorNote ? `<author_note>\n${authorNote}\n</author_note>` : '',
        macroLimits
    ].filter(Boolean);
    const authorDirectionBlock = authorDirectionParts.length
        ? `\n\n<author_direction>\n${authorDirectionParts.join('\n')}\n</author_direction>`
        : '';

    const primaryEngine = parsedGenre.primaryEngine || (styleObj.genre ? stripXmlTags(styleObj.genre) : 'Fiction');
    const genreBlock = `<genre_classification>
  <primary_engine>${primaryEngine}</primary_engine>
  <played_straight>${parsedGenre.playedStraight || 'Standard genre conventions'}</played_straight>
  <ruthlessly_subverted>${parsedGenre.ruthlesslySubverted || 'Subvert predictable clichés'}</ruthlessly_subverted>
  <boundaries>${parsedGenre.boundaries || 'No arbitrary immersion breaks'}</boundaries>
</genre_classification>`;

    const triangulation =
        parsedTone.authorialTriangulation || (styleObj.mood ? stripXmlTags(styleObj.mood) : 'Evocative and grounded');
    const toneBlock = `<tone_and_atmosphere>
  <authorial_triangulation>${triangulation}</authorial_triangulation>
</tone_and_atmosphere>`;

    const antiPatterns = str(story.strict_anti_patterns);
    const antiPatternsBlock = antiPatterns ? `\n\n<strict_anti_patterns>\n${antiPatterns}\n</strict_anti_patterns>` : '';

    // Stage 2: Characters, Relationships & Thematic Engine (zero vocal_cadence, zero deep_profile, single corner_role)
    const castLines = cast
        .map((c) => {
            const roleBadge = c.corner_role ? ` [${str(c.corner_role)}]` : '';
            const details = (c.details || {}) as Record<string, unknown>;
            const canonicalFacts = str(details.history).replace(/\s+/g, ' ').trim();
            const fourCornerDetails = [
                c.summary ? `Summary: ${str(c.summary)}` : '',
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
            return `- ${c.name} (${c.role || 'Character'}${roleBadge}): Flaw / Safety Habit: ${str(c.core_flaw) || 'None'}, Core Yearning: ${str(c.core_desire) || 'None'}${fourCornerDetails ? ` (${fourCornerDetails})` : ''}`;
        })
        .join('\n');
    const castBlock = `<active_character_profiles>\n${castLines}\n</active_character_profiles>`;
    const relsRawXml = buildRelationshipFrictionBlock(cast, relationships);
    const relsBlock = `<character_relationships>\n${relsRawXml.replace(
        /<trust_level>([^<]+)\/10<\/trust_level>/g,
        (_m, n) => `<trust_level>${describeTrustLevel(n)}</trust_level>`
    )}\n</character_relationships>`;

    const arcBlock = `<story_arc>
<core_thematic_argument>${str(story.core_thematic_argument)}</core_thematic_argument>
<starting_value_state>${str(story.starting_value_state)}</starting_value_state>
<ending_value_state>${str(story.ending_value_state)}</ending_value_state>
<inciting_incident>${str(story.inciting_incident)}</inciting_incident>${str(story.counterforce_engine) ? `\n<counterforce_engine>${str(story.counterforce_engine)}</counterforce_engine>` : ''}
<major_surprises_and_twists>${str(story.major_surprises_and_twists)}</major_surprises_and_twists>${str(story.foundational_payoffs) ? `\n<foundational_payoffs>${str(story.foundational_payoffs)}</foundational_payoffs>` : ''}
${buildCharacterArcsBlock(story, { includeCornerRole: false })}
</story_arc>`;

    const threadsBlock = `<narrative_threads>\n${threads
        .map(
            (t) =>
                `<thread><thread_id>${str(t.id)}</thread_id><name>${str(t.name)}</name><description>${str(t.description)}</description>${str(t.collision_tradeoff) ? `<collision_tradeoff>${str(t.collision_tradeoff)}</collision_tradeoff>` : ''}</thread>`
        )
        .join('\n')}\n</narrative_threads>`;

    // Stage 3: Canonical World & Series
    const loreSection = actLoreBlocks ? `${actLoreBlocks}\n\n` : '';
    const seriesSection = seriesBlock ? `${seriesBlock}\n\n` : '';

    // Stage 4: Secrets, Bookends, Form & Macro Pacing
    const secretBlock = formatSecretVaultForActPlanner(story);
    const bookendsBlock = actPlannerBookendsBlock(story);
    const formXml = formatStoryFormXml(form);
    const macroGuide = formatActFunctionGuideXml(form, { macroOnly: true });

    const stageSections = [
        `${overallInfo}${audioDramaBlock ? `\n\n${audioDramaBlock}` : ''}${authorDirectionBlock}\n\n${genreBlock}\n\n${toneBlock}${antiPatternsBlock}`,
        `${castBlock}\n\n${relsBlock}\n\n${arcBlock}\n\n${threadsBlock}`,
        `${loreSection}${seriesSection}`.trim(),
        [secretBlock, bookendsBlock.trim(), formXml, macroGuide].filter(Boolean).join('\n\n')
    ].filter(Boolean);

    return `${stageSections.join('\n\n')}${CACHE_POINT}`;
}

function scrubForAct(text: string, unrevealedSecrets: ReadonlyArray<Record<string, unknown>>): string {
    let out = text;
    for (const sec of unrevealedSecrets) {
        const truth = str(sec.truth);
        const title = str(sec.title);
        if (truth.length > 8) {
            out = out.replace(new RegExp(safeEscapeRegex(truth), 'gi'), '[Crucial Turning Point Withheld]');
        }
        if (title) {
            out = out.replace(new RegExp(safeEscapeRegex(title), 'gi'), '[Key Reversal Pending]');
        }
    }
    return out;
}

/**
 * Formats one Act for downstream Sequence and Bookends planners, rendering all enriched
 * per-act fields cleanly while redacting any secret revealed in a later act.
 */
export function formatActForDownstreamPlanners(
    act: Record<string, unknown>,
    unrevealedSecrets: ReadonlyArray<Record<string, unknown>> = []
): string {
    const scrub = (s: string) => (unrevealedSecrets.length > 0 ? scrubForAct(s, unrevealedSecrets) : s);
    const num = str(act.number || '?');
    const title = scrub(str(act.title || `Act ${num}`));
    const lines: string[] = [`## Act ${num}: ${title}`];

    const mandate = str(act.act_mandate || act.description);
    if (mandate) lines.push(`Mandate: ${scrub(mandate)}`);

    const opposition = str(act.opposition_and_counterpressure);
    if (opposition) lines.push(`Opposition & Counter-Pressure: ${scrub(opposition)}`);

    const worldDev = str(act.world_building_developments);
    if (worldDev) lines.push(`World Developments: ${scrub(worldDev)}`);

    const knots = Array.isArray(act.knots) ? (act.knots as ActKnot[]) : [];
    if (knots.length > 0) {
        const knotText = knots
            .map((k) => {
                const threadsTag = str(k.threads_involved) ? `[${str(k.threads_involved)}] ` : '';
                const col = str(k.collision || k.description);
                const cost = str(k.irreversible_cost || k.interaction);
                return `${threadsTag}${scrub(col)}${cost ? ` -> Cost: ${scrub(cost)}` : ''}`;
            })
            .filter(Boolean)
            .join('; ');
        if (knotText) lines.push(`Thread Knots: ${knotText}`);
    }

    const setups = Array.isArray(act.setups_and_payoffs)
        ? (act.setups_and_payoffs as ActSetupPayoffItem[])
        : [];
    if (setups.length > 0) {
        const setupText = setups
            .map((sp) => {
                const kind = sp.kind === 'payoff' ? 'Payoff' : 'Plant';
                const target = str(sp.target_id) ? ` (${str(sp.target_id)})` : '';
                const twist = str(sp.expectation_vs_reality)
                    ? ` [Expectation vs Reality: ${scrub(str(sp.expectation_vs_reality))}]`
                    : '';
                return `${kind}${target}: ${scrub(str(sp.detail))}${twist}`;
            })
            .filter(Boolean)
            .join(' | ');
        if (setupText) lines.push(`Setups & Payoffs: ${setupText}`);
    }

    const relShifts = Array.isArray(act.relationship_shifts)
        ? (act.relationship_shifts as ActRelationshipShift[])
        : [];
    if (relShifts.length > 0) {
        const shiftText = relShifts
            .map((rs) => {
                const cat = str(rs.catalyst) ? ` (Catalyst: ${scrub(str(rs.catalyst))})` : '';
                return `${str(rs.from)} -> ${str(rs.to)}: ${scrub(str(rs.target_dynamic))}${cat}`;
            })
            .filter(Boolean)
            .join(' | ');
        if (shiftText) lines.push(`Target Relationship Shifts (by end of Act ${num}): ${shiftText}`);
    }

    const handoff = act.act_end_handoff as
        | { point_of_no_return?: string; thread_positions?: ActThreadPosition[] }
        | undefined;
    if (handoff) {
        const pnr = str(handoff.point_of_no_return);
        const tPos = Array.isArray(handoff.thread_positions) ? handoff.thread_positions : [];
        const parts: string[] = [];
        if (pnr) parts.push(`Point of No Return: ${scrub(pnr)}`);
        if (tPos.length > 0) {
            parts.push(
                `Thread Positions: ${tPos.map((tp) => `${str(tp.thread_id)}: ${scrub(str(tp.state))}`).join(' | ')}`
            );
        }
        if (parts.length > 0) lines.push(`End-of-Act Handoff: ${parts.join(' ; ')}`);
    }

    return lines.join('\n');
}
