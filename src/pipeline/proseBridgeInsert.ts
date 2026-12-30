/**
 * @module pipeline/proseBridgeInsert
 * Parses the Bridge Scene Generator Agent XML, normalizes the bridge blueprint,
 * shifts subsequent scene keys, and inserts the bridge scene into story state.
 */

import { type NarrativeModeDefinition, resolveNarrativeModeId, STRUCTURAL_MODALITIES } from '@/config';
import { cleanCharacterNames, splitCharacterList } from '@/domain/continuity/characterNames';
import { normalizeSceneBlueprint, parseValueShiftInput } from '@/domain/story';
import type { CastMember } from '@/types';
import { decodeXmlEntities, isSerializationPlaceholder } from '@/utils';
import {
    asArray,
    asOptionalRecord,
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { keepSceneOpen } from './openScene';

export async function insertGeneratedBridgeScene(args: {
    ctx: PipelineRuntimeContext;
    storyToUse: PipelineStory;
    scenesList: Array<Record<string, unknown>>;
    scene: Record<string, unknown>;
    previousScene: Record<string, unknown> | null;
    sequenceData: Record<string, unknown>;
    seq: number;
    s: number;
    autoP: boolean;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
    insertSceneMatch: RegExpMatchArray | null;
}): Promise<{
    storyToUse: PipelineStory;
    scenesList: Array<Record<string, unknown>>;
    scene: Record<string, unknown>;
}> {
    const {
        ctx,
        storyToUse,
        previousScene,
        sequenceData,
        seq,
        s,
        autoP,
        allNarrativeModes,
        insertSceneMatch
    } = args;
    let scenesList = args.scenesList;
    let scene = args.scene;

    if (insertSceneMatch && insertSceneMatch[1]) {
        const xmlStr = insertSceneMatch[1];
        const extractXML = (tag: string): string => {
            const m = xmlStr.match(new RegExp(`<${tag}(?:\\s+[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
            return m ? decodeXmlEntities(m[1].trim()) : '';
        };

        const insertedTitle = extractXML('title') || 'Bridge Scene';
        const insertedPov =
            extractXML('pov_character') ||
            asString(scene.pov_character || previousScene?.pov_character);
        const insertedSetting =
            extractXML('setting') || asString(scene.setting || previousScene?.setting);
        const insertedTransitionJump =
            extractXML('opening_bridge') || extractXML('transition_jump');
        const insertedEntranceConditions =
            extractXML('opening_state') || extractXML('entrance_conditions');
        const insertedSceneEvents = extractXML('scene_events');
        const insertedAtmosphericOverview =
            extractXML('staging_and_atmosphere') || extractXML('atmospheric_overview');
        const insertedSurfaceActivity =
            extractXML('physical_activity') || extractXML('surface_activity');
        const insertedImmediateFriction =
            extractXML('immediate_friction') || extractXML('micro_conflict_and_tactic');
        const insertedTurningPoint =
            extractXML('turning_point') || extractXML('the_hinge_moment');
        const insertedGoal = extractXML('goal') || extractXML('objective');
        const insertedValueShift = extractXML('stakes_shift') || extractXML('value_shift');
        const insertedExitHook = extractXML('exit_hook');
        const insertedRawDesc = extractXML('description');

        const rawCharactersPresent = extractXML('characters_present');
        const parsedBridgeTokens = splitCharacterList(rawCharactersPresent || '');
        const bridgeHadPlaceholder = parsedBridgeTokens.some((cs) =>
            isSerializationPlaceholder(cs)
        );
        const cleanBridgeTokens = cleanCharacterNames(parsedBridgeTokens);
        const fallbackSceneCast = (
            Array.isArray(scene.characters_present)
                ? asArray(scene.characters_present)
                : []
        )
            .map((cs) =>
                typeof cs === 'string'
                    ? cs.trim()
                    : asString(asOptionalRecord(cs)?.name || cs).trim()
            )
            .filter((cs) => cs && !isSerializationPlaceholder(cs));
        const charList =
            cleanBridgeTokens.length > 0
                ? cleanBridgeTokens
                : fallbackSceneCast.length > 0
                  ? fallbackSceneCast
                  : bridgeHadPlaceholder
                    ? ['[Circular]']
                    : [];

        const allModalities = Object.values(STRUCTURAL_MODALITIES).map((m) => m.name);
        const rawModalityHand = extractXML('scene_dynamics') || extractXML('modality_hand');
        const modalityHandList = rawModalityHand
            ? rawModalityHand
                  .split(/[,;\n]+/)
                  .map((ms) => ms.trim().replace(/^-\s*/, ''))
                  .filter(Boolean)
            : [];
        const canonicalHand: string[] = [];
        modalityHandList.forEach((mStr) => {
            const clean = String(mStr).trim().toLowerCase();
            const matched = allModalities.find(
                (am) =>
                    am.toLowerCase() === clean ||
                    am.toLowerCase().includes(clean) ||
                    clean.includes(am.toLowerCase())
            );
            if (matched && !canonicalHand.includes(matched)) {
                canonicalHand.push(matched);
            }
        });
        const prevHand = asArray<string>(previousScene?.modality_hand);
        const prevSet = new Set(prevHand.map((m) => String(m).toLowerCase()));
        if (
            canonicalHand.length < 1 ||
            (canonicalHand.length > 0 &&
                canonicalHand.every((m) => prevSet.has(m.toLowerCase())))
        ) {
            const candidates = allModalities.filter(
                (m) => !prevSet.has(m.toLowerCase()) && !canonicalHand.includes(m)
            );
            const pool =
                candidates.length > 0
                    ? candidates
                    : allModalities.filter((m) => !canonicalHand.includes(m));
            const shuffled = [...pool].sort(() => 0.5 - Math.random());
            while (canonicalHand.length < 2 && shuffled.length > 0) {
                const popped = shuffled.pop();
                if (popped) canonicalHand.push(popped);
            }
        }
        const finalModalityHand = canonicalHand.slice(0, 2);

        const rawDominantMode =
            extractXML('scene_style') ||
            extractXML('dominant_narrative_mode') ||
            extractXML('narrative_mode') ||
            extractXML('dominant_mode') ||
            '';
        let matchedModeId: string | null = null;
        if (rawDominantMode) {
            const cleanMode = String(rawDominantMode)
                .trim()
                .toUpperCase()
                .replace(/[\s-]+/g, '_');
            const resolvedClean = resolveNarrativeModeId(cleanMode, allNarrativeModes);
            if (allNarrativeModes[resolvedClean]) {
                matchedModeId = resolvedClean;
            } else {
                const found = Object.values(allNarrativeModes).find((m) => {
                    const mRec = m as unknown as Record<string, unknown>;
                    const mName = asString(mRec.name);
                    const mTitle = asString(mRec.title);
                    return (
                        m.id.toUpperCase() === cleanMode ||
                        (mName &&
                            mName.toLowerCase() === rawDominantMode.trim().toLowerCase()) ||
                        (mTitle &&
                            mTitle.toLowerCase() === rawDominantMode.trim().toLowerCase()) ||
                        cleanMode.includes(m.id.toUpperCase())
                    );
                });
                if (found) matchedModeId = resolveNarrativeModeId(found.id, allNarrativeModes);
            }
        }

        const resolvedBridgeSceneEvents = insertedSceneEvents || insertedRawDesc || '';
        const parsedBridgeVS = parseValueShiftInput(
            insertedValueShift || 'Transition -> Arrived at next scene threshold'
        );
        const { inferNarrativeModeForScene } = await import('@/config');
        const inferredBridgeMode = inferNarrativeModeForScene(
            {
                title: insertedTitle,
                scene_events: resolvedBridgeSceneEvents,
                atmospheric_overview: insertedAtmosphericOverview,
                modality_hand: finalModalityHand,
                goal: insertedGoal,
                objective: insertedGoal
            },
            allNarrativeModes
        );

        if (
            !matchedModeId ||
            (matchedModeId === 'BASELINE_NEUTRAL' &&
                inferredBridgeMode &&
                inferredBridgeMode !== 'BASELINE_NEUTRAL')
        ) {
            matchedModeId = inferredBridgeMode;
        }
        if (!matchedModeId || matchedModeId === 'BASELINE_NEUTRAL') {
            if (
                scene.dominant_narrative_mode &&
                scene.dominant_narrative_mode !== 'BASELINE_NEUTRAL'
            ) {
                matchedModeId = asString(scene.dominant_narrative_mode);
            } else if (
                previousScene?.dominant_narrative_mode &&
                previousScene.dominant_narrative_mode !== 'BASELINE_NEUTRAL'
            ) {
                matchedModeId = asString(previousScene.dominant_narrative_mode);
            } else {
                matchedModeId = 'BASELINE_NEUTRAL';
            }
        }

        const snapshotCast = (
            Array.isArray(scene.characters_present)
                ? asArray(scene.characters_present)
                : []
        )
            .map((cs) =>
                typeof cs === 'string'
                    ? cs.trim()
                    : asString(asOptionalRecord(cs)?.name || cs).trim()
            )
            .filter((cs) => cs && !isSerializationPlaceholder(cs));
        const targetSceneSnapshot = {
            id: scene.id,
            title: scene.title,
            pov_character: scene.pov_character,
            setting: scene.setting,
            characters_present: [...snapshotCast],
            objective: scene.objective || scene.goal,
            scene_events: scene.scene_events
        };

        const seqNum = Number(sequenceData?.number || seq + 1);
        const insertedScene = normalizeSceneBlueprint(
            {
                scene_id: extractXML('scene_id') || `inserted-${Date.now()}`,
                id: `${seqNum}.${s + 1}`,
                number: `${seqNum}.${s + 1}`,
                title: insertedTitle,
                pov_character: insertedPov,
                setting: insertedSetting,
                transition_jump: insertedTransitionJump || undefined,
                entrance_conditions: insertedEntranceConditions || undefined,
                scene_events: resolvedBridgeSceneEvents,
                dominant_narrative_mode: matchedModeId,
                atmospheric_overview: insertedAtmosphericOverview,
                surface_activity: insertedSurfaceActivity || undefined,
                micro_conflict_and_tactic: insertedImmediateFriction || undefined,
                the_hinge_moment: insertedTurningPoint || undefined,
                modality_hand: finalModalityHand.slice(0, 2),
                characters_present: [...charList],
                goal: insertedGoal,
                objective: insertedGoal,
                value_shift: parsedBridgeVS,
                exit_hook: insertedExitHook,
                is_bridge_scene: true,
                bridged_to_scene_snapshot: targetSceneSnapshot
            },
            s,
            seqNum,
            asArray<CastMember>(storyToUse.cast)
        ) as unknown as Record<string, unknown>;
        insertedScene.id = `${seqNum}.${s + 1}`;
        insertedScene.number = `${seqNum}.${s + 1}`;

        const shiftKeysClone = (sourceObj: unknown): Record<string, unknown> => {
            if (!sourceObj) return {};
            const obj = { ...asRecord(sourceObj) };
            const keysToShift = Object.keys(obj)
                .map((key) => {
                    const parts = key.split('-');
                    const kSeq = parseInt(parts[0], 10);
                    if (kSeq !== seq) return null;
                    let scIdxPos = 1;
                    if (
                        parts.length >= 3 &&
                        parts[1] === '0' &&
                        !Number.isNaN(parseInt(parts[2], 10))
                    ) {
                        scIdxPos = 2;
                    }
                    const scIdx = parseInt(parts[scIdxPos], 10);
                    if (Number.isNaN(scIdx)) return null;
                    return { key, parts, scIdxPos, scIdx };
                })
                .filter(
                    (
                        item
                    ): item is {
                        key: string;
                        parts: string[];
                        scIdxPos: number;
                        scIdx: number;
                    } => Boolean(item)
                )
                .sort((a, b) => b.scIdx - a.scIdx);

            for (const item of keysToShift) {
                if (item.scIdx >= s) {
                    item.parts[item.scIdxPos] = (item.scIdx + 1).toString();
                    const newKey = item.parts.join('-');
                    obj[newKey] = obj[item.key];
                    delete obj[item.key];
                }
            }
            return obj;
        };

        const bridgedStory = ctx.setStory((prev) => {
            const prevSeqScenes = [
                ...(asArray<Record<string, unknown>>(asRecord(prev.scenes)[`${seq}`])
                    .length > 0
                    ? asArray<Record<string, unknown>>(asRecord(prev.scenes)[`${seq}`])
                    : scenesList)
            ];
            prevSeqScenes.splice(s, 0, insertedScene);
            prevSeqScenes.forEach((sc, idx) => {
                prevSeqScenes[idx] = {
                    ...sc,
                    id: `${seqNum}.${idx + 1}`,
                    number: `${seqNum}.${idx + 1}`
                };
            });
            scenesList = prevSeqScenes;
            scene = prevSeqScenes[s] || insertedScene;
            return {
                ...prev,
                scenes: {
                    ...asRecord(prev.scenes),
                    [`${seq}`]: prevSeqScenes
                },
                beats: shiftKeysClone(prev.beats),
                prose: shiftKeysClone(prev.prose),
                ...(prev.performance_sheets
                    ? { performance_sheets: shiftKeysClone(prev.performance_sheets) }
                    : {})
            };
        });
        storyToUse.scenes = bridgedStory.scenes;
        storyToUse.beats = bridgedStory.beats;
        storyToUse.prose = bridgedStory.prose;
        if (bridgedStory.performance_sheets !== undefined) {
            storyToUse.performance_sheets = bridgedStory.performance_sheets;
        }
        if (autoP) {
            keepSceneOpen(seq, (sceneIdx) => (sceneIdx >= s ? sceneIdx + 1 : sceneIdx));
        } else {
            ctx.setSelectedSequence?.(seq);
            ctx.setSelectedScene?.(s);
        }
        ctx.setLoadingStep(`Writing scene ${seq + 1}.${s + 1}, which links the two around it`);
        ctx.showToast(
            `Scene ${seq + 1}.${s + 1} is new: it links the scenes around it`,
            'info'
        );
    }

    return { storyToUse, scenesList, scene };
}
