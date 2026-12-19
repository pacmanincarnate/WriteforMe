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

/** Seed/profile/reference-text editor callbacks; dependency arrays verbatim. */
export function useVoiceProfileEditors({
    story,
    storyRef,
    openEditModal,
    showToastRef,
    commitVoiceEditUpdate
}: UseVoiceProfileEditorsParams) {
    const handleRerollCharacterSeed = useCallback(
        (char: VoiceCastMember | string) => {
            const charName =
                typeof char === 'object' && char !== null ? char.name || 'Character' : String(char);
            const newSeed = Math.floor(Math.random() * 900000) + 100000;
            const updated = commitVoiceEditUpdate(charName, (prev) => {
                const hasCast = Array.isArray(prev.cast) && prev.cast.length > 0;
                const baseList = hasCast
                    ? prev.cast || []
                    : Array.isArray(prev.characters)
                      ? prev.characters
                      : [];
                const newCast = [...baseList];
                const idx = findCastIndexForChar(newCast, char);
                if (idx === -1) return null;
                newCast[idx] = { ...newCast[idx], voice_seed: newSeed };
                return hasCast
                    ? { ...prev, cast: newCast }
                    : { ...prev, cast: newCast, characters: newCast };
            });
            if (updated) {
                showToastRef.current(`Re-rolled voice seed for ${charName}: #${newSeed}`, 'info');
            }
        },
        [commitVoiceEditUpdate]
    );

    const handleRerollNarratorSeed = useCallback(() => {
        const newSeed = Math.floor(Math.random() * 900000) + 100000;
        commitVoiceEditUpdate('Narrator', (prev) => ({
            ...prev,
            narrator_voice_seed: newSeed,
            user_edited: { ...(prev.user_edited || {}), narrator_voice_seed: true }
        }));
        showToastRef.current(`Re-rolled Narrator voice seed: #${newSeed}`, 'info');
    }, [commitVoiceEditUpdate]);

    const handleEditNarratorVoiceProfile = useCallback(() => {
        const currentProfile = getVoiceDescriptionForCharacter(
            'Narrator',
            storyRef.current || story
        );
        openEditModal(
            'Narrator Voice Profile (Breeze 2 Instruct Prompt)',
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
                showToastRef.current('Updated Narrator voice profile', 'success');
            },
            'narrator_vocal_cadence'
        );
    }, [story, storyRef, openEditModal, commitVoiceEditUpdate]);

    const handleEditNarratorSeed = useCallback(() => {
        const currentSeed = getDeterministicVoiceSeed('Narrator', storyRef.current || story);
        openEditModal(
            'Narrator Deterministic Voice Seed (Integer)',
            String(currentSeed),
            (newValue) => {
                const parsed = parseInt(String(newValue || '').replace(/[^0-9]/g, ''), 10);
                if (!Number.isFinite(parsed) || parsed <= 0) {
                    showToastRef.current('Please enter a valid positive integer seed', 'warning');
                    return;
                }
                commitVoiceEditUpdate('Narrator', (prev) => ({
                    ...prev,
                    narrator_voice_seed: parsed,
                    user_edited: { ...(prev.user_edited || {}), narrator_voice_seed: true }
                }));
                showToastRef.current(`Updated Narrator voice seed: #${parsed}`, 'success');
            },
            'narrator_voice_seed'
        );
    }, [story, storyRef, openEditModal, commitVoiceEditUpdate]);

    const handleEditCharacterVoiceProfile = useCallback(
        (char: VoiceCastMember | string) => {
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
                `Voice Profile for ${charName} (Breeze 2 Instruct Prompt)`,
                currentProfile,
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
                            vocal_cadence: cleaned
                        };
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
                    showToastRef.current(`Updated voice profile for ${charName}`, 'success');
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
                `Deterministic Voice Seed for ${charName} (Integer)`,
                String(currentSeed),
                (newValue) => {
                    const parsed = parseInt(String(newValue || '').replace(/[^0-9]/g, ''), 10);
                    if (!Number.isFinite(parsed) || parsed <= 0) {
                        showToastRef.current(
                            'Please enter a valid positive integer seed',
                            'warning'
                        );
                        return;
                    }
                    commitVoiceEditUpdate(charName, (prev) => {
                        const hasCast = Array.isArray(prev.cast) && prev.cast.length > 0;
                        const baseList = hasCast
                            ? prev.cast || []
                            : Array.isArray(prev.characters)
                              ? prev.characters
                              : [];
                        const newCast = [...baseList];
                        const idx = findCastIndexForChar(newCast, char);
                        if (idx === -1) return null;
                        newCast[idx] = { ...newCast[idx], voice_seed: parsed };
                        return {
                            ...prev,
                            cast: newCast,
                            ...(hasCast ? {} : { characters: newCast }),
                            user_edited: {
                                ...(prev.user_edited || {}),
                                [charKey]: true
                            }
                        };
                    });
                    showToastRef.current(`Updated voice seed for ${charName}: #${parsed}`, 'success');
                },
                charKey
            );
        },
        [story, storyRef, openEditModal, commitVoiceEditUpdate]
    );

    const handleEditNarratorReferenceText = useCallback(() => {
        const currentRef = getVoiceReferenceTextForCharacter(
            'Narrator',
            storyRef.current || story
        );
        openEditModal(
            'Narrator Voice Reference Transcript (TTS Anchor)',
            currentRef,
            (newValue) => {
                const cleaned = sanitizeVoiceReferenceText(String(newValue || '').trim());
                if (!cleaned) {
                    showToastRef.current('Reference text cannot be empty', 'warning');
                    return;
                }
                commitVoiceEditUpdate('Narrator', (prev) => ({
                    ...prev,
                    narrator_reference_text: cleaned,
                    user_edited: { ...(prev.user_edited || {}), narrator_reference_text: true }
                }));
                showToastRef.current('Updated Narrator voice reference transcript', 'success');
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
        showToastRef.current(
            'Reset Narrator reference transcript to default (~17s passage)',
            'info'
        );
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
                `Voice Reference Transcript for ${charName} (TTS Anchor)`,
                currentRef,
                (newValue) => {
                    const cleaned = sanitizeVoiceReferenceText(String(newValue || '').trim());
                    if (!cleaned) {
                        showToastRef.current('Reference text cannot be empty', 'warning');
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
                    showToastRef.current(
                        `Updated voice reference transcript for ${charName}`,
                        'success'
                    );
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
            let hasExtractedInterview = false;
            commitVoiceEditUpdate(charName, (prev) => {
                const newCast = [...(prev.cast || [])];
                const idx = findCastIndexForChar(newCast, char);
                if (idx === -1) return null;
                const target = { ...newCast[idx] };
                const detailsRec = target.details as Record<string, unknown> | undefined;
                const interviewSrc = String(detailsRec?.deep_profile || '');
                const autoExtracted = extractPersonalizedReferenceTextFromInterview(interviewSrc);
                hasExtractedInterview = Boolean(autoExtracted);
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
            showToastRef.current(
                hasExtractedInterview
                    ? `Reset ${charName}'s reference transcript to interview excerpt`
                    : `Reset ${charName}'s reference transcript to default (~17s passage)`,
                'info'
            );
        },
        [commitVoiceEditUpdate]
    );

    return {
        handleRerollCharacterSeed,
        handleRerollNarratorSeed,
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
