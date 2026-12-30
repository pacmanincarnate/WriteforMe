/**
 * @module pipeline/proseContextTypes
 * Shared input/output types for the prose context compiler and its cast blocks.
 */

import type { ContinuityStoryState } from '@/domain/continuity';
import type { DeterministicPullResult } from '@/domain/memory';
import type { Act, CastMember, Relationship, SceneBlueprint, Sequence } from '@/types';
export interface ProseContextCastMember extends Partial<CastMember>, Record<string, unknown> {
    name?: string;
    interview_psychology?: string;
    deep_profile?: string;
    corner_role?: string;
    why_it_makes_sense?: string;
    what_it_costs_them?: string;
    way_of_living?: string;
    why_it_is_appealing?: string;
    shared_outlook?: string;
    why_they_are_tempting?: string;
    the_hidden_trap?: string;
    how_they_ended_up?: string;
    human_sympathy?: string;
    the_wake_up_call?: string;
    details?: {
        appearance?: string;
        history?: string;
        goals?: string;
        deep_profile?: string;
        personality?: string;
        [key: string]: unknown;
    };
}

export interface ProseContextStoryInput
    extends Omit<ContinuityStoryState, 'relationships' | 'style'>,
        Record<string, unknown> {
    writing_mode?: string;
    world_primer?: string;
    story_so_far?: string;
    author_note?: string;
    synthesized_authorial_persona?: string;
    genre_pacing_and_dialogue_rules?: string;
    strict_anti_patterns?: string;
    acts?: Act[];
    sequences?: Sequence[];
    scenes?: Record<string, Array<SceneBlueprint & Record<string, unknown>>>;
    relationships?: Record<string, Record<string, unknown>> | Relationship[];
    style?: {
        genre?: string;
        mood?: string;
        writing_guide?: string;
        synthesized_authorial_persona?: string;
        genre_pacing_and_dialogue_rules?: string;
        strict_anti_patterns?: string;
        [key: string]: unknown;
    };
    secret_vault?: Array<{
        status?: string;
        truth?: string;
        title?: string;
        reveal_anchor?: {
            act_number?: number;
            sequence_number?: number;
        };
        cover_story?: {
            character_masks?: Record<
                string,
                {
                    history_mask?: string;
                    trait_mask?: string;
                    apparent_flaw?: string;
                    public_interview_voice?: string;
                }
            >;
        };
    }>;
}

export interface ProseContextNarrativeMode {
    id?: string;
    name?: string;
    category?: string;
    context?: string;
    prompt?: string;
    [key: string]: unknown;
}

export interface RollingDialogueStat {
    wordCount?: number;
    dialogueWords?: number;
}

export interface BuildProseContextParams {
    storyToUse?: ProseContextStoryInput;
    scene?: SceneBlueprint & Record<string, unknown>;
    sequenceData?: (Sequence & Record<string, unknown>) | null;
    s?: number;
    seq?: number;
    actData?: (Act & Record<string, unknown>) | null;
    activeCast?: ProseContextCastMember[];
    loreContext?: string | Array<{ text?: string; detail?: string }>;
    /** Earlier scenes that bear on this one, already formatted (pipeline/sceneRecall). */
    recalledScenes?: string;
    previousScene?: (SceneBlueprint & Record<string, unknown>) | null;
    previousSceneProseText?: string | null;
    enableNarrativeLenses?: boolean;
    activeModeId?: string;
    narrativeModeObj?: ProseContextNarrativeMode | null;
    injectionPrompt?: string;
    dInst?: string;
    rollingDialogueStats?: RollingDialogueStat[];
    existingProseText?: string;
    existingCritique?: string;
    forceFullRewrite?: boolean;
    /** What the characters said they would say in this scene (pipeline/characterLinesPipeline), or ''. */
    characterLinesBlock?: string;
    /** Dynamic review notes from prior failed attempts (placed in Tier 4 call block). */
    recentReviewNotes?: string;
    /** Suppresses `<prior_draft_context>` during escalation revisions where `<draft_to_revise>` is supplied. */
    suppressPriorDraftContext?: boolean;
    /** Precomputed Stage 1–2 memory pull from `assembleSceneMemoryContext` to avoid duplicate graph walks. */
    precomputedMemoryPull?: DeterministicPullResult | null;
    /** Precomputed `<overused_wording>` block (optional; computed from story.prose if omitted). */
    overusedWordingXml?: string;
    /** Scene target length & pacing register (placed in Tier 3 `<writing_anchor>` before `CACHE_POINT`). */
    lengthMandateBlock?: string;
}

/** Which optional blocks buildCanonicalInterviewsBlock should include. */
export interface CanonicalInterviewsBlockOptions {
    includeSheets?: boolean;
    includeMandate?: boolean;
    povName?: string;
    povMode?: 'first' | 'close_third' | 'omniscient';
    interviewFilter?: (member: ProseContextCastMember) => boolean;
}
