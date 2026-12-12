/**
 * @module domain/continuity/scenePlannerContext
 * Cross-sequence handoff, lookahead anti-preemption guard, and continuity context for
 * Scene Planning, plus the Sequence 1 pre-catalyst context gate.
 */

import type { Story } from '@/types';
import { STOPWORDS, tokenMatch } from '@/utils';
import { formatSceneSummary } from '@/domain/story';
import { formatContinuityLedgerForPrompt } from './ledger';
import type { ContinuityStoryState } from './ledger';
import { extractProseTextTail, formatSceneCharactersList, getSequenceScenesList } from './sceneTextHelpers';

/** Compiles cross-sequence handoff, lookahead anti-preemption guard, and continuity context for Scene Planning. */
export function buildScenePlannerContinuityBlock(
    storyState: ContinuityStoryState = {},
    seqIdx = 0,
    liveSequence: Record<string, unknown> | null = null
): string {
    const sequencesArr = Array.isArray(storyState.sequences)
        ? (storyState.sequences as Array<Record<string, unknown>>)
        : [];
    const liveSeq = liveSequence || sequencesArr[seqIdx] || { number: seqIdx + 1, parent_act: 1 };
    const seqNum = Number(liveSeq.number || seqIdx + 1);

    let prevSeqBlock = `<previous_sequence_handoff>\nSequence ${seqNum} opens the novel in the established <status_quo> baseline. There is no preceding sequence.\n</previous_sequence_handoff>`;
    if (seqIdx > 0) {
        const prevSeq = sequencesArr[seqIdx - 1] || { number: seqIdx };
        const prevSeqNum = Number(prevSeq.number || seqIdx);
        const prevSeqScenes = getSequenceScenesList(storyState, seqIdx - 1);
        const lastPrevScene =
            prevSeqScenes.length > 0 ? prevSeqScenes[prevSeqScenes.length - 1] : null;
        const proseMap = storyState.prose as Record<string, unknown> | undefined;
        const prevProseRaw = lastPrevScene
            ? proseMap?.[`${seqIdx - 1}-${prevSeqScenes.length - 1}`] ||
              proseMap?.[`${seqIdx - 1}-0-${prevSeqScenes.length - 1}`] ||
              null
            : null;
        const prevProseTail = extractProseTextTail(prevProseRaw, 350);

        const prevScenesSummary =
            prevSeqScenes.length > 0
                ? prevSeqScenes
                      .map((sc, idx) => {
                          const chars = formatSceneCharactersList(sc) || 'Unspecified';
                          const summary = String(
                              sc.scene_events ||
                                  sc.objective ||
                                  sc.goal ||
                                  formatSceneSummary(sc) ||
                                  ''
                          )
                              .slice(0, 220)
                              .trim();
                          const exitCond = String(sc.exit_conditions || '').trim();
                          const exitHook = String(sc.exit_hook || '').trim();
                          const exitCondLine =
                              exitCond && exitCond !== exitHook
                                  ? `\n    Exit Conditions: ${exitCond}`
                                  : '';
                          const exitHookLine = exitHook ? `\n    Exit Hook: ${exitHook}` : '';
                          return `  - Scene ${sc.number || `${prevSeqNum}.${idx + 1}`}: "${sc.title || 'Untitled'}" | Setting: ${sc.setting || 'Unspecified'} | Cast Present: ${chars}\n    Key Events: ${summary}${exitCondLine}${exitHookLine}`;
                      })
                      .join('\n')
                : '  (No scene blueprints planned yet for previous sequence.)';

        prevSeqBlock = `<previous_sequence_handoff>
Previous Sequence ${prevSeqNum}: "${prevSeq.title || `Sequence ${prevSeqNum}`}"
- Sequence Objective: ${prevSeq.sequence_objective || ''}
- Sequence Climax: ${prevSeq.sequence_climax || ''}
- Sequence Ending Hook: ${prevSeq.ending_hook || ''}

Scenes Already Established in Sequence ${prevSeqNum} (Cast Introductions & Events Already Completed):
${prevScenesSummary}
${prevProseTail ? `\n<previous_sequence_final_prose_excerpt>\n${prevProseTail}\n</previous_sequence_final_prose_excerpt>` : ''}

MANDATORY ENTRY ALIGNMENT FOR SCENE ${seqNum}.1:
1. Scene ${seqNum}.1 MUST open in direct causal and spatial continuity with the terminal state of Sequence ${prevSeqNum} (honoring where each character ended, or explicitly bridging travel/time via <transition_jump> and <entrance_conditions>).
2. NEVER re-introduce a character as an unintroduced stranger or replay a first meeting if they already appeared and interacted in Sequence ${prevSeqNum} above.
</previous_sequence_handoff>`;
    }

    let nextSeqBlock = `<next_sequence_lookahead_and_boundary_guard>\nSequence ${seqNum} is the final sequence of the novel; resolve all active narrative threads toward the closing equilibrium.\n</next_sequence_lookahead_and_boundary_guard>`;
    if (seqIdx + 1 < sequencesArr.length) {
        const nextSeq = sequencesArr[seqIdx + 1];
        const nextSeqNum = Number(nextSeq.number || seqIdx + 2);
        const nextSeqScenes = getSequenceScenesList(storyState, seqIdx + 1);
        const firstNextScene = nextSeqScenes.length > 0 ? nextSeqScenes[0] : null;
        const nextFocus = Array.isArray(nextSeq.characters_in_focus)
            ? nextSeq.characters_in_focus.join(', ')
            : String(nextSeq.characters_in_focus || '');

        const nextFirstSceneText = firstNextScene
            ? `\nAlready-Planned Opening Scene of Sequence ${nextSeqNum} (${firstNextScene.number || `${nextSeqNum}.1`}: "${firstNextScene.title || 'Untitled'}"):\n  - Opening Setting: ${firstNextScene.setting || 'Unspecified'}\n  - POV: ${firstNextScene.pov_character || 'Unspecified'} | Cast: ${formatSceneCharactersList(firstNextScene) || 'Unspecified'}\n  - Entrance Conditions: ${firstNextScene.entrance_conditions || 'Unspecified'}\n  - Planned Events: ${firstNextScene.scene_events || firstNextScene.objective || firstNextScene.description || ''}`
            : '';

        nextSeqBlock = `<next_sequence_lookahead_and_boundary_guard>
Upcoming Sequence ${nextSeqNum}: "${nextSeq.title || `Sequence ${nextSeqNum}`}" (${nextSeq.sequence_function || 'Next Sequence'})
- Dramatic Question: ${nextSeq.dramatic_question || ''}
- Sequence Objective: ${nextSeq.sequence_objective || ''}
- Required Starting State for Sequence ${nextSeqNum}: ${nextSeq.starting_state || liveSeq.ending_hook || 'Starts immediately after this sequence ends.'}
- Characters in Focus: ${nextFocus || 'Unspecified'}
- Next Sequence Summary: ${nextSeq.description || ''}
- Current Sequence Boundary Guard: ${liveSeq.next_sequence_boundary_guard || `Do NOT preempt events, destination arrivals, or primary character introductions reserved for Sequence ${nextSeqNum}.`}${nextFirstSceneText}

CRITICAL ANTI-PREEMPTION & TERMINAL HANDOFF MANDATE:
1. STRICT ANTI-PREEMPTION: Scenes in Sequence ${seqNum} MUST NOT encroach upon, prematurely execute, spoil, or stage plot events, major encounters, or first-time character introductions belonging to Sequence ${nextSeqNum}.
2. TERMINAL SCENE TARGET (Scene ${seqNum}.last): The final scene of Sequence ${seqNum} MUST maneuver the characters spatially, physically, and causally so that its ending setting and <exit_hook> deliver them cleanly to the exact starting location and premise required by Sequence ${nextSeqNum} (<starting_state>${firstNextScene ? ` / Scene ${nextSeqNum}.1` : ''}).
</next_sequence_lookahead_and_boundary_guard>`;
    }

    const charStatesObj = (storyState.character_states || {}) as Record<
        string,
        Record<string, unknown>
    >;
    const charStateLines = Object.entries(charStatesObj)
        .map(([k, cs]) => {
            if (!cs || typeof cs !== 'object') return null;
            const cName = String(cs.name || cs.character || k);
            return `- ${cName}: Location: ${cs.location || 'Unspecified'} | Physical: ${cs.physical_state || 'Normal'} | Emotional: ${cs.emotional_state || 'Baseline'} | Tension: ${cs.unresolved_tension || 'None'}`;
        })
        .filter(Boolean);

    const fullCast = Array.isArray(storyState.cast) ? storyState.cast : [];
    const seqCastTokens = [
        ...(Array.isArray(liveSeq.characters_in_focus) ? liveSeq.characters_in_focus : []),
        ...(Array.isArray(liveSeq.characters) ? liveSeq.characters : []),
        ...(Array.isArray(liveSeq.active_cast) ? liveSeq.active_cast : []),
        ...(liveSeq.pov_character ? [liveSeq.pov_character] : []),
        ...(Array.isArray(liveSeq.scenes)
            ? liveSeq.scenes.flatMap((sc) =>
                  sc && typeof sc === 'object' && Array.isArray((sc as Record<string, unknown>).characters_present)
                      ? ((sc as Record<string, unknown>).characters_present as unknown[])
                      : []
              )
            : [])
    ]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);
    const matchedSeqCast =
        seqCastTokens.length > 0
            ? fullCast.filter((c) => {
                  const cName = String(c?.name || '').trim().toLowerCase();
                  const cId = String(c?.id || '').trim().toLowerCase();
                  return seqCastTokens.some(
                      (tok) => (cName && (cName === tok || cName.includes(tok) || tok.includes(cName))) || (cId && cId === tok)
                  );
              })
            : [];
    const scopedLedgerCast = matchedSeqCast.length > 0 ? matchedSeqCast : fullCast;

    const ledgerText = formatContinuityLedgerForPrompt(storyState, {
        sequence: seqNum,
        scene: 1,
        act: liveSeq.parent_act,
        activeCast: scopedLedgerCast
    });

    const activeContinuityBlock = `<story_so_far_and_active_continuity>
<story_so_far>
${String(storyState.story_so_far || '').trim() || 'No prose drafted yet; starting from initial story bible baseline.'}
</story_so_far>

<living_character_states>
${charStateLines.length > 0 ? charStateLines.join('\n') : 'No updated character states recorded yet; baseline story bible status applies.'}
</living_character_states>

<continuity_ledger>
${ledgerText || 'No active continuity ledger items yet.'}
</continuity_ledger>
</story_so_far_and_active_continuity>`;

    return `<sequence_boundary_and_continuity_context>\n${prevSeqBlock}\n\n${nextSeqBlock}\n\n${activeContinuityBlock}\n</sequence_boundary_and_continuity_context>`;
}

/**
 * Detects pre-catalyst scenes inside Sequence 1 so opening scenes stay 100% immersed in their
 * everyday micro-arc without leaking later Inciting Incident plot beats via lookahead context.
 */
export function isPreCatalystSequenceOneScene({
    storyToUse = {},
    seq = 0,
    s = 0,
    effectiveScenes,
    effectiveSeqData
}: {
    storyToUse?: Partial<Story> & Record<string, unknown>;
    seq?: number;
    s?: number;
    effectiveScenes?: Array<Record<string, unknown>>;
    effectiveSeqData?: Record<string, unknown> | null;
} = {}): boolean {
    const scenes =
        Array.isArray(effectiveScenes) && effectiveScenes.length > 0
            ? effectiveScenes
            : getSequenceScenesList(storyToUse, seq);
    const seqObj =
        effectiveSeqData ||
        ((storyToUse.sequences || [])[seq] as Record<string, unknown> | undefined) || {
            number: seq + 1
        };
    const seqNum = Number(seqObj.number || seq + 1);
    if (seqNum !== 1 || scenes.length <= 1) return false;

    const catalystReference = `${String(storyToUse.inciting_incident || '')} ${String(seqObj.sequence_climax || '')}`
        .toLowerCase()
        .trim();
    const refTokens = new Set(
        catalystReference
            .split(/[^a-z0-9]+/)
            .filter((t) => t.length >= 4 && !STOPWORDS.has(t))
    );

    let catalystIdx = -1;
    for (let idx = 0; idx < scenes.length; idx++) {
        const sc = scenes[idx] || {};
        const scText = `${String(sc.title || '')} ${String(sc.goal || sc.objective || '')} ${String(sc.scene_events || '')} ${String(sc.the_hinge_moment || '')}`.toLowerCase();
        if (/\b(?:inciting incident|inciting disruption|catalyst|point of no return)\b/i.test(scText)) {
            catalystIdx = idx;
            break;
        }
        if (refTokens.size >= 3) {
            let hits = 0;
            for (const tok of refTokens) {
                if (tokenMatch(scText, tok)) hits++;
            }
            if (hits >= Math.min(3, Math.ceil(refTokens.size * 0.4))) {
                catalystIdx = idx;
                break;
            }
        }
    }

    if (catalystIdx === 0) return false;
    if (catalystIdx < 0) catalystIdx = scenes.length - 1;
    return s < catalystIdx;
}
