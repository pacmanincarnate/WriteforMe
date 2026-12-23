/**
 * @module pipeline/proseContext
 * 4-tier cache-friendly XML context compiler for the Writing Agent prose & audio drama prompt.
 */

import {
    formatModalityHand,
    formatWriterStoryPositionXml
} from '@/config';
import { normalizeCastBoard, shouldIncludeCharacterInterview } from '@/domain/cast';
import { projectStoryBeforeCoord } from '@/domain/lifecycle/temporalProjection';
import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import {
    buildEarlierSceneIndexContent,
    compileActiveState,
    getSequenceScenesList,
    isPreCatalystSequenceOneScene,
    type ContinuityStoryState
} from '@/domain/continuity';
import { formatLongformSceneDirectives } from '@/domain/serial';
import {
    buildOverusedWordingBlock,
    phraseHabitsLine,
    recentScenePassages
} from '@/domain/slop';
import {
    formOf,
    formatSceneSummary,
    parseValueShiftInput,
    sceneCraftFor,
    storySequenceCount
} from '@/domain/story';
import { getFeatureOptions } from '@/stores/useFeatureOptionsStore';
import type { CastMember, SceneBlueprint, Sequence, Story } from '@/types';
import { buildActiveCharacterProfilesBlock, buildCanonicalInterviewsBlock } from './proseCastBlocks';
import {
    mergeProjectedActiveCast,
    sanitizeActiveCast,
    unrevealedSecretsAt
} from './proseCastSanitization';
import type { BuildProseContextParams, ProseContextStoryInput } from './proseContextTypes';
import { buildDialogueTargetBlock } from './proseDialoguePacing';
import { buildStoryVoiceBlocks } from './proseVoiceBlocks';

export * from './proseContextTypes';
export * from './proseCastSanitization';
export * from './proseCastBlocks';
export * from './proseVoiceBlocks';

/** What the repeated phrase helpers read for scene `seq`-`s`; cast and place names are not habits. */
export function phraseHabitInputs(
    story: ProseContextStoryInput,
    seq: number,
    s: number
): [ReturnType<typeof recentScenePassages>, { ignoreWords: string[] }] {
    return [
        recentScenePassages(story.prose, seq, s),
        { ignoreWords: (Array.isArray(story.cast) ? story.cast : []).map((c) => String(c?.name || '')) }
    ];
}

/**
 * Compiles the 4-tier cache-friendly XML context string consumed by prose drafting,
 * rewrite, and Audio Drama Writing Agent prompts.
 */
export function buildProseContext({
    storyToUse = {},
    scene = {} as SceneBlueprint & Record<string, unknown>,
    sequenceData = null,
    s = 0,
    seq = 0,
    actData = null,
    activeCast = [],
    loreContext = '',
    recalledScenes = '',
    previousScene = null,
    previousSceneProseText = null,
    enableNarrativeLenses = false,
    activeModeId = 'BASELINE_NEUTRAL',
    narrativeModeObj = null,
    injectionPrompt = '',
    dInst = '',
    rollingDialogueStats = [],
    existingProseText = '',
    existingCritique = '',
    forceFullRewrite = false,
    characterLinesBlock = '',
    recentReviewNotes = '',
    suppressPriorDraftContext = false,
    overusedWordingXml = '',
    lengthMandateBlock = '',
    precomputedMemoryPull = null
}: BuildProseContextParams = {}): string {
    void actData;
    const seqObj = (sequenceData || {}) as Partial<Sequence> & Record<string, unknown>;
    const currentSeqNum = Number(seqObj.number || seq + 1 || 1);
    const sceneCoord = `${currentSeqNum}.${s + 1}`;
    storyToUse = projectStoryBeforeCoord(
        storyToUse as unknown as Record<string, unknown>,
        sceneCoord,
        { mode: 'prose' }
    ) as unknown as typeof storyToUse;
    const projectedActiveCast = mergeProjectedActiveCast(
        activeCast,
        storyToUse.cast as CastMember[] | undefined
    );
    const unrevealedSecrets = unrevealedSecretsAt(storyToUse, currentSeqNum, sceneCoord);
    const sanitizedActiveCast = sanitizeActiveCast(projectedActiveCast, unrevealedSecrets);
    const voiceBlocks = buildStoryVoiceBlocks(storyToUse);
    const povName = String(scene.pov_character || sanitizedActiveCast[0]?.name || '').trim();

    // Tier 1: Story
    const primerText = (storyToUse.world_primer || '').trim();
    const worldPrimerXml = primerText ? `<world_primer>\n${primerText}\n</world_primer>` : '';

    // Tier 2: Cast
    const interviewsAndSheetsXml = buildCanonicalInterviewsBlock(sanitizedActiveCast, {
        includeSheets: true,
        includeMandate: true,
        povName,
        povMode: voiceBlocks.povMode,
        interviewFilter: (ch) =>
            shouldIncludeCharacterInterview(
                storyToUse as Record<string, unknown>,
                ch as Record<string, unknown>,
                seq,
                s
            )
    }).trim();
    const castBoard = normalizeCastBoard(storyToUse.cast_board);
    const sceneCastXml = buildActiveCharacterProfilesBlock(
        sanitizedActiveCast,
        storyToUse,
        castBoard,
        { povName, povMode: voiceBlocks.povMode }
    );

    // Tier 3: Scene
    const storySoFarXml = `<story_so_far>\n${
        storyToUse.story_so_far || 'The story is just beginning (no prose has been written yet).'
    }\n</story_so_far>`;

    const serialSceneCount = Array.isArray(storyToUse.scenes?.[`${seq}`])
        ? storyToUse.scenes[`${seq}`].length
        : s + 1;
    const longformXml = formatLongformSceneDirectives(
        storyToUse as unknown as Partial<Story>,
        currentSeqNum,
        'prose',
        storyToUse.sequences?.length || storySequenceCount(storyToUse),
        { index: s, count: serialSceneCount }
    ).trim();

    const rawLoreText = (
        typeof loreContext === 'string'
            ? loreContext
            : Array.isArray(loreContext)
              ? loreContext
                    .slice(0, 4)
                    .map((l) => l.text || l.detail || '')
                    .join('\n\n')
              : ''
    ).trim();
    const relevantLoreXml =
        rawLoreText && !/^no specific relevant world lore/i.test(rawLoreText)
            ? `<relevant_lore>\n${rawLoreText}\n</relevant_lore>`
            : '';

    const prevCoordForState =
        previousScene && typeof previousScene.number === 'string' && previousScene.number.includes('.')
            ? previousScene.number
            : null;
    const storyStateXml = compileActiveState(
        storyToUse as unknown as ContinuityStoryState,
        scene,
        sanitizedActiveCast as unknown as Array<CastMember | string>,
        {
            sequence: seqObj.number || 1,
            scene: s + 1,
            act: seqObj.parent_act,
            includeRecentEvents: false,
            proseMode: true,
            povMode: voiceBlocks.povMode,
            povName,
            previousScene,
            prevCoord: prevCoordForState,
            precomputedPull: precomputedMemoryPull
        }
    ).trim();

    const indexedEarlier = buildEarlierSceneIndexContent(
        storyToUse.story_memory,
        seq,
        s,
        recalledScenes
    );
    const earlierSceneIndexXml = indexedEarlier
        ? `<earlier_scene_index>\n${indexedEarlier}\n</earlier_scene_index>`
        : '';

    const previousSceneEndingXml = (() => {
        if (!previousScene && !previousSceneProseText) {
            return `<previous_scene_ending>\nThis is the opening scene of the story.\n</previous_scene_ending>`;
        }
        const parts: string[] = [];
        if (previousScene) {
            const prevExit = String(
                previousScene.exit_conditions || previousScene.exit_hook || ''
            ).trim();
            parts.push(
                `Preceding Scene (${previousScene.number || ''}: ${previousScene.title || 'Previous Scene'}): ${
                    formatSceneSummary(previousScene) ||
                    String(previousScene.scene_events || '') ||
                    previousScene.objective ||
                    ''
                }`
            );
            if (prevExit) parts.push(`Where the characters left off: ${prevExit}`);
        }
        if (previousSceneProseText) {
            parts.push(
                `Final passage of the previous scene (pick up cleanly right after this moment without retelling it):\n${previousSceneProseText}`
            );
        }
        return `<previous_scene_ending>\n${parts.join('\n\n')}\n</previous_scene_ending>`;
    })();

    const allSequences = Array.isArray(storyToUse.sequences)
        ? (storyToUse.sequences as Array<Record<string, unknown>>)
        : [];
    const seqScenesForPos = getSequenceScenesList(storyToUse as Record<string, unknown>, seq);
    const storyForm = formOf(storyToUse);
    const craft = sceneCraftFor(storyForm, seq, allSequences, seqObj);

    const gateSeq1 = isPreCatalystSequenceOneScene({
        storyToUse: storyToUse as Record<string, unknown>,
        seq,
        s,
        effectiveScenes: seqScenesForPos,
        effectiveSeqData: seqObj
    });

    const parsedVs = parseValueShiftInput(scene.value_shift);
    const vsStart = String(scene.start_valence || parsedVs.start_state || 'Neutral');
    const vsEnd = String(scene.end_valence || parsedVs.end_state || 'Shifted');
    const threadStorylines = Array.isArray(scene.thread_storylines)
        ? (scene.thread_storylines as Array<{ thread_id?: string; scene_storyline?: string }>)
        : [];
    const activeThreadIds = Array.isArray(scene.active_thread_ids)
        ? (scene.active_thread_ids as string[])
        : [];
    const plotCommitments = scene.plot_commitments as
        | Array<{ description?: string; exact_terms?: string; consequence?: string } | string>
        | string
        | undefined;
    const relShifts =
        Array.isArray(scene.relationship_shifts) && scene.relationship_shifts.length > 0
            ? (scene.relationship_shifts as unknown[])
            : Array.isArray(scene.relationship_changes)
              ? (scene.relationship_changes as unknown[])
              : [];
    const relShiftLines = relShifts
        .map((rs) => {
            if (typeof rs === 'string') return rs.trim() ? `- ${rs.trim()}` : '';
            if (!rs || typeof rs !== 'object') return '';
            const r = rs as Record<string, unknown>;
            const from = String(r.from || r.source_id || '').trim();
            const to = String(r.to || r.target_id || '').trim();
            const feeling = String(r.feeling || r.target_dynamic || r.new_feeling || '').trim();
            const trigger = String(r.trigger || r.catalyst || '').trim();
            const pair = from && to ? `${from} -> ${to}` : from || to;
            if (!pair && !feeling) return '';
            return `- ${pair ? `${pair}: ` : ''}${feeling || 'Shift'}${trigger ? ` (Trigger: ${trigger})` : ''}`;
        })
        .filter(Boolean);
    const modalityHand = Array.isArray(scene.modality_hand) ? (scene.modality_hand as string[]) : [];

    const atmosphereText = scene.atmospheric_overview
        ? String(scene.atmospheric_overview).trim()
        : [scene.setting || scene.environment, scene.sensory_palette]
              .filter(Boolean)
              .map((v) => String(v).trim())
              .join(' — ');

    const bridgeHandoffNote = (() => {
        if (!scene?.is_bridge_scene) return '';
        const seqScenesList =
            storyToUse.scenes?.[`${seq}`] ||
            storyToUse.scenes?.[`${seq}-0`] ||
            storyToUse.scenes?.[`0-${seq}`] ||
            storyToUse.scenes?.['0-0'] ||
            [];
        const targetNextScene = (seqScenesList[s + 1] ||
            scene.bridged_to_scene_snapshot ||
            null) as (SceneBlueprint & Record<string, unknown>) | null;
        if (!targetNextScene) return '';
        return `Bridge Destination: Deliver the characters physically and situationally to ${
            targetNextScene.setting || 'the next scene’s starting threshold'
        } ready for ${targetNextScene.entrance_conditions || 'the next handoff'}.`;
    })();

    const resolvedLensPrompt = (injectionPrompt || narrativeModeObj?.prompt || '').trim();
    const hasActiveNonNeutralStyle = Boolean(
        enableNarrativeLenses &&
            activeModeId !== 'BASELINE_NEUTRAL' &&
            narrativeModeObj &&
            resolvedLensPrompt
    );
    const isOmniscient = voiceBlocks.povMode === 'omniscient';
    const counterpartLine = scene.other_character_heart
        ? isOmniscient
            ? `Counterpart’s Stance: ${scene.other_character_heart}`
            : `Counterpart’s Observable Pressure (render strictly through visible action and speech): ${scene.other_character_heart}`
        : '';

    const openingGroup = [
        `Scene ${scene.number || `${seqObj.number || 1}.${s + 1}`}: "${scene.title || ''}"`,
        `POV Character: ${povName || 'Unspecified'}`,
        `Opening State: ${scene.entrance_conditions || scene.entrance_condition || 'Direct continuation from the previous scene'} (${
            scene.transition_jump || 'Seamless transition'
        })`,
        atmosphereText ? `<atmosphere>${atmosphereText}</atmosphere>` : '',
        scene.surface_activity ? `Physical Activity: ${scene.surface_activity}` : ''
    ]
        .filter(Boolean)
        .join('\n');

    const dramaticGroup = [
        `Scene Focus: ${scene.objective || scene.goal || ''}`,
        scene.micro_conflict_and_tactic ? `Immediate Friction: ${scene.micro_conflict_and_tactic}` : '',
        scene.scene_events
            ? `Story Landmarks (dramatize freely with your own dialogue, pacing, and blocking):\n${scene.scene_events}`
            : '',
        scene.the_hinge_moment ? `Turning Point: ${scene.the_hinge_moment}` : '',
        scene.main_character_heart ? `POV Inner Tension: ${scene.main_character_heart}` : '',
        counterpartLine,
        `Stakes Shift: ${vsStart} -> ${vsEnd}`,
        scene.character_voice_directives ? `Voice Notes: ${scene.character_voice_directives}` : '',
        scene.scene_pacing_tempo ? `Scene Tempo: ${scene.scene_pacing_tempo}` : '',
        !hasActiveNonNeutralStyle && modalityHand.length > 0
            ? `Scene Dynamics:\n${formatModalityHand(modalityHand, { proseMode: true })}`
            : '',
        characterLinesBlock ? characterLinesBlock.trim() : '',
        threadStorylines.length > 0
            ? `Active Story Threads:\n${threadStorylines.map((ts) => `- Thread ${ts.thread_id}: ${ts.scene_storyline}`).join('\n')}`
            : activeThreadIds.length > 0
              ? `Active Threads: ${activeThreadIds.join(', ')}`
              : '',
        scene.thread_weaving_notes ? `Thread Collision: ${scene.thread_weaving_notes}` : '',
        plotCommitments &&
        ((Array.isArray(plotCommitments) && plotCommitments.length > 0) ||
            typeof plotCommitments === 'string')
            ? `Story Commitments (must land on page):\n${
                  Array.isArray(plotCommitments)
                      ? plotCommitments
                            .map((pc) => {
                                if (typeof pc !== 'object' || pc === null) return `- ${pc}`;
                                const pcRec = pc as Record<string, unknown>;
                                const cover = String(pcRec.cover || '').trim();
                                const terms = String(pc.exact_terms || '').trim();
                                const termsSuffix =
                                    cover && terms === cover
                                        ? ` (Ordinary cover: ${cover})`
                                        : `${terms ? `: "${terms}"` : ''}${cover ? ` (Ordinary cover: ${cover})` : ''}`;
                                return `- ${pc.description || ''}${termsSuffix}${pc.consequence ? ` -> ${pc.consequence}` : ''}`;
                            })
                            .join('\n')
                      : plotCommitments
              }`
            : '',
        relShiftLines.length > 0 ? `Planned Relationship Shifts:\n${relShiftLines.join('\n')}` : ''
    ]
        .filter(Boolean)
        .join('\n');

    const closingGroup = [
        `Ending Target: ${scene.exit_conditions || scene.exit_condition || 'Resolved scene beat'} — Closing Beat: ${
            scene.exit_hook || 'Lead naturally forward without rushing past this scene.'
        }`,
        bridgeHandoffNote,
        gateSeq1
            ? 'Sequence 1 Opening Phase: Let the ordinary world breathe first; do not rush ahead to later disruptions.'
            : seqObj.sequence_objective || seqObj.description
              ? `Sequence Destination: ${seqObj.sequence_objective || seqObj.description}`
              : ''
    ]
        .filter(Boolean)
        .join('\n');

    const sceneBriefXml = `<scene_brief>\n${[openingGroup, dramaticGroup, closingGroup].filter(Boolean).join('\n\n')}\n</scene_brief>`;

    const storyPositionXml = formatWriterStoryPositionXml(craft.act, craft.sequence, {
        sceneIndex: s,
        totalScenes: seqScenesForPos.length,
        totalSequences: allSequences.length || storySequenceCount(storyToUse),
        formLabel: storyForm.name
    });

    const sceneStyleXml =
        hasActiveNonNeutralStyle && narrativeModeObj
            ? `<scene_style name="${narrativeModeObj.name || activeModeId}">
${resolvedLensPrompt}
</scene_style>`
            : '';

    const dialogueGuidanceXml = buildDialogueTargetBlock({
        storyToUse,
        scene,
        activeCast,
        rollingDialogueStats
    }).trim();

    const effectiveOverusedXml = (() => {
        if (overusedWordingXml.trim()) return overusedWordingXml.trim();
        if (getFeatureOptions().phraseHabitWatch === 'off') return '';
        const [passages, ignoreOpts] = phraseHabitInputs(storyToUse, seq, s);
        if (passages.length === 0) return '';
        const built = buildOverusedWordingBlock({
            recentSceneTexts: passages.map((p) => p.text),
            ignoreWords: ignoreOpts.ignoreWords
        });
        if (built) return built;
        const legacyHabits = phraseHabitsLine(passages, ignoreOpts);
        return legacyHabits ? `<overused_wording>\n${legacyHabits}\n</overused_wording>` : '';
    })();

    const activeLensName =
        sceneStyleXml && narrativeModeObj
            ? String(narrativeModeObj.name || activeModeId).trim()
            : '';
    const authorNoteEcho = storyToUse.author_note
        ? String(storyToUse.author_note).replace(/\s+/g, ' ').trim()
        : '';
    const anchorLines = [
        `POV & Tense: ${voiceBlocks.povLabel} · ${voiceBlocks.tenseLabel}`,
        `Voice & Rhythm: ${voiceBlocks.voiceSummary} — ${voiceBlocks.syntacticRhythm}`,
        activeLensName ? `Active Scene Style: ${activeLensName}` : '',
        `Target Scene: Scene ${scene.number || `${seqObj.number || 1}.${s + 1}`} ("${scene.title || ''}")`,
        lengthMandateBlock.trim() ? lengthMandateBlock.trim() : '',
        authorNoteEcho ? `Author's Priority Mandate (overrides defaults): ${authorNoteEcho}` : '',
        'Craft Priority: Stay inside the scene, honor each character’s voice, and let subtext carry the weight.'
    ].filter(Boolean);
    const writingAnchorXml = `<writing_anchor>\n${anchorLines.join('\n')}\n</writing_anchor>`;

    // Tier 4: Call-volatile blocks (after CACHE_POINT)
    const callParts: string[] = [];
    if (recentReviewNotes && recentReviewNotes.trim()) {
        callParts.push(`<recent_review_notes>\n${recentReviewNotes.trim()}\n</recent_review_notes>`);
    }
    if (!forceFullRewrite && !suppressPriorDraftContext && existingProseText) {
        const critiquePart = existingCritique
            ? `\n<prior_editorial_critique>\n${existingCritique}\n</prior_editorial_critique>`
            : '';
        const guidancePart = dInst && dInst.trim()
            ? `\n<revision_guidance>\nAddress the <user_directive> below while preserving what already works in this draft.\n</revision_guidance>`
            : `\n<revision_guidance>\nRefine and deepen this draft while preserving what already works on the page.\n</revision_guidance>`;
        callParts.push(`<prior_draft_context>
Use this existing draft as your working foundation—preserve strong phrasing, dialogue, and blocking while addressing the revision notes.
<existing_scene_draft>
${existingProseText}
</existing_scene_draft>${critiquePart}${guidancePart}
</prior_draft_context>`);
    }
    if (forceFullRewrite) {
        callParts.push(`<fresh_rewrite_mandate>
Write this scene completely fresh from scratch based on <scene_brief>, <character_interviews>, and <author_voice>. Do not copy phrasing from any earlier discarded draft.
</fresh_rewrite_mandate>`);
    }
    if (dInst && dInst.trim()) {
        callParts.push(`<user_directive>\n${dInst.trim()}\n</user_directive>`);
    }

    const prefixBlocks = [
        voiceBlocks.authorVoiceXml,
        voiceBlocks.genreAndPacingXml,
        voiceBlocks.storyBoundariesXml,
        worldPrimerXml,
        interviewsAndSheetsXml,
        sceneCastXml,
        storySoFarXml,
        longformXml,
        relevantLoreXml,
        storyStateXml,
        earlierSceneIndexXml,
        previousSceneEndingXml,
        sceneBriefXml,
        storyPositionXml,
        sceneStyleXml,
        dialogueGuidanceXml,
        effectiveOverusedXml,
        writingAnchorXml
    ].filter(Boolean);

    const tail = callParts.join('\n\n');
    return `${prefixBlocks.join('\n\n')}\n${CACHE_POINT}${tail ? `\n${tail}` : ''}\n`;
}
