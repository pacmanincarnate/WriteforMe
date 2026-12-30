/**
 * @module hooks/useCoverAndPortraitImages
 * Cover and character-portrait artwork callbacks: prompt synthesis via callAI, generation
 * through callImageAPI, IndexedDB persistence, file upload, and confirmed removal.
 */

import { useCallback } from 'react';
import type { ChangeEvent } from 'react';
import { DEFAULT_IMAGE_STYLES, appendImageStylePrompt } from '@/config';
import { cleanImagePrompt, coverReferenceCast } from '@/services/images';
import type { CastMember } from '@/types';
import { problemInWords } from '@/utils';
import type { UseCoverAndPortraitImagesParams } from './useStoryImagesTypes';

export function useCoverAndPortraitImages({
    story,
    storyId,
    callAI,
    callImageAPI,
    imageStore,
    customImageStyles,
    loadingCover,
    showToast,
    requestConfirm,
    setLoadedImages,
    setPortraitLoading,
    setLoadingCover,
    portraitOperations,
    portraitRevisions,
    portraitStoryId
}: UseCoverAndPortraitImagesParams) {
    const generateCoverImage = useCallback(async () => {
        if (loadingCover || !story) return;
        setLoadingCover(true);
        try {
            const sysPrompt = `You are an expert graphic designer and book cover artist. Your task is to design a distinctive, professional book cover design concept.
You will take a novel's title, concept, status quo, inciting incident, and genre, and create a single highly detailed and symbolic image generation prompt for a book cover.
Focus on composition, central imagery, symbolic representations of the themes, lighting, and mood. The cover image should be designed for a vertical format.
Do not ask the image generator to print text on the cover (like the title or author name) to avoid scrambled AI text. Focus on the artwork itself.

## Input Schema Definition
You will receive the following novel information:
- Title: The novel title
- Genre: The genre
- Concept: The novel concept
- Status Quo: The world baseline
- Inciting Incident: The disruption

Output ONLY the raw image generation prompt itself. Do not include any intros or explanations. Wrap prompt text in standard envelope: <response><image_prompt>...</image_prompt></response>`;

            const styleObjRec = (story.style || {}) as Record<string, unknown>;
            const userPrompt = `NOVEL INFORMATION:
Title: ${String(story.title || 'Untitled Novel')}
Genre: ${String(styleObjRec.genre || 'Not specified')}
Concept: ${String(story.concept || 'Not specified')}
Status Quo: ${String(story.status_quo || 'Not specified')}
Inciting Incident: ${String(story.inciting_incident || 'Not specified')}

Please write a highly detailed and symbolic cover art image generation prompt. It must be optimized for a vertical aspect ratio. Describe the scene, layout, central motif, atmospheric colors, lighting, and symbolic imagery. Return ONLY the prompt text.

BEGIN GENERATING IMAGE PROMPT`;

            const promptBase = await callAI(
                userPrompt,
                sysPrompt,
                false,
                'Cover Image Prompt Agent',
                'dev'
            );

            const selectedStyleId = String(story.imageStyle || 'none');
            const combinedStyles = [...DEFAULT_IMAGE_STYLES, ...customImageStyles];
            const styleObj = combinedStyles.find((s) => s.id === selectedStyleId);
            const styleDescription = styleObj ? styleObj.description : '';
            const finalPrompt = appendImageStylePrompt(cleanImagePrompt(promptBase), styleDescription);

            const dataUrl = await callImageAPI(
                finalPrompt,
                '3:4',
                coverReferenceCast((story.cast || []) as CastMember[])
            );
            await imageStore.saveImage(`cover_${String(story.id)}`, dataUrl);
            setLoadedImages((prev) => ({ ...prev, cover: dataUrl }));
            showToast('Cover ready');
        } catch (err) {
            console.error(err);
            showToast(`The cover could not be drawn: ${problemInWords(err)}`, 'error', { durationMs: 0 });
        } finally {
            setLoadingCover(false);
        }
    }, [callAI, callImageAPI, customImageStyles, imageStore, loadingCover, showToast, story]);

    const updateCharacterPortrait = useCallback(
        async (
            c: (Partial<CastMember> & Record<string, unknown>) | null | undefined,
            createDataUrl: () => Promise<string | null>,
            successMessage: string,
            errorPrefix: string
        ) => {
            if (!storyId || !c?.id) {
                showToast('Open a story first', 'error');
                return;
            }
            const activeId = storyId;
            const charId = String(c.id);
            const key = `portrait_${activeId}_${charId}`;
            if (portraitOperations.current.has(key)) return;
            portraitOperations.current.add(key);
            portraitRevisions.current.set(key, (portraitRevisions.current.get(key) || 0) + 1);
            setPortraitLoading((prev) => ({ ...prev, [charId]: true }));
            try {
                const dataUrl = await createDataUrl();
                if (dataUrl === null) await imageStore.deleteImage(key);
                else await imageStore.saveImage(key, dataUrl);
                if (portraitStoryId.current === activeId) {
                    setLoadedImages((prev) => {
                        if (portraitStoryId.current !== activeId) return prev;
                        const portraits = { ...(prev.portraits || {}) };
                        if (dataUrl === null) delete portraits[charId];
                        else portraits[charId] = dataUrl;
                        return { ...prev, portraits };
                    });
                    showToast(successMessage, 'success');
                }
            } catch (err) {
                showToast(errorPrefix + problemInWords(err), 'error');
            } finally {
                portraitOperations.current.delete(key);
                if (portraitStoryId.current === activeId) {
                    setPortraitLoading((prev) => {
                        if (portraitStoryId.current !== activeId) return prev;
                        const next = { ...prev };
                        delete next[charId];
                        return next;
                    });
                }
            }
        },
        [imageStore, showToast, storyId]
    );

    const generateCharacterPortrait = useCallback(
        async (c: (Partial<CastMember> & Record<string, unknown>) | null | undefined) =>
            updateCharacterPortrait(
                c,
                async () => {
                    const sysPrompt = `You are a character portrait artist. Write a detailed image generation prompt grounded in the supplied character's appearance, role and temperament.
Describe a waist-up, three-quarter view portrait, an expression that fits the character's temperament, and a plain softly lit background. Preserve any supplied physical traits. No text, no watermark.
Output only <response><image_prompt>...</image_prompt></response>.`;
                    const cDetails = (c?.details || {}) as Record<string, unknown>;
                    const characterInfo = [
                        'name',
                        'role',
                        'description',
                        'appearance',
                        'history',
                        'core_flaw',
                        'core_desire',
                        'vocal_cadence',
                        'voice_sample'
                    ]
                        .map((field) => `${field}: ${String(c?.[field] || cDetails[field] || 'Not specified')}`)
                        .join('\n');
                    const styleRec = (story?.style || {}) as Record<string, unknown>;
                    const userPrompt = `CHARACTER INFORMATION:
${characterInfo}
STORY GENRE: ${String(styleRec.genre || 'Not specified')}
STORY MOOD: ${String(styleRec.mood || 'Not specified')}
Create a waist-up, three-quarter view portrait prompt with an expression that fits this character's temperament, a plain softly lit background, no text, and no watermark.`;
                    const promptBase = await callAI(
                        userPrompt,
                        sysPrompt,
                        false,
                        'Character Portrait Prompt Agent',
                        'dev'
                    );
                    const selectedStyleId = String(story?.imageStyle || 'none');
                    const combinedStyles = [...DEFAULT_IMAGE_STYLES, ...customImageStyles];
                    const styleObj = combinedStyles.find((s) => s.id === selectedStyleId);
                    const styleDescription = styleObj ? styleObj.description : '';
                    const finalPrompt = appendImageStylePrompt(
                        cleanImagePrompt(promptBase),
                        styleDescription
                    );
                    return callImageAPI(finalPrompt, '3:4');
                },
                `Portrait ready: ${c?.name || 'character'}`,
                'The portrait could not be drawn: '
            ),
        [callAI, callImageAPI, customImageStyles, story?.imageStyle, story?.style, updateCharacterPortrait]
    );

    const uploadCharacterPortrait = useCallback(
        async (
            c: (Partial<CastMember> & Record<string, unknown>) | null | undefined,
            file: File | null | undefined
        ) => {
            if (!file) return;
            if (!file.type.startsWith('image/')) {
                showToast('That file is not a picture', 'error');
                return;
            }
            return updateCharacterPortrait(
                c,
                () =>
                    new Promise<string>((resolve, reject) => {
                        const reader = new FileReader();
                        reader.onload = () => resolve(String(reader.result || ''));
                        reader.onerror = () => reject(new Error('the file could not be read'));
                        reader.onabort = () => reject(new Error('it was cancelled'));
                        reader.readAsDataURL(file);
                    }),
                `Portrait saved: ${c?.name || 'character'}`,
                'The portrait could not be saved: '
            );
        },
        [showToast, updateCharacterPortrait]
    );

    const removeCharacterPortrait = useCallback(
        async (c: (Partial<CastMember> & Record<string, unknown>) | null | undefined) =>
            updateCharacterPortrait(
                c,
                async () => null,
                `Portrait removed: ${c?.name || 'character'}`,
                'The portrait could not be removed: '
            ),
        [updateCharacterPortrait]
    );

    const deleteCoverImage = useCallback(async () => {
        requestConfirm({
            title: 'Remove the cover?',
            message: 'It also goes from the exported book.',
            confirmLabel: 'Remove',
            danger: true,
            onConfirm: async () => {
                try {
                    await imageStore.deleteImage(`cover_${String(story?.id)}`);
                    setLoadedImages((prev) => {
                        const copy = { ...prev };
                        delete copy.cover;
                        return copy;
                    });
                    showToast('Cover removed');
                } catch (err) {
                    console.error(err);
                    showToast(`The cover could not be removed: ${problemInWords(err)}`, 'error');
                }
            }
        });
    }, [imageStore, requestConfirm, showToast, story?.id]);

    const handleCoverUpload = useCallback(
        (event: ChangeEvent<HTMLInputElement>) => {
            const file = event.target.files?.[0];
            if (!file) return;

            if (!file.type.startsWith('image/')) {
                showToast('That file is not a picture', 'error');
                return;
            }

            const reader = new FileReader();
            reader.onload = async (e) => {
                const dataUrl = String(e.target?.result || '');
                try {
                    await imageStore.saveImage(`cover_${String(story?.id)}`, dataUrl);
                    setLoadedImages((prev) => ({ ...prev, cover: dataUrl }));
                    showToast('Cover saved');
                    event.target.value = '';
                } catch (err) {
                    showToast(`The cover could not be saved: ${problemInWords(err)}`, 'error', { durationMs: 0 });
                }
            };
            reader.onerror = () => {
                showToast('The file could not be read', 'error');
            };
            reader.readAsDataURL(file);
        },
        [imageStore, showToast, story?.id]
    );

    return {
        generateCoverImage,
        updateCharacterPortrait,
        generateCharacterPortrait,
        uploadCharacterPortrait,
        removeCharacterPortrait,
        deleteCoverImage,
        handleCoverUpload
    };
}
