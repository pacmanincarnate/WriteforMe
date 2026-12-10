/**
 * @module hooks/useSceneAndBeatImages
 * Scene illustration and beat illustration callbacks: scene/beat context and cast prompt
 * synthesis, generation through callImageAPI, IndexedDB persistence, and confirmed removal.
 */

import { useCallback } from 'react';
import { DEFAULT_IMAGE_STYLES, appendImageStylePrompt } from '@/config';
import {
    formatSceneSummary,
    getSceneActiveCast,
    type ActiveCastMember
} from '@/domain/story';
import { cleanImagePrompt, sceneReferenceCast } from '@/services/images';
import type { CastMember, SceneBlueprint } from '@/types';
import type { UseSceneAndBeatImagesParams } from './useStoryImagesTypes';

export function useSceneAndBeatImages({
    story,
    selectedSequence,
    selectedScene,
    storyId,
    callAI,
    callImageAPI,
    imageStore,
    customImageStyles,
    raiseAlert,
    showToast,
    requestConfirm,
    setLoadedImages,
    setLoadingImages
}: UseSceneAndBeatImagesParams) {
    const generateBeatImage = useCallback(
        async (seqIdx?: number, sceneIdx?: number, beatIdx?: number) => {
            let seq = seqIdx;
            let s = sceneIdx;
            let b = beatIdx;
            if (b === undefined && typeof seq === 'number' && typeof s === 'number') {
                b = s;
                s = seq;
                seq = selectedSequence !== null ? selectedSequence : 0;
            }
            if (seq === undefined || seq === null) {
                seq = selectedSequence !== null ? selectedSequence : 0;
            }
            if (s === undefined || s === null) s = selectedScene !== null ? selectedScene : 0;
            if (b === undefined) return;

            const sId = `${seq}-${s}`;
            const bId = `${sId}-${b}`;

            setLoadingImages((prev) => ({ ...prev, [bId]: true }));
            try {
                const scenesMap = (story?.scenes || {}) as Record<
                    string,
                    Array<SceneBlueprint & Record<string, unknown>>
                >;
                const scene = (scenesMap[`${seq}`] || [])[s];
                const curBeatsMap = (story?.beats || {}) as Record<
                    string,
                    Array<Record<string, unknown>>
                >;
                const beat = (curBeatsMap[sId] || [])[b];
                if (!beat || !scene) throw new Error('Beat not found.');

                const castArr = (story?.cast || []) as Array<CastMember & Record<string, unknown>>;
                const sceneCast = ((scene.cast_ids as string[] | undefined) || [])
                    .map((id) => castArr.find((c) => c.id === id))
                    .filter((c): c is CastMember & Record<string, unknown> => Boolean(c));
                const castInfo = sceneCast
                    .map(
                        (c) =>
                            `- ${c.name}: ${c.role || 'No role details'}. Core Desire: ${c.core_desire || 'Unknown'}. Core Flaw: ${c.core_flaw || 'Unknown'}.`
                    )
                    .join('\n');

                const sysPrompt = `You are a visual design agent. Your task is to take a narrative beat description and details about the characters present in the scene, and create a highly detailed, evocative, and specific image generation prompt.
Focus on describing the visual scene: composition, characters (appearance, clothing, expression, posture), setting, lighting, and mood.
Do not use buzzwords like "photorealistic", "ultra realistic", "8k", etc. Instead, write descriptive sentences that imply high quality and style.
Avoid long-winded meta-explanations.

## Input Schema Definition
You will receive the following context blocks:
- SCENE CONTEXT: Title and description of the scene.
- CHARACTERS PRESENT IN SCENE: Details of characters present.
- NARRATIVE BEAT TO VISUALIZE: Description and emotional subtext of the beat.

Output ONLY the raw image generation prompt itself. Do not include any intro or wrap in JSON. Wrap prompt text in standard envelope: <response><image_prompt>...</image_prompt></response>`;

                const userPrompt = `SCENE CONTEXT:
Title: ${String(scene.title || '')}
Blueprint Summary:
${formatSceneSummary(scene) || String(scene.scene_events || scene.objective || '')}

CHARACTERS PRESENT IN SCENE:
${castInfo}

NARRATIVE BEAT TO VISUALIZE:
Description: ${String(beat.description || '')}
Emotional Subtext: ${String(beat.emotional_shift || 'None')}

Please write a highly descriptive and specific image generation prompt focusing on the visual elements of this beat. Make it a single paragraph, rich in sensory details, character details, composition, and lighting. Do not include style-specific instructions, as a style will be appended later. Return ONLY the description.

BEGIN GENERATING IMAGE PROMPT`;

                const promptBase = await callAI(
                    userPrompt,
                    sysPrompt,
                    false,
                    'Beat Image Prompt Agent',
                    'dev'
                );

                const selectedStyleId = String(story?.imageStyle || 'none');
                const combinedStyles = [...DEFAULT_IMAGE_STYLES, ...customImageStyles];
                const styleObj = combinedStyles.find((st) => st.id === selectedStyleId);
                const styleDescription = styleObj ? styleObj.description : '';
                const finalPrompt = appendImageStylePrompt(
                    cleanImagePrompt(promptBase),
                    styleDescription
                );

                const dataUrl = await callImageAPI(finalPrompt, '1:1', sceneReferenceCast(sceneCast));
                await imageStore.saveImage(`beat_${String(story?.id)}_${sId}_${b}`, dataUrl);
                setLoadedImages((prev) => ({ ...prev, [bId]: dataUrl }));
                showToast(`Beat ${b + 1} image generated successfully!`);
            } catch (err) {
                console.error(err);
                const msg = err instanceof Error ? err.message : String(err);
                raiseAlert(`Beat Image Generation failed: ${msg}`);
            } finally {
                setLoadingImages((prev) => ({ ...prev, [bId]: false }));
            }
        },
        [
            callAI,
            callImageAPI,
            customImageStyles,
            imageStore,
            raiseAlert,
            selectedScene,
            selectedSequence,
            showToast,
            story?.beats,
            story?.cast,
            story?.id,
            story?.imageStyle,
            story?.scenes
        ]
    );

    const deleteBeatImage = useCallback(
        async (seqIdx?: number, sceneIdx?: number, beatIdx?: number) => {
            let seq = seqIdx;
            let s = sceneIdx;
            let b = beatIdx;
            if (b === undefined && typeof seq === 'number' && typeof s === 'number') {
                b = s;
                s = seq;
                seq = selectedSequence !== null ? selectedSequence : 0;
            }
            if (seq === undefined || seq === null) {
                seq = selectedSequence !== null ? selectedSequence : 0;
            }
            if (s === undefined || s === null) s = selectedScene !== null ? selectedScene : 0;
            if (b === undefined) return;
            const resolvedBeatIdx = b;
            requestConfirm({
                title: `Remove Image for Beat ${resolvedBeatIdx + 1}?`,
                message: 'Are you sure you want to remove this beat illustration?',
                confirmLabel: 'Remove Image',
                danger: true,
                onConfirm: async () => {
                    const sId = `${seq}-${s}`;
                    const bId = `${sId}-${resolvedBeatIdx}`;
                    try {
                        await imageStore.deleteImage(`beat_${String(story?.id)}_${sId}_${resolvedBeatIdx}`);
                        setLoadedImages((prev) => {
                            const copy = { ...prev };
                            delete copy[bId];
                            return copy;
                        });
                        showToast(`Beat ${resolvedBeatIdx + 1} image removed.`);
                    } catch (err) {
                        console.error(err);
                        const msg = err instanceof Error ? err.message : String(err);
                        showToast(`Failed to delete beat image: ${msg}`, 'error');
                    }
                }
            });
        },
        [imageStore, requestConfirm, selectedScene, selectedSequence, showToast, story?.id]
    );

    const generateSceneImage = useCallback(
        async (seqIdx?: number | null, sceneIdx?: number | null) => {
            const seq =
                seqIdx !== undefined && seqIdx !== null
                    ? seqIdx
                    : selectedSequence !== null
                      ? selectedSequence
                      : 0;
            const s =
                sceneIdx !== undefined && sceneIdx !== null
                    ? sceneIdx
                    : selectedScene !== null
                      ? selectedScene
                      : 0;
            const sId = `${seq}-${s}`;

            if (!storyId) {
                showToast(
                    'Please save your story project before generating illustrations.',
                    'error'
                );
                return;
            }

            const proseMap = (story?.prose || {}) as Record<
                string,
                { final?: string; draft?: string } | undefined
            >;
            const sceneProse = proseMap[sId];
            const proseText = String(sceneProse?.final || sceneProse?.draft || '').trim();
            if (!proseText) {
                showToast(
                    'Write the scene first, then generate its illustration.',
                    'error',
                    { goTo: 'writer' }
                );
                return;
            }

            const sceneKey = `scene_${sId}`;
            setLoadingImages((prev) => ({ ...prev, [sceneKey]: true }));

            try {
                const scenesMap = (story?.scenes || {}) as Record<
                    string,
                    Array<SceneBlueprint & Record<string, unknown>>
                >;
                const scene = (scenesMap[`${seq}`] || [])[s];
                const sceneTitle = scene?.title || `Scene ${s + 1}`;
                const sceneDesc = scene
                    ? formatSceneSummary(scene) || 'No description provided'
                    : 'No description provided';

                const castArr = (story?.cast || []) as Array<
                    ActiveCastMember & Record<string, unknown>
                >;
                const resolvedCast = scene ? getSceneActiveCast(scene, castArr) : [];
                const sceneCast: Array<ActiveCastMember & Record<string, unknown>> =
                    resolvedCast.length > 0
                        ? (resolvedCast as Array<ActiveCastMember & Record<string, unknown>>)
                        : ((scene?.cast_ids as string[] | undefined) || [])
                              .map((id) => castArr.find((c) => c.id === id))
                              .filter(
                                  (c): c is ActiveCastMember & Record<string, unknown> => Boolean(c)
                              );
                const castInfo =
                    sceneCast.length > 0
                        ? sceneCast
                              .map(
                                  (c) =>
                                      `- ${c.name}: ${c.role || 'No role details'}. Visual traits: ${String(c.visual_description || c.appearance || (c.details as { appearance?: unknown } | undefined)?.appearance || 'Not specified')}.`
                              )
                              .join('\n')
                        : 'No specific cast defined for this scene.';

                const proseExcerpt =
                    proseText.length > 3500 ? `${proseText.slice(0, 3500)}...` : proseText;

                const sysPrompt = `You are a master cinematic concept artist and visual design agent for publishing. Your task is to analyze the narrative prose of a scene, along with the scene setting and characters, and create a highly detailed, evocative, cinematic image generation prompt capturing the scene's key dramatic climax or most visually striking moment.
Focus on describing the visual scene: composition, camera angle, character positioning, facial expressions, attire, environment/setting, atmosphere, dramatic lighting, color palette, and mood.
Do not use buzzwords like "photorealistic", "ultra realistic", "8k", or "trending on artstation". Instead, write vivid descriptive sentences that establish cinematic texture, depth, and emotional gravity.
Avoid long-winded meta-explanations.

## Input Schema Definition
You will receive:
- SCENE CONTEXT: Title, sequence, and narrative purpose.
- CHARACTERS PRESENT: Cast details and visual traits.
- SCENE NARRATIVE PROSE: The actual prose text from the manuscript.

Output ONLY the raw image generation prompt itself. Wrap the prompt text in standard envelope: <response><image_prompt>...</image_prompt></response>`;

                const userPrompt = `SCENE CONTEXT:
Title: ${sceneTitle}
Description: ${sceneDesc}

CHARACTERS IN SCENE:
${castInfo}

SCENE NARRATIVE PROSE:
${proseExcerpt}

Please craft a single, highly evocative and descriptive widescreen (16:9) cinematic concept art prompt that captures the dramatic peak and visual atmosphere of this scene. Focus on concrete visuals, environment details, character actions/expressions, and lighting. Do not include style-specific instructions as a global art style will be appended. Return ONLY the prompt wrapped in <response><image_prompt>...</image_prompt></response>.

BEGIN GENERATING IMAGE PROMPT`;

                const promptBase = await callAI(
                    userPrompt,
                    sysPrompt,
                    false,
                    'Scene Image Prompt Agent',
                    'dev'
                );

                const selectedStyleId = String(story?.imageStyle || 'none');
                const combinedStyles = [...DEFAULT_IMAGE_STYLES, ...customImageStyles];
                const styleObj = combinedStyles.find((st) => st.id === selectedStyleId);
                const styleDescription = styleObj ? styleObj.description : '';
                const finalPrompt = appendImageStylePrompt(
                    cleanImagePrompt(promptBase),
                    styleDescription
                );

                const dataUrl = await callImageAPI(finalPrompt, '16:9', sceneReferenceCast(sceneCast));
                await imageStore.saveImage(`scene_${storyId}_${sId}`, dataUrl);
                setLoadedImages((prev) => ({ ...prev, [sceneKey]: dataUrl }));
                showToast(`${sceneTitle} illustration generated successfully!`);
            } catch (err) {
                console.error(err);
                const msg = err instanceof Error ? err.message : String(err);
                raiseAlert(`Scene Illustration Generation failed: ${msg}`);
            } finally {
                setLoadingImages((prev) => ({ ...prev, [sceneKey]: false }));
            }
        },
        [
            callAI,
            callImageAPI,
            customImageStyles,
            imageStore,
            raiseAlert,
            selectedScene,
            selectedSequence,
            showToast,
            story?.cast,
            story?.imageStyle,
            story?.prose,
            story?.scenes,
            storyId
        ]
    );

    const deleteSceneImage = useCallback(
        async (seqIdx?: number | null, sceneIdx?: number | null) => {
            const seq =
                seqIdx !== undefined && seqIdx !== null
                    ? seqIdx
                    : selectedSequence !== null
                      ? selectedSequence
                      : 0;
            const s =
                sceneIdx !== undefined && sceneIdx !== null
                    ? sceneIdx
                    : selectedScene !== null
                      ? selectedScene
                      : 0;
            const sId = `${seq}-${s}`;
            const sceneKey = `scene_${sId}`;

            requestConfirm({
                title: 'Remove Scene Illustration?',
                message: 'Are you sure you want to remove the illustration for this scene?',
                confirmLabel: 'Remove Illustration',
                danger: true,
                onConfirm: async () => {
                    try {
                        await imageStore.deleteImage(`scene_${String(story?.id)}_${sId}`);
                        setLoadedImages((prev) => {
                            const copy = { ...prev };
                            delete copy[sceneKey];
                            return copy;
                        });
                        showToast('Scene illustration removed.');
                    } catch (err) {
                        console.error(err);
                        const msg = err instanceof Error ? err.message : String(err);
                        showToast(`Failed to delete scene illustration: ${msg}`, 'error');
                    }
                }
            });
        },
        [imageStore, requestConfirm, selectedScene, selectedSequence, showToast, story?.id]
    );

    return { generateBeatImage, deleteBeatImage, generateSceneImage, deleteSceneImage };
}
