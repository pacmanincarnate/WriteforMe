/**
 * @module domain/story/creation
 * How far the creation of a story has come: the cast and world, the interviews, the story arc.
 * While `unfinished_creation` is on the story, something of it is still to be made.
 */

import type { CastMember, UnfinishedCreation } from '@/types';

interface CreatedStory {
    acts?: unknown[];
    cast?: Array<Partial<Pick<CastMember, 'id' | 'name'>>>;
    character_arcs?: unknown[];
    core_thematic_argument?: string;
    lore?: unknown[];
    starting_value_state?: string;
    unfinished_creation?: UnfinishedCreation;
    world_primer?: string | null;
}

/** What a character is listed under in `unfinished_creation.interviewed`: a name can change. */
export const creationKey = (member: Partial<Pick<CastMember, 'id' | 'name'>>): string =>
    member.id || member.name || '';

export const isArcPlanned = (story: CreatedStory): boolean =>
    Boolean(story.core_thematic_argument || story.starting_value_state || story.character_arcs?.length);

/** Stopped, or ended by an error, after the cast was there. With acts the author has gone on without it. */
export const isCreationUnfinished = (story: CreatedStory): boolean =>
    Boolean(story.unfinished_creation) && !story.acts?.length;

export interface CreationStep {
    label: string;
    isDone: boolean;
}

/** What is made before the outline, in order. */
export function creationSteps(story: CreatedStory): CreationStep[] {
    const cast = story.cast || [];
    const facts = story.unfinished_creation;
    const interviewed = cast.filter((member) => facts?.interviewed.includes(creationKey(member))).length;
    const hasNotes = Boolean(story.world_primer || story.lore?.length);
    return [
        ...(hasNotes ? [{ label: 'World notes read', isDone: Boolean(story.world_primer || facts) }] : []),
        { label: 'Cast and world', isDone: Boolean(facts) },
        {
            label: facts ? `Interviews, ${interviewed} of ${cast.length}` : 'Interviews',
            isDone: Boolean(facts) && interviewed >= cast.length
        },
        { label: 'Story arc', isDone: Boolean(facts) && isArcPlanned(story) }
    ];
}
