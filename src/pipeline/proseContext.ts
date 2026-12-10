/**
 * @module pipeline/proseContext
 * 4-tier cache-friendly XML context compiler for the Writing Agent prose & audio drama prompt.
 */

import {
    formatModalityHand,
} from '@/config';
import { normalizeCastBoard } from '@/domain/cast';
import { CACHE_POINT } from '@/domain/prompt/cacheLayout';
import {
    buildUpcomingBoundaryGuardInfo,
    compileActiveState,
    getSequenceScenesList,
    isPreCatalystSequenceOneScene,
    type ContinuityStoryState
} from '@/domain/continuity';
import { formatLongformSceneDirectives } from '@/domain/serial';
import {
    buildGenreToneStyleBlocks,
    formatSceneSummary,
    getAuthorNoteXml,
    parseActNumber,
    parseValueShiftInput,
    formOf,
    formatSceneCraftXml,
    sceneCraftFor,
    storySequenceCount
} from '@/domain/story';
import { scrubSecretFromText } from '@/domain/continuity/secretScrub';
import { phraseHabitsLine, recentScenePassages } from '@/domain/slop';
import { getFeatureOptions } from '@/stores/useFeatureOptionsStore';
import type { Act, CastMember, SceneBlueprint, Sequence, Story } from '@/types';
import { buildActiveCharacterProfilesBlock, buildCanonicalInterviewsBlock } from './proseCastBlocks';
import { buildDialogueTargetBlock } from './proseDialoguePacing';
import { sanitizeActiveCast, unrevealedSecretsAt } from './proseCastSanitization';
import type { BuildProseContextParams, ProseContextStoryInput } from './proseContextTypes';

export * from './proseContextTypes';
export * from './proseCastSanitization';
export * from './proseCastBlocks';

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
    characterLinesBlock = ''
}: BuildProseContextParams = {}): string {
    const seqObj = (sequenceData || {}) as Partial<Sequence> & Record<string, unknown>;
    const actInfo =
        actData ||
        (storyToUse.acts
            ? (storyToUse.acts.find(
                  (a) => parseActNumber(a.number) === parseActNumber(seqObj.parent_act || 1)
              ) as (Act & Record<string, unknown>) | undefined) || null
            : null);

    const currentSeqNum = Number(seqObj.number || seq + 1 || 1);

    // Epistemic Sanitization: Filter unrevealed secrets for current position
    const unrevealedSecrets = unrevealedSecretsAt(storyToUse, currentSeqNum);

    // Cast names are all over the story, so they identify no secret on their own.
    const castNameWords = (activeCast || []).map((ch) => String(ch?.name || '')).filter(Boolean);

    // Sanitize Act Mandate so future twists are not leaked in Act Context
    let sanitizedActMandate = actInfo
        ? String(actInfo.act_mandate || actInfo.description || '')
        : '';
    if (unrevealedSecrets.length > 0 && sanitizedActMandate && actInfo) {
        unrevealedSecrets.forEach((sec) => {
            if (Number(sec.reveal_anchor?.act_number || 3) > Number(actInfo.number || 1)) {
                sanitizedActMandate = scrubSecretFromText(sanitizedActMandate, sec, {
                    placeholder: '[Crucial Turning Point Withheld]',
                    titlePlaceholder: '[Key Reversal Pending]',
                    ignoreWords: castNameWords,
                    minTruthLength: 8
                });
            }
        });
    }

    // Sanitize Active Cast: Apply cover story masks & scrub unrevealed secret truths
    const sanitizedActiveCast = sanitizeActiveCast(activeCast, unrevealedSecrets);

    // Build context-aware dialogue pacing target
    const dialogueTargetBlock = buildDialogueTargetBlock({
        storyToUse,
        scene,
        activeCast,
        rollingDialogueStats
    });

    // Wording the last few scenes keep reusing. Only Auto-Fix tells the writer; Flag is logged by the caller.
    let phraseHabitsBlock = '';
    if (getFeatureOptions().phraseHabitWatch === 'fix') {
        const habits = phraseHabitsLine(...phraseHabitInputs(storyToUse, seq, s));
        if (habits) phraseHabitsBlock = `\n<phrase_habits>\n${habits}\n</phrase_habits>`;
    }

    const activeStateBlock = compileActiveState(
        storyToUse as unknown as ContinuityStoryState,
        scene,
        sanitizedActiveCast as unknown as Array<CastMember | string>,
        {
            sequence: seqObj.number || 1,
            scene: s + 1,
            act: seqObj.parent_act,
            includeRecentEvents: false
        }
    );

    const atmosphericOverviewBlock = scene.atmospheric_overview
        ? `
<atmospheric_overview>
${String(scene.atmospheric_overview)}
</atmospheric_overview>
`
        : scene.setting
          ? `
<atmospheric_overview>
Spatial setting and atmospheric baseline: ${scene.setting}
</atmospheric_overview>
`
          : '';

    const modalityHand = Array.isArray(scene.modality_hand)
        ? (scene.modality_hand as string[])
        : [];
    const modalityHandBlock =
        modalityHand.length > 0
            ? `
<selected_modality_hand>
${formatModalityHand(modalityHand)}
</selected_modality_hand>
`
            : '';

    const persona =
        storyToUse.synthesized_authorial_persona ||
        storyToUse.style?.synthesized_authorial_persona ||
        'Engage visceral, human-centered storytelling with rich sensory grounding and natural conversational rhythms.';
    const genreRules =
        storyToUse.genre_pacing_and_dialogue_rules ||
        storyToUse.style?.genre_pacing_and_dialogue_rules ||
        'Maintain active dramatic tension, organic dialogue rhythms, and immediate physical consequences.';
    const antiPatterns =
        storyToUse.strict_anti_patterns ||
        storyToUse.style?.strict_anti_patterns ||
        'Zero tolerance for clinical/neurochemical jargon (adrenaline, cortisol, amygdala), treating interactions as experiments or testing hypotheses, mastermind/chess-pawn tropes, or robotic analytical detachment.';

    const personaBlock = `<synthesized_authorial_persona>\n${persona}\n</synthesized_authorial_persona>`;
    const genreRulesBlock = `<genre_pacing_and_dialogue_rules>\n${genreRules}\n</genre_pacing_and_dialogue_rules>`;
    const strictAntiPatternsBlock = `<strict_anti_patterns>\n${antiPatterns}\n</strict_anti_patterns>`;

    const allSequences = Array.isArray(storyToUse.sequences)
        ? (storyToUse.sequences as Array<Record<string, unknown>>)
        : [];
    const seqScenesForPos = getSequenceScenesList(storyToUse as Record<string, unknown>, seq);
    const activeSeqDef = sceneCraftFor(formOf(storyToUse), seq, allSequences, seqObj).sequence;
    const activeActAndSequenceBlock = `
${formatSceneCraftXml(
    formOf(storyToUse),
    seq,
    allSequences,
    seqObj,
    seqScenesForPos.length > 0 ? { sceneIndex: s, totalScenes: seqScenesForPos.length } : undefined
)}
`;
    const gateSeq1 = isPreCatalystSequenceOneScene({
        storyToUse: storyToUse as Record<string, unknown>,
        seq,
        s,
        effectiveScenes: seqScenesForPos,
        effectiveSeqData: seqObj
    });

    const activeLensBlock =
        enableNarrativeLenses && narrativeModeObj
            ? `
<active_scene_narrative_style>
- Style Identifier: ${activeModeId}${narrativeModeObj.category ? `\n- Category: ${narrativeModeObj.category}` : ''}
- Style Overview: ${narrativeModeObj.context || 'Dynamic stylistic lens'}
- Stylistic Cadence & Pacing Directives:
${injectionPrompt || narrativeModeObj.prompt || 'Balance pacing and interiority.'}
</active_scene_narrative_style>
`
            : '';

    const primerText = (storyToUse.world_primer || '').trim();
    const loreText = (
        typeof loreContext === 'string'
            ? loreContext
            : Array.isArray(loreContext)
              ? loreContext.map((l) => l.text || l.detail || '').join('\n')
              : ''
    ).trim();
    const staticWorldPrimerBlock = primerText
        ? `<narrative_world_context>\n<world_primer>\n${primerText}\n</world_primer>\n</narrative_world_context>\n\n`
        : '';
    const dynamicLoreBlock = loreText
        ? primerText
            ? `<lore_context>\n${loreText}\n</lore_context>\n\n`
            : `<narrative_world_context>\n<lore_context>\n${loreText}\n</lore_context>\n</narrative_world_context>\n\n`
        : '';

    const parsedVs = parseValueShiftInput(scene.value_shift);
    const vsStart = String(scene.start_valence || parsedVs.start_state || 'Neutral');
    const vsEnd = String(scene.end_valence || parsedVs.end_state || 'Shifted');

    const canonicalInterviewsBlock = buildCanonicalInterviewsBlock(sanitizedActiveCast);

    // Everything above this mark is the same for every call that writes this scene (its later
    // turns and its rewrites); what follows changes with each call. See domain/prompt/cacheLayout.
    const cachePoint = CACHE_POINT;

    // The author's cast board, when the story has one: which side each character stands with.
    const castBoard = normalizeCastBoard(storyToUse.cast_board);

    const serialSceneCount = Array.isArray(storyToUse.scenes?.[`${seq}`]) ? storyToUse.scenes[`${seq}`].length : s + 1;

    const bridgeMandateBlock = (() => {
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
        const targetChars = Array.isArray(targetNextScene.characters_present)
            ? targetNextScene.characters_present.join(', ')
            : targetNextScene.characters_present || '';
        return `<bridge_scene_handoff_mandate>
[CRITICAL CONTINUITY BRIDGE SCENE MANDATE — STRICT POINT-A TO POINT-B HANDOFF]:
This scene is an inserted Continuity Bridge Scene designed specifically to connect the end of the previous scene to the opening of Upcoming Scene ${seqObj.number || seq + 1}.${s + 2} ("${targetNextScene.title || 'Next Planned Scene'}").
- Target Next Scene Setting (Point B): ${targetNextScene.setting || 'Established upcoming setting'}
- Target Next Scene POV Character: ${targetNextScene.pov_character || 'Established POV'}
- Target Next Scene Characters Present: ${targetChars || 'Established cast'}
- Target Next Scene Opening Premise / Goal: ${targetNextScene.objective || targetNextScene.goal || targetNextScene.scene_events || formatSceneSummary(targetNextScene) || ''}
MANDATORY TERMINAL REQUIREMENT: By the final paragraph of this scene's prose, you MUST complete the transition and place the characters physically, spatially, and situationally at the threshold of Upcoming Scene ${seqObj.number || seq + 1}.${s + 2} so that it can begin seamlessly without another bridge scene. Do NOT introduce new tangential subplots, and NEVER end this bridge scene mid-sentence, mid-crisis, or on an unresolved cliffhanger that pulls characters away from the target next scene.
</bridge_scene_handoff_mandate>\n`;
    })();

    const upcomingBoundaryBlock =
        buildUpcomingBoundaryGuardInfo({
            storyToUse: storyToUse as Record<string, unknown>,
            seq,
            s,
            scene,
            sequenceData: sequenceData as Record<string, unknown> | null
        }).xmlBlock || '';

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

    return `${personaBlock}

${genreRulesBlock}

${strictAntiPatternsBlock}

${buildGenreToneStyleBlocks(storyToUse.style, { includeTechnicalSpecs: true })}${getAuthorNoteXml({ author_note: storyToUse.author_note, content_dial: storyToUse.content_dial })}

${staticWorldPrimerBlock}${canonicalInterviewsBlock}<active_characters_profiles>
[EMOTIONAL TEMPERATURE: Write these characters as human beings who feel deeply. Their traits are not clinical diagnoses, but the messy result of lived experiences. Allow for genuine emotional warmth and irrational human complexity.]
 ${buildActiveCharacterProfilesBlock(sanitizedActiveCast, storyToUse, castBoard)}
</active_characters_profiles>

<story_so_far>
${storyToUse.story_so_far || 'The story is just beginning (no prose has been written yet).'}
</story_so_far>
${recalledScenes.trim() ? `\n<earlier_scenes_this_one_builds_on>\nScenes from earlier in the book that bear on this one. Stay consistent with them; do not retell them.\n${recalledScenes.trim()}\n</earlier_scenes_this_one_builds_on>\n` : ''}
${formatLongformSceneDirectives(storyToUse as unknown as Partial<Story>, currentSeqNum, 'prose', storyToUse.sequences?.length || storySequenceCount(storyToUse), { index: s, count: serialSceneCount })}
${activeStateBlock}

${dynamicLoreBlock}<previous_context>
${
    previousScene
        ? (() => {
              const prevExitCond = String(previousScene.exit_conditions || '').trim();
              const prevExitHook = String(previousScene.exit_hook || '').trim();
              const exitStateLine = `Preceding Scene Physical Exit State: ${prevExitCond || prevExitHook || 'Characters exited from previous scene.'}`;
              const lingeringHookLine =
                  prevExitHook && prevExitHook !== prevExitCond
                      ? `\nLingering Exit Hook from Prior Scene: ${prevExitHook}`
                      : '';
              return `Previous Scene (${previousScene.number || (s > 0 ? `${seqObj.number || 1}.${s}` : `${Number(seqObj.number || 1) - 1}.last`)}: ${previousScene.title}):
${formatSceneSummary(previousScene) || String(previousScene.scene_events || '') || previousScene.objective || ''}
${exitStateLine}${lingeringHookLine}
`;
          })()
        : 'This is the opening scene of the novel.\n'
}
${
    previousSceneProseText
        ? `[WARNING: ANTI-DUPLICATION GUARD]
The following prose is the FINAL passage of the previous scene. These events have ALREADY been fully dramatized. Do NOT re-narrate, re-describe, or re-dramatize any of them. Begin this scene AFTER these events.

Ending Prose of Previous Scene:
${previousSceneProseText}`
        : 'No previous scene prose available.'
}
</previous_context>

<scene_blueprint>
Scene ID: ${scene.number || `${seqObj.number || 1}.${s + 1}`}
Title: ${scene.title || ''}
POV Character: ${scene.pov_character || sanitizedActiveCast[0]?.name || 'Unspecified'}
${enableNarrativeLenses ? `Dominant Narrative Style: ${activeModeId}${narrativeModeObj?.name ? ` (${narrativeModeObj.name})` : ''}\n` : ''}Scene Type: ${scene.scene_type || (s % 2 === 0 ? 'PROACTIVE' : 'REACTIVE')}
Transition Jump: ${scene.transition_jump || 'Seamless temporal/spatial continuation'}
Value Shift: ${vsStart} -> ${vsEnd}
Objective: ${scene.objective || scene.goal || ''}
${scene.scene_events ? `Scene Events & Plot Points (MUST be dramatized):\n${scene.scene_events}\n` : ''}${scene.micro_conflict_and_tactic ? `Micro-Conflict & Tactic: ${scene.micro_conflict_and_tactic}\n` : ''}${!scene.atmospheric_overview && scene.sensory_palette ? `Sensory Palette: ${scene.sensory_palette}\n` : ''}${scene.character_voice_directives ? `Character Voice Directives: ${scene.character_voice_directives}\n` : ''}${scene.scene_pacing_tempo ? `Scene Pacing Tempo: ${scene.scene_pacing_tempo}\n` : ''}Entrance Conditions: ${scene.entrance_conditions || scene.entrance_condition || 'Continuity baseline from prior scene'}
Exit Conditions: ${scene.exit_conditions || scene.exit_condition || 'Resolved scene state leading into exit hook'}
Exit Hook: ${scene.exit_hook || 'Lead naturally into next scene'}
${scene.surface_activity ? `Surface Activity (Grounded Physical Action): ${scene.surface_activity}\n` : ''}${scene.main_character_heart ? `POV / Main Character's Heart (Quiet Yearning/Defense): ${scene.main_character_heart}\n` : ''}${scene.other_character_heart ? `Counterpart Character's Heart (What they offer/protect): ${scene.other_character_heart}\n` : ''}${scene.the_hinge_moment ? `The Hinge Moment (Turning Point): ${scene.the_hinge_moment}\n` : ''}${threadStorylines.length > 0 ? `Active Thread Storylines:\n${threadStorylines.map((ts) => `- Thread ${ts.thread_id}: ${ts.scene_storyline}`).join('\n')}\n` : activeThreadIds.length > 0 ? `Active Threads: ${activeThreadIds.join(', ')}\n` : ''}${scene.thread_weaving_notes ? `Thread Weaving Guidance:\n${scene.thread_weaving_notes}\n` : ''}${scene.setting || scene.environment ? `Setting/Environment: ${scene.setting || scene.environment}\n` : ''}${
    gateSeq1
        ? `${actInfo ? `Act Context: Act ${actInfo.number}: ${actInfo.title} (Early Sequence 1 Status-Quo Gate: Establish normal world equilibrium and lived-in setting reality; reserve inciting disruption for its scheduled later scene)\n` : ''}Sequence Context: Sequence 1: ${seqObj.title || activeSeqDef.title} (Status-Quo Micro-Arc Phase)`
        : `${actInfo ? `Act Context: Act ${actInfo.number}: ${actInfo.title} (Mandate: ${sanitizedActMandate})\n` : ''}Sequence Context: Sequence ${seqObj.number || 1}: ${seqObj.title || ''} (Objective: ${seqObj.sequence_objective || seqObj.description || ''})${seqObj.sequence_objective && seqObj.description && seqObj.description !== seqObj.sequence_objective ? `\nSequence Description & Mandates: ${seqObj.description}` : ''}`
}
${plotCommitments && ((Array.isArray(plotCommitments) && plotCommitments.length > 0) || typeof plotCommitments === 'string') ? `Plot Commitments (MUST appear in prose):\n${Array.isArray(plotCommitments) ? plotCommitments.map((pc) => (typeof pc === 'object' ? `- ${pc.description}: "${pc.exact_terms}" → Consequence: ${pc.consequence}` : `- ${pc}`)).join('\n') : plotCommitments}\n` : ''}</scene_blueprint>
${bridgeMandateBlock}
${atmosphericOverviewBlock}
${modalityHandBlock}
${activeActAndSequenceBlock}${activeLensBlock}
${upcomingBoundaryBlock}
${dialogueTargetBlock}${phraseHabitsBlock}${characterLinesBlock ? `\n${characterLinesBlock}` : ''}
${cachePoint}${
    !forceFullRewrite && existingProseText
        ? `
<current_scene_prior_draft_context>
[EXISTING SCENE DRAFT & REVISION BASELINE]
An existing draft for THIS current scene already exists in the project. ${dInst ? 'You are rewriting/steering this draft to incorporate user directive instructions.' : 'You are performing a second pass or revision on this scene.'}
DO NOT rewrite blind or ignore what was already established. Use this draft as your foundation: preserve its effective phrasing, dialogue exchanges, sensory textures, and character dynamics, while revising or expanding according to the scene requirements${dInst ? ' and user directive' : ''}.

<existing_scene_draft>
${existingProseText}
</existing_scene_draft>
${
    existingCritique
        ? `
<prior_editorial_critique>
${existingCritique}
</prior_editorial_critique>
`
        : ''
}${
              dInst
                  ? `
<revision_directive>
${dInst}
</revision_directive>
`
                  : `
<revision_guidance>
Refine, deepen, or correct this draft while preserving its strongest narrative beats and sensory descriptions.
</revision_guidance>
`
          }
</current_scene_prior_draft_context>
`
        : ''
}
${
    forceFullRewrite
        ? `
<mandatory_full_rewrite_mandate>
CRITICAL DIRECTIVE: You are executing a MANDATORY FULL REWRITE of this scene from scratch.
- DO NOT patch, edit, or copy from any prior draft or memory.
- Dramatize the entire scene completely fresh from opening line to exit hook based solely on the <scene_blueprint>, character profiles, narrative world context${storyToUse.writing_mode === 'audio_drama' ? ', and acoustic audio drama script specifications' : ', and narrative style lens'}.
- Reinvent the scene's ${storyToUse.writing_mode === 'audio_drama' ? 'acoustic staging, speaker dialogue exchanges, delivery cues, and pacing' : 'blocking, dialogue exchanges, sensory textures, and pacing'} from the ground up to produce a vibrant, fully original scene ${storyToUse.writing_mode === 'audio_drama' ? 'audio drama script' : 'dramatization'}.
</mandatory_full_rewrite_mandate>
`
        : ''
}
${
    dInst
        ? `
<directive_requirement>
You MUST rewrite this scene's prose to satisfy the following instruction:
"${dInst}"
${!forceFullRewrite && existingProseText ? 'Ground your revision in the <existing_scene_draft> provided in <current_scene_prior_draft_context>, retaining its working elements while enacting this directive.' : ''}
</directive_requirement>
`
        : ''
}
`;
}
