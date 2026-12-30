/**
 * @module hooks/useCastFieldEditor
 * Saves one field of a character, or says why not: a name can be taken. The sample of a voice comes from the interview, so a new
 * interview gives a new sample, unless the author has written that themselves.
 */

import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { extractPersonalizedReferenceTextFromInterview, type VoiceCastMember } from '@/domain/audio';
import { castNameTaken, editCastField, isCastFieldLocked, proseStillSays } from '@/domain/cast';
import { findCastIndexForChar } from './speakerAliasResolver';
import type { AudioStoryRecord, UseVoiceManagementResult } from './voiceManagementTypes';

export interface UseCastFieldEditorParams {
    storyRef: MutableRefObject<AudioStoryRecord | null>;
    setStory: Dispatch<SetStateAction<AudioStoryRecord | null>>;
    commitVoiceEditUpdate: UseVoiceManagementResult['commitVoiceEditUpdate'];
    showToast: (message: string, type?: string) => void;
}

export function useCastFieldEditor({
    storyRef,
    setStory,
    commitVoiceEditUpdate,
    showToast
}: UseCastFieldEditorParams): (
    member: VoiceCastMember,
    index: number,
    field: string,
    value: string
) => string | void {
    return (member, index, field, value) => {
        const open = storyRef.current || {};
        const taken = field === 'name' && castNameTaken(open, index, value);
        if (taken === value) return 'Already in the cast';
        if (taken) return `${taken} goes by that name`;
        if (field === 'name' && proseStillSays(open, member.name || '', value)) {
            showToast(`The written scenes still call them “${member.name}”`, 'info');
        }
        const edited = (story: AudioStoryRecord): AudioStoryRecord => {
            const found = findCastIndexForChar(story.cast || [], member);
            return editCastField(
                story as never,
                found === -1 ? index : found,
                field,
                value
            ) as AudioStoryRecord;
        };
        const sample =
            field === 'details.deep_profile' ? extractPersonalizedReferenceTextFromInterview(value) : '';
        const lockedStory = storyRef.current as Parameters<typeof isCastFieldLocked>[0];
        if (sample && !isCastFieldLocked(lockedStory, member as never, 'reference_text', index)) {
            commitVoiceEditUpdate(member, (story) => {
                const next = edited(story);
                const found = findCastIndexForChar(next.cast || [], member);
                const cast = (next.cast || []).map((one, i) =>
                    i === (found === -1 ? index : found) ? { ...one, reference_text: sample } : one
                );
                return { ...next, cast };
            });
            return;
        }
        setStory((story) => {
            if (!story) return story;
            const next = edited(story);
            storyRef.current = next;
            return next;
        });
    };
}
