/**
 * @module components/cards/CharacterFacts
 * The short facts about someone, on the Profile tab, each changed where it is read.
 */

import {
    CORNER_ROLE_OPTIONS,
    STORY_ROLE_PRESETS,
    cornerRoleLabel,
    type ChoiceOption
} from '@/config/castPresets';
import { CHARACTER_LABELS } from '@/config/storyFieldLabels';
import { deadMarkOf, storySaysDead, type DeadMark } from '@/domain/continuity/deadCharacters';
import { InlineChoiceField } from '../common/InlineChoiceField';
import type { CharacterCardCharacter } from './CharacterCard';

export interface CharacterFactsProps {
    character: CharacterCardCharacter;
    story?: Record<string, unknown>;
    /** Saves a fact, or returns why it cannot be. Without it they are read-only. */
    onEditInline?: (fieldPath: string, value: string) => string | void;
    /** Overrules what the story says about them being dead. */
    onMark?: (mark: DeadMark) => void;
}

interface Fact {
    label: string;
    value: string;
    shown: string;
    placeholder?: string;
    options?: ChoiceOption[];
    /** Only what is in the list. */
    isClosed?: boolean;
    save?: (value: string) => void;
}

const ALIVE_OR_DEAD = 'Alive or dead';

function aliveOrDead({ character, story = {}, onMark }: CharacterFactsProps): Fact {
    const options: ChoiceOption[] = [
        {
            value: 'story',
            label: storySaysDead(story, character) ? 'Dead in the story' : 'Alive in the story',
            hint: 'follows what the scenes say'
        },
        { value: 'alive', label: 'Alive', hint: 'whatever the scenes say' },
        {
            value: 'dead',
            label: 'Dead',
            hint: 'new scenes keep them dead, except in a flashback or as a ghost'
        }
    ];
    const value = deadMarkOf(character);
    return {
        label: ALIVE_OR_DEAD,
        value,
        shown: options.find((option) => option.value === value)?.label || '',
        options,
        isClosed: true,
        save: (next) => onMark?.(next as DeadMark)
    };
}

export function CharacterFacts(props: CharacterFactsProps) {
    const { character, onEditInline, onMark } = props;
    const saves = (field: string) => onEditInline && ((value: string) => onEditInline(field, value));
    const aliases = (character.aliases || []).join(', ');
    const facts: Fact[] = [
        {
            label: CHARACTER_LABELS.role,
            value: character.role || '',
            shown: character.role || '',
            placeholder: 'Protagonist, mentor, chief engineer',
            options: STORY_ROLE_PRESETS,
            save: saves('role')
        },
        {
            label: CHARACTER_LABELS.corner_role,
            value: character.corner_role || '',
            shown: cornerRoleLabel(character.corner_role),
            placeholder: 'None',
            options: CORNER_ROLE_OPTIONS,
            isClosed: true,
            save: saves('corner_role')
        },
        {
            label: CHARACTER_LABELS.aliases,
            value: aliases,
            shown: aliases,
            placeholder: 'Add a name',
            save: saves('aliases')
        },
        ...(onMark ? [aliveOrDead(props)] : [])
    ].filter((fact) => fact.shown || fact.save);
    if (facts.length === 0) return null;
    return (
        <dl className="grid sm:grid-cols-[auto_minmax(0,1fr)] gap-x-5 items-center text-sm">
            {facts.map(({ label, value, shown, placeholder, options, isClosed, save }) => (
                <div key={label} className="contents">
                    <dt className="font-semibold text-ink-500 max-sm:pt-1">{label}</dt>
                    <dd className="min-w-0 flex items-center min-h-11 sm:min-h-9 text-ink-900">
                        {save ? (
                            <InlineChoiceField
                                label={label}
                                value={value}
                                placeholder={placeholder}
                                options={options}
                                allowCustom={!isClosed}
                                allowEmpty={!options}
                                onCommit={save}
                                className="max-sm:min-h-11"
                            />
                        ) : (
                            shown
                        )}
                    </dd>
                </div>
            ))}
        </dl>
    );
}
