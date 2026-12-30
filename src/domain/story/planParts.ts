/**
 * @module domain/story/planParts
 * What a plan is made of. An act, a sequence and a scene each list their parts with these
 * (`outlinePlan`, `scenePlan`); a part says how it reads and how a form changes it. Nothing here
 * shows a stored code: threads, secrets and people are named.
 */

import { OUTLINE_LABELS } from '@/config/storyFieldLabels';
import { namedThreads, threadChoices, type NamedThread } from './planText';

export interface PlanNames {
    threads: NamedThread[];
    secrets: Array<{ id: string; title: string }>;
    people: Array<{ id: string; name: string }>;
    /** What is known in the story by then, for a scene. */
    facts?: Array<{ id: string; text: string }>;
}

export interface PlanFormField {
    key: string;
    label: string;
    type?: 'text' | 'textarea' | 'select';
    rows?: number;
    required?: boolean;
    defaultValue?: string;
    options?: Array<{ value: string; label: string }>;
}

/** One entry of a list, as it is read. */
export interface PlanEntry {
    heading: string;
    text: string;
    notes: Array<{ label: string; text: string }>;
}

export interface PlanTextPart<P> {
    kind: 'text';
    label: string;
    read: (plan: P) => string | undefined;
    /** What the editor opens with, where that is not the text itself. */
    draft?: (plan: P) => string;
    /** Takes the whole row, not half of it. */
    isWide?: boolean;
    /** Drawn without text too: a plan without it is not one. */
    isKept?: boolean;
    change: (plan: P, text: string) => Partial<P>;
}

/** One of a few levels. */
export interface PlanChoicePart<P> {
    kind: 'choice';
    label: string;
    read: (plan: P) => string | undefined;
    field: (plan: P) => PlanFormField;
    change: (plan: P, value: string) => Partial<P>;
}

export interface PlanListPart<P> {
    kind: 'list';
    label: string;
    /** One entry, as its form is titled: "Edit setup or payoff". */
    noun: string;
    /** What the story must have before an entry can be added. */
    needs?: 'threads' | 'people';
    read: (plan: P, names: PlanNames) => PlanEntry[] | undefined;
    fields: (plan: P, names: PlanNames, index?: number) => PlanFormField[];
    /** Saves a form. Without an index the entry is added. */
    change: (plan: P, values: Record<string, string>, index?: number) => Partial<P>;
    remove: (plan: P, index: number) => Partial<P>;
}

export type PlanPart<P> = PlanTextPart<P> | PlanChoicePart<P> | PlanListPart<P>;

type Choice = { value: string; label: string };
type Values = Record<string, string>;

export const str = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export const note = (label: string, value: unknown) => (str(value) ? [{ label, text: str(value) }] : []);

/**
 * A menu that opens on the stored value and offers it also when it is on no list any more, so that
 * saving a form changes only what was changed in it. `gone` is what such a value is called.
 */
export const select = (
    key: string,
    label: string,
    choices: Choice[],
    value: string,
    gone = value
): PlanFormField => ({
    key,
    label,
    type: 'select',
    options: choices.some((choice) => choice.value === value)
        ? choices
        : [{ value, label: gone || 'Not set' }, ...choices],
    defaultValue: value
});

/** A line of text that offers what the story already has. It saves the value of what was picked. */
export const pickOrType = (
    key: string,
    label: string,
    choices: Choice[],
    value: string,
    gone = value
): PlanFormField => ({
    key,
    label,
    type: 'text',
    required: true,
    options:
        value && !choices.some((choice) => choice.value === value)
            ? [{ value, label: gone }, ...choices]
            : choices,
    defaultValue: value
});

/** A menu of the story's threads. A new entry starts on the first one. */
export const selectThread = (
    key: string,
    label: string,
    stored: string,
    names: PlanNames,
    isNew: boolean
): PlanFormField => {
    const { threads } = names;
    const value = stored || (isNew && threads[0]?.id) || '';
    return select(key, label, threadChoices(threads), value, namedThreads(value, threads));
};

export const long = (key: string, label: string, value: unknown, required = false): PlanFormField => ({
    key,
    label,
    type: 'textarea',
    rows: required ? 4 : 2,
    required,
    defaultValue: str(value)
});

/** A list of the plan. `T` is what the story stores; outside this function it does not show. */
export function listPart<P, T>(part: {
    label: string;
    noun: string;
    needs?: PlanListPart<P>['needs'];
    get: (plan: P) => T[] | undefined;
    set: (plan: P, items: T[]) => Partial<P>;
    show: (item: T, names: PlanNames) => PlanEntry;
    fields: (item: Partial<T>, names: PlanNames, isNew: boolean) => PlanFormField[];
    save: (values: Values, item: Partial<T>) => T;
}): PlanListPart<P> {
    const items = (plan: P): T[] => {
        const stored = part.get(plan);
        return Array.isArray(stored) ? stored : [];
    };
    return {
        kind: 'list',
        label: part.label,
        noun: part.noun,
        needs: part.needs,
        read: (plan, names) =>
            Array.isArray(part.get(plan)) ? items(plan).map((item) => part.show(item, names)) : undefined,
        fields: (plan, names, index) =>
            part.fields(index === undefined ? {} : (items(plan)[index] ?? {}), names, index === undefined),
        change: (plan, values, index) => {
            const next = [...items(plan)];
            const at = index ?? next.length;
            next[at] = part.save(values, next[at] ?? {});
            return part.set(plan, next);
        },
        remove: (plan, index) =>
            part.set(
                plan,
                items(plan).filter((_, i) => i !== index)
            )
    };
}

export const textPart = <P>(
    label: string,
    key: keyof P & string,
    more: Partial<PlanTextPart<P>> = {}
): PlanTextPart<P> => ({
    kind: 'text',
    label,
    read: (plan) => plan[key] as string | undefined,
    change: (_, text) => ({ [key]: text }) as Partial<P>,
    ...more
});

export const subjectName = (id: string, names: PlanNames): string =>
    names.secrets.find((secret) => secret.id === id)?.title ||
    names.threads.find((thread) => thread.id === id)?.name ||
    '';

/** The name of someone the planner may have written as an id. */
export const personName = (who: unknown, names: PlanNames): string =>
    names.people.find(({ id }) => id === str(who))?.name || str(who);

/** A menu of the story's people. A new entry starts on the one at `first`. */
export const selectPerson = (
    key: string,
    label: string,
    stored: unknown,
    names: PlanNames,
    isNew: boolean,
    first = 0
): PlanFormField => {
    const people = names.people.map(({ name }) => ({ value: name, label: name }));
    return select(key, label, people, personName(stored, names) || (isNew && people[first]?.value) || '');
};

/** How one person stands to another once something has changed it. `state` and `cause` are its fields. */
export const relationshipPart = <P, T extends { from?: string; to?: string }>(part: {
    get: (plan: P) => T[] | undefined;
    set: (plan: P, items: T[]) => Partial<P>;
    state: keyof T & string;
    cause: keyof T & string;
}): PlanListPart<P> =>
    listPart<P, T>({
        label: OUTLINE_LABELS.relationships,
        noun: 'relationship',
        needs: 'people',
        get: part.get,
        set: part.set,
        show: (item, names) => ({
            heading: [personName(item.from, names), personName(item.to, names)].filter(Boolean).join(' and '),
            text: str(item[part.state]),
            notes: note('What changes it', item[part.cause])
        }),
        fields: (item, names, isNew) => [
            selectPerson('from', 'Who', item.from, names, isNew, 0),
            selectPerson('to', 'With', item.to, names, isNew, 1),
            long(part.state, 'Where it stands after', item[part.state], true),
            long(part.cause, 'What changes it', item[part.cause])
        ],
        save: (values, item) =>
            ({
                ...item,
                from: values.from,
                to: values.to,
                [part.state]: values[part.state],
                [part.cause]: values[part.cause]
            }) as unknown as T
    });

/** Whether the plan has anything for this part. */
export const isPlanned = <P>(part: PlanPart<P>, plan: P, names: PlanNames): boolean =>
    part.kind === 'list' ? Boolean(part.read(plan, names)?.length) : Boolean(str(part.read(plan)));

/** The parts this plan has, as the one line a folded plan shows; '' when it has none. */
export function plannedParts<P>(parts: ReadonlyArray<PlanPart<P>>, plan: P, names: PlanNames): string {
    const line = parts
        .filter((part) => isPlanned(part, plan, names))
        .map((part) => part.label)
        .join(', ')
        .toLowerCase();
    return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The names of the story's people, as its menus list them. */
export const castNames = (story: { cast?: unknown }): string[] =>
    planNamesOf(story).people.map(({ name }) => name);

/** Who and what a plan can name. */
export function planNamesOf(story: { threads?: unknown; secret_vault?: unknown; cast?: unknown }): PlanNames {
    const list = (value: unknown) => (Array.isArray(value) ? (value as Array<Record<string, unknown>>) : []);
    return {
        threads: list(story.threads)
            .filter((thread) => thread?.id && thread.name)
            .map((thread) => ({ id: String(thread.id), name: String(thread.name) })),
        secrets: list(story.secret_vault)
            .filter((secret) => secret?.id && secret.title)
            .map((secret) => ({ id: String(secret.id), title: String(secret.title) })),
        people: list(story.cast)
            .filter((person) => str(person?.name))
            .map((person) => ({ id: String(person.id || person.name), name: str(person.name) }))
    };
}
