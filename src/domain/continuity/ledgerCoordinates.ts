/**
 * @module domain/continuity/ledgerCoordinates
 * Heterogeneous scene coordinate parsing, canonical formatting, chronological comparison,
 * and bi-temporal fact/belief visibility checks.
 */

import { parseNum } from '@/utils';
import { formOf } from '@/domain/story/form';
import { actForSequence } from '@/domain/story/storySequenceReindex';
import type { BeliefEdgeLike, ContinuityStoryState, SceneCoordinates } from './ledgerTypes';

/** Parses heterogeneous scene coordinate inputs into `{ act, sequence, scene }`. */
export function parseSceneCoordinates(
    coord: unknown,
    storyState: ContinuityStoryState = {}
): SceneCoordinates {
    if (coord === null || coord === undefined) return { act: 1, sequence: 1, scene: 1 };
    if (coord === '0.0' || coord === '0.0.0' || coord === 'baseline' || coord === 0) {
        return { act: 0, sequence: 0, scene: 0 };
    }
    if (typeof coord === 'number') {
        return { act: 1, sequence: 1, scene: coord || 1 };
    }
    if (typeof coord === 'object') {
        const obj = coord as Record<string, unknown>;
        const actIdx = parseNum(obj.actIndex) ?? parseNum(obj.act_index) ?? parseNum(obj.actIdx);
        const seqIdx =
            parseNum(obj.sequenceIndex) ?? parseNum(obj.sequence_index) ?? parseNum(obj.seqIdx);
        const scnIdx =
            parseNum(obj.sceneIndex) ?? parseNum(obj.scene_index) ?? parseNum(obj.sceneIdx);

        const act =
            parseNum(obj.act) ??
            parseNum(obj.valid_from_act) ??
            parseNum(obj.parent_act) ??
            (actIdx !== null ? actIdx + 1 : null);
        const seq =
            parseNum(obj.sequence) ??
            parseNum(obj.seq) ??
            parseNum(obj.valid_from_sequence) ??
            parseNum(obj.parent_sequence) ??
            (seqIdx !== null ? seqIdx + 1 : null);
        const scn =
            parseNum(obj.scene) ??
            parseNum(obj.valid_from_scene) ??
            (scnIdx !== null ? scnIdx + 1 : null);

        if (act !== null || seq !== null || scn !== null) {
            if (seq === 0 && scn === 0) {
                return { act: 0, sequence: 0, scene: 0 };
            }
            const finalSeq = seq !== null ? seq : 1;
            const seqObj = (storyState.sequences || []).find((s) => s.number === finalSeq);
            const finalAct =
                act !== null ? act : seqObj?.parent_act || actForSequence(finalSeq, formOf(storyState));
            return {
                act: finalAct || 1,
                sequence: finalSeq,
                scene: scn !== null ? scn : 1
            };
        }
        if (obj.number || obj.id) {
            const fromId = parseSceneCoordinates(obj.number || obj.id, storyState);
            if (fromId.sequence !== 1 || fromId.scene !== 1 || fromId.act !== 1 || obj.number || obj.id) {
                return fromId;
            }
        }
    }
    const str = String(coord).trim();
    if (str === '0.0' || str === '0-0' || str === '0' || str.toLowerCase() === 'baseline') {
        return { act: 0, sequence: 0, scene: 0 };
    }
    const fullMatch = str.match(/Act\s*(\d+)[,\s]+(?:Seq|Sequence)\s*(\d+)[,\s]+Scene\s*(\d+)/i);
    if (fullMatch) {
        return {
            act: parseInt(fullMatch[1], 10) || 1,
            sequence: parseInt(fullMatch[2], 10) || 1,
            scene: parseInt(fullMatch[3], 10) || 1
        };
    }
    const seqSceneMatch = str.match(/(?:(?:Seq|Sequence)\s*(\d+)[,\s]+)?(?:Scene\s*)?(\d+)\.(\d+)/i);
    if (seqSceneMatch) {
        const parsedSeq = parseInt(seqSceneMatch[2], 10);
        const parsedScn = parseInt(seqSceneMatch[3], 10);
        const seq = isNaN(parsedSeq) ? 1 : parsedSeq;
        const scn = isNaN(parsedScn) ? 1 : parsedScn;
        if (seq === 0 && scn === 0) {
            return { act: 0, sequence: 0, scene: 0 };
        }
        const seqObj = (storyState.sequences || []).find((s) => s.number === seq);
        const act = seqObj?.parent_act || actForSequence(seq, formOf(storyState));
        return { act: act || 1, sequence: seq, scene: scn };
    }
    const seqAndSceneMatch = str.match(/(?:Seq|Sequence)\s*(\d+)[,\s]+Scene\s*(\d+)/i);
    if (seqAndSceneMatch) {
        const seq = parseInt(seqAndSceneMatch[1], 10) || 1;
        const scn = parseInt(seqAndSceneMatch[2], 10) || 1;
        const seqObj = (storyState.sequences || []).find((s) => s.number === seq);
        const act = seqObj?.parent_act || actForSequence(seq, formOf(storyState));
        return { act: act || 1, sequence: seq, scene: scn };
    }
    const actSceneMatch = str.match(/Act\s*(\d+)[,\s]+Scene\s*(\d+)/i);
    if (actSceneMatch) {
        const act = parseInt(actSceneMatch[1], 10) || 1;
        const scn = parseInt(actSceneMatch[2], 10) || 1;
        return { act, sequence: act, scene: scn };
    }
    const seqOnlyMatch = str.match(/^(?:Seq|Sequence)\s*(\d+)$/i);
    if (seqOnlyMatch) {
        const seq = parseInt(seqOnlyMatch[1], 10) || 1;
        const seqObj = (storyState.sequences || []).find((s) => s.number === seq);
        const act = seqObj?.parent_act || actForSequence(seq, formOf(storyState));
        return { act: act || 1, sequence: seq, scene: 1 };
    }
    const actOnlyMatch = str.match(/^Act\s*(\d+)$/i);
    if (actOnlyMatch) {
        const act = parseInt(actOnlyMatch[1], 10) || 1;
        return { act, sequence: act, scene: 1 };
    }
    const hyphenMatch = str.match(/^(?:scene[-_\s]*)?(\d+)[-_](\d+)$/i);
    if (hyphenMatch) {
        let seq = parseInt(hyphenMatch[1], 10);
        let scn = parseInt(hyphenMatch[2], 10);
        if (seq === 0 || scn === 0) {
            seq += 1;
            scn += 1;
        }
        const seqObj = (storyState.sequences || []).find((s) => s.number === seq);
        const act = seqObj?.parent_act || actForSequence(seq, formOf(storyState));
        return { act: act || 1, sequence: seq, scene: scn };
    }
    const sceneMatch = str.match(/^(?:Scene\s*)?(\d+)$/i);
    if (sceneMatch) {
        return { act: 1, sequence: 1, scene: parseInt(sceneMatch[1], 10) || 1 };
    }
    return { act: 1, sequence: 1, scene: 1 };
}

/** Formats `{ sequence, scene }` into canonical coordinate string (`"0.0"` or `"seq.scn"`). */
export function formatSceneCoord(seq: unknown, scn: unknown): string {
    const s = Number(seq);
    const c = Number(scn);
    if (s === 0 && c === 0) return '0.0';
    return `${s || 1}.${c || 1}`;
}

/** Compares two scene coordinates chronologically (`-1`, `0`, or `1`). */
export function compareSceneCoordinates(
    coordA: unknown,
    coordB: unknown,
    storyState: ContinuityStoryState = {}
): -1 | 0 | 1 {
    const a = parseSceneCoordinates(coordA, storyState);
    const b = parseSceneCoordinates(coordB, storyState);
    const aSeq = a.sequence ?? 1;
    const bSeq = b.sequence ?? 1;
    if (aSeq !== bSeq) return aSeq < bSeq ? -1 : 1;
    const aScn = a.scene ?? 1;
    const bScn = b.scene ?? 1;
    if (aScn !== bScn) return aScn < bScn ? -1 : 1;
    return 0;
}

/** Checks bi-temporal validity `[acquired_at_scene, invalidated_at_scene)` for a GESM belief edge. */
export function isBeliefActiveAt(
    edge: BeliefEdgeLike | null | undefined,
    targetCoord: unknown,
    storyState: ContinuityStoryState = {},
    strictBefore = false
): boolean {
    if (!edge || edge.archived) return false;
    const acq = edge.acquired_at_scene || '0.0';
    const acqCmp = compareSceneCoordinates(acq, targetCoord, storyState);
    if (strictBefore ? (acq !== '0.0' && acqCmp >= 0) : acqCmp > 0) return false;
    if (edge.invalidated_at_scene !== null && edge.invalidated_at_scene !== undefined) {
        const invCmp = compareSceneCoordinates(edge.invalidated_at_scene, targetCoord, storyState);
        if (strictBefore ? invCmp < 0 : invCmp <= 0) {
            return false;
        }
    }
    return true;
}

/** Checks whether a continuity ledger fact is chronologically established at `targetScope`. */
export function isFactKnownAt(
    fact: Record<string, unknown> | null | undefined,
    targetScope: unknown = null,
    storyState: ContinuityStoryState = {}
): boolean {
    if (!fact) return false;
    if (fact.status === 'resolved' || fact.resolved_at_scene) return false;
    if (!targetScope) return true;

    let factAct =
        parseNum(fact.valid_from_act) ?? parseNum(fact.act) ?? parseNum(fact.parent_act);
    let factSeq =
        parseNum(fact.valid_from_sequence) ??
        parseNum(fact.sequence) ??
        parseNum(fact.seq) ??
        parseNum(fact.parent_sequence);
    let factScn = parseNum(fact.valid_from_scene) ?? parseNum(fact.scene);

    if (factAct === null && factSeq === null && factScn === null) {
        const src = String(fact.source_scene || fact.scene_introduced || '');
        if (
            src &&
            !src.toLowerCase().includes('manual') &&
            !src.toLowerCase().includes('canon')
        ) {
            const parsed = parseSceneCoordinates(src, storyState);
            factAct = parsed.act;
            factSeq = parsed.sequence;
            factScn = parsed.scene;
        } else {
            factAct = 1;
            factSeq = 1;
            factScn = 1;
        }
    }

    factAct = factAct || 1;
    factSeq = factSeq || 1;
    factScn = factScn || 1;

    let targetAct: number | null = null;
    let targetSeq: number | null = null;
    let targetScn: number | null = null;

    if (typeof targetScope === 'object' && targetScope !== null) {
        const scope = targetScope as Record<string, unknown>;
        if (parseNum(scope.act) !== null) targetAct = parseNum(scope.act);
        if (parseNum(scope.parent_act) !== null) targetAct = parseNum(scope.parent_act);
        if (parseNum(scope.actIndex) !== null) targetAct = parseNum(scope.actIndex)! + 1;
        if (parseNum(scope.act_index) !== null) targetAct = parseNum(scope.act_index)! + 1;
        if (parseNum(scope.actIdx) !== null) targetAct = parseNum(scope.actIdx)! + 1;

        if (parseNum(scope.sequence) !== null) targetSeq = parseNum(scope.sequence);
        if (parseNum(scope.seq) !== null) targetSeq = parseNum(scope.seq);
        if (parseNum(scope.sequenceIndex) !== null) targetSeq = parseNum(scope.sequenceIndex)! + 1;
        if (parseNum(scope.sequence_index) !== null) targetSeq = parseNum(scope.sequence_index)! + 1;
        if (parseNum(scope.seqIdx) !== null) targetSeq = parseNum(scope.seqIdx)! + 1;

        if (parseNum(scope.scene) !== null) targetScn = parseNum(scope.scene);
        if (parseNum(scope.sceneIndex) !== null) targetScn = parseNum(scope.sceneIndex)! + 1;
        if (parseNum(scope.scene_index) !== null) targetScn = parseNum(scope.scene_index)! + 1;
        if (parseNum(scope.sceneIdx) !== null) targetScn = parseNum(scope.sceneIdx)! + 1;

        if (typeof scope.scene === 'string' || (typeof scope.scene === 'object' && scope.scene !== null)) {
            const p = parseSceneCoordinates(scope.scene, storyState);
            if (targetSeq === null) targetSeq = p.sequence;
            if (targetScn === null) targetScn = p.scene;
            if (targetAct === null) targetAct = p.act;
        }

        if (scope.sceneObj && typeof scope.sceneObj === 'object') {
            const p = parseSceneCoordinates(scope.sceneObj, storyState);
            if (targetSeq === null) targetSeq = p.sequence;
            if (targetScn === null) targetScn = p.scene;
            if (targetAct === null) targetAct = p.act;
        }

        if (Array.isArray(scope.scenes) && scope.scenes.length > 0) {
            let maxScn = 0;
            scope.scenes.forEach((sc) => {
                if (!sc) return;
                const p = parseSceneCoordinates(sc, storyState);
                if (p.scene && p.scene > maxScn) maxScn = p.scene;
                if (targetSeq === null && p.sequence) targetSeq = p.sequence;
                if (targetAct === null && p.act) targetAct = p.act;
            });
            if (maxScn > 0 && targetScn === null) targetScn = maxScn;
        }

        if (typeof scope.number === 'string' || typeof scope.id === 'string') {
            const p = parseSceneCoordinates(scope.number || scope.id, storyState);
            if (targetSeq === null) targetSeq = p.sequence;
            if (targetScn === null) targetScn = p.scene;
            if (targetAct === null) targetAct = p.act;
        }
    } else if (typeof targetScope === 'string' || typeof targetScope === 'number') {
        const p = parseSceneCoordinates(targetScope, storyState);
        targetAct = p.act;
        targetSeq = p.sequence;
        targetScn = p.scene;
    }

    if (targetSeq !== null && targetScn !== null) {
        if (factSeq > targetSeq) return false;
        if (factSeq === targetSeq && factScn > targetScn) return false;
        if (fact.persistence === 'scene') {
            if (targetSeq > factSeq) return false;
            if (targetSeq === factSeq && targetScn - factScn > 1) return false;
        } else if (fact.persistence === 'sequence') {
            if (targetSeq > factSeq) return false;
        }
        return true;
    }

    if (targetSeq !== null) {
        if (factSeq > targetSeq) return false;
        if ((fact.persistence === 'scene' || fact.persistence === 'sequence') && targetSeq > factSeq) {
            return false;
        }
        return true;
    }

    if (targetAct !== null) {
        return factAct <= targetAct;
    }

    return true;
}
