/**
 * @module pipeline/sceneBlueprintPromptBuilder
 * Scene planner prompt assembly: static per-sequence context (length plan,
 * narrative styles, lore, epistemic propositions, serial plan) and the
 * per-attempt planner prompt with retry mandates.
 */

import {
    sampleSequencePlanningSparks,
    type NarrativeModeDefinition
} from '@/config';
import {
    buildScenePlannerContinuityBlock,
    ensureEpistemicGraph,
    selectActivePropositionsForPrompt,
    type ContinuityStoryState
} from '@/domain/continuity';
import { scrubSecretCleanly } from '@/domain/story';
import {
    formatLongformSceneDirectives,
    planSerialSequence,
    type SerialSequencePlan
} from '@/domain/serial';
import { isHiddenThisBook } from '@/domain/series';
import {
    actForSequence,
    buildSceneCountTargetBlock,
    computeSequenceLengthPlan,
    formOf,
    formatLoreForPrompt,
    formatSceneCraftXml,
    getAuthorNoteXml,
    resolveCharacter,
    sanitizeStoryContextForPosition,
    scenePlannerBookendsBlock,
    storySequenceCount,
    type SequenceLengthPlan
} from '@/domain/story';
import type { CastMember, LoreItem, Story } from '@/types';
import { escapeXml } from '@/utils';
import {
    asArray,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';

export interface ScenePlannerPromptContext {
    lengthPlan: SequenceLengthPlan;
    sceneTargetBlock: string;
    targetFloor: number;
    targetIdeal: number;
    availableStylesXml: string;
    worldPrimerBlock: string;
    sequenceLoreBlock: string;
    epistemicPromptBlock: string;
    serialPlan: SerialSequencePlan | null;
}

export interface ScenePlannerPromptContextInput {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    seqIdx: number;
    currentSequence: Record<string, unknown>;
    currentSeqNum: number;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
}

export async function buildScenePlannerPromptContext(
    input: ScenePlannerPromptContextInput
): Promise<ScenePlannerPromptContext> {
    const { ctx, storyToUse, seqIdx, currentSequence, currentSeqNum, allNarrativeModes } = input;

    const lengthPlan = computeSequenceLengthPlan(
        storyToUse as Partial<Story> & Record<string, unknown>,
        seqIdx
    );
    const sceneTargetBlock = buildSceneCountTargetBlock(lengthPlan, seqIdx, currentSequence);
    const targetFloor = lengthPlan.floor;
    const targetIdeal = lengthPlan.idealScenes;

    const availableStylesXml =
        `<available_narrative_styles>\n` +
        Object.values(allNarrativeModes)
            .map((m) => {
                const mRec = m as unknown as Record<string, unknown>;
                const name = asString(mRec.name) || asString(mRec.title) || m.id;
                const categoryAttr = mRec.category
                    ? ` category="${escapeXml(asString(mRec.category))}"`
                    : '';
                const desc = [
                    asString(m.context),
                    mRec.boundaryNote ? `Boundary Note: ${asString(mRec.boundaryNote)}` : ''
                ]
                    .filter(Boolean)
                    .join(' ');
                return `  <style id="${escapeXml(m.id)}" name="${escapeXml(name)}"${categoryAttr}>\n    <context>${escapeXml(desc)}</context>\n  </style>`;
            })
            .join('\n') +
        `\n</available_narrative_styles>`;

    const seqQuery = `Sequence ${currentSeqNum}: ${asString(currentSequence.title)}. ${asString(currentSequence.description) || asString(currentSequence.sequence_objective)}`;
    const seqLoreDocs = await ctx.retrieveContext(
        seqQuery,
        0.6,
        (meta) =>
            !meta ||
            !meta.valid_from_act ||
            Number(meta.valid_from_act) <= Number(currentSequence.parent_act || 1),
        asArray<LoreItem>(storyToUse.lore)
    );
    const worldPrimerBlock = formatLoreForPrompt(asString(storyToUse.world_primer) || null, null);
    const sequenceLoreBlock = formatLoreForPrompt(null, seqLoreDocs);

    const storyCastList = asArray<CastMember & Record<string, unknown>>(storyToUse.cast);
    const seqCastNamesRaw = [
        ...asArray<unknown>(currentSequence.characters_in_focus),
        ...asArray<unknown>(currentSequence.cast_names),
        ...asArray<unknown>(currentSequence.characters),
        ...asArray<unknown>(currentSequence.active_cast),
        ...(currentSequence.pov_character ? [currentSequence.pov_character] : [])
    ]
        .map((v) => asString(v).trim().toLowerCase())
        .filter(Boolean);
    const matchedSeqCast =
        seqCastNamesRaw.length > 0
            ? storyCastList.filter((c) => {
                  const cName = asString(c.name).trim().toLowerCase();
                  const cId = asString(c.id).trim().toLowerCase();
                  return seqCastNamesRaw.some(
                      (n) => (cName && (cName === n || cName.includes(n))) || (cId && cId === n)
                  );
              })
            : [];
    const activeCastInSeq = matchedSeqCast.length > 0 ? matchedSeqCast : storyCastList;
    const epGraph = ensureEpistemicGraph(storyToUse as ContinuityStoryState);
    const epPropLines = selectActivePropositionsForPrompt(epGraph, activeCastInSeq, {
        limit: 20,
        includeRootLies: true,
        excludeSecrets: true
    }).map(
        (p) =>
            `- Proposition [${p.id}]: "${p.claim_text}" (Objective Status: ${p.objective_truth})`
    );
    const seqSecretLines = Array.isArray(storyToUse.secret_vault)
        ? asArray<Record<string, unknown>>(storyToUse.secret_vault).map(
              (s) =>
                  `- Secret [prop_${asString(s.id)}_truth]: "${asString(s.title)}" (Status: ${asString(s.status) || 'dormant'}) -> ${
                      isHiddenThisBook(s as Parameters<typeof isHiddenThisBook>[0], storyToUse)
                          ? `HELD for Book ${asString(s.reveal_book)}: never reveal or confirm in this book`
                          : `Target Reveal: Sequence ${asRecord(s.reveal_anchor).sequence_number || s.reveal_target_sequence || 7}`
                  }`
          )
        : [];
    const combinedEpistemicLines = [...seqSecretLines, ...epPropLines].join('\n');
    const epistemicPromptBlock = combinedEpistemicLines
        ? `<active_epistemic_propositions>\n${combinedEpistemicLines}\n</active_epistemic_propositions>\n\n`
        : '';

    // A serial plans this sequence's episodes once, so every attempt sees the same plan.
    const serialPlan = planSerialSequence(
        (ctx.getStory() || storyToUse) as Partial<Story>,
        currentSeqNum,
        asArray((ctx.getStory() || storyToUse).sequences).length || 8
    );
    return {
        lengthPlan,
        sceneTargetBlock,
        targetFloor,
        targetIdeal,
        availableStylesXml,
        worldPrimerBlock,
        sequenceLoreBlock,
        epistemicPromptBlock,
        serialPlan
    };
}

export interface ScenePlannerAttemptPromptInput {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    seqIdx: number;
    currentSequence: Record<string, unknown>;
    currentSeqNum: number;
    attempts: number;
    plannedSceneCount: number;
    context: ScenePlannerPromptContext;
}

export function buildScenePlannerAttemptPrompt(input: ScenePlannerAttemptPromptInput): string {
    const {
        ctx,
        storyToUse,
        seqIdx,
        currentSequence,
        currentSeqNum,
        attempts,
        plannedSceneCount,
        context
    } = input;
    const {
        sceneTargetBlock,
        targetFloor,
        targetIdeal,
        availableStylesXml,
        worldPrimerBlock,
        sequenceLoreBlock,
        epistemicPromptBlock,
        serialPlan
    } = context;

    const liveStoryForScenes = ctx.getStory() || storyToUse;
    const liveSeqs = asArray<Record<string, unknown>>(liveStoryForScenes.sequences);
    const liveSequence = liveSeqs[seqIdx] || currentSequence;
    const liveSeqNum = Number(liveSequence.number || currentSeqNum);
    const sanitizedRosterStory = sanitizeStoryContextForPosition(
        liveStoryForScenes as Partial<Story> & Record<string, unknown>,
        Number(liveSequence.parent_act || actForSequence(liveSeqNum, formOf(liveStoryForScenes))),
        liveSeqNum
    );
    const rosterCastList = asArray<CastMember & Record<string, unknown>>(sanitizedRosterStory.cast);
    const rosterArcs = asArray<Record<string, unknown>>(sanitizedRosterStory.character_arcs);
    const castRosterBlock = `<cast_roster>\n${rosterCastList
        .map((c, idx) => {
            const matchedArc =
                rosterArcs.find((arc) => {
                    const resolved = resolveCharacter(arc.char_id, rosterCastList);
                    return Boolean(
                        resolved &&
                            ((c.id && resolved.id === c.id) || resolved.name === c.name)
                    );
                }) ||
                (rosterArcs[idx] && !rosterArcs[idx].char_id ? rosterArcs[idx] : undefined);
            const extras = [
                c.human_sympathy ? `Human Sympathy: ${asString(c.human_sympathy)}` : '',
                matchedArc?.arc_catalyst
                    ? `Arc Catalyst: ${asString(matchedArc.arc_catalyst)}`
                    : '',
                matchedArc?.web_pressure
                    ? `Web Dynamic: ${asString(matchedArc.web_pressure)}`
                    : '',
                liveSeqNum >= 7 && matchedArc?.truth_needed
                    ? `Realization / Truth: ${asString(matchedArc.truth_needed)}`
                    : ''
            ].filter(Boolean);
            const extrasSuffix = extras.length > 0 ? `, ${extras.join(', ')}` : '';
            return `- ${c.name} (${c.role}${c.corner_role ? ` [${asString(c.corner_role)}]` : ''}): Safety Habit / Flaw: ${c.core_flaw || 'None'}, Yearning: ${c.core_desire || 'None'}${extrasSuffix}`;
        })
        .join('\n')}\n</cast_roster>`;
    const activeActAndSeqXml = formatSceneCraftXml(
        formOf(ctx.getStory()),
        seqIdx,
        liveSeqs,
        liveSequence
    );
    const sceneContinuityBlock = buildScenePlannerContinuityBlock(
        liveStoryForScenes as ContinuityStoryState,
        seqIdx,
        liveSequence
    );
    // Cache order (docs/PROMPT_CACHE_ORDER.md): what every sequence of this story shares
    // comes first, what belongs to this sequence follows. The dispatcher finds the
    // shared start by itself when the planner runs again within five minutes.
    const bookendsBlock = scenePlannerBookendsBlock(liveStoryForScenes, liveSeqNum);
    const storySparksBlock =
        liveSeqNum >= 2
            ? sampleSequencePlanningSparks(
                  `${asString(liveStoryForScenes.id) || asString(liveStoryForScenes.title) || 'story'}:seq${liveSeqNum}`,
                  2
              )
            : '';
    const seqDescTrimmed = asString(liveSequence.description).trim();
    const seqObjTrimmed = asString(liveSequence.sequence_objective).trim();
    const showSeqObjective = Boolean(seqObjTrimmed && seqObjTrimmed !== seqDescTrimmed);
    const castNamesForScrub = rosterCastList.map((c) => asString(c.name)).filter(Boolean);
    const unrevealedAtSeq = asArray<Record<string, unknown>>(liveStoryForScenes.secret_vault).filter(
        (sec) => {
            if (!sec || asString(sec.status).toLowerCase() === 'revealed') return false;
            if (isHiddenThisBook(sec as Parameters<typeof isHiddenThisBook>[0], liveStoryForScenes)) {
                return true;
            }
            const revSeq = Number(
                asRecord(sec.reveal_anchor).sequence_number || sec.reveal_target_sequence || 7
            );
            return revSeq > liveSeqNum;
        }
    );
    const scrubSeqText = (txt: string) =>
        unrevealedAtSeq.length > 0 ? scrubSecretCleanly(txt, unrevealedAtSeq, castNamesForScrub) : txt;

    const canonicalLocs = asArray<unknown>(liveSequence.canonical_locations)
        .map((v) => asString(v))
        .filter(Boolean);
    const charsInFocus = asArray<unknown>(liveSequence.characters_in_focus)
        .map((v) => asString(v))
        .filter(Boolean);
    const seqThreadStorylines = asArray<Record<string, unknown>>(liveSequence.thread_storylines)
        .map((ts) => {
            const tid = asString(ts.thread_id);
            const adv = scrubSeqText(asString(ts.storyline_advancement));
            const weave = scrubSeqText(asString(ts.weaving_interaction));
            return tid && adv
                ? `  - ${tid}: ${adv}${weave ? ` (Cross-pressure: ${weave})` : ''}`
                : '';
        })
        .filter(Boolean);
    const oppMove = scrubSeqText(asString(liveSequence.opposition_move));
    const seqSetups = asArray<Record<string, unknown>>(liveSequence.setups_and_payoffs)
        .map((sp) => {
            const kind = asString(sp.kind) === 'payoff' ? 'Payoff' : 'Plant';
            const target = asString(sp.target_id) ? ` (${asString(sp.target_id)})` : '';
            const detail = scrubSeqText(asString(sp.detail));
            const cover = asString(sp.benign_cover)
                ? ` [Cover: ${scrubSeqText(asString(sp.benign_cover))}]`
                : '';
            const evr = asString(sp.expectation_vs_reality)
                ? ` [Expectation vs Reality: ${scrubSeqText(asString(sp.expectation_vs_reality))}]`
                : '';
            return detail ? `  - ${kind}${target}: ${detail}${cover}${evr}` : '';
        })
        .filter(Boolean);
    const seqRelShifts = asArray<Record<string, unknown>>(liveSequence.relationship_shifts)
        .map((rs) => {
            const from = asString(rs.from);
            const to = asString(rs.to);
            const dyn = scrubSeqText(asString(rs.target_dynamic));
            const cat = asString(rs.catalyst) ? ` (Catalyst: ${scrubSeqText(asString(rs.catalyst))})` : '';
            return dyn ? `  - ${from} -> ${to}: ${dyn}${cat}` : '';
        })
        .filter(Boolean);
    const bridgeLines = [
        canonicalLocs.length > 0 ? `Canonical Locations: ${canonicalLocs.join(', ')}` : '',
        charsInFocus.length > 0 ? `Characters in Focus: ${charsInFocus.join(', ')}` : '',
        seqThreadStorylines.length > 0
            ? `Thread Storylines & Cross-Pressures:\n${seqThreadStorylines.join('\n')}`
            : '',
        oppMove ? `Opposition & Counter-Pressure: ${oppMove}` : '',
        seqSetups.length > 0 ? `Sequence Setups & Payoffs:\n${seqSetups.join('\n')}` : '',
        seqRelShifts.length > 0 ? `Sequence Relationship Shifts:\n${seqRelShifts.join('\n')}` : ''
    ]
        .filter(Boolean)
        .join('\n');

                let prompt = `<story_bible_context>
Synthesized Authorial Persona: ${asString(liveStoryForScenes.synthesized_authorial_persona)}
Genre Pacing & Rules: ${asString(liveStoryForScenes.genre_pacing_and_dialogue_rules)}
Strict Anti-Patterns: ${asString(liveStoryForScenes.strict_anti_patterns)}
World Bible: ${asString(liveStoryForScenes.status_quo)}
</story_bible_context>
${getAuthorNoteXml(liveStoryForScenes as Partial<Story> & Record<string, unknown>)}

${availableStylesXml}

${worldPrimerBlock ? `${worldPrimerBlock}\n\n` : ''}${castRosterBlock}

Plan approximately ${targetIdeal} high-leverage Scene Blueprints for Sequence ${liveSeqNum}: ${asString(liveSequence.title)}.
Sequence Description & Mandates: ${scrubSeqText(asString(liveSequence.description))}
${liveSequence.starting_state ? `Sequence Starting State / Entry Anchor: ${scrubSeqText(asString(liveSequence.starting_state))}\n` : ''}${showSeqObjective ? `Sequence Objective: ${scrubSeqText(seqObjTrimmed)}\n` : ''}${liveSequence.dramatic_question ? `Dramatic Question: ${scrubSeqText(asString(liveSequence.dramatic_question))}\n` : ''}${liveSequence.sequence_climax ? `Sequence Climax: ${scrubSeqText(asString(liveSequence.sequence_climax))}\n` : ''}${liveSequence.ending_hook ? `Sequence Ending Hook: ${scrubSeqText(asString(liveSequence.ending_hook))}\n` : ''}${liveSequence.next_sequence_boundary_guard ? `Sequence Boundary Guard (Do NOT Preempt Next Sequence): ${scrubSeqText(asString(liveSequence.next_sequence_boundary_guard))}\n` : ''}${liveSequence.four_corner_movement ? `\nSequence Four-Corner Movement (Safety Habit testing): ${scrubSeqText(asString(liveSequence.four_corner_movement))}\n` : ''}${bridgeLines ? `\n${bridgeLines}\n` : ''}${liveStoryForScenes.heart_of_the_dilemma ? `\nCentral Human Dilemma: "${asString(liveStoryForScenes.heart_of_the_dilemma)}"\n` : ''}
${sceneTargetBlock}

${sceneContinuityBlock}

${activeActAndSeqXml}

${sequenceLoreBlock ? `${sequenceLoreBlock}\n\n` : ''}${epistemicPromptBlock}${formatLongformSceneDirectives(liveStoryForScenes, liveSeqNum, 'planner', liveSeqs.length || storySequenceCount(liveStoryForScenes), undefined, serialPlan?.plans)}

MANDATORY LORE, CAST & BOUNDARY CONTINUITY DIRECTIVES:
1. Lore Grounding: Ground all scene settings, environments, factions, and institutional rules in the established world lore provided in <world_primer> and <relevant_lore>. Prioritize established locations and organizations from the world lore before inventing new ones.
2. Canonical Cast Roster: Select POV characters (<pov_character>) and scene participants (<characters_present>) strictly from the canonical characters in <cast_roster>. Do not invent extraneous primary or protagonist characters.
3. Cross-Sequence Spatial & Character Continuity: Align Scene ${liveSeqNum}.1 smoothly with <previous_sequence_handoff>, never re-introducing characters who already met in an earlier sequence as strangers, and ensure Scene ${liveSeqNum}.last lands at the exact threshold required by <next_sequence_lookahead_and_boundary_guard> without preempting the next sequence's events or character introductions.
${bookendsBlock ? `\n${bookendsBlock}` : ''}${storySparksBlock ? `\n\n${storySparksBlock}` : ''}`;
    if (attempts > 1) {
        prompt += `\n\nCRITICAL RETRY MANDATE: Your previous response provided only ${plannedSceneCount} scene(s). A minimum of ${targetFloor} scenes is required for Sequence ${currentSeqNum} to ensure adequate narrative scope.
You must expand the dramatic runway and plan at least ${targetFloor} distinct scenes. Each scene MUST be strictly enclosed inside <scene>...</scene> tags and MUST include an explicit <dominant_narrative_mode> selected from <available_narrative_styles>:\n<scene>\n  <scene_id>${liveSeqNum}.1</scene_id>\n  <title>...</title>\n  <dominant_narrative_mode>EXACT_STYLE_ID</dominant_narrative_mode>\n  <pov_character>...</pov_character>\n  <setting>...</setting>\n  <transition_jump>...</transition_jump>\n  <entrance_conditions>...</entrance_conditions>\n  <scene_events>One paragraph defining what actually happens in this scene—the concrete plot actions and key events that must take place.</scene_events>\n  <atmospheric_overview>...</atmospheric_overview>\n  <modality_hand>...</modality_hand>\n  <characters_present>...</characters_present>\n  <goal>...</goal>\n  <value_shift>...</value_shift>\n  <exit_hook>...</exit_hook>\n  <epistemic_friction_level>HIGH | MODERATE | LOW</epistemic_friction_level>\n  <activation_contexts>...</activation_contexts>\n  <target_epistemic_deltas>\n    <delta holder="..." proposition="..." operation="ELEVATE_SUSPICION | ACQUIRE | INVALIDATE" to_stance="SUSPECTS_TRUE | BELIEVES_TRUE" to_confidence="0.45" trigger_clue="..." />\n  </target_epistemic_deltas>\n</scene>`;
    }
    return prompt;
}
