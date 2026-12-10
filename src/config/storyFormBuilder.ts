/**
 * @module config/storyFormBuilder
 * Builds a whole StoryForm from compact act/beat literals, numbering sequences and
 * spreading each act's weight across its beats. Used by the story form bank files.
 */
import type { FormSequenceRole, StoryForm } from '@/types';

/** A beat: its name, one line on what it does, and its role if it has one. */
type Beat = [title: string, guidance: string, role?: FormSequenceRole];
/** An act: its name, what it must do, and its beats. */
type Act = [title: string, fn: string, beats: Beat[]];

export function form(
    id: string,
    name: string,
    description: string,
    acts: Act[],
    extras: Pick<StoryForm, 'planner_note' | 'craft'> = {}
): StoryForm {
    const total = acts.reduce((sum, act) => sum + act[2].length, 0);
    let number = 0;
    return {
        id,
        name,
        version: 1,
        chosen_by: 'writer',
        description,
        ...extras,
        acts: acts.map(([title, fn, beats], actIdx) => ({
            number: actIdx + 1,
            title,
            function: fn,
            sequences: beats.map(([beatTitle, guidance, role]) => {
                number += 1;
                return {
                    number,
                    title: beatTitle,
                    function: beatTitle,
                    guidance,
                    ...(role ? { role } : {}),
                    weight: 1 / total
                };
            })
        }))
    };
}
