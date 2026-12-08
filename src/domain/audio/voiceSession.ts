/**
 * @module domain/audio/voiceSession
 * Live (in-editor) story provider registry so long-running audio jobs pick up mid-run edits.
 */

import type { AudioStoryLike } from './voiceProfileTypes';

let liveStoryProvider: (() => AudioStoryLike | null | undefined) | null = null;

/**
 * Registers the source of the live (in-editor) story. The app shell calls this once with a getter
 * for its current story so long-running audio jobs can pick up edits made while they run.
 * Pass `null` to unregister (tests).
 */
export function setLiveStoryProviderForAudio(
    provider: (() => AudioStoryLike | null | undefined) | null
): void {
    liveStoryProvider = provider;
}

/**
 * Always resolves the freshest active story state if the job's story ID matches the live story
 * (see `setLiveStoryProviderForAudio`); otherwise returns the story it was given.
 */
export function getLiveStoryForAudio<T extends AudioStoryLike | null | undefined>(storyObj: T): T {
    const live = liveStoryProvider ? liveStoryProvider() : null;
    if (live && storyObj?.id && live.id === storyObj.id) {
        return live as T;
    }
    return storyObj;
}
