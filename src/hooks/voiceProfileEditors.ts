/**
 * @module hooks/voiceProfileEditors
 * Voice profile / seed / anchor editors: narrator + per-character seed
 * rerolls, Breeze 2 vocal-cadence profile edits, and reference-transcript
 * edit/reset handlers (interview-excerpt aware).
 */

import { useCallback } from 'react';
import type { MutableRefObject } from 'react';
import {
    cleanCharacterNameFromVoiceProfile,
    extractPersonalizedReferenceTextFromInterview,
    getDeterministicVoiceSeed,
    getVoiceDescriptionForCharacter,
    getVoiceReferenceTextForCharacter,
    sanitizeVoiceReferenceText,
    type VoiceCastMember
} from '@/domain/audio';
import { castLockKey, lockCastField } from '@/domain/cast';
import { findCastIndexForChar } from './speakerAliasResolver';
import type { AudioStoryRecord, ToastOptionsLike } from './voiceManagementTypes';

export interface UseVoiceProfileEditorsParams {
    story: AudioStoryRecord | null | undefined;
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    openEditModal: (
        title: string,
        value: string,
        onConfirm: (newValue: string) => void,
        fieldKey?: string
    ) => void;
    showToastRef: MutableRefObject<
        (
            message: string,
            variant?: 'success' | 'error' | 'info' | 'warning',
            options?: ToastOptionsLike | null
        ) => void
    >;
    commitVoiceEditUpdate: (
        speakerName: VoiceCastMember | string,
        updaterFn: (prev: AudioStoryRecord) => AudioStoryRecord | null | undefined
    ) => AudioStoryRecord | null;
}

const NOT_A_SEED = 'The seed is a whole number above 0';
const NOTHING_TO_READ = 'The sample needs some text';

/** Seed/profile/reference-text editor callbacks; dependency arrays verbatim. */
export function useVoiceProfileEditors({
    story,
    storyRef,
    openEditModal,
    showToastRef,
    commitVoiceEditUpdate
}: UseVoiceProfileEditorsParams) {
    const handleSetVoiceSeed = useCallback(
        (speaker: VoiceCastMember | string, seed: number) => {
            commitVoiceEditUpdate(speaker, (prev) => {
                if (speaker === 'Narrator') {
                    return {
                        ...prev,
                        narrator_voice_seed: seed,
                        user_edited: { ...(prev.user_edited || {}), narrator_voice_seed: true }
                    };
                }
                const hasCast = Array.isArray(prev.cast) && prev.cast.length > 0;
                const members = (hasCast ? prev.cast : prev.characters) as AudioStoryRecord['cast'];
                const newCast = [...(members || [])];
                const idx = findCastIndexForChar(newCast, speaker);
                if (idx === -1) return null;
                newCast[idx] = { ...newCast[idx], voice_seed: seed };
                return { ...prev, cast: newCast, ...(hasCast ? {} : { characters: newCast }) };
            });
        },
        [commitVoiceEditUpdate]
    );

    const handleEditNarratorVoiceProfile = useCallback(() => {
        const currentProfile = getVoiceDescriptionForCharacter(
            'Narrator',
            storyRef.current || story
        );
        openEditModal(
            'How the narrator sounds',
            currentProfile,
            (newValue) => {
                const cleaned = cleanCharacterNameFromVoiceProfile(String(newValue || '').trim(), [
                    'Narrator',
                    'The Narrator'
                ]);
                if (!cleaned) return;
                commitVoiceEditUpdate('Narrator', (prev) => ({
                    ...prev,
                    narrator_vocal_cadence: cleaned,
                    user_edited: { ...(prev.user_edited || {}), narrator_vocal_cadence: true }
                }));
            },
            'narrator_vocal_cadence'
        );
    }, [story, storyRef, openEditModal, commitVoiceEditUpdate]);

    const handleEditNarratorSeed = useCallback(() => {
        const currentSeed = getDeterministicVoiceSeed('Narrator', storyRef.current || story);
        openEditModal(
            'Voice seed of the narrator',
            String(currentSeed),
            (newValue) => {
                const parsed = parseInt(String(newValue || '').replace(/[^0-9]/g, ''), 10);
                if (!Number.isFinite(parsed) || parsed <= 0) {
                    showToastRef.current(NOT_A_SEED, 'warning');
                    return;
                }
                handleSetVoiceSeed('Narrator', parsed);
            },
            'narrator_voice_seed'
        );
    }, [story, storyRef, openEditModal, handleSetVoiceSeed]);

    const handleEditCharacterVoiceProfile = useCallback(
        (char: VoiceCastMember | string, suggestion?: string) => {
            const charName =
                typeof char === 'object' && char !== null
                    ? char.name || 'Character'
                    : String(char);
            const currentProfile = getVoiceDescriptionForCharacter(
                charName,
                storyRef.current || story
            );
            const charKey = `cast.${charName}.vocal_cadence`;
            openEditModal(
                suggestion ? `New voice for ${charName}` : `How ${charName} sounds`,
                suggestion || currentProfile,
                (newValue) => {
                    const cleaned = cleanCharacterNameFromVoiceProfile(
                        String(newValue || '').trim(),
                        [charName]
                    );
                    if (!cleaned) return;
                    commitVoiceEditUpdate(charName, (prev) => {
                        const newCast = [...(prev.cast || [])];
                        const idx = findCastIndexForChar(newCast, char);
                        if (idx === -1) return null;
                        newCast[idx] = {
                            ...newCast[idx],
                            vocal_cadence: cleaned,
                            // `useKokoroCast` picks one that fits the new words.
                            kokoro_voice: undefined
                        };
                        // Taken as it was offered, it is still the app's, and a later profile can offer another.
                        if (cleaned === suggestion) return { ...prev, cast: newCast };
                        return {
                            ...prev,
                            cast: newCast,
                            user_edited: lockCastField(
                                prev.user_edited as Record<string, boolean> | undefined,
                                newCast[idx],
                                'vocal_cadence'
                            )
                        };
                    });
                },
                charKey
            );
        },
        [story, storyRef, openEditModal, commitVoiceEditUpdate]
    );

    const handleEditCharacterSeed = useCallback(
        (char: VoiceCastMember | string) => {
            const charName =
                typeof char === 'object' && char !== null
                    ? char.name || 'Character'
                    : String(char);
            const currentSeed = getDeterministicVoiceSeed(charName, storyRef.current || story);
            const charKey = `cast.${charName}.voice_seed`;
            openEditModal(
                `Voice seed of ${charName}`,
                String(currentSeed),
                (newValue) => {
                    const parsed = parseInt(String(newValue || '').replace(/[^0-9]/g, ''), 10);
                    if (!Number.isFinite(parsed) || parsed <= 0) {
                        showToastRef.current(NOT_A_SEED, 'warning');
                        return;
                    }
                    handleSetVoiceSeed(char, parsed);
                },
                charKey
            );
        },
        [story, storyRef, openEditModal, handleSetVoiceSeed]
    );

    const handleEditNarratorReferenceText = useCallback(() => {
        const currentRef = getVoiceReferenceTextForCharacter(
            'Narrator',
            storyRef.current || story
        );
        openEditModal(
            'What the narrator reads in the sample',
            currentRef,
            (newValue) => {
                const cleaned = sanitizeVoiceReferenceText(String(newValue || '').trim());
                if (!cleaned) {
                    showToastRef.current(NOTHING_TO_READ, 'warning');
                    return;
                }
                commitVoiceEditUpdate('Narrator', (prev) => ({
                    ...prev,
                    narrator_reference_text: cleaned,
                    user_edited: { ...(prev.user_edited || {}), narrator_reference_text: true }
                }));
            },
            'narrator_reference_text'
        );
    }, [story, storyRef, openEditModal, commitVoiceEditUpdate]);

    const handleResetNarratorReferenceText = useCallback(() => {
        commitVoiceEditUpdate('Narrator', (prev) => {
            const next = { ...prev };
            delete next.narrator_reference_text;
            if (next.user_edited && typeof next.user_edited === 'object') {
                const nextUE = { ...next.user_edited };
                delete nextUE.narrator_reference_text;
                next.user_edited = nextUE;
            }
            return next;
        });
    }, [commitVoiceEditUpdate]);

    const handleEditCharacterReferenceText = useCallback(
        (char: VoiceCastMember | string) => {
            const charName =
                typeof char === 'object' && char !== null
                    ? char.name || 'Character'
                    : String(char);
            const currentRef = getVoiceReferenceTextForCharacter(char, storyRef.current || story);
            const charKey = `cast.${charName}.reference_text`;
            openEditModal(
                `What ${charName} reads in the sample`,
                currentRef,
                (newValue) => {
                    const cleaned = sanitizeVoiceReferenceText(String(newValue || '').trim());
                    if (!cleaned) {
                        showToastRef.current(NOTHING_TO_READ, 'warning');
                        return;
                    }
                    commitVoiceEditUpdate(charName, (prev) => {
                        const newCast = [...(prev.cast || [])];
                        const idx = findCastIndexForChar(newCast, char);
                        if (idx === -1) return null;
                        newCast[idx] = {
                            ...newCast[idx],
                            reference_text: cleaned
                        };
                        return {
                            ...prev,
                            cast: newCast,
                            user_edited: lockCastField(
                                prev.user_edited as Record<string, boolean> | undefined,
                                newCast[idx],
                                'reference_text'
                            )
                        };
                    });
                },
                charKey
            );
        },
        [story, storyRef, openEditModal, commitVoiceEditUpdate]
    );

    const handleResetCharacterReferenceText = useCallback(
        (char: VoiceCastMember | string) => {
            const charName =
                typeof char === 'object' && char !== null
                    ? char.name || 'Character'
                    : String(char);
            commitVoiceEditUpdate(charName, (prev) => {
                const newCast = [...(prev.cast || [])];
                const idx = findCastIndexForChar(newCast, char);
                if (idx === -1) return null;
                const target = { ...newCast[idx] };
                const detailsRec = target.details as Record<string, unknown> | undefined;
                const interviewSrc = String(detailsRec?.deep_profile || '');
                const autoExtracted = extractPersonalizedReferenceTextFromInterview(interviewSrc);
                if (autoExtracted) {
                    target.reference_text = autoExtracted;
                } else {
                    delete target.reference_text;
                }
                newCast[idx] = target;
                const nextUserEdited = { ...(prev.user_edited || {}) };
                delete nextUserEdited[castLockKey(target, 'reference_text')];
                delete nextUserEdited[`cast.${charName}.reference_text`];
                delete nextUserEdited[`cast.${idx}.reference_text`];
                return {
                    ...prev,
                    cast: newCast,
                    user_edited: nextUserEdited
                };
            });
        },
        [commitVoiceEditUpdate]
    );

    return {
        handleSetVoiceSeed,
        handleEditNarratorVoiceProfile,
        handleEditNarratorSeed,
        handleEditCharacterVoiceProfile,
        handleEditCharacterSeed,
        handleEditNarratorReferenceText,
        handleResetNarratorReferenceText,
        handleEditCharacterReferenceText,
        handleResetCharacterReferenceText
    };
}
