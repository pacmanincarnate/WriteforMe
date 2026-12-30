/**
 * @module config/castPresets
 * The short, repeatable words about a character: story roles, and the parts in the dilemma that
 * the story turns on (in the prompts: the Four-Corner Web).
 */

export interface ChoiceOption {
    value: string;
    label: string;
    /** What picking it means, for a list whose words do not say enough on their own. */
    hint?: string;
}

/** Suggested story roles. A role is free text: these keep a cast consistent, they do not limit it. */
export const STORY_ROLE_PRESETS: ChoiceOption[] = [
    'Protagonist',
    'Ensemble Main',
    'Antagonist',
    'Love Interest',
    'Mentor',
    'Foil',
    'Confidant',
    'Supporting',
    'Side',
    'Minor'
].map((role) => ({ value: role, label: role }));

/** The parts in the dilemma. The pipeline reads these exact values, so this list is closed. */
export const CORNER_ROLE_OPTIONS: ChoiceOption[] = [
    { value: 'MAIN_CHARACTER', label: 'Main character', hint: 'the dilemma is theirs' },
    { value: 'THE_CHALLENGER', label: 'The challenger', hint: 'lives another way, and it looks good' },
    { value: 'THE_COMFORTER', label: 'The comforter', hint: 'says there is no need to change' },
    { value: 'THE_WARNING', label: 'The warning', hint: 'what the main character could become' },
    { value: 'SUPPORTING', label: 'Supporting', hint: 'takes no part in it' }
];

/** What there is to say about each part, in the order it is read. */
export const CORNER_ROLE_FIELDS = {
    MAIN_CHARACTER: ['why_it_makes_sense', 'what_it_costs_them'],
    THE_CHALLENGER: ['way_of_living', 'why_it_is_appealing'],
    THE_COMFORTER: ['shared_outlook', 'why_they_are_tempting', 'the_hidden_trap'],
    THE_WARNING: ['how_they_ended_up', 'human_sympathy', 'the_wake_up_call']
} as const;

/** The label for a stored corner role; an unknown value is shown as written. */
export function cornerRoleLabel(value: string | null | undefined): string {
    if (!value) return '';
    return (
        CORNER_ROLE_OPTIONS.find((option) => option.value === value)?.label ||
        value.replace(/_/g, ' ')
    );
}

/** The story role a new character gets from their corner when none is typed. */
export const CORNER_DEFAULT_STORY_ROLE: Record<string, string> = {
    MAIN_CHARACTER: 'Protagonist',
    THE_CHALLENGER: 'Foil',
    THE_COMFORTER: 'Confidant',
    THE_WARNING: 'Opponent',
    SUPPORTING: 'Supporting'
};
