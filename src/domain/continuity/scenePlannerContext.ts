/**
 * @module domain/continuity/scenePlannerContext
 * Cross-sequence handoff, lookahead anti-preemption guard, and continuity context for
 * Scene Planning, plus the Sequence 1 pre-catalyst context gate.
 */

import type { Story } from '@/types';
import { STOPWORDS, tokenMatch } from '@/utils';
import {
    computeEffectiveStoryDay,
    extractSceneTransitionText,
    formatEntityDisplayLabel,
    getStoryDayAtCoord,
    migrateLegacyStoryToUnifiedMemory,
    parseTransition,
    resolveBlueprintEntities,
    runDeterministicPull,
    type LegacyMigratableStory
} from '@/domain/memory';
import { compareSceneCoordinates, formatSceneCoord } from './ledgerCoordinates';
import { isSecretRevealedBefore } from './secretTimeline';
import type { ContinuityStoryState } from './ledgerTypes';
import { extractProseTextTail, formatSceneCharactersList, getSequenceScenesList } from './sceneTextHelpers';
import { scrubSecretFromText, type ScrubbableSecret } from './secretScrub';

export interface SceneContinuityParts {
    storySoFarXml: string;
    characterStatesXml: string;
    continuityLedgerXml: string;
    previousSequenceXml: string;
    upcomingSequenceBoundaryXml: string;
    hasPreviousProse?: boolean;
}

export interface SceneContinuityPartsOptions {
    unrevealedSecrets?: ReadonlyArray<ScrubbableSecret>;
    castNames?: readonly string[];
}

function scrubSceneTextCleanly(
    text: string,
    secrets: ReadonlyArray<ScrubbableSecret>,
    ignoreWords: readonly string[]
): string {
    if (!text || secrets.length === 0) return text;
    let out = String(text);
    for (const sec of secrets) {
        out = scrubSecretFromText(out, sec, {
            placeholder: '',
            titlePlaceholder: '',
            ignoreWords
        });
    }
    return out
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/\s+([,.;:!?])/g, '$1')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
}

function resolveUnrevealedSecretsForSequence(
    storyState: ContinuityStoryState,
    seqNum: number
): ScrubbableSecret[] {
    const vault = Array.isArray((storyState as Record<string, unknown>).secret_vault)
        ? ((storyState as Record<string, unknown>).secret_vault as Array<Record<string, unknown>>)
        : [];
    const seriesBook = Number((storyState as Record<string, unknown> & { series?: { book_number?: number } }).series?.book_number || 1);
    const targetCoord = formatSceneCoord(seqNum, 1);
    return vault.filter((sec) => {
        if (!sec || isSecretRevealedBefore(sec, targetCoord, storyState)) return false;
        const revBook = Number(sec.reveal_book || 0);
        if (Number.isFinite(revBook) && revBook > seriesBook) return true;
        const anchor = (sec.reveal_anchor as Record<string, unknown> | undefined) || {};
        const revSeq = Number(anchor.sequence_number || sec.reveal_target_sequence || 7);
        return revSeq > seqNum;
    });
}

/** Compiles discrete, scrubbed continuity blocks for the Scene Agent without redundant wrapper prose. */
export function buildSceneContinuityParts(
    storyState: ContinuityStoryState = {},
    seqIdx = 0,
    liveSequence: Record<string, unknown> | null = null,
    options: SceneContinuityPartsOptions = {}
): SceneContinuityParts {
    const sequencesArr = Array.isArray(storyState.sequences)
        ? (storyState.sequences as Array<Record<string, unknown>>)
        : [];
    const liveSeq = liveSequence || sequencesArr[seqIdx] || { number: seqIdx + 1, parent_act: 1 };
    const seqNum = Number(liveSeq.number || seqIdx + 1);
    const fullCast = Array.isArray(storyState.cast) ? storyState.cast : [];
    const castNames =
        options.castNames ||
        fullCast.map((c) => String(c?.name || '').trim()).filter(Boolean);
    const unrevealedSecrets =
        options.unrevealedSecrets ?? resolveUnrevealedSecretsForSequence(storyState, seqNum);
    const scrub = (txt: string) => scrubSceneTextCleanly(txt, unrevealedSecrets, castNames);

    const storyMemoryScenes = (
        (storyState.story_memory as Record<string, unknown> | undefined)?.scenes || {}
    ) as Record<string, { synopsis?: string } | undefined>;

    let hasPreviousProse = false;
    let previousSequenceXml = `<previous_sequence>\nSequence ${seqNum} opens the novel in the baseline world.\n</previous_sequence>`;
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
        const prevProseTail = scrub(extractProseTextTail(prevProseRaw, 350));
        hasPreviousProse = Boolean(prevProseTail);

        const prevScenesSummary =
            prevSeqScenes.length > 0
                ? prevSeqScenes
                      .map((sc, idx) => {
                          const chars = formatSceneCharactersList(sc) || 'Unspecified';
                          const archivistSynopsis = String(
                              storyMemoryScenes[`${seqIdx - 1}-${idx}`]?.synopsis || ''
                          ).trim();
                          const rawSummary =
                              archivistSynopsis ||
                              String(
                                  sc.scene_events ||
                                      sc.objective ||
                                      sc.goal ||
                                      sc.description ||
                                      ''
                              );
                          const summary = scrub(rawSummary).slice(0, 420).trim();
                          const exitCond = scrub(String(sc.exit_conditions || '').trim());
                          const exitHook = scrub(String(sc.exit_hook || '').trim());
                          const exitCondLine =
                              exitCond && exitCond !== exitHook
                                  ? `\n    Exit Conditions: ${exitCond}`
                                  : '';
                          const exitHookLine = exitHook ? `\n    Exit Hook: ${exitHook}` : '';
                          return `  - Scene ${sc.number || `${prevSeqNum}.${idx + 1}`}: "${scrub(String(sc.title || 'Untitled'))}" | Setting: ${scrub(String(sc.setting || 'Unspecified'))} | Cast Present: ${chars}\n    Key Events: ${summary}${exitCondLine}${exitHookLine}`;
                      })
                      .join('\n')
                : '  (No scene blueprints planned yet for previous sequence.)';

        const lastPrevCoord = `${prevSeqNum}.${prevSeqScenes.length}`;
        const rawHandoffs = Array.isArray(storyState.memory?.scene_handoffs)
            ? storyState.memory.scene_handoffs
            : [];
        const lastPrevHandoff = rawHandoffs.find((h) => h.coord === lastPrevCoord);
        const alreadyStagedLines: string[] = [];
        if (lastPrevHandoff && Array.isArray(lastPrevHandoff.bullets)) {
            for (const b of lastPrevHandoff.bullets) {
                const cleanB = scrub(String(b || '').trim());
                if (cleanB) alreadyStagedLines.push(`- ${cleanB}`);
            }
        }
        const alreadyStagedBlock =
            alreadyStagedLines.length > 0
                ? `\n\n<already_staged_on_page>\nThese events, positions, and custody states were already dramatized at the close of Sequence ${prevSeqNum}. Open Sequence ${seqNum} in their immediate aftermath without re-staging or undoing them:\n${alreadyStagedLines.join('\n')}\n</already_staged_on_page>`
                : '';

        previousSequenceXml = `<previous_sequence>
Previous Sequence ${prevSeqNum}: "${scrub(String(prevSeq.title || `Sequence ${prevSeqNum}`))}"
- Sequence Objective: ${scrub(String(prevSeq.sequence_objective || ''))}
- Sequence Climax: ${scrub(String(prevSeq.sequence_climax || ''))}
- Sequence Ending Hook: ${scrub(String(prevSeq.ending_hook || ''))}

Scenes Already Established in Sequence ${prevSeqNum}:
${prevScenesSummary}${alreadyStagedBlock}${prevProseTail ? `\n\n<previous_sequence_final_prose_excerpt>\n${prevProseTail}\n</previous_sequence_final_prose_excerpt>` : ''}
</previous_sequence>`;
    }

    let upcomingSequenceBoundaryXml = `<upcoming_sequence_boundary>\nSequence ${seqNum} is the final sequence of the story; bring active plotlines to their closing equilibrium.\n</upcoming_sequence_boundary>`;
    if (seqIdx + 1 < sequencesArr.length) {
        const nextSeq = sequencesArr[seqIdx + 1];
        const nextSeqNum = Number(nextSeq.number || seqIdx + 2);
        const nextSeqScenes = getSequenceScenesList(storyState, seqIdx + 1);
        const firstNextScene = nextSeqScenes.length > 0 ? nextSeqScenes[0] : null;
        const nextFocus = Array.isArray(nextSeq.characters_in_focus)
            ? nextSeq.characters_in_focus.join(', ')
            : String(nextSeq.characters_in_focus || '');

        const nextFirstSceneText = firstNextScene
            ? `\nAlready-Planned Opening Scene of Sequence ${nextSeqNum} (${firstNextScene.number || `${nextSeqNum}.1`}: "${scrub(String(firstNextScene.title || 'Untitled'))}"):\n  - Opening Setting: ${scrub(String(firstNextScene.setting || 'Unspecified'))}\n  - POV: ${firstNextScene.pov_character || 'Unspecified'} | Cast: ${formatSceneCharactersList(firstNextScene) || 'Unspecified'}\n  - Opening State: ${scrub(String(firstNextScene.entrance_conditions || 'Unspecified'))}\n  - Planned Events: ${scrub(String(firstNextScene.scene_events || firstNextScene.objective || firstNextScene.description || ''))}`
            : '';

        upcomingSequenceBoundaryXml = `<upcoming_sequence_boundary>
Upcoming Sequence ${nextSeqNum}: "${scrub(String(nextSeq.title || `Sequence ${nextSeqNum}`))}" (${nextSeq.sequence_function || 'Next Sequence'})
- Dramatic Question: ${scrub(String(nextSeq.dramatic_question || ''))}
- Sequence Objective: ${scrub(String(nextSeq.sequence_objective || ''))}
- Required Starting State for Sequence ${nextSeqNum}: ${scrub(String(nextSeq.starting_state || liveSeq.ending_hook || 'Starts immediately after this sequence ends.'))}
- Characters in Focus: ${nextFocus || 'Unspecified'}
- Next Sequence Summary: ${scrub(String(nextSeq.description || ''))}
- Boundary Guard: ${scrub(String(liveSeq.next_sequence_boundary_guard || `Reserve events, destination arrivals, and primary character introductions belonging to Sequence ${nextSeqNum}.`))}${nextFirstSceneText}
</upcoming_sequence_boundary>`;
    }

    const charStatesObj = (storyState.character_states || {}) as Record<
        string,
        Record<string, unknown>
    >;
    const charStateLines = Object.entries(charStatesObj)
        .map(([k, cs]) => {
            if (!cs || typeof cs !== 'object') return null;
            const cName = String(cs.name || cs.character || k);
            return `- ${cName}: Location: ${scrub(String(cs.location || 'Unspecified'))} | Physical: ${scrub(String(cs.physical_state || 'Normal'))} | Emotional: ${scrub(String(cs.emotional_state || 'Baseline'))} | Tension: ${scrub(String(cs.unresolved_tension || 'None'))}`;
        })
        .filter(Boolean);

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

    const memory =
        storyState.memory?.version === 1
            ? storyState.memory
            : migrateLegacyStoryToUnifiedMemory({ ...storyState } as LegacyMigratableStory);
    const firstSceneObj =
        Array.isArray(liveSeq.scenes) && liveSeq.scenes[0] && typeof liveSeq.scenes[0] === 'object'
            ? (liveSeq.scenes[0] as Record<string, unknown>)
            : {};
    const targetCoord = formatSceneCoord(seqNum, 1);
    const parsedTrans = parseTransition(extractSceneTransitionText(firstSceneObj));
    const priorStoryDay = getStoryDayAtCoord(memory, targetCoord, storyState);
    const { effectiveStoryDay } = computeEffectiveStoryDay(priorStoryDay, parsedTrans);
    const resolved = resolveBlueprintEntities(memory, scopedLedgerCast, {
        ...firstSceneObj,
        characters_present: scopedLedgerCast.map((c) => c.name).filter(Boolean)
    } as never);
    const pull = runDeterministicPull(memory, resolved, {
        targetCoord,
        effectiveStoryDay,
        isContinuous: parsedTrans.isContinuous,
        storyState,
        strictBefore: true
    });
    const memoryLines: string[] = [];
    const livePlaces = Object.values(memory.entities)
        .filter((e) => {
            if (e.merged_into_id || e.primitive !== 'place') return false;
            if (e.created_coord && e.created_coord !== '0.0') {
                return compareSceneCoordinates(e.created_coord, targetCoord, storyState) < 0;
            }
            return true;
        })
        .slice(0, 24);
    if (livePlaces.length > 0) {
        memoryLines.push('Tracked Places (use ID for optional <setting_id>):');
        for (const p of livePlaces) {
            const parentNote = p.parent_place_id ? ` [in: ${p.parent_place_id}]` : '';
            memoryLines.push(`- ${p.id}: ${p.canonical_name}${parentNote}`);
        }
    }
    for (const slot of pull.stateFacts) {
        const entName = formatEntityDisplayLabel(memory, memory.entities[slot.entity_id], slot.entity_id);
        memoryLines.push(`- ${entName} [${slot.slot_key}]: ${slot.value}${slot.detail_note ? ` (${slot.detail_note})` : ''}`);
    }
    for (const { object, holderName } of pull.custodyFacts) {
        memoryLines.push(`- ${formatEntityDisplayLabel(memory, object)}: currently at ${holderName}`);
    }
    for (const flag of pull.pinnedFlags) {
        const entName = formatEntityDisplayLabel(memory, memory.entities[flag.entity_id], flag.entity_id);
        memoryLines.push(`- ${entName}: ${flag.statement}`);
    }
    const ledgerText = scrub(memoryLines.join('\n'));

    const storySoFarXml = `<story_so_far>\n${
        scrub(String(storyState.story_so_far || '').trim()) ||
        'No prose drafted yet; starting from initial story bible baseline.'
    }\n</story_so_far>`;

    const characterStatesXml = `<character_states>\n${
        charStateLines.length > 0
            ? charStateLines.join('\n')
            : 'No updated character states recorded yet; baseline story bible status applies.'
    }\n</character_states>`;

    const continuityLedgerXml = `<story_state>\n${
        ledgerText || 'No active story state items yet.'
    }\n</story_state>`;

    return {
        storySoFarXml,
        characterStatesXml,
        continuityLedgerXml,
        previousSequenceXml,
        upcomingSequenceBoundaryXml,
        hasPreviousProse
    };
}

/** Compiles cross-sequence handoff, lookahead anti-preemption guard, and continuity context for Scene Planning. */
export function buildScenePlannerContinuityBlock(
    storyState: ContinuityStoryState = {},
    seqIdx = 0,
    liveSequence: Record<string, unknown> | null = null
): string {
    const parts = buildSceneContinuityParts(storyState, seqIdx, liveSequence);
    return `<sequence_boundary_and_continuity_context>\n${parts.previousSequenceXml}\n\n${parts.upcomingSequenceBoundaryXml}\n\n${parts.storySoFarXml}\n\n${parts.characterStatesXml}\n\n${parts.continuityLedgerXml}\n</sequence_boundary_and_continuity_context>`;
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
