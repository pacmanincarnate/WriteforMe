/**
 * @module domain/story/outlinePlan
 * The plan of an act or a sequence, part by part. The Outline and Scenes draw whatever is listed
 * here, so a new planned field needs one entry in `ACT_PLAN` or `SEQUENCE_PLAN`.
 */

import { OUTLINE_LABELS, THREAD_COST_LABEL } from '@/config/storyFieldLabels';
import type { Act, ActRelationshipShift, ActSetupPayoffItem, Sequence } from '@/types';
import { namedThreads, readablePlan, threadChoices, threadRefs } from './planText';
import {
    listPart,
    long,
    note,
    relationshipPart,
    select,
    selectThread,
    str,
    subjectName,
    textPart,
    type PlanFormField,
    type PlanListPart,
    type PlanNames,
    type PlanPart
} from './planParts';

type Values = Record<string, string>;

/** What the outline reads and changes of an act and of a sequence. */
export type PlannedAct = Partial<
    Pick<
        Act,
        | 'number'
        | 'title'
        | 'description'
        | 'act_mandate'
        | 'opposition_and_counterpressure'
        | 'world_building_developments'
        | 'knots'
        | 'setups_and_payoffs'
        | 'relationship_shifts'
        | 'act_end_handoff'
    >
>;
export type PlannedSequence = Partial<
    Pick<
        Sequence,
        | 'number'
        | 'title'
        | 'tactical_question'
        | 'dramatic_question'
        | 'description'
        | 'summary'
        | 'canonical_locations'
        | 'opposition_move'
        | 'four_corner_movement'
        | 'thread_storylines'
        | 'setups_and_payoffs'
        | 'relationship_shifts'
    >
>;

const setups = <P extends { setups_and_payoffs?: ActSetupPayoffItem[] }>(): PlanListPart<P> =>
    listPart<P, ActSetupPayoffItem>({
        label: OUTLINE_LABELS.setups,
        noun: 'setup or payoff',
        get: (plan) => plan.setups_and_payoffs,
        set: (_, items) => ({ setups_and_payoffs: items }) as Partial<P>,
        show: (item, names) => {
            const subject = subjectName(str(item.target_id), names);
            const kind = item.kind === 'payoff' ? 'Payoff' : 'Setup';
            return {
                heading: subject ? `${kind}: ${subject}` : kind,
                text: str(item.detail),
                notes: [
                    ...note('What it looks like', item.benign_cover),
                    ...note('The surprise', item.expectation_vs_reality)
                ]
            };
        },
        fields: (item, names) => [
            select(
                'kind',
                'Kind',
                [
                    { value: 'plant', label: 'Setup' },
                    { value: 'payoff', label: 'Payoff' }
                ],
                item.kind || 'plant'
            ),
            select(
                'target_id',
                'About',
                [
                    { value: '', label: 'Nothing in particular' },
                    ...names.secrets.map(({ id, title }) => ({ value: id, label: title })),
                    ...threadChoices(names.threads)
                ],
                str(item.target_id),
                'No longer in the story'
            ),
            long('detail', 'What happens', item.detail, true),
            long('benign_cover', 'What it looks like', item.benign_cover),
            long('expectation_vs_reality', 'The surprise', item.expectation_vs_reality)
        ],
        save: (values, item) => ({
            ...item,
            kind: values.kind === 'payoff' ? 'payoff' : 'plant',
            target_id: values.target_id,
            detail: values.detail,
            benign_cover: values.benign_cover,
            expectation_vs_reality: values.expectation_vs_reality
        })
    });

const relationships = <P extends { relationship_shifts?: ActRelationshipShift[] }>(): PlanListPart<P> =>
    relationshipPart<P, ActRelationshipShift>({
        get: (plan) => plan.relationship_shifts,
        set: (_, items) => ({ relationship_shifts: items }) as Partial<P>,
        state: 'target_dynamic',
        cause: 'catalyst'
    });

export const ACT_PLAN: ReadonlyArray<PlanPart<PlannedAct>> = [
    textPart(OUTLINE_LABELS.opposition, 'opposition_and_counterpressure'),
    textPart(OUTLINE_LABELS.world, 'world_building_developments'),
    listPart({
        label: OUTLINE_LABELS.collisions,
        noun: 'collision',
        needs: 'threads',
        get: (act) => act.knots,
        set: (_, knots) => ({ knots }),
        show: (knot, names) => ({
            heading: namedThreads(str(knot.threads_involved), names.threads, ' and '),
            text: str(knot.collision) || str(knot.description),
            notes: note('What it costs', str(knot.irreversible_cost) || knot.interaction)
        }),
        fields: (knot, names, isNew) => {
            const [first = '', second = ''] = threadRefs(knot.threads_involved, names.threads);
            return [
                selectThread('first', 'Thread', first, names, isNew),
                select(
                    'second',
                    'Collides with',
                    [{ value: '', label: 'No other thread' }, ...threadChoices(names.threads)],
                    second,
                    namedThreads(second, names.threads)
                ),
                long('collision', 'What happens', str(knot.collision) || knot.description, true),
                long('irreversible_cost', 'What it costs', str(knot.irreversible_cost) || knot.interaction)
            ];
        },
        // A form names two threads; a collision of three keeps its third.
        save: (values, knot) => ({
            threads_involved: [
                ...new Set([values.first, values.second, ...threadRefs(knot.threads_involved, []).slice(2)])
            ]
                .filter(Boolean)
                .join(', '),
            collision: values.collision,
            irreversible_cost: values.irreversible_cost
        })
    }),
    setups(),
    relationships(),
    {
        kind: 'text',
        label: OUTLINE_LABELS.noReturn,
        isWide: true,
        read: (act) => act.act_end_handoff?.point_of_no_return,
        change: (act, text) => ({
            act_end_handoff: {
                point_of_no_return: text,
                thread_positions: act.act_end_handoff?.thread_positions || []
            }
        })
    },
    listPart({
        label: OUTLINE_LABELS.threadsAtEnd,
        noun: 'thread',
        needs: 'threads',
        get: (act) => act.act_end_handoff?.thread_positions,
        set: (act, thread_positions) => ({
            act_end_handoff: {
                point_of_no_return: act.act_end_handoff?.point_of_no_return || '',
                thread_positions
            }
        }),
        show: (position, names) => ({
            heading: namedThreads(str(position.thread_id), names.threads),
            text: str(position.state),
            notes: []
        }),
        fields: (position, names, isNew) => [
            selectThread('thread_id', 'Thread', str(position.thread_id), names, isNew),
            long('state', 'Where it ends up', position.state, true)
        ],
        save: (values) => ({ thread_id: values.thread_id, state: values.state })
    })
];

const places = (sequence: PlannedSequence): string[] =>
    (Array.isArray(sequence.canonical_locations) ? sequence.canonical_locations : [])
        .map(str)
        .filter(Boolean);

export const SEQUENCE_PLAN: ReadonlyArray<PlanPart<PlannedSequence>> = [
    textPart(OUTLINE_LABELS.places, 'canonical_locations', {
        read: (sequence) => (sequence.canonical_locations ? places(sequence).join(' · ') : undefined),
        draft: (sequence) => places(sequence).join('\n'),
        change: (_, text) => ({ canonical_locations: text.split('\n').map(str).filter(Boolean) })
    }),
    textPart(OUTLINE_LABELS.opposition, 'opposition_move'),
    textPart(OUTLINE_LABELS.test, 'four_corner_movement', { isWide: true }),
    listPart({
        label: OUTLINE_LABELS.threads,
        noun: 'thread',
        needs: 'threads',
        get: (sequence) => sequence.thread_storylines,
        set: (_, thread_storylines) => ({ thread_storylines }),
        show: (storyline, names) => ({
            heading: namedThreads(str(storyline.thread_id), names.threads),
            text: str(storyline.storyline_advancement),
            notes: note(THREAD_COST_LABEL, storyline.weaving_interaction)
        }),
        fields: (storyline, names, isNew) => [
            selectThread('thread_id', 'Thread', str(storyline.thread_id), names, isNew),
            long('storyline_advancement', 'What happens', storyline.storyline_advancement, true),
            long('weaving_interaction', THREAD_COST_LABEL, storyline.weaving_interaction)
        ],
        save: (values) => ({
            thread_id: values.thread_id,
            storyline_advancement: values.storyline_advancement,
            weaving_interaction: values.weaving_interaction
        })
    }),
    setups(),
    relationships()
];

const editedText = (text: string, names: PlanNames): PlanFormField => ({
    ...long('description', OUTLINE_LABELS.description, readablePlan(text, names.threads)),
    rows: 10
});

/** The form behind an act's one pencil: its title and its text. */
export const actFields = (act: PlannedAct, names: PlanNames): PlanFormField[] => [
    { key: 'title', label: OUTLINE_LABELS.title, required: true, defaultValue: str(act.title) },
    editedText(actText(act), names)
];

export const actChange = (values: Values): PlannedAct => ({
    title: str(values.title),
    description: str(values.description),
    act_mandate: str(values.description)
});

export const actText = (act: PlannedAct): string => str(act.description) || str(act.act_mandate);

/** The form behind a sequence's one pencil: what the card itself shows. */
export function sequenceFields(sequence: PlannedSequence, names: PlanNames): PlanFormField[] {
    return [
        {
            key: 'title',
            label: OUTLINE_LABELS.title,
            required: true,
            defaultValue: str(sequence.title)
        },
        long('question', OUTLINE_LABELS.question, sequenceQuestion(sequence)),
        editedText(sequenceText(sequence), names)
    ];
}

export function sequenceChange(values: Values): PlannedSequence {
    return {
        title: str(values.title),
        tactical_question: str(values.question),
        dramatic_question: str(values.question),
        description: str(values.description),
        summary: str(values.description)
    };
}

export const sequenceQuestion = (sequence: PlannedSequence): string =>
    str(sequence.tactical_question) || str(sequence.dramatic_question);

export const sequenceText = (sequence: PlannedSequence): string =>
    str(sequence.description) || str(sequence.summary);

