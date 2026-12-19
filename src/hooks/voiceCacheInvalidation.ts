/**
 * @module hooks/voiceCacheInvalidation
 * Multi-layer voice/audio cache invalidation: speaker-voice cache clearing
 * across the TTS queue, Studio Bridge, voice IDB, and AudioStore scene/sequence
 * audio, plus the commitVoiceEditUpdate story-mutation helper.
 */

import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { DEFAULT_SERVICE_URLS, type AudioDramaSettings } from '@/config';
import { parseAudioDramaScript, type VoiceCastMember } from '@/domain/audio';
import { resolveCharacter } from '@/domain/story';
import { fetchWithTimeout } from '@/services/http';
import {
    audioStore,
    studioCacheStore,
    storyStore,
    type SceneAudioMeta
} from '@/services/storage';
import type { CastMember } from '@/types';
import { collectSpeakerAliases, getWindowStores } from './speakerAliasResolver';
import type { AudioStoryRecord, SharedTtsQueueItem } from './voiceManagementTypes';

export interface UseVoiceCacheInvalidationParams {
    story: AudioStoryRecord | null | undefined;
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    setStory: Dispatch<SetStateAction<AudioStoryRecord | null>>;
    ttsQueueRef: MutableRefObject<SharedTtsQueueItem[]>;
    setTtsQueueAndRefRef: MutableRefObject<
        (
            valOrFn:
                | SharedTtsQueueItem[]
                | ((prev: SharedTtsQueueItem[]) => SharedTtsQueueItem[])
        ) => void
    >;
    availableSceneAudioMapRef: MutableRefObject<Record<string, SceneAudioMeta>>;
    setAvailableSceneAudioMapRef: MutableRefObject<
        Dispatch<SetStateAction<Record<string, SceneAudioMeta>>>
    >;
    refreshAvailableSceneAudioRef: MutableRefObject<
        (targetStoryId?: string) => Promise<void>
    >;
    audioDramaSettingsRef: MutableRefObject<AudioDramaSettings>;
    voiceInvalidationPromiseRef: MutableRefObject<Promise<void>>;
}

/** Speaker cache invalidation chain + voice-edit story commit; deps verbatim. */
export function useVoiceCacheInvalidation({
    story,
    storyRef,
    setStory,
    ttsQueueRef,
    setTtsQueueAndRefRef,
    availableSceneAudioMapRef,
    setAvailableSceneAudioMapRef,
    refreshAvailableSceneAudioRef,
    audioDramaSettingsRef,
    voiceInvalidationPromiseRef
}: UseVoiceCacheInvalidationParams) {
    const invalidateSpeakerVoiceCache = useCallback(
        (
            speakerName: VoiceCastMember | string,
            storyObj: AudioStoryRecord | null = null,
            opts: { clearBridgeWav?: boolean; clearVoiceIdb?: boolean } = {}
        ): Promise<void> => {
            const clearBridgeWav = opts?.clearBridgeWav !== false;
            const clearVoiceIdb = opts?.clearVoiceIdb !== false;
            const activeStory = storyObj || storyRef.current || story || null;
            if (storyObj && typeof storyObj === 'object') {
                storyObj.audio_cast_updated_at = Date.now();
            }
            const rawStoryId = String(activeStory?.id || activeStory?.title || 'story');
            const cleanStoryId = rawStoryId.replace(/[^a-zA-Z0-9_-]/g, '_');
            const { canonicalSpeaker, matchedChar, aliases } = collectSpeakerAliases(
                speakerName,
                activeStory
            );
            const aliasLowerSet = new Set(aliases.map((a) => a.toLowerCase()));
            const isNarratorEdit = canonicalSpeaker.toUpperCase() === 'NARRATOR';
            const castList: VoiceCastMember[] =
                Array.isArray(activeStory?.cast) && activeStory.cast.length > 0
                    ? activeStory.cast
                    : Array.isArray(activeStory?.characters)
                      ? activeStory.characters
                      : [];

            const matchesSpeakerOrAlias = (nameVal: unknown): boolean => {
                const val = String(nameVal || '').trim();
                if (!val) return false;
                const lower = val.toLowerCase();
                if (aliasLowerSet.has(lower)) return true;
                if (!isNarratorEdit && matchedChar) {
                    const res = resolveCharacter(val, castList as unknown as CastMember[]);
                    if (
                        res &&
                        ((matchedChar.id && res.id === matchedChar.id) ||
                            (matchedChar.name &&
                                res.name?.toLowerCase() === String(matchedChar.name).toLowerCase()))
                    ) {
                        return true;
                    }
                }
                return aliases.some((a) => {
                    const al = a.toLowerCase();
                    return lower === al || lower.startsWith(`${al} `) || al.startsWith(`${lower} `);
                });
            };

            if (ttsQueueRef?.current && Array.isArray(ttsQueueRef.current)) {
                let didClearChunk = false;
                const updatedQ = ttsQueueRef.current.map((ch) => {
                    const hitLead = matchesSpeakerOrAlias(ch?.speaker || 'Narrator');
                    const hitMulti =
                        Array.isArray(ch?.speakers) && ch.speakers.some(matchesSpeakerOrAlias);
                    const hitTurns =
                        Array.isArray(ch?.turns) &&
                        ch.turns.some((t) => matchesSpeakerOrAlias(t?.speakerKey || t?.speaker));
                    if (ch && ch.audioUrl && (hitLead || hitMulti || hitTurns)) {
                        try {
                            URL.revokeObjectURL(ch.audioUrl);
                        } catch {
                            // Ignore revoke failure
                        }
                        didClearChunk = true;
                        return { ...ch, audioUrl: undefined, status: 'pending' };
                    }
                    return ch;
                });
                if (didClearChunk) {
                    setTtsQueueAndRefRef.current(updatedQ);
                }
            }

            const runInvalidation = async (): Promise<void> => {
                try {
                    const cacheTasks: Array<Promise<unknown>> = [];
                    const winStores = getWindowStores();
                    const activeStudioCache = winStores.studioCacheStore || studioCacheStore;
                    if (activeStudioCache) {
                        if (
                            clearVoiceIdb &&
                            typeof activeStudioCache.clearVoicesForSpeaker === 'function'
                        ) {
                            cacheTasks.push(
                                activeStudioCache
                                    .clearVoicesForSpeaker(cleanStoryId, canonicalSpeaker, aliases)
                                    .catch(() => {})
                            );
                        }
                        if (typeof activeStudioCache.clearRendersForStory === 'function') {
                            cacheTasks.push(
                                activeStudioCache.clearRendersForStory(cleanStoryId).catch(() => {})
                            );
                        }
                    }

                    if (clearBridgeWav) {
                        const effCfg = audioDramaSettingsRef.current;
                        let bridgeUrl = String(
                            effCfg?.studioBridgeUrl || DEFAULT_SERVICE_URLS.audioStudioBridge
                        )
                            .trim()
                            .replace(/\/+$/, '');
                        if (bridgeUrl) {
                            if (!/^https?:\/\//i.test(bridgeUrl)) {
                                bridgeUrl = `http://${bridgeUrl}`;
                            }
                            cacheTasks.push(
                                fetchWithTimeout(
                                    `${bridgeUrl}/voices/invalidate`,
                                    {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({
                                            storyId: cleanStoryId,
                                            speakerAliases: aliases
                                        })
                                    },
                                    3000
                                ).catch(() => null)
                            );
                        }
                    }

                    await Promise.all(cacheTasks);

                    const activeAudioStore = winStores.audioStore || audioStore;
                    if (activeAudioStore && rawStoryId) {
                        const aliasRegexes = aliases
                            .filter((a) => a.length >= 2)
                            .map(
                                (a) =>
                                    new RegExp(
                                        `\\b${a.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`,
                                        'i'
                                    )
                            );
                        const sceneAudioSnapshot = { ...(availableSceneAudioMapRef.current || {}) };
                        const metaList = await activeAudioStore
                            .listStoryAudioMeta(rawStoryId)
                            .catch(() => []);
                        const affectedSeqs = new Set<number>();

                        for (const m of metaList || []) {
                            const seqIdxNum = Number(m?.seqIdx);
                            const sceneIdxNum = Number(m?.sceneIdx);
                            if (!Number.isFinite(seqIdxNum) || !Number.isFinite(sceneIdxNum)) {
                                continue;
                            }
                            let touchesSpeaker = isNarratorEdit;
                            if (!touchesSpeaker) {
                                const proseObj =
                                    activeStory?.prose?.[`${seqIdxNum}-${sceneIdxNum}`];
                                const proseText =
                                    typeof proseObj === 'object' && proseObj !== null
                                        ? String(proseObj.final || proseObj.draft || '')
                                        : String(proseObj || '');
                                if (!proseText) {
                                    touchesSpeaker = true;
                                } else {
                                    try {
                                        const turns = parseAudioDramaScript(proseText, {
                                            raw: true,
                                            collapseNarrator: false
                                        });
                                        if (
                                            Array.isArray(turns) &&
                                            turns.some((t) => {
                                                const rec = t as unknown as Record<string, unknown>;
                                                return matchesSpeakerOrAlias(
                                                    rec?.speakerKey || t?.speaker
                                                );
                                            })
                                        ) {
                                            touchesSpeaker = true;
                                        }
                                    } catch {
                                        // Fallback to regex matching below
                                    }
                                    if (
                                        !touchesSpeaker &&
                                        aliasRegexes.some((rx) => rx.test(proseText))
                                    ) {
                                        touchesSpeaker = true;
                                    }
                                }
                            }
                            if (touchesSpeaker) {
                                affectedSeqs.add(seqIdxNum);
                                delete sceneAudioSnapshot[`${seqIdxNum}-${sceneIdxNum}`];
                                if (typeof activeAudioStore.deleteSceneAudio === 'function') {
                                    await activeAudioStore
                                        .deleteSceneAudio(rawStoryId, seqIdxNum, sceneIdxNum)
                                        .catch(() => {});
                                }
                            }
                        }

                        if (typeof activeAudioStore.deleteSequenceAudio === 'function') {
                            const seqMetas =
                                typeof activeAudioStore.listStorySequenceAudioMeta === 'function'
                                    ? await activeAudioStore
                                          .listStorySequenceAudioMeta(rawStoryId)
                                          .catch(() => [])
                                    : [];
                            for (const sm of seqMetas || []) {
                                const sIdx = Number(sm?.seqIdx);
                                if (
                                    Number.isFinite(sIdx) &&
                                    (isNarratorEdit || affectedSeqs.has(sIdx))
                                ) {
                                    await activeAudioStore
                                        .deleteSequenceAudio(rawStoryId, sIdx)
                                        .catch(() => {});
                                }
                            }
                        }

                        if ((storyRef.current || story)?.id === rawStoryId) {
                            availableSceneAudioMapRef.current = sceneAudioSnapshot;
                            setAvailableSceneAudioMapRef.current(sceneAudioSnapshot);
                            if (typeof refreshAvailableSceneAudioRef.current === 'function') {
                                await refreshAvailableSceneAudioRef.current(rawStoryId);
                            }
                        }
                    }
                } catch (invErr) {
                    console.warn(
                        '[invalidateSpeakerVoiceCache] Cache invalidation warning:',
                        invErr
                    );
                }
            };

            const nextChain = (voiceInvalidationPromiseRef.current || Promise.resolve())
                .catch(() => {})
                .then(runInvalidation);
            voiceInvalidationPromiseRef.current = nextChain;
            return nextChain;
        },
        [
            story,
            storyRef,
            ttsQueueRef,
            setTtsQueueAndRefRef,
            availableSceneAudioMapRef,
            setAvailableSceneAudioMapRef,
            refreshAvailableSceneAudioRef
        ]
    );

    const commitVoiceEditUpdate = useCallback(
        (
            speakerName: VoiceCastMember | string,
            updaterFn: (prev: AudioStoryRecord) => AudioStoryRecord | null | undefined
        ): AudioStoryRecord | null => {
            const baseStory = storyRef.current || story;
            if (!baseStory) return null;
            const draftNext = updaterFn(baseStory);
            if (!draftNext || draftNext === baseStory) return null;
            const nextState: AudioStoryRecord = { ...draftNext, audio_cast_updated_at: Date.now() };
            storyRef.current = nextState;
            setStory(nextState);
            void invalidateSpeakerVoiceCache(speakerName, nextState);
            if (nextState.id && typeof storyStore?.saveStory === 'function') {
                storyStore.saveStory(nextState.id, nextState).catch((err) => {
                    console.warn('[commitVoiceEditUpdate] Story save warning:', err);
                });
            }
            return nextState;
        },
        [story, storyRef, setStory, invalidateSpeakerVoiceCache]
    );

    return { invalidateSpeakerVoiceCache, commitVoiceEditUpdate };
}
