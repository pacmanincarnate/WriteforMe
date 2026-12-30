/**
 * @module hooks/useStoryImages
 * Cover, character portrait, scene illustration, and beat illustration state management:
 * composes useImageApiClient (settings + callImageAPI), useCoverAndPortraitImages, and
 * useSceneImages; owns IndexedDB hydration (`ImageStore`) and the load effects.
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { ImageStore } from '@/services/storage';
import { scenePictureKey, withPicturesOnScenes } from '@/domain/story';
import { problemInWords } from '@/utils';
import type {
    LoadedImagesMap,
    UseStoryImagesParams,
    UseStoryImagesResult
} from './useStoryImagesTypes';
import { useImageApiClient, useImageApiSettings } from './useImageApiClient';
import { useCoverAndPortraitImages } from './useCoverAndPortraitImages';
import { useSceneImages } from './useSceneImages';

export type {
    LoadedImagesMap,
    UseStoryImagesParams,
    UseStoryImagesResult
} from './useStoryImagesTypes';

/** Manages story cover, portrait, scene, and beat artwork generation, storage, and settings. */
export function useStoryImages({
    story,
    setStory,
    selectedSequence,
    selectedScene,
    apiKey = '',
    openRouterKey = '',
    getLlmKeys,
    callAI,
    showToast,
    requestConfirm,
    imageStoreInstance
}: UseStoryImagesParams): UseStoryImagesResult {
    const imageStore = useMemo(
        () => imageStoreInstance || new ImageStore(),
        [imageStoreInstance]
    );
    if (typeof window !== 'undefined') {
        (window as unknown as { imageStore?: ImageStore }).imageStore = imageStore;
    }

    // Provider/model/ComfyUI settings and their persistence live in useImageApiSettings.
    const imageSettings = useImageApiSettings();
    const { customImageStyles } = imageSettings;

    const storyId = typeof story?.id === 'string' ? story.id : undefined;
    const storyRef = useRef(story);
    storyRef.current = story;
    const showToastRef = useRef(showToast);
    showToastRef.current = showToast;
    const [loadedImages, setLoadedImages] = useState<LoadedImagesMap>({});
    const [portraitLoading, setPortraitLoading] = useState<Record<string, boolean>>({});
    const [portraitReload, setPortraitReload] = useState(0);
    const portraitOperations = useRef(new Set<string>());
    const portraitRevisions = useRef(new Map<string, number>());
    const portraitStoryId = useRef<string | undefined>(storyId);
    portraitStoryId.current = storyId;
    const [loadingCover, setLoadingCover] = useState(false);
    const [loadingImages, setLoadingImages] = useState<Record<string, boolean>>({});
    const [imageStyleDraft, setImageStyleDraft] = useState<UseStoryImagesResult['imageStyleDraft']>(null);

    // Load Cover Image from IndexedDB
    useEffect(() => {
        if (storyId) {
            imageStore
                .getImage(`cover_${storyId}`)
                .then((dataUrl) => {
                    setLoadedImages((prev) => ({ ...prev, cover: dataUrl }));
                })
                .catch((err) => console.error('Error loading cover image:', err));
        } else {
            setLoadedImages((prev) => {
                const copy = { ...prev };
                delete copy.cover;
                return copy;
            });
        }
    }, [storyId, imageStore]);

    // Clear portraits on story switches, then load cast portraits
    useEffect(() => {
        setLoadedImages((prev) => ({ ...prev, portraits: {} }));
        const pending: Record<string, boolean> = {};
        const curStory = storyRef.current;
        const castList = Array.isArray(curStory?.cast)
            ? (curStory.cast as Array<Record<string, unknown>>)
            : [];
        if (storyId) {
            castList.forEach((c) => {
                const cId = typeof c.id === 'string' || typeof c.id === 'number' ? String(c.id) : '';
                if (cId && portraitOperations.current.has(`portrait_${storyId}_${cId}`)) {
                    pending[cId] = true;
                }
            });
        }
        setPortraitLoading(pending);
    }, [storyId]);

    const portraitCastIds = JSON.stringify(
        (Array.isArray(story?.cast) ? (story.cast as Array<{ id?: unknown }>) : [])
            .map((c) => c.id)
            .filter((id) => id != null)
    );

    useEffect(() => {
        if (!storyId) return;
        let cancelled = false;
        const activeId = storyId;
        const ids = JSON.parse(portraitCastIds) as Array<string | number>;
        Promise.all(
            ids.map(async (id) => {
                const key = `portrait_${activeId}_${id}`;
                const revision = portraitRevisions.current.get(key) || 0;
                const dataUrl = await imageStore.getImage(key);
                return { id: String(id), key, revision, dataUrl };
            })
        )
            .then((results) => {
                if (cancelled || portraitStoryId.current !== activeId) return;
                setLoadedImages((prev) => {
                    if (cancelled || portraitStoryId.current !== activeId) return prev;
                    const portraits = { ...(prev.portraits || {}) };
                    results.forEach(({ id, key, revision, dataUrl }) => {
                        if (
                            portraitOperations.current.has(key) ||
                            revision !== (portraitRevisions.current.get(key) || 0)
                        ) {
                            return;
                        }
                        if (dataUrl) portraits[id] = dataUrl;
                        else delete portraits[id];
                    });
                    return { ...prev, portraits };
                });
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    showToastRef.current(`The portraits could not be loaded: ${problemInWords(err)}`, 'error');
                }
            });
        return () => {
            cancelled = true;
        };
    }, [storyId, portraitCastIds, portraitReload, imageStore]);

    // Older stories keep a picture by the place of its scene: hand it to the scene, once.
    const isByPlace = Boolean(storyId && story?.prose && !story.has_scene_pictures);
    const setStoryRef = useRef(setStory);
    setStoryRef.current = setStory;
    useEffect(() => {
        if (!storyId || !isByPlace || !setStoryRef.current) return;
        const prefix = `scene_${storyId}_`;
        imageStore
            .getImagesByPrefix(prefix)
            .then((found) => {
                const keys = found.map(({ id }) => id.slice(prefix.length));
                setStoryRef.current?.((prev) => (prev.id === storyId ? withPicturesOnScenes(prev, keys) : prev));
            })
            .catch((err: unknown) => console.warn('The pictures were not handed to their scenes:', err));
    }, [storyId, isByPlace, imageStore]);

    // Load Beat Images and Scene Illustration for active scene
    const activePicture = scenePictureKey(story, selectedSequence ?? 0, selectedScene ?? 0);
    const beatsMap = (story?.beats || {}) as Record<string, unknown[] | undefined>;
    const activeBeatsKey = `${selectedSequence !== null && selectedSequence !== undefined ? selectedSequence : 0}-${selectedScene !== null && selectedScene !== undefined ? selectedScene : 0}`;
    const activeBeatsLength = Array.isArray(beatsMap[activeBeatsKey])
        ? beatsMap[activeBeatsKey]!.length
        : 0;

    useEffect(() => {
        if (storyId && selectedSequence !== null && selectedScene !== null) {
            const sId = `${selectedSequence}-${selectedScene}`;
            const curBeatsMap = (storyRef.current?.beats || {}) as Record<
                string,
                unknown[] | undefined
            >;
            const beats = Array.isArray(curBeatsMap[sId]) ? curBeatsMap[sId]! : [];

            const promises: Array<
                Promise<{ type: 'beat' | 'scene'; idx?: number; sId?: string; dataUrl: string | null }>
            > = beats.map((_, bi) => {
                const imgKey = `beat_${storyId}_${sId}_${bi}`;
                return imageStore
                    .getImage(imgKey)
                    .then((dataUrl) => ({ type: 'beat', idx: bi, dataUrl }));
            });

            const sceneImgPromise = (
                activePicture ? imageStore.getImage(`scene_${storyId}_${activePicture}`) : Promise.resolve(null)
            ).then((dataUrl) => ({ type: 'scene' as const, sId, dataUrl }));
            promises.push(sceneImgPromise);

            Promise.all(promises)
                .then((results) => {
                    const newLoaded: Record<string, string> = {};
                    results.forEach((res) => {
                        if (!res.dataUrl) return;
                        if (res.type === 'beat' && res.idx !== undefined) {
                            newLoaded[`${sId}-${res.idx}`] = res.dataUrl;
                        } else if (res.type === 'scene' && res.sId) {
                            newLoaded[`scene_${res.sId}`] = res.dataUrl;
                        }
                    });
                    setLoadedImages((prev) => {
                        const cleared: LoadedImagesMap = {
                            cover: prev.cover,
                            portraits: prev.portraits
                        };
                        Object.keys(newLoaded).forEach((key) => {
                            cleared[key] = newLoaded[key];
                        });
                        return cleared;
                    });
                })
                .catch((err) => console.error('Error loading scene/beat images:', err));
        }
    }, [storyId, selectedSequence, selectedScene, activeBeatsLength, activePicture, imageStore]);

    const { callImageAPI } = useImageApiClient({
        imageStore,
        storyId,
        apiKey,
        openRouterKey,
        getLlmKeys,
        settings: imageSettings
    });

    const {
        generateCoverImage,
        updateCharacterPortrait,
        generateCharacterPortrait,
        uploadCharacterPortrait,
        removeCharacterPortrait,
        deleteCoverImage,
        handleCoverUpload
    } = useCoverAndPortraitImages({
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
    });

    const { deleteBeatImage, generateSceneImage, deleteSceneImage } = useSceneImages({
            story,
            setStory,
            storyId,
            callAI,
            callImageAPI,
            imageStore,
            customImageStyles,
                showToast,
            requestConfirm,
            setLoadedImages,
            setLoadingImages
        });

    return {
        imageStore,
        ...imageSettings,
        loadedImages,
        setLoadedImages,
        portraitLoading,
        portraitReload,
        setPortraitReload,
        loadingCover,
        loadingImages,
        imageStyleDraft,
        setImageStyleDraft,
        callImageAPI,
        generateCoverImage,
        updateCharacterPortrait,
        generateCharacterPortrait,
        uploadCharacterPortrait,
        removeCharacterPortrait,
        deleteCoverImage,
        handleCoverUpload,
        deleteBeatImage,
        generateSceneImage,
        deleteSceneImage
    };
}
