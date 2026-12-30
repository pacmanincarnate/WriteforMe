/**
 * @module domain/cast/editCastField
 * One field of a character, as the author changed it. A field the author has written is locked, so
 * no later step writes over it.
 */

import type { CastMember } from '@/types';
import { lockCastField } from './castFieldLocks';
import { renameCastMember } from './castRecords';
import { castTextToStore } from './castText';
import { withShortRole } from './role';

interface CastStory {
    cast?: Array<{ name?: string }>;
    prose?: unknown;
    user_edited?: Record<string, boolean | undefined>;
}

const toNames = (value: string): string[] =>
    Array.from(
        new Set(
            value
                .split(',')
                .map((name) => name.trim())
                .filter(Boolean)
        )
    );

/** The details with one text rewritten. What the scenes had added to it is now part of the text. */
function withDetail(details: Record<string, unknown>, field: string, value: string): Record<string, unknown> {
    if (field === 'history') {
        return { ...details, history: castTextToStore(value, details.history), history_entries: [] };
    }
    if (field === 'story_events') {
        return {
            ...details,
            story_events: castTextToStore(value, details.story_events),
            story_event_entries: [],
            story_events_digest: undefined
        };
    }
    return { ...details, [field]: value };
}

/** `field` is the stored one, `details.history` for one of the details. */
export function editCastField<S extends CastStory>(story: S, index: number, field: string, value: string): S {
    const cast = [...(story.cast || [])];
    if (!cast[index]) return story;
    if (field === 'name') return renameCastMember(story, index, value);
    let member: Record<string, unknown> = { ...cast[index] };
    let locks = story.user_edited;
    // Going back to the start of the story also brings back what the author said before it began.
    const isBeforeProse = Object.keys(story.prose || {}).length === 0;

    if (field.startsWith('details.')) {
        const details = (member.details as Record<string, unknown>) || {};
        member.details = withDetail(details, field.slice('details.'.length), value);
    } else if (field === 'aliases') {
        member.aliases = toNames(value);
        if (isBeforeProse) member.initial_aliases = toNames(value);
    } else {
        member[field] = value;
        if (field === 'core_desire' && isBeforeProse) member.initial_core_desire = value;
        if (field === 'core_desire' || field === 'core_flaw') {
            locks = lockCastField(locks as Record<string, boolean>, member as unknown as CastMember, field);
        }
        if (field === 'role') member = withShortRole(member);
    }
    cast[index] = member;
    return { ...story, cast, ...(locks && { user_edited: locks }) };
}
