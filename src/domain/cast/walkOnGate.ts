/**
 * @module domain/cast/walkOnGate
 * Walk-on character detection and 2-scene appearance gate for character interviews.
 * Primary/core cast always receive their interview from Scene 1; dynamically spawned
 * walk-on characters use their full `<scene_cast>` card on Scene 1 and only unlock
 * a full `<character_interviews>` entry once they appear in 2+ scenes.
 */

import { tokenMatch } from '@/utils';

const CORE_CORNER_ROLES = new Set([
    'MAIN_CHARACTER',
    'THE_CHALLENGER',
    'THE_COMFORTER',
    'THE_WARNING',
    'ANCHOR',
    'CATALYST',
    'MIRROR'
]);

const WALK_ON_ROLE_PATTERN = /\b(?:minor|walk[- ]?on|side|extra|cameo|bystander)\b/i;

/**
 * Returns true when `member` is a walk-on / minor spawned character rather than core cast.
 */
export function isWalkOnCharacter(
    member: Record<string, unknown> | null | undefined
): boolean {
    if (!member) return false;
    const corner = String(member.corner_role || '').trim().toUpperCase();
    if (corner && CORE_CORNER_ROLES.has(corner)) return false;
    if (member.returning_from_book) return false;
    const details =
        member.details && typeof member.details === 'object'
            ? (member.details as Record<string, unknown>)
            : null;
    if (member.character_sheet || details?.character_sheet) return false;
    if (member.tier01_cast === true || member.is_initial_cast === true) return false;

    if (member.spawned_dynamically === true) return true;
    const role = String(member.role || '').trim();
    return Boolean(role && WALK_ON_ROLE_PATTERN.test(role));
}

function matchesCharacterToken(
    candidate: unknown,
    targetName: string,
    targetId: string
): boolean {
    if (!candidate) return false;
    const raw =
        typeof candidate === 'string'
            ? candidate.trim()
            : typeof candidate === 'object' && candidate !== null
              ? String(
                    (candidate as { name?: unknown; id?: unknown }).name ||
                        (candidate as { id?: unknown }).id ||
                        ''
                ).trim()
              : '';
    if (!raw) return false;
    const lower = raw.toLowerCase();
    if (targetId && lower === targetId.toLowerCase()) return true;
    if (targetName) {
        const nameLower = targetName.toLowerCase();
        if (lower === nameLower || tokenMatch(raw, targetName)) return true;
    }
    return false;
}

function collectSceneCastEntries(scene: Record<string, unknown>): unknown[] {
    const out: unknown[] = [];
    for (const field of [scene.characters_present, scene.cast_ids, scene.characters]) {
        if (Array.isArray(field)) {
            out.push(...field);
        } else if (typeof field === 'string' && field.trim()) {
            out.push(
                ...field
                    .split(/[,;\n]+/)
                    .map((s) => s.trim())
                    .filter(Boolean)
            );
        }
    }
    return out;
}

/**
 * Counts distinct scenes up through `(upToSeq, upToScene)` where `character` appears.
 * `upToSeq` and `upToScene` are 0-based indices when supplied.
 */
export function countCharacterSceneAppearances(
    story: Record<string, unknown> | null | undefined,
    character: { id?: unknown; name?: unknown } | string,
    upToSeq?: number,
    upToScene?: number
): number {
    if (!story) return 0;
    const targetName =
        typeof character === 'string'
            ? character.trim()
            : String(character?.name || '').trim();
    const targetId =
        typeof character === 'object' && character !== null
            ? String(character?.id || '').trim()
            : '';
    if (!targetName && !targetId) return 0;

    const seenCoords = new Set<string>();
    const hasCutoff = typeof upToSeq === 'number' && Number.isFinite(upToSeq);
    const cutoffSeq = hasCutoff ? upToSeq : Infinity;
    const cutoffScn =
        typeof upToScene === 'number' && Number.isFinite(upToScene) ? upToScene : Infinity;

    const withinCutoff = (seqIdx: number, scnIdx: number): boolean => {
        if (!hasCutoff) return true;
        if (seqIdx < cutoffSeq) return true;
        if (seqIdx > cutoffSeq) return false;
        return scnIdx <= cutoffScn;
    };

    const scenesMap =
        story.scenes && typeof story.scenes === 'object'
            ? (story.scenes as Record<string, unknown>)
            : {};
    for (const [key, list] of Object.entries(scenesMap)) {
        if (!Array.isArray(list)) continue;
        const seqMatch = /^(\d+)/.exec(key);
        const seqIdx = seqMatch ? parseInt(seqMatch[1], 10) : NaN;
        if (!Number.isFinite(seqIdx)) continue;
        list.forEach((rawScene, scnIdx) => {
            if (!rawScene || typeof rawScene !== 'object') return;
            if (!withinCutoff(seqIdx, scnIdx)) return;
            const entries = collectSceneCastEntries(rawScene as Record<string, unknown>);
            if (entries.some((entry) => matchesCharacterToken(entry, targetName, targetId))) {
                seenCoords.add(`${seqIdx}-${scnIdx}`);
            }
        });
    }

    const memory =
        story.story_memory && typeof story.story_memory === 'object'
            ? (story.story_memory as { scenes?: Record<string, unknown> })
            : null;
    if (memory?.scenes && typeof memory.scenes === 'object') {
        for (const [memKey, rawMem] of Object.entries(memory.scenes)) {
            if (!rawMem || typeof rawMem !== 'object') continue;
            const mem = rawMem as Record<string, unknown>;
            const seqIdx = typeof mem.seqIdx === 'number' ? mem.seqIdx : NaN;
            const scnIdx = typeof mem.sceneIdx === 'number' ? mem.sceneIdx : NaN;
            if (Number.isFinite(seqIdx) && Number.isFinite(scnIdx) && !withinCutoff(seqIdx, scnIdx)) {
                continue;
            }
            const chars = Array.isArray(mem.characters) ? mem.characters : [];
            if (chars.some((c) => matchesCharacterToken(c, targetName, targetId))) {
                const coord =
                    Number.isFinite(seqIdx) && Number.isFinite(scnIdx)
                        ? `${seqIdx}-${scnIdx}`
                        : memKey;
                seenCoords.add(coord);
            }
        }
    }

    return seenCoords.size;
}

/**
 * True when the character's full interview should be generated / included in `<character_interviews>`.
 */
export function shouldIncludeCharacterInterview(
    story: Record<string, unknown> | null | undefined,
    member: Record<string, unknown> | null | undefined,
    upToSeq?: number,
    upToScene?: number
): boolean {
    if (!member) return false;
    if (!isWalkOnCharacter(member)) return true;
    return countCharacterSceneAppearances(story, member, upToSeq, upToScene) >= 2;
}
