/**
 * @module domain/validation/sceneStructuralValidator
 * Structural output validator for the Scene Agent tier.
 */

import { textTellsSecret } from '@/domain/continuity/secretScrub';
import { isHiddenThisBook } from '@/domain/series';
import {
    ensureCharacter,
    formOf,
    formSequenceCount,
    getRevealSeq,
    isCollectiveOrBackgroundName,
    matchesSecretReference,
    resolveCharacter,
    sceneStagesSecretReveal
} from '@/domain/story';
import type { CastMember, Story } from '@/types';

export interface SceneValidationInput {
    tierName: string;
    parsedData: unknown;
    dataObj: Record<string, unknown>;
    context: Record<string, unknown> & {
        cast?: CastMember[];
        length_floor?: number | null;
        length_max?: number | null;
        generation_ranges?: {
            scenes_per_sequence?: { min?: number };
        };
        story?: Partial<Story> | null;
    };
    errors: string[];
}

/** Premise keywords indicating an intentional single-location / bottle story. */
const SINGLE_LOCATION_PREMISE_RE =
    /\b(?:bottle\s+(?:episode|story|novel|thriller)|locked[- ]room|single[- ]room|trapped\s+in\s+(?:an?\s+)?(?:elevator|room|cell|bunker|cabin|car|vault|submarine)|confined\s+to\s+(?:one|a\s+single)\s+(?:room|cell|space))\b/i;

/** Direct face-to-face interaction verbs followed by a capitalized character name (excluding possessives like "Brandon's"). */
const DIRECT_GOAL_TARGET_RE =
    /\b(?:convince|persuade|confront|interrogate|question|press|grill|corner|apologize\s+to|reconcile\s+with|argue\s+with|negotiate\s+with|meet\s+with|talk\s+to|speak\s+(?:with|to))\s+([A-Z][a-z]{2,}(?:\s+[A-Z][a-z]{2,})?)(?!['’]s\b)/g;

const REMOTE_COMM_RE =
    /\b(?:phone|call|text|email|radio|message|letter|voicemail|remotely|over\s+the\s+(?:radio|phone|comms?))\b/i;

/** Normalizes a stakes/value state label by stripping parenthetical or hedging qualifiers so cosmetic rewrites cannot disguise flat shifts. */
function normalizeValueState(raw: unknown): string {
    return String(raw || '')
        .toLowerCase()
        .replace(/\([^)]*\)/g, ' ')
        .replace(/,\s*(?:for now|temporarily|barely|at a cost|with strain|under pressure|for the moment)\b.*$/i, '')
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

/** Validates Scene Agent output against count floor/ceiling, bridge rules, cast, rich fields, and secret discipline. */
export function validateSceneStructuralOutput({
    tierName,
    parsedData,
    dataObj,
    context,
    errors
}: SceneValidationInput): void {
    const scenes = (
        Array.isArray(dataObj.scenes)
            ? dataObj.scenes
            : Array.isArray(parsedData)
              ? parsedData
              : []
    ) as Array<Record<string, unknown>>;

    const minScenes =
        context.length_floor !== undefined && context.length_floor !== null
            ? Number(context.length_floor)
            : context.generation_ranges?.scenes_per_sequence?.min || 3;
    if (!Array.isArray(scenes) || scenes.length < minScenes) {
        errors.push(
            `${tierName}: Generated ${scenes.length || 0} scenes (minimum ${minScenes} required)`
        );
    }

    const bridgeCount = scenes.filter((sc) => Boolean(sc.is_bridge_scene)).length;
    if (bridgeCount > 1) {
        errors.push(
            `${tierName}: At most 1 continuity bridge scene may be inserted per sequence (got ${bridgeCount})`
        );
    }
    for (let i = 1; i < scenes.length; i++) {
        if (Boolean(scenes[i - 1]?.is_bridge_scene) && Boolean(scenes[i]?.is_bridge_scene)) {
            errors.push(
                `${tierName}: Consecutive continuity bridge scenes (${String(scenes[i - 1].number || i)} and ${String(scenes[i].number || i + 1)}) are not allowed`
            );
        }
    }
    if (
        typeof context.length_max === 'number' &&
        Number.isFinite(context.length_max) &&
        scenes.length > context.length_max + Math.min(1, bridgeCount)
    ) {
        errors.push(
            `${tierName}: Generated ${scenes.length} scenes, exceeding maximum ${context.length_max}`
        );
    }

    const validCast = new Set<string>();
    const validCastNames: string[] = [];
    (context.cast || []).forEach((c) => {
        if (c.id) validCast.add(String(c.id).trim().toLowerCase());
        if (c.name) {
            const nameStr = String(c.name).trim().toLowerCase();
            validCast.add(nameStr);
            validCastNames.push(nameStr);
            const parts = nameStr.split(/\s+/);
            if (parts.length > 1 && parts[0].length >= 2) {
                validCast.add(parts[0]);
            }
        }
    });

    scenes.forEach((sc) => {
        const briefs = (sc.new_character_briefs || []) as CastMember[];
        briefs.forEach((cb) => {
            if (cb.id) validCast.add(String(cb.id).trim().toLowerCase());
            if (cb.name) {
                const nameStr = String(cb.name).trim().toLowerCase();
                validCast.add(nameStr);
                validCastNames.push(nameStr);
                const parts = nameStr.split(/\s+/);
                if (parts.length > 1 && parts[0].length >= 2) {
                    validCast.add(parts[0]);
                }
            }
        });
    });

    const enforceRich = Boolean(context.enforceRichSceneSchema);
    const storyObj = (context.story || context) as Partial<Story> & Record<string, unknown>;
    const form = formOf(storyObj);
    const seqNum = Number(context.sequence_number || 0);
    const vault = Array.isArray(context.secret_vault)
        ? (context.secret_vault as Array<Record<string, unknown>>)
        : Array.isArray(storyObj.secret_vault)
          ? (storyObj.secret_vault as Array<Record<string, unknown>>)
          : [];
    const castDisplayNames = (context.cast || [])
        .map((c) => c.name)
        .filter((n): n is string => Boolean(n));

    let flatValueShiftCount = 0;
    for (let i = 0; i < scenes.length; i++) {
        const sc = scenes[i];
        const scLabel = String(sc.number || sc.parsed_scene_id || i + 1);
        const valShift = sc.value_shift as { start_state?: string; end_state?: string } | undefined;
        const rawType = String(sc.scene_type || sc.type || '').toUpperCase();
        const normStart = normalizeValueState(valShift?.start_state);
        const normEnd = normalizeValueState(valShift?.end_state);
        const isFlatShift = Boolean(normStart && normEnd && normStart === normEnd);
        if (isFlatShift) flatValueShiftCount += 1;
        if (
            tierName === 'Scene Agent' &&
            (!valShift || !valShift.start_state || !valShift.end_state)
        ) {
            errors.push(`${tierName}: Scene ${scLabel} has missing stakes shift`);
        } else if (isFlatShift) {
            if (!rawType.includes('SEQUEL') && !rawType.includes('REACTIVE')) {
                errors.push(`${tierName}: Scene ${scLabel} has flat value shift`);
            }
        }
        if (
            !rawType ||
            (!rawType.includes('PROACTIVE') &&
                !rawType.includes('REACTIVE') &&
                !rawType.includes('SCENE') &&
                !rawType.includes('SEQUEL'))
        ) {
            errors.push(
                `${tierName}: Scene ${scLabel} missing valid scene_type (PROACTIVE/REACTIVE)`
            );
        }

        if (enforceRich) {
            const eventsText = String(sc.scene_events || '').trim();
            if (eventsText.length < 60) {
                errors.push(
                    `${tierName}: Scene ${scLabel} <scene_events> is missing or too thin (${eventsText.length} chars, min 60 required)`
                );
            }
            if (!String(sc.setting || '').trim()) {
                errors.push(`${tierName}: Scene ${scLabel} is missing <setting>`);
            }
            if (!String(sc.goal || sc.objective || '').trim()) {
                errors.push(`${tierName}: Scene ${scLabel} is missing <goal>`);
            }
            if (!String(sc.exit_hook || '').trim()) {
                errors.push(`${tierName}: Scene ${scLabel} is missing <exit_hook>`);
            }
            if (!String(sc.atmospheric_overview || '').trim()) {
                errors.push(`${tierName}: Scene ${scLabel} is missing <staging_and_atmosphere>`);
            }
            if (!String(sc.the_hinge_moment || '').trim()) {
                errors.push(`${tierName}: Scene ${scLabel} is missing <turning_point>`);
            }
        }

        const presentList = (
            Array.isArray(sc.characters_present) && sc.characters_present.length
                ? sc.characters_present
                : sc.cast_ids || []
        ) as unknown[];
        if (validCast.size > 0 && Array.isArray(presentList)) {
            const allCastForValidation: CastMember[] = [...(context.cast || [])];
            ((sc.new_character_briefs || []) as CastMember[]).forEach((cb) =>
                allCastForValidation.push(cb)
            );

            for (const cid of presentList) {
                const cleanCid = String(cid || '').trim();
                if (!cleanCid || isCollectiveOrBackgroundName(cleanCid)) continue;
                const cleanCidLower = cleanCid.toLowerCase();

                const resolved = resolveCharacter(cleanCid, allCastForValidation);
                const inSet = validCast.has(cleanCidLower);
                const matchedPartial = validCastNames.some(
                    (name) => name.includes(cleanCidLower) || cleanCidLower.includes(name)
                );

                if (!resolved && !inSet && !matchedPartial) {
                    if (
                        cleanCid.length >= 2 &&
                        !cleanCid.startsWith('null') &&
                        !cleanCid.startsWith('undefined')
                    ) {
                        // Validate against a local copy so pre-review validation never mutates context.cast / <cast_roster> cache prefix.
                        const newChar = ensureCharacter(cleanCid, allCastForValidation);
                        if (newChar) {
                            validCast.add(cleanCidLower);
                            validCastNames.push(cleanCidLower);
                            continue;
                        }
                    }
                    errors.push(
                        `${tierName}: Scene ${scLabel} references unknown character "${cid}"`
                    );
                }
            }

            // Direct-interaction goal alignment: if <goal> targets face-to-face interaction with a named
            // cast member (e.g. "convince Brandon") who is absent from <characters_present>, flag the mismatch.
            const goalText = String(sc.goal || sc.objective || '').trim();
            if (tierName === 'Scene Agent' && enforceRich && goalText && !REMOTE_COMM_RE.test(goalText)) {
                const presentIds = new Set<string>();
                const presentNames = new Set<string>();
                for (const cid of presentList) {
                    const cleanCid = String(cid || '').trim();
                    if (!cleanCid) continue;
                    presentNames.add(cleanCid.toLowerCase());
                    const resolvedPresent = resolveCharacter(cleanCid, allCastForValidation);
                    if (resolvedPresent?.id) presentIds.add(String(resolvedPresent.id).trim().toLowerCase());
                    if (resolvedPresent?.name) presentNames.add(String(resolvedPresent.name).trim().toLowerCase());
                }
                const flaggedTargets = new Set<string>();
                for (const m of goalText.matchAll(DIRECT_GOAL_TARGET_RE)) {
                    const rawTarget = String(m[1] || '').trim();
                    if (!rawTarget) continue;
                    const resolvedTarget = resolveCharacter(rawTarget, context.cast || []);
                    if (!resolvedTarget?.name) continue;
                    const targetIdLower = String(resolvedTarget.id || '').trim().toLowerCase();
                    const targetNameLower = String(resolvedTarget.name).trim().toLowerCase();
                    const targetFirst = targetNameLower.split(/\s+/)[0] || '';
                    const isPresent =
                        (targetIdLower && presentIds.has(targetIdLower)) ||
                        presentNames.has(targetNameLower) ||
                        (targetFirst.length >= 2 && presentNames.has(targetFirst));
                    if (!isPresent && !flaggedTargets.has(targetNameLower)) {
                        flaggedTargets.add(targetNameLower);
                        errors.push(
                            `${tierName}: Scene ${scLabel} <goal> targets direct interaction with "${resolvedTarget.name}", who is missing from <characters_present>; add "${resolvedTarget.name}" to <characters_present> or align the scene's goal and setting with the characters actually on stage.`
                        );
                    }
                }
            }
        }
    }

    // Sequence net-turn check: a full non-plain sequence of 3+ scenes must not end with every scene flat.
    if (
        tierName === 'Scene Agent' &&
        form.craft !== 'plain' &&
        scenes.length >= 3 &&
        flatValueShiftCount === scenes.length
    ) {
        errors.push(
            `${tierName}: Every scene in this sequence has a flat stakes shift; ensure the sequence produces a genuine net change in leverage, risk, or relationship state.`
        );
    }

    // Multi-POV rotation enforcement when story.style specifies rotating/multiple narrators.
    const styleObj = (storyObj.style && typeof storyObj.style === 'object'
        ? (storyObj.style as Record<string, unknown>)
        : {}) as Record<string, unknown>;
    const povStr = String(styleObj.pov || '');
    const povNoteStr = String(styleObj.pov_note || '');
    const requiresMultiPov =
        /\b(?:multiple|rotating|dual)\b/i.test(povStr) ||
        /\b(?:rotat(?:e|ing)\b|multiple\s+(?:first|third|pov|narrators?))\b/i.test(povNoteStr);
    if (tierName === 'Scene Agent' && requiresMultiPov && scenes.length >= 3) {
        const distinctPovs = new Set(
            scenes
                .map((sc) => String(sc.pov_character || '').trim().toLowerCase())
                .filter(Boolean)
        );
        if (distinctPovs.size === 1) {
            errors.push(
                `${tierName}: Story specifies rotating/multiple POV (${povStr || povNoteStr}), but all ${scenes.length} scenes are locked to a single <pov_character>; rotate POV across the named narrators.`
            );
        }
    }

    // Adaptive location breadth: avoid locking an entire multi-scene sequence into the exact same single room/setting.
    const statusQuoText = String(storyObj.status_quo || '').trim();
    const premiseBlob = `${String(storyObj.concept || '')} ${statusQuoText}`;
    if (
        tierName === 'Scene Agent' &&
        enforceRich &&
        (context.cast || []).length >= 3 &&
        !SINGLE_LOCATION_PREMISE_RE.test(premiseBlob)
    ) {
        const distinctSettings = new Set(
            scenes
                .map((sc) => String(sc.setting || '').trim().toLowerCase().replace(/[.\s]+$/, ''))
                .filter(Boolean)
        );
        if (seqNum === 1 && scenes.length >= 3 && statusQuoText.length >= 200 && distinctSettings.size === 1) {
            errors.push(
                `${tierName}: All ${scenes.length} Sequence 1 scenes occur in the exact same setting; vary scenes across the named anchor locations established in <status_quo> to ground the opening world.`
            );
        } else if (seqNum !== 1 && scenes.length >= 4 && distinctSettings.size === 1) {
            const repeatedSetting = String(scenes[0]?.setting || '').trim();
            errors.push(
                `${tierName}: All ${scenes.length} scenes in Sequence ${seqNum || '?'} occur in the exact same setting ("${repeatedSetting}"); vary locations across the sequence so the story advances spatially instead of stalling in one room.`
            );
        }
    }

    if ((context.cast || []).length >= 2) {
        let consecutiveSolo = 0;
        for (let i = 0; i < scenes.length; i++) {
            const sc = scenes[i];
            const presentList = (
                Array.isArray(sc.characters_present) && sc.characters_present.length
                    ? sc.characters_present
                    : sc.cast_ids || []
            ) as unknown[];
            if (presentList.length <= 1) {
                consecutiveSolo++;
                if (consecutiveSolo > 2) {
                    errors.push(
                        `${tierName}: Protagonist is isolated for more than two consecutive scenes (Scene ${sc.number || i + 1} is the ${consecutiveSolo}th consecutive solo scene). You must create an opportunity for character interaction at least every two scenes.`
                    );
                }
            } else {
                consecutiveSolo = 0;
            }
        }
    }

    if (vault.length > 0 && seqNum > 0) {
        const totalSeqs = formSequenceCount(form);
        for (const sec of vault) {
            if (!sec || String(sec.status || '').toLowerCase() === 'revealed') continue;
            const truth = String(sec.truth || '').trim();
            const held = isHiddenThisBook(
                sec as Parameters<typeof isHiddenThisBook>[0],
                storyObj
            );
            const revealSeq = Math.min(totalSeqs, getRevealSeq(sec, form));

            if (held || seqNum < revealSeq) {
                for (let i = 0; i < scenes.length; i++) {
                    const sc = scenes[i];
                    const scLabel = String(sc.number || sc.parsed_scene_id || i + 1);
                    if (truth.length > 5 && textTellsSecret(JSON.stringify(sc), truth, castDisplayNames)) {
                        errors.push(
                            `${tierName}: Scene ${scLabel} prematurely discloses unrevealed secret "${String(sec.title || sec.id || 'Secret')}"${held ? ' (held for a later book)' : ` (scheduled for Sequence ${revealSeq})`}. Plant only innocent surface moments with ordinary cover explanations.`
                        );
                    }
                    const deltas = Array.isArray(sc.target_epistemic_deltas)
                        ? (sc.target_epistemic_deltas as Array<Record<string, unknown>>)
                        : [];
                    for (const d of deltas) {
                        const prop = String(d?.proposition_id || d?.proposition || '').trim();
                        const targetsSec = matchesSecretReference(prop, sec);
                        const op = String(d?.operation || '').toUpperCase();
                        const stance = String(d?.to_stance || '').toUpperCase();
                        const conf = Number(d?.to_confidence || 0);
                        if (
                            targetsSec &&
                            (op === 'ACQUIRE' || stance === 'BELIEVES_TRUE' || conf >= 0.8)
                        ) {
                            errors.push(
                                `${tierName}: Scene ${scLabel} schedules a full reveal (LEARNS/ACQUIRE) for secret "${String(sec.title || sec.id || 'Secret')}" before Sequence ${revealSeq}. Keep pre-reveal shifts at SUSPECTS or DOUBTS.`
                            );
                        }
                    }
                }
            } else if (!held && revealSeq === seqNum && enforceRich && scenes.length > 0) {
                const anySceneStagesReveal = scenes.some((sc) => {
                    if (sceneStagesSecretReveal(sc, sec)) return true;
                    const commitmentsText = Array.isArray(sc.plot_commitments)
                        ? sc.plot_commitments
                              .map((pc) =>
                                  typeof pc === 'object' && pc !== null
                                      ? `${String((pc as Record<string, unknown>).description || '')} ${String((pc as Record<string, unknown>).exact_terms || '')}`
                                      : String(pc || '')
                              )
                              .join(' ')
                        : String(sc.plot_commitments || '');
                    const sceneBody = `${String(sc.scene_events || '')} ${String(sc.the_hinge_moment || '')} ${commitmentsText}`;
                    return truth.length > 5 && textTellsSecret(sceneBody, truth, castDisplayNames);
                });
                if (!anySceneStagesReveal) {
                    errors.push(
                        `${tierName}: Sequence ${seqNum} is the scheduled reveal for "${String(sec.title || sec.id || 'Secret')}", but none of its scenes stage the revelation or record a LEARNS shift.`
                    );
                }
            }
        }
    }
}
