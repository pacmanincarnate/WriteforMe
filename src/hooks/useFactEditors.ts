/**
 * @module hooks/useFactEditors
 * The forms behind "Secrets and beliefs": a fact, what someone thinks of it, and a secret. The
 * stored changes are pure functions in `@/domain/continuity`; codes and ids show in inspector mode.
 */

import {
    BEFORE_THE_STORY,
    READER_ID,
    TRUTHS,
    beliefSource,
    buildSecretReports,
    castChoices,
    deleteProposition,
    holderName,
    saveBelief,
    saveProposition,
    saveSecret,
    sceneChoices,
    sourceChoices,
    stanceChoice,
    stanceChoices,
    storedSource,
    storedStance,
    type ContinuityStoryState,
    type FactHolders,
    type KnownFact,
    type MenuChoice,
    type SecretReport
} from '@/domain/continuity';

export interface FactForm {
    title: string;
    subtitle?: string;
    submitLabel?: string;
    /** Shown far left, away from Save. */
    removeLabel?: string;
    onRemove?: () => void;
    fields: Array<{
        key: string;
        label: string;
        type?: string;
        rows?: number;
        required?: boolean;
        defaultValue?: string;
        options?: MenuChoice[];
    }>;
    onSubmit: (values: Record<string, string>) => void;
}

export interface UseFactEditorsParams {
    story: ContinuityStoryState;
    changeStory: (change: (story: ContinuityStoryState) => ContinuityStoryState) => void;
    openForm: (form: FactForm) => unknown;
    requestConfirm: (options: {
        title: string;
        message: string;
        confirmLabel?: string;
        danger?: boolean;
        onConfirm: () => void;
    }) => unknown;
    isInspectorMode: boolean;
}

export interface FactEditors {
    addFact: (scene: string) => void;
    /** The truth or the cover of a secret opens that secret. */
    editFact: (known: KnownFact) => void;
    /** For someone in a group that thinks the same, or without a group for anyone. */
    editBelief: (known: KnownFact, scene: string, holders?: FactHolders) => void;
    editSecret: (secret: SecretReport) => void;
}

const NEVER = '';

/** A stored value the menu does not know stays pickable, so opening a form never changes it. */
const withStored = (options: MenuChoice[], stored: string): MenuChoice[] =>
    options.some(({ value }) => value === stored) ? options : [...options, { value: stored, label: stored }];

export function useFactEditors({
    story,
    changeStory,
    openForm,
    requestConfirm,
    isInspectorMode
}: UseFactEditorsParams): FactEditors {
    const cast = castChoices(story);

    const openFact = (scene: string, known?: KnownFact): void => {
        const fact = known?.fact;
        const from = fact?.world_valid_from_scene || scene;
        const until = fact?.world_valid_to_scene || NEVER;
        openForm({
            title: known ? 'Edit fact' : 'New fact',
            fields: [
                { key: 'claim_text', label: 'Fact', type: 'textarea', required: true, defaultValue: known?.text || '' },
                {
                    key: 'objective_truth',
                    label: 'Is it true?',
                    type: 'select',
                    options: TRUTHS,
                    defaultValue: fact?.objective_truth || 'TRUE'
                },
                {
                    key: 'world_valid_from_scene',
                    label: 'From',
                    type: 'select',
                    options: withStored(sceneChoices(story), from),
                    defaultValue: from
                },
                {
                    key: 'world_valid_to_scene',
                    label: 'Until',
                    type: 'select',
                    options: withStored(
                        [{ value: NEVER, label: 'The end of the story' }, ...sceneChoices(story).slice(1)],
                        until
                    ),
                    defaultValue: until
                },
                ...(isInspectorMode
                    ? ['subject_id', 'predicate', 'object_id'].map((key) => ({
                          key,
                          label: key,
                          defaultValue: String(fact?.[key as 'subject_id'] || '')
                      }))
                    : [])
            ],
            ...(known && {
                removeLabel: 'Delete',
                onRemove: () =>
                    requestConfirm({
                        title: 'Delete this fact?',
                        message: `“${known.text}” goes, with everything anyone thinks about it.`,
                        confirmLabel: 'Delete',
                        danger: true,
                        onConfirm: () => changeStory((prev) => deleteProposition(prev, known.id))
                    })
            }),
            onSubmit: (values) => changeStory((prev) => saveProposition(prev, { ...fact, ...values }))
        });
    };

    const editBelief: FactEditors['editBelief'] = (known, scene, holders) => {
        const first = holders?.people[0].belief;
        const stance = first ? stanceChoice(first) : 'BELIEVES_TRUE';
        const source = (first && beliefSource(first)) || 'DIRECT_OBSERVATION';
        const since = first?.acquired_at_scene || scene;
        const thinks = new Map(
            known.holders.flatMap((group) => group.people.map(({ belief }) => [belief.holder_id, group.stanceOfOne]))
        );
        const people: MenuChoice[] = holders
            ? holders.people.map(({ name, belief }) => ({ value: belief.holder_id, label: name }))
            : [...cast, { value: READER_ID, label: 'The reader' }].map(({ value, label }) => ({
                  value,
                  label: thinks.has(value) ? `${label} (now ${thinks.get(value)})` : label
              }));
        const who = holders ? people[0] : people.find(({ value }) => !thinks.has(value)) || people[0];
        const isOnePerson = holders?.people.length === 1;
        openForm({
            title: isOnePerson ? `What ${holderName(who.value, story).replace(/^The /, 'the ')} thinks` : 'Who thinks what',
            subtitle: known.text,
            fields: [
                ...(isOnePerson
                    ? []
                    : [{ key: 'holder_id', label: 'Who', type: 'select', options: people, defaultValue: who.value }]),
                {
                    key: 'stance',
                    label: 'What they think',
                    type: 'select',
                    options: withStored(stanceChoices(known.fact.objective_truth), stance),
                    defaultValue: stance
                },
                {
                    key: 'source',
                    label: 'How they know',
                    type: 'select',
                    options: sourceChoices(story, source),
                    defaultValue: source
                },
                {
                    key: 'acquired_at_scene',
                    label: 'Since',
                    type: 'select',
                    options: withStored(sceneChoices(story), since),
                    defaultValue: since
                }
            ],
            onSubmit: ({ holder_id = who.value, stance: picked, source: from, acquired_at_scene }) => {
                const edited = holders?.people.find(({ belief }) => belief.holder_id === holder_id)?.belief;
                const thought = edited && picked === stance ? edited : storedStance(picked);
                changeStory((prev) =>
                    saveBelief(
                        prev,
                        {
                            holder_id,
                            proposition_id: known.id,
                            stance: thought.stance,
                            confidence: thought.confidence,
                            acquired_at_scene,
                            ...storedSource(from)
                        },
                        edited
                    )
                );
            }
        });
    };

    const editSecret: FactEditors['editSecret'] = (secret) =>
        openForm({
            title: 'Edit secret',
            fields: [
                { key: 'title', label: 'Title', required: true, defaultValue: secret.title },
                { key: 'truth', label: 'The truth', type: 'textarea', rows: 4, required: true, defaultValue: secret.truth },
                {
                    key: 'cover',
                    label: 'What people believe instead',
                    type: 'textarea',
                    rows: 3,
                    defaultValue: secret.cover
                }
            ],
            onSubmit: ({ title, truth, cover }) =>
                changeStory((prev) => saveSecret(prev, secret.index, { title, truth, cover }))
        });

    return {
        addFact: (scene) => openFact(scene),
        editFact: (known) => {
            const secret = known.secretId && buildSecretReports(story).find(({ id }) => id === known.secretId);
            if (secret) editSecret(secret);
            else openFact(BEFORE_THE_STORY, known);
        },
        editBelief,
        editSecret
    };
}
