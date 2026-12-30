/**
 * @module hooks/voiceCacheInvalidation
 * The one way to change a voice of the cast (`commitVoiceEditUpdate`), and what goes with the old
 * voice: its sample, the lines waiting to be played and the joined sequences. The recorded scenes
 * stay. They count as old (`checkSceneRecording`) until they are recorded again.
 */

import { useCallback, useRef } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { AudioDramaSettings } from '@/config';
import {
    checkSceneRecording,
    resolveSpeakerVoiceIdentity,
    sceneAudioText,
    scenesWithOtherVoices,
    type VoiceCastMember
} from '@/domain/audio';
import { resolveCharacter } from '@/domain/story';
import { fetchWithTimeout } from '@/services/http';
import { audioStore, studioCacheStore, storyStore, type SceneAudioMeta } from '@/services/storage';
import type { CastMember } from '@/types';
import { collectSpeakerAliases, getWindowStores } from './speakerAliasResolver';
import type { AudioStoryRecord, SharedTtsQueueItem, ToastOptionsLike } from './voiceManagementTypes';
import { audioStudioUrl } from './voicesThatRead';

export interface UseVoiceCacheInvalidationParams {
    story: AudioStoryRecord | null | undefined;
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    setStory: Dispatch<SetStateAction<AudioStoryRecord | null>>;
    showToastRef: MutableRefObject<
        (
            message: string,
            variant?: 'success' | 'error' | 'info' | 'warning',
            options?: ToastOptionsLike | null
        ) => void
    >;
    ttsQueueRef: MutableRefObject<SharedTtsQueueItem[]>;
    setTtsQueueAndRefRef: MutableRefObject<
        (valOrFn: SharedTtsQueueItem[] | ((prev: SharedTtsQueueItem[]) => SharedTtsQueueItem[])) => void
    >;
    availableSceneAudioMapRef: MutableRefObject<Record<string, SceneAudioMeta>>;
    refreshAvailableSceneAudioRef: MutableRefObject<(targetStoryId?: string) => Promise<void>>;
    audioDramaSettingsRef: MutableRefObject<AudioDramaSettings>;
    voiceInvalidationPromiseRef: MutableRefObject<Promise<void>>;
}

type Speaker = VoiceCastMember | string;

/** The voice a story as given has for a speaker. With its id it would be read as it is open now. */
const voiceIn = (story: AudioStoryRecord, speaker: Speaker): string =>
    resolveSpeakerVoiceIdentity(speaker, { ...story, id: '' }).sigHash;

type CommitVoiceEdit = (
    speaker: Speaker,
    updaterFn: (prev: AudioStoryRecord) => AudioStoryRecord | null | undefined,
    /** An undo brings back the date of the last change too: recordings from before it count by that. */
    isUndo?: boolean
) => AudioStoryRecord | null;

/** What an edit of a voice changed, as it was before. Null when that was changed again since. */
function withoutChange(
    now: AudioStoryRecord,
    before: AudioStoryRecord,
    after: AudioStoryRecord
): AudioStoryRecord | null {
    const changed = Object.keys({ ...before, ...after }).filter((key) => before[key] !== after[key]);
    if (now.id !== after.id || changed.some((key) => now[key] !== after[key])) return null;
    return { ...now, ...Object.fromEntries(changed.map((key) => [key, before[key]])) };
}

/** Says whether a name in a script means this speaker. */
function speakerMatcher(speaker: Speaker, story: AudioStoryRecord): (name: unknown) => boolean {
    const { matchedChar, aliases } = collectSpeakerAliases(speaker, story);
    const known = aliases.map((alias) => alias.toLowerCase());
    const cast = (story.cast?.length ? story.cast : story.characters || []) as unknown as CastMember[];
    return (name) => {
        const said = String(name || '')
            .trim()
            .toLowerCase();
        if (!said) return false;
        if (known.some((a) => said === a || said.startsWith(`${a} `) || a.startsWith(`${said} `)))
            return true;
        const found = matchedChar && resolveCharacter(said, cast);
        return Boolean(
            found &&
            ((matchedChar.id && found.id === matchedChar.id) ||
                found.name?.toLowerCase() === String(matchedChar.name || '').toLowerCase())
        );
    };
}

/** Deletes the samples that the audio studio keeps for speakers of one story. */
export function deleteStudioVoices(
    settings: AudioDramaSettings | null,
    storyId: string,
    speakerAliases: string[]
): Promise<Response> {
    return fetchWithTimeout(
        `${audioStudioUrl(settings?.studioBridgeUrl)}/voices/invalidate`,
        {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ storyId, speakerAliases })
        },
        3000
    );
}

export function useVoiceCacheInvalidation({
    story,
    storyRef,
    setStory,
    showToastRef,
    ttsQueueRef,
    setTtsQueueAndRefRef,
    availableSceneAudioMapRef,
    refreshAvailableSceneAudioRef,
    audioDramaSettingsRef,
    voiceInvalidationPromiseRef
}: UseVoiceCacheInvalidationParams) {
    /** Lines of the speaker that are ready to play are made again in the new voice. */
    const dropWaitingLines = useCallback(
        (speaker: Speaker, nextStory: AudioStoryRecord) => {
            const isSpeaker = speakerMatcher(speaker, nextStory);
            let isChanged = false;
            const lines = (ttsQueueRef.current || []).map((line) => {
                const names = [
                    line?.speaker || 'Narrator',
                    ...(line?.speakers || []),
                    ...(line?.turns || []).map((turn) => turn?.speakerKey || turn?.speaker)
                ];
                if (!line?.audioUrl || !names.some(isSpeaker)) return line;
                URL.revokeObjectURL(line.audioUrl);
                isChanged = true;
                return { ...line, audioUrl: undefined, status: 'pending' };
            });
            if (isChanged) setTtsQueueAndRefRef.current(lines);
        },
        [ttsQueueRef, setTtsQueueAndRefRef]
    );

    const forgetOldVoice = useCallback(
        async (speaker: Speaker, nextStory: AudioStoryRecord, changedScenes: string[]) => {
            const storyId = String(nextStory.id || nextStory.title || 'story');
            const cleanStoryId = storyId.replace(/[^a-zA-Z0-9_-]/g, '_');
            const { canonicalSpeaker, aliases } = collectSpeakerAliases(speaker, nextStory);
            const stores = getWindowStores();
            const samples = stores.studioCacheStore || studioCacheStore;
            const recordings = stores.audioStore || audioStore;
            const sequences = new Set(changedScenes.map((key) => Number(key.split('-')[0])));
            // Each of these is made again when it is missing, so one that cannot be cleared is no harm.
            await Promise.allSettled([
                samples?.clearVoicesForSpeaker?.(cleanStoryId, canonicalSpeaker, aliases),
                samples?.clearRendersForStory?.(cleanStoryId),
                deleteStudioVoices(audioDramaSettingsRef.current, cleanStoryId, aliases),
                ...[...sequences].map((seqIdx) => recordings?.deleteSequenceAudio?.(storyId, seqIdx))
            ]);
            if (storyRef.current?.id === storyId) await refreshAvailableSceneAudioRef.current?.(storyId);
        },
        [storyRef, audioDramaSettingsRef, refreshAvailableSceneAudioRef]
    );

    const commitRef = useRef<CommitVoiceEdit>(() => null);
    const commitVoiceEditUpdate: CommitVoiceEdit = useCallback(
        (speaker, updaterFn, isUndo = false) => {
            const baseStory = storyRef.current || story;
            if (!baseStory) return null;
            const draft = updaterFn(baseStory);
            if (!draft || draft === baseStory) return null;
            const isOtherVoice = voiceIn(baseStory, speaker) !== voiceIn(draft, speaker);
            const nextStory: AudioStoryRecord = isOtherVoice && !isUndo
                ? { ...draft, audio_cast_updated_at: Date.now() }
                : draft;
            storyRef.current = nextStory;
            setStory(nextStory);
            if (nextStory.id) {
                storyStore.saveStory(nextStory.id, nextStory).catch((err) => {
                    console.warn('[commitVoiceEditUpdate] Story save warning:', err);
                });
            }
            if (!isOtherVoice) return nextStory;

            dropWaitingLines(speaker, nextStory);
            const changedScenes = scenesWithOtherVoices(baseStory, nextStory);
            voiceInvalidationPromiseRef.current = voiceInvalidationPromiseRef.current
                .catch(() => {})
                .then(() => forgetOldVoice(speaker, nextStory, changedScenes));

            // Going back to a voice makes the scenes that were recorded with it right again.
            const recorded = changedScenes.filter((key) => {
                const [sequence, scene] = key.split('-').map(Number);
                const text = sceneAudioText(nextStory, sequence, scene);
                const recording = availableSceneAudioMapRef.current?.[key];
                return (
                    checkSceneRecording(recording, text, { ...nextStory, id: '' }).reason === 'voice_changed'
                );
            }).length;
            if (recorded > 0) {
                const { canonicalSpeaker } = collectSpeakerAliases(speaker, nextStory);
                const whose = canonicalSpeaker === 'NARRATOR' ? 'the narrator' : canonicalSpeaker;
                const old =
                    recorded === 1 ? '1 recorded scene still has' : `${recorded} recorded scenes still have`;
                const goBack = (): void => {
                    const back = (now: AudioStoryRecord) => withoutChange(now, baseStory, nextStory);
                    if (commitRef.current(speaker, back, true)) showToastRef.current('The old voice is back', 'success');
                    else showToastRef.current('The new voice stays: the cast has changed since', 'warning');
                };
                showToastRef.current(`${old} the old voice of ${whose}`, 'info', {
                    actionLabel: 'Undo',
                    onAction: goBack
                });
            }
            return nextStory;
        },
        [
            story,
            storyRef,
            setStory,
            showToastRef,
            availableSceneAudioMapRef,
            voiceInvalidationPromiseRef,
            dropWaitingLines,
            forgetOldVoice
        ]
    );

    commitRef.current = commitVoiceEditUpdate;

    return { commitVoiceEditUpdate };
}
