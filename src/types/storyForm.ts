/**
 * A story's shape: its acts and, inside them, its sequences in reading order. Every part of
 * the app that needs to know how many acts or sequences a story has, which act a sequence
 * belongs to, or which sequence carries the midpoint reads it from here, through
 * `formOf(story)` in `src/domain/story/form.ts`. See `docs/STORY_FORMS.md`.
 */

/** What a sequence does for the whole story. Code asks for a role, never for a number. */
export type FormSequenceRole =
    | 'status_quo'
    | 'inciting'
    | 'lock_in'
    | 'midpoint'
    | 'low_point'
    | 'climax'
    | 'resolution';

export interface FormSequence {
    /** 1-based across the whole story, in reading order. */
    number: number;
    /** The beat's name. */
    title: string;
    /** What the sequence must do. Shown to the planners. */
    function: string;
    /** One line on how to deliver it. Shown to the planners after the function. */
    guidance?: string;
    /** One plain line for the writer, shown where a form is picked in place of the guidance. */
    summary?: string;
    role?: FormSequenceRole;
    /** Share of the story's length. The shares of a form add up to 1. */
    weight: number;
    /** The writer's own words for this beat: a fixed point the planners must deliver. */
    pinned?: string;
    /** Planners may not rewrite this sequence. */
    locked?: boolean;
}

export interface FormAct {
    /** 1-based. */
    number: number;
    title: string;
    /** A shorter name for the writer, shown where a form is picked in place of the title. */
    label?: string;
    /** What the act must do. */
    function: string;
    sequences: FormSequence[];
}

export interface StoryForm {
    /** A bank id, or `custom` once the writer has changed the shape by hand. */
    id: string;
    name: string;
    version: 1;
    chosen_by: 'writer' | 'model' | 'default';
    /** Why the model picked this form, when it did. */
    reason?: string;
    /** One or two lines on what the form is good for. Shown where a form is picked. */
    description?: string;
    /** What the planners must know about this form that its beats do not say. */
    planner_note?: string;
    /**
     * `plain` for a form that is not built on rising conflict. The conflict craft guides are
     * left out and each scene is given its beat's own function instead.
     */
    craft?: 'plain';
    acts: FormAct[];
}
