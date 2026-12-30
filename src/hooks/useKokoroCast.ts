/**
 * @module hooks/useKokoroCast
 * Gives each character of the open story a Kokoro voice of their own to keep, once it is known
 * whether the story has recordings.
 */

import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import { castWithKokoroVoices, type AudioStoryLike } from '@/domain/audio';

export interface UseKokoroCastParams<T> {
    story: T | null | undefined;
    setStory: Dispatch<SetStateAction<T | null>>;
    /** The story whose recordings have been listed. */
    listedStoryId: string;
    hasRecordings: boolean;
}

export function useKokoroCast<T extends AudioStoryLike>(params: UseKokoroCastParams<T>): void {
    const { story, setStory, listedStoryId, hasRecordings } = params;
    const { id: storyId, cast } = story || {};
    const setStoryRef = useRef(setStory);
    setStoryRef.current = setStory;
    useEffect(() => {
        if (!storyId || storyId !== listedStoryId || !cast?.length) return;
        if (!castWithKokoroVoices(story, hasRecordings)) return;
        setStoryRef.current((prev) => {
            const next = prev?.id === storyId ? castWithKokoroVoices(prev, hasRecordings) : null;
            return prev && next ? ({ ...prev, cast: next } as T) : prev;
        });
    }, [storyId, cast, listedStoryId, hasRecordings]);
}
