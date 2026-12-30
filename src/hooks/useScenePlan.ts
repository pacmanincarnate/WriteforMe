/**
 * @module hooks/useScenePlan
 * Changes to the plan of the scene on its own page, and to how the people in it are.
 */

import { useMemo } from 'react';
import { buildKnownFacts } from '@/domain/continuity/beliefReport';
import {
    peopleInScene,
    planNamesOf,
    stateFields,
    type PersonInScene,
    type PlanFormField,
    type PlanNames,
    type PlannedScene
} from '@/domain/story';
import type { Story } from '@/types';

/** A menu row, not the whole fact. */
const FACT_LENGTH = 90;

const shortened = (text: string): string =>
    text.length > FACT_LENGTH ? `${text.slice(0, FACT_LENGTH).trimEnd()}…` : text;

export interface ScenePlanParams<TStory extends Story> {
    story: TStory;
    storyRef: { readonly current: TStory };
    sequence: number;
    scene: number;
    updateSceneBlueprint: (sequence: number, scene: number, patch: Record<string, unknown>) => void;
    updateCharacterStateForScene: (name: string, patch: Record<string, unknown>) => void;
    openForm: (form: {
        title: string;
        submitLabel?: string;
        fields: PlanFormField[];
        onSubmit: (values: Record<string, string>) => void;
    }) => unknown;
}

export interface ScenePlan {
    /** What threads, secrets, facts and people are called. */
    names: PlanNames;
    people: PersonInScene[];
    /** Is handed the stored plan, which may have changed since a form was opened. */
    change: (change: (plan: PlannedScene) => Partial<PlannedScene>) => void;
    /** Opens the form with how someone is. */
    editPerson: (index: number) => void;
}

export function useScenePlan<TStory extends Story>(params: ScenePlanParams<TStory>): ScenePlan {
    const { story, storyRef, sequence, scene, updateSceneBlueprint, updateCharacterStateForScene } = params;
    const stored = story.scenes?.[`${sequence}`]?.[scene];

    const names = useMemo((): PlanNames => {
        const at = `${story.sequences?.[sequence]?.number || sequence + 1}.${scene + 1}`;
        const facts = buildKnownFacts(story, { at })
            // A secret is on the list by its title, and what holds someone back is not a discovery.
            .filter((fact) => !fact.secretId && !fact.isFromArc)
            .map(({ id, text }) => ({ id, text: shortened(text) }));
        return { ...planNamesOf(story), facts };
    }, [story, sequence, scene]);

    const people = useMemo(
        () => (stored ? peopleInScene(story, stored, story.beats?.[`${sequence}-${scene}`] as never) : []),
        [story, stored, sequence, scene]
    );

    return {
        names,
        people,
        change: (change) => {
            const latest = storyRef.current.scenes?.[`${sequence}`]?.[scene];
            if (latest) updateSceneBlueprint(sequence, scene, change(latest));
        },
        editPerson: (index) => {
            const person = people[index];
            if (!person) return;
            params.openForm({
                title: person.name,
                submitLabel: 'Save',
                fields: stateFields(person.state),
                onSubmit: (values) => updateCharacterStateForScene(person.name, values)
            });
        }
    };
}
