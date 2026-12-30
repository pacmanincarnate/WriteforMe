/**
 * @module domain/story/scenePromptContext
 * Cache-ordered 4-stage shared context compiler for the Scene Agent, Scene Reviewer,
 * and Scene Surgical Editor, featuring blind-until-reveal secret briefings, plain
 * holder-aware knowledge states, concise act/sequence craft, and end-of-act handoffs.
 */

import { sampleSequencePlanningSparks, type NarrativeModeDefinition } from '@/config';
import { desiresOf } from '@/domain/cast';
import { buildSceneContinuityParts } from '@/domain/continuity/scenePlannerContext';
import type { ContinuityStoryState } from '@/domain/continuity/ledgerTypes';
import {
    isSecretRevealedBefore,
    projectStoryBeforeCoord
} from '@/domain/lifecycle/temporalProjection';
import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import { formatLongformSceneDirectives, type SerialSequencePlan } from '@/domain/serial';
import { isHiddenThisBook } from '@/domain/series';
import type {
    ActRelationshipShift,
    ActSetupPayoffItem,
    ActThreadPosition,
    CastMember,
    Story
} from '@/types';
import { escapeXml } from '@/utils';
import { formatMacroContentLimitsXml } from './actPromptContext';
import { formatAudioDramaPlanningBlock } from './audioDramaPlanning';
import { scenePlannerBookendsBlock } from './bookends';
import type { SequenceLengthPlan } from './bookLengthSpecs';
import {
    buildRelationshipFrictionBlock,
    describeTrustLevel,
    resolveCharacter,
    sanitizeStoryContextForPosition
} from './entities';
import { formActForSequence, formOf, storySequenceCount } from './form';
import { formatScenePlannerCraftXml, formatSequenceFixedPointXml } from './formPrompt';
import {
    formatCompactSceneStylesCatalog,
    formatSceneStoryFoundationXml,
    formatSecretBriefingForScene,
    formatWhatCharactersKnowXml
} from './scenePromptSections';
import { buildSceneCountTargetBlock } from './sceneWordTargetPlanner';
import {
    applyBatchCharacterMasks,
    getRevealSeq,
    scrubSecretCleanly
} from './sequencePromptSections';
import { formatLoreForPrompt, parseStructuredStyle } from './storyStyleBlocks';

export {
    formatCompactSceneStylesCatalog,
    formatSecretBriefingForScene,
    formatWhatCharactersKnowXml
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

export interface BuildSceneSharedContextParams {
    story: Partial<Story> & Record<string, unknown>;
    seqIdx: number;
    currentSequence: Record<string, unknown>;
    currentSeqNum: number;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
    lengthPlan: SequenceLengthPlan;
    sequenceLoreBlock: string;
    serialPlan?: SerialSequencePlan | null;
}

/**
 * Builds the 4-stage cache-ordered shared context for Scene Agent, Scene Reviewer,
 * and Scene Surgical Editor, ending with `CACHE_POINT`.
 */
export function buildSceneSharedContext({
    story: rawStory,
    seqIdx,
    currentSequence,
    currentSeqNum,
    allNarrativeModes,
    lengthPlan,
    sequenceLoreBlock,
    serialPlan = null
}: BuildSceneSharedContextParams): string {
    const rawSeqs = Array.isArray(rawStory.sequences)
        ? (rawStory.sequences as Array<Record<string, unknown>>)
        : [];
    const rawLiveSequence = rawSeqs[seqIdx] || currentSequence;
    const liveSeqNum = Number(rawLiveSequence.number || currentSeqNum || seqIdx + 1);
    const targetCoord = `${liveSeqNum}.1`;
    const story = projectStoryBeforeCoord(rawStory, targetCoord, { mode: 'scene_plan' });

    const form = formOf(story);
    const liveSeqs = Array.isArray(story.sequences)
        ? (story.sequences as Array<Record<string, unknown>>)
        : [];
    const liveSequence = liveSeqs[seqIdx] || currentSequence;
    const parentActNum = Number(
        liveSequence.parent_act || formActForSequence(form, liveSeqNum)
    );

    const allVault = Array.isArray(story.secret_vault)
        ? (story.secret_vault as Array<Record<string, unknown>>)
        : [];
    const unrevealedSecrets = allVault.filter((sec) => {
        if (!sec || isSecretRevealedBefore(sec, targetCoord, story as ContinuityStoryState)) return false;
        if (isHiddenThisBook(sec as Parameters<typeof isHiddenThisBook>[0], story as Partial<Story>)) {
            return true;
        }
        return getRevealSeq(sec, form) > liveSeqNum;
    });

    const sanitizedRosterStory = sanitizeStoryContextForPosition(
        story as Partial<Story> & Record<string, unknown>,
        parentActNum,
        liveSeqNum
    );
    const rosterCastList = (
        Array.isArray(sanitizedRosterStory.cast) ? sanitizedRosterStory.cast : []
    ) as Array<CastMember & Record<string, unknown>>;
    const maskedCast = applyBatchCharacterMasks(rosterCastList, unrevealedSecrets);
    const castNames = maskedCast.map((c) => str(c.name)).filter(Boolean);
    const scrub = (txt: string) =>
        unrevealedSecrets.length > 0 ? scrubSecretCleanly(txt, unrevealedSecrets, castNames) : txt;

    // Stage 1: Story (invariant across sequences)
    const { overallInfoXml, genreXml, toneXml } = formatSceneStoryFoundationXml(story);
    const audioDramaBlock = formatAudioDramaPlanningBlock(story, 'scene');

    const styleObj = ((story.style as Record<string, unknown> | undefined) || {}) as Record<
        string,
        unknown
    >;
    const parsedStyle = parseStructuredStyle(styleObj.style_raw || styleObj.writing_guide, styleObj);
    const avoidParts = [str(story.strict_anti_patterns), str(parsedStyle.antiPatterns)].filter(Boolean);
    const avoidText = avoidParts.length === 2 && avoidParts[0] === avoidParts[1]
        ? avoidParts[0]
        : avoidParts.join(' ');
    const authorNoteText = str(story.author_note);
    const macroLimits = formatMacroContentLimitsXml(story.content_dial);
    const boundaryParts = [
        authorNoteText ? `<author_note>\n${authorNoteText}\n</author_note>` : '',
        macroLimits,
        avoidText ? `<avoid>\n${avoidText}\n</avoid>` : ''
    ].filter(Boolean);
    const storyBoundariesXml =
        boundaryParts.length > 0
            ? `<story_boundaries>\n${boundaryParts.join('\n')}\n</story_boundaries>`
            : '';

    const stylesCatalogXml = formatCompactSceneStylesCatalog(allNarrativeModes);
    const worldPrimerXml = formatLoreForPrompt(str(story.world_primer) || null, null).trim();

    const threads = Array.isArray(story.threads)
        ? (story.threads as Array<Record<string, unknown>>)
        : [];
    const narrativeThreadsXml =
        threads.length > 0
            ? `<narrative_threads>\n${threads
                  .map((t) => {
                      const rawTradeoff = str(t.collision_tradeoff);
                      const tradeoffAttr = rawTradeoff
                          ? ` tradeoff="${escapeXml(scrub(rawTradeoff))}"`
                          : '';
                      return `<thread id="${escapeXml(str(t.id))}" name="${escapeXml(scrub(str(t.name)))}"${tradeoffAttr}>${escapeXml(scrub(str(t.description)))}</thread>`;
                  })
                  .join('\n')}\n</narrative_threads>`
            : '';

    // Stage 2: Cast (masked per sequence position)
    const rosterArcs = Array.isArray(sanitizedRosterStory.character_arcs)
        ? (sanitizedRosterStory.character_arcs as Array<Record<string, unknown>>)
        : [];
    const castRosterXml = `<cast_roster>\n${maskedCast
        .map((c, idx) => {
            const matchedArc =
                rosterArcs.find((arc) => {
                    const resolved = resolveCharacter(arc.char_id, maskedCast);
                    return Boolean(
                        resolved &&
                            ((c.id && resolved.id === c.id) || resolved.name === c.name)
                    );
                }) ||
                (rosterArcs[idx] && !rosterArcs[idx].char_id ? rosterArcs[idx] : undefined);
            const detailsObj = (c.details || {}) as Record<string, unknown>;
            const rawHistory = str(detailsObj.history).replace(/\s+/g, ' ').trim();
            const canonicalFacts = rawHistory ? scrub(rawHistory) : '';
            const extras = [
                c.why_it_makes_sense ? `Why it makes sense: ${scrub(str(c.why_it_makes_sense))}` : '',
                c.what_it_costs_them ? `Cost: ${scrub(str(c.what_it_costs_them))}` : '',
                c.the_hidden_trap ? `Hidden trap: ${scrub(str(c.the_hidden_trap))}` : '',
                c.the_wake_up_call ? `Wake-up call: ${scrub(str(c.the_wake_up_call))}` : '',
                c.human_sympathy ? `Human Sympathy: ${scrub(str(c.human_sympathy))}` : '',
                canonicalFacts ? `Canonical Facts: ${canonicalFacts}` : '',
                matchedArc?.arc_catalyst
                    ? `Arc Catalyst: ${scrub(str(matchedArc.arc_catalyst))}`
                    : '',
                matchedArc?.web_pressure
                    ? `Web Dynamic: ${scrub(str(matchedArc.web_pressure))}`
                    : '',
                liveSeqNum >= 7 && matchedArc?.truth_needed
                    ? `Realization / Truth: ${scrub(str(matchedArc.truth_needed))}`
                    : ''
            ].filter(Boolean);
            const extrasSuffix = extras.length > 0 ? `, ${extras.join(', ')}` : '';
            const roleBadge = c.corner_role ? ` [${humanizeCornerRole(c.corner_role)}]` : '';
            const wants = desiresOf(story as { user_edited?: Record<string, boolean | undefined> }, c, idx);
            const lastingYearning = scrub(wants.lasting || str(c.core_desire)) || 'None';
            const nowPursuit = wants.now ? scrub(wants.now) : '';
            const desireSegment = nowPursuit && nowPursuit !== lastingYearning
                ? `Yearning: ${lastingYearning} (Immediate Pursuit: ${nowPursuit})`
                : `Yearning: ${lastingYearning}`;
            return `- ${c.name} (${c.role || 'Character'}${roleBadge}): Safety Habit / Flaw: ${str(c.core_flaw) || 'None'}, ${desireSegment}${extrasSuffix}`;
        })
        .join('\n')}\n</cast_roster>`;

    const relationships = (story.relationships || {}) as Record<string, Record<string, unknown>>;
    const scrubbedRelationships =
        unrevealedSecrets.length > 0
            ? Object.fromEntries(
                  Object.entries(relationships).map(([k, rel]) => {
                      if (!rel || typeof rel !== 'object') return [k, rel];
                      const nextRel = { ...rel };
                      for (const f of ['current', 'dynamic', 'tension', 'hidden_tension'] as const) {
                          if (typeof nextRel[f] === 'string') {
                              nextRel[f] = scrub(nextRel[f] as string);
                          }
                      }
                      return [k, nextRel];
                  })
              )
            : relationships;
    const relsRawXml = buildRelationshipFrictionBlock(maskedCast, scrubbedRelationships).trim();
    const relsXml = relsRawXml
        ? `<character_relationships>\n${relsRawXml
              .replace(
                  /<trust_level>([^<]+)\/10<\/trust_level>/g,
                  (_m, n) => `<trust>${describeTrustLevel(n)}</trust>`
              )
              .replace(/<(\/?)trust_level>/g, '<$1trust>')}\n</character_relationships>`
        : '';

    // Stage 3: Scene (per-sequence context)
    const continuityParts = buildSceneContinuityParts(
        story as ContinuityStoryState,
        seqIdx,
        liveSequence,
        { unrevealedSecrets, castNames }
    );
    const activeCraftXml = formatScenePlannerCraftXml(form, seqIdx, liveSeqs, liveSequence);

    const actsArr = Array.isArray(story.acts) ? (story.acts as Array<Record<string, unknown>>) : [];
    const formAct = form.acts.find((a) => a.number === parentActNum);
    const isFinalSeqOfAct = formAct
        ? formAct.sequences[formAct.sequences.length - 1]?.number === liveSeqNum
        : false;
    const parentActObj = actsArr.find((a) => Number(a.number) === parentActNum);
    const handoffObj = parentActObj?.act_end_handoff as
        | { point_of_no_return?: string; thread_positions?: ActThreadPosition[] }
        | undefined;
    const actEndHandoffXml = (() => {
        if (!isFinalSeqOfAct || !handoffObj) return '';
        const pnr = scrub(str(handoffObj.point_of_no_return));
        const tPos = Array.isArray(handoffObj.thread_positions) ? handoffObj.thread_positions : [];
        const tLines = tPos
            .map((tp) => {
                const tid = str(tp.thread_id);
                const tState = scrub(str(tp.state));
                return tid && tState
                    ? `    <thread id="${escapeXml(tid)}">${escapeXml(tState)}</thread>`
                    : '';
            })
            .filter(Boolean);
        if (!pnr && tLines.length === 0) return '';
        return `<act_end_handoff act="${parentActNum}">
${pnr ? `  <point_of_no_return>${escapeXml(pnr)}</point_of_no_return>\n` : ''}${tLines.length > 0 ? `  <thread_positions>\n${tLines.join('\n')}\n  </thread_positions>\n` : ''}</act_end_handoff>`;
    })();

    const authorFixedPointXml = formatSequenceFixedPointXml(form, liveSeqNum);
    const relevantLoreXml = scrub(sequenceLoreBlock.trim());
    const secretBriefingXml = formatSecretBriefingForScene(story, form, liveSeqNum, seqIdx);

    const seqCastNamesRaw = [
        ...(Array.isArray(liveSequence.characters_in_focus) ? liveSequence.characters_in_focus : []),
        ...(Array.isArray(liveSequence.characters) ? liveSequence.characters : []),
        ...(Array.isArray(liveSequence.active_cast) ? liveSequence.active_cast : []),
        ...(liveSequence.pov_character ? [liveSequence.pov_character] : [])
    ]
        .map((v) => str(v).toLowerCase())
        .filter(Boolean);
    const matchedSeqCast =
        seqCastNamesRaw.length > 0
            ? maskedCast.filter((c) => {
                  const cName = str(c.name).toLowerCase();
                  const cId = str(c.id).toLowerCase();
                  return seqCastNamesRaw.some(
                      (n) => (cName && (cName === n || cName.includes(n))) || (cId && cId === n)
                  );
              })
            : [];
    const activeCastInSeq = matchedSeqCast.length > 0 ? matchedSeqCast : maskedCast;
    const whatCharsKnowXml = formatWhatCharactersKnowXml(
        story,
        activeCastInSeq,
        unrevealedSecrets,
        castNames,
        targetCoord
    );

    const longformXml = formatLongformSceneDirectives(
        story,
        liveSeqNum,
        'planner',
        liveSeqs.length || storySequenceCount(story),
        undefined,
        serialPlan?.plans
    ).trim();
    const bookendsXml = scenePlannerBookendsBlock(story, liveSeqNum, {
        unrevealedSecrets,
        castNames,
        hasPreviousProse: Boolean(continuityParts.hasPreviousProse)
    }).trim();
    const sparksXml =
        liveSeqNum >= 2
            ? sampleSequencePlanningSparks(
                  `${str(story.id) || str(story.title) || 'story'}:seq${liveSeqNum}`,
                  2
              ).trim()
            : '';

    const seqDescTrimmed = str(liveSequence.description);
    const seqObjTrimmed = str(liveSequence.sequence_objective);
    const showSeqObjective = Boolean(seqObjTrimmed && seqObjTrimmed !== seqDescTrimmed);
    const canonicalLocs = (Array.isArray(liveSequence.canonical_locations)
        ? liveSequence.canonical_locations
        : []
    )
        .map((v) => str(v))
        .filter(Boolean);
    const charsInFocus = (Array.isArray(liveSequence.characters_in_focus)
        ? liveSequence.characters_in_focus
        : []
    )
        .map((v) => str(v))
        .filter(Boolean);
    const seqThreadStorylines = (Array.isArray(liveSequence.thread_storylines)
        ? (liveSequence.thread_storylines as Array<Record<string, unknown>>)
        : []
    )
        .map((ts) => {
            const tid = str(ts.thread_id);
            const adv = scrub(str(ts.storyline_advancement));
            const weave = scrub(str(ts.weaving_interaction));
            return tid && adv
                ? `  - ${tid}: ${adv}${weave ? ` (Cross-pressure: ${weave})` : ''}`
                : '';
        })
        .filter(Boolean);
    const oppMove = scrub(str(liveSequence.opposition_move));
    const seqSetups = (Array.isArray(liveSequence.setups_and_payoffs)
        ? (liveSequence.setups_and_payoffs as ActSetupPayoffItem[])
        : []
    )
        .map((sp) => {
            const kind = str(sp.kind) === 'payoff' ? 'Payoff' : 'Plant';
            const target = str(sp.target_id) ? ` (${str(sp.target_id)})` : '';
            const detail = scrub(str(sp.detail));
            const cover = str(sp.benign_cover)
                ? ` [Cover: ${scrub(str(sp.benign_cover))}]`
                : '';
            const evr = str(sp.expectation_vs_reality)
                ? ` [Expectation vs Reality: ${scrub(str(sp.expectation_vs_reality))}]`
                : '';
            return detail ? `  - ${kind}${target}: ${detail}${cover}${evr}` : '';
        })
        .filter(Boolean);
    const seqRelShifts = (Array.isArray(liveSequence.relationship_shifts)
        ? (liveSequence.relationship_shifts as ActRelationshipShift[])
        : []
    )
        .map((rs) => {
            const from = str(rs.from);
            const to = str(rs.to);
            const dyn = scrub(str(rs.target_dynamic));
            const cat = str(rs.catalyst) ? ` (Catalyst: ${scrub(str(rs.catalyst))})` : '';
            return dyn ? `  - ${from} -> ${to}: ${dyn}${cat}` : '';
        })
        .filter(Boolean);

    const assignmentLines = [
        str(liveSequence.sequence_function)
            ? `Sequence Function: ${scrub(str(liveSequence.sequence_function))}`
            : '',
        str(liveSequence.starting_state)
            ? `Starting State / Entry Anchor: ${scrub(str(liveSequence.starting_state))}`
            : '',
        seqDescTrimmed ? `Description & Mandates: ${scrub(seqDescTrimmed)}` : '',
        showSeqObjective ? `Sequence Objective: ${scrub(seqObjTrimmed)}` : '',
        str(liveSequence.dramatic_question)
            ? `Dramatic Question: ${scrub(str(liveSequence.dramatic_question))}`
            : '',
        str(liveSequence.sequence_climax)
            ? `Sequence Climax: ${scrub(str(liveSequence.sequence_climax))}`
            : '',
        str(liveSequence.ending_hook)
            ? `Sequence Ending Hook: ${scrub(str(liveSequence.ending_hook))}`
            : '',
        str(liveSequence.four_corner_movement)
            ? `Character Pressure (Safety Habit Testing): ${scrub(str(liveSequence.four_corner_movement))}`
            : '',
        canonicalLocs.length > 0 ? `Canonical Locations: ${canonicalLocs.join(', ')}` : '',
        charsInFocus.length > 0 ? `Characters in Focus: ${charsInFocus.join(', ')}` : '',
        seqThreadStorylines.length > 0
            ? `Thread Storylines & Cross-Pressures:\n${seqThreadStorylines.join('\n')}`
            : '',
        oppMove ? `Opposition & Counter-Pressure: ${oppMove}` : '',
        seqSetups.length > 0 ? `Sequence Setups & Payoffs:\n${seqSetups.join('\n')}` : '',
        seqRelShifts.length > 0 ? `Sequence Relationship Shifts:\n${seqRelShifts.join('\n')}` : ''
    ].filter(Boolean);

    const sequenceAssignmentXml = `<sequence_assignment number="${liveSeqNum}" act="${parentActNum}" title="${escapeXml(scrub(str(liveSequence.title)))}">
${assignmentLines.join('\n')}
</sequence_assignment>`;

    const sceneTargetXml = buildSceneCountTargetBlock(lengthPlan, seqIdx, liveSequence);

    const sections = [
        overallInfoXml,
        audioDramaBlock,
        storyBoundariesXml,
        genreXml,
        toneXml,
        worldPrimerXml,
        narrativeThreadsXml,
        stylesCatalogXml,
        castRosterXml,
        relsXml,
        continuityParts.storySoFarXml,
        continuityParts.characterStatesXml,
        continuityParts.continuityLedgerXml,
        continuityParts.previousSequenceXml,
        continuityParts.upcomingSequenceBoundaryXml,
        activeCraftXml,
        actEndHandoffXml,
        authorFixedPointXml,
        relevantLoreXml,
        secretBriefingXml,
        whatCharsKnowXml,
        longformXml,
        bookendsXml,
        sparksXml,
        sequenceAssignmentXml,
        sceneTargetXml
    ].filter((s) => Boolean(s && s.trim()));

    return `${sections.join('\n\n')}${CACHE_POINT}`;
}
