/**
 * @module domain/continuity/boundaryGuardContext
 * Anti-preemption and terminal handoff guard metadata for the Writing and Auditing Agents.
 */

import type { Story } from '@/types';
import { scrubSecretFromText, type ScrubbableSecret } from './secretScrub';
import { formatSceneCharactersList, getSequenceScenesList } from './sceneTextHelpers';
import { isPreCatalystSequenceOneScene } from './scenePlannerContext';

export interface UpcomingBoundaryGuardResult {
    xmlBlock: string;
    auditSummary: string;
    isSequenceBoundary: boolean;
}

/**
 * Formats a compact, affirmatively framed transition-horizon note for the Writing Agent inside
 * `<scene_brief>`: states ONLY the unwritten next scene's opening threshold (setting + starting
 * posture, scrubbed of unrevealed secrets, never its events or turns) so the writer knows where
 * to stop and what state to hand off into without mistaking the next scene for material to write.
 */
export function formatWriterTransitionHorizon(args: {
    storyToUse?: Partial<Story> & Record<string, unknown>;
    seq?: number;
    s?: number;
    sequenceData?: Record<string, unknown> | null;
    gateSeq1?: boolean;
    unrevealedSecrets?: ReadonlyArray<ScrubbableSecret>;
    castNames?: readonly string[];
}): string {
    const {
        storyToUse = {},
        seq = 0,
        s = 0,
        sequenceData = null,
        gateSeq1 = false,
        unrevealedSecrets = [],
        castNames = []
    } = args;
    if (gateSeq1) return '';

    const scrub = (txt: unknown): string => {
        let out = String(txt || '').trim();
        if (!out) return '';
        for (const sec of unrevealedSecrets) {
            out = scrubSecretFromText(out, sec, {
                placeholder: '',
                titlePlaceholder: '',
                ignoreWords: castNames
            });
        }
        return out.replace(/\s{2,}/g, ' ').trim();
    };

    const effectiveScenes = getSequenceScenesList(storyToUse, seq);
    const nextSceneInSeq = s + 1 < effectiveScenes.length ? effectiveScenes[s + 1] : null;
    const seqNum = Number(sequenceData?.number || seq + 1);

    if (nextSceneInSeq) {
        const nextNum = String(nextSceneInSeq.number || `${seqNum}.${s + 2}`);
        const nextSetting = scrub(nextSceneInSeq.setting);
        const nextEntrance = scrub(nextSceneInSeq.entrance_conditions || nextSceneInSeq.entrance_condition);
        const nextJump = scrub(nextSceneInSeq.transition_jump);
        const threshold = [
            nextSetting ? `Setting: ${nextSetting}` : '',
            nextJump ? `Cut Type: ${nextJump}` : '',
            nextEntrance ? `Opening Posture: ${nextEntrance}` : ''
        ]
            .filter(Boolean)
            .join(' | ');
        if (!threshold) return '';
        return `Transition Horizon — NEXT SCENE (UNWRITTEN FUTURE — DO NOT DRAMATIZE OR ENTER THIS SCENE YET): Scene ${nextNum} will open AFTER your scene ends (${threshold}). End your scene cleanly on your Ending Target BEFORE that next scene begins, leaving characters in the exact physical position, emotional residue, and companion state that sets up a seamless transition to meet that opening.`;
    }

    const sequencesArr = Array.isArray(storyToUse.sequences)
        ? (storyToUse.sequences as Array<Record<string, unknown>>)
        : [];
    const nextSeq = seq + 1 < sequencesArr.length ? sequencesArr[seq + 1] : null;
    if (!nextSeq) return '';
    const nextSeqNum = Number(nextSeq.number || seq + 2);
    const nextStart = scrub(nextSeq.starting_state);
    if (!nextStart) return '';
    return `Transition Horizon — NEXT SEQUENCE (UNWRITTEN FUTURE — DO NOT DRAMATIZE OR ENTER THIS SEQUENCE YET): Sequence ${nextSeqNum} will open AFTER your scene ends ("${nextStart}"). End your scene cleanly on your Ending Target BEFORE Sequence ${nextSeqNum} begins, positioning the cast on the exact physical and causal threshold that hands off cleanly into that opening.`;
}

/** Formats the arrival destination note for an inserted bridge scene. */
export function formatBridgeDestinationNote(
    storyToUse: Partial<Story> & Record<string, unknown>,
    scene: Record<string, unknown>,
    seq: number,
    s: number
): string {
    if (!scene?.is_bridge_scene) return '';
    const seqScenesList = getSequenceScenesList(storyToUse, seq);
    const targetNextScene = (seqScenesList[s + 1] ||
        scene.bridged_to_scene_snapshot ||
        null) as Record<string, unknown> | null;
    if (!targetNextScene) return '';
    return `Bridge Destination: Deliver the characters physically and situationally to ${
        String(targetNextScene.setting || '') || 'the next scene’s starting threshold'
    } ready for ${String(targetNextScene.entrance_conditions || '') || 'the next handoff'}.`;
}

/** Builds anti-preemption and terminal handoff guard metadata for the Writing and Auditing Agents. */
export function buildUpcomingBoundaryGuardInfo({
    storyToUse = {},
    seq = 0,
    s = 0,
    scene = {},
    sequenceData = null,
    scenesList = []
}: {
    storyToUse?: Partial<Story> & Record<string, unknown>;
    seq?: number;
    s?: number;
    scene?: Record<string, unknown>;
    sequenceData?: Record<string, unknown> | null;
    scenesList?: Array<Record<string, unknown>>;
} = {}): UpcomingBoundaryGuardResult {
    const effectiveScenes =
        Array.isArray(scenesList) && scenesList.length > 0
            ? scenesList
            : getSequenceScenesList(storyToUse, seq);
    const effectiveSeqData =
        sequenceData ||
        ((storyToUse.sequences || [])[seq] as Record<string, unknown> | undefined) || {
            number: seq + 1
        };
    const seqNum = Number(effectiveSeqData.number || seq + 1);
    const nextSceneInSeq = s + 1 < effectiveScenes.length ? effectiveScenes[s + 1] : null;

    if (nextSceneInSeq) {
        const nextNum = nextSceneInSeq.number || `${seqNum}.${s + 2}`;
        const nextChars = formatSceneCharactersList(nextSceneInSeq) || 'Unspecified';
        const nextEvents =
            nextSceneInSeq.scene_events ||
            nextSceneInSeq.objective ||
            nextSceneInSeq.goal ||
            nextSceneInSeq.description ||
            '';
        const exitTarget =
            scene.exit_hook ||
            scene.exit_conditions ||
            `Lead directly into Scene ${nextNum} ("${nextSceneInSeq.title || 'Next Scene'}").`;
        const gateSeq1 = isPreCatalystSequenceOneScene({
            storyToUse,
            seq,
            s,
            effectiveScenes,
            effectiveSeqData
        });
        const upcomingEventsLine = gateSeq1
            ? `- Sequence 1 Context Gate: [Future scene plot turns are intentionally masked for this early Sequence 1 scene so attention gravity does not rush the opening status quo. Focus 100% on dramatizing THIS scene's own everyday micro-arc, demonstrated equilibrium, and exit hook without foreshadowing or staging later disruptions.]`
            : `- Reserved Upcoming Events / Premise: ${nextEvents}`;
        const xmlBlock = `<upcoming_boundary_and_handoff_guard>
[NEXT SCENE WITHIN SEQUENCE ${seqNum} — ANTI-PREEMPTION & HANDOFF TARGET]:
- Upcoming Scene: ${nextNum} ("${nextSceneInSeq.title || 'Next Scene'}")
- Upcoming Scene Setting: ${nextSceneInSeq.setting || 'Established next location'}
- Upcoming POV / Cast: POV ${nextSceneInSeq.pov_character || 'Unspecified'} | Present: ${nextChars}
- Upcoming Transition Jump: ${nextSceneInSeq.transition_jump || 'Direct continuation'}
- Upcoming Entrance Conditions: ${nextSceneInSeq.entrance_conditions || 'Standard entrance'}
${upcomingEventsLine}

MANDATORY PROSE BOUNDARY RULES:
1. ANTI-PREEMPTION: Do NOT dramatize, resolve, or prematurely trigger events, discoveries, or character introductions reserved for Upcoming Scene ${nextNum}.
2. TERMINAL HANDOFF ALIGNMENT: Conclude this scene on its planned exit hook (${exitTarget}) so the characters end in a location and situational state compatible with Scene ${nextNum}.
</upcoming_boundary_and_handoff_guard>`;
        const auditEventsText = gateSeq1
            ? '[Masked for Sequence 1 status-quo context gate]'
            : String(nextEvents).slice(0, 250);
        const auditSummary = `Next Scene ${nextNum} ("${nextSceneInSeq.title || 'Next Scene'}"): Setting="${nextSceneInSeq.setting || ''}", Cast="${nextChars}", Entrance="${nextSceneInSeq.entrance_conditions || ''}", Reserved Events="${auditEventsText}". Required Exit Hook: "${exitTarget}".`;
        return { xmlBlock, auditSummary, isSequenceBoundary: false };
    }

    const sequencesArr = Array.isArray(storyToUse.sequences)
        ? (storyToUse.sequences as Array<Record<string, unknown>>)
        : [];
    const nextSeq = seq + 1 < sequencesArr.length ? sequencesArr[seq + 1] : null;
    if (nextSeq) {
        const nextSeqNum = Number(nextSeq.number || seq + 2);
        const nextSeqScenes = getSequenceScenesList(storyToUse, seq + 1);
        const firstNextScene = nextSeqScenes.length > 0 ? nextSeqScenes[0] : null;
        const nextSeqFocus = Array.isArray(nextSeq.characters_in_focus)
            ? nextSeq.characters_in_focus.join(', ')
            : String(nextSeq.characters_in_focus || '');
        const exitTarget =
            scene.exit_hook ||
            scene.exit_conditions ||
            effectiveSeqData.ending_hook ||
            `Position cast for Sequence ${nextSeqNum}.`;
        const boundaryGuard = String(effectiveSeqData.next_sequence_boundary_guard || '');

        const firstSceneSnippet = firstNextScene
            ? `\n- Next Sequence Opening Scene (${firstNextScene.number || `${nextSeqNum}.1`}: "${firstNextScene.title || 'Untitled'}"):\n  * Setting: ${firstNextScene.setting || 'Unspecified'}\n  * Characters Present: ${formatSceneCharactersList(firstNextScene) || 'Unspecified'}\n  * Entrance Conditions: ${firstNextScene.entrance_conditions || 'Unspecified'}\n  * Planned Events: ${firstNextScene.scene_events || firstNextScene.objective || firstNextScene.description || ''}`
            : '';

        const xmlBlock = `<upcoming_boundary_and_handoff_guard>
[CRITICAL SEQUENCE BOUNDARY HANDOFF — FINAL SCENE OF SEQUENCE ${seqNum} LEADING INTO SEQUENCE ${nextSeqNum}]:
You are drafting the FINAL scene of Sequence ${seqNum}. Sequence ${nextSeqNum} begins immediately after this scene concludes.
- Next Sequence: Sequence ${nextSeqNum} — "${nextSeq.title || ''}" (${nextSeq.sequence_function || ''})
- Next Sequence Objective: ${nextSeq.sequence_objective || ''}
- Next Sequence Dramatic Question: ${nextSeq.dramatic_question || ''}
- Next Sequence Required Starting State: ${nextSeq.starting_state || effectiveSeqData.ending_hook || 'Starts immediately after Sequence ' + seqNum}
- Next Sequence Characters in Focus: ${nextSeqFocus || 'Unspecified'}
- Next Sequence Summary: ${nextSeq.description || ''}
${boundaryGuard ? `- Explicit Sequence Boundary Guard: ${boundaryGuard}\n` : ''}${firstSceneSnippet}

MANDATORY SEQUENCE BOUNDARY RULES:
1. STRICT SEQUENCE BOUNDARY ANTI-PREEMPTION: You are STRICTLY FORBIDDEN from encroaching upon Sequence ${nextSeqNum}'s plot events, prematurely arriving at destination encounters reserved for Sequence ${nextSeqNum}, or introducing characters whose first introduction belongs to Sequence ${nextSeqNum}.
2. MANDATORY SPATIAL & CAUSAL EXIT POSITIONING: By the final paragraph of this scene, you MUST leave the characters in the exact physical location, cast grouping, and unresolved hook (${exitTarget}) required for Sequence ${nextSeqNum} to open seamlessly without spatial teleportation or plot contradiction.
</upcoming_boundary_and_handoff_guard>`;
        const auditSummary = `SEQUENCE BOUNDARY (Final scene of Seq ${seqNum} -> Seq ${nextSeqNum} "${nextSeq.title || ''}"): Next starting_state="${nextSeq.starting_state || effectiveSeqData.ending_hook || ''}". Boundary Guard="${boundaryGuard}". ${firstNextScene ? `Scene ${nextSeqNum}.1 Setting="${firstNextScene.setting || ''}", Cast="${formatSceneCharactersList(firstNextScene)}", Events="${String(firstNextScene.scene_events || firstNextScene.objective || '').slice(0, 220)}". ` : `NextSeqDesc="${String(nextSeq.sequence_objective || nextSeq.description || '').slice(0, 240)}". `}Required Exit Hook: "${exitTarget}".`;
        return { xmlBlock, auditSummary, isSequenceBoundary: true };
    }

    const xmlBlock = `<upcoming_boundary_and_handoff_guard>
[FINAL SCENE OF THE NOVEL]:
This is the closing scene of Sequence ${seqNum} and the novel. Bring the scene to its resolved exit hook (${scene.exit_hook || effectiveSeqData.ending_hook || 'Closing resolution'}).
</upcoming_boundary_and_handoff_guard>`;
    return {
        xmlBlock,
        auditSummary: `Final scene of novel (Seq ${seqNum}). Exit hook: ${scene.exit_hook || effectiveSeqData.ending_hook || 'Closing resolution'}`,
        isSequenceBoundary: false
    };
}
