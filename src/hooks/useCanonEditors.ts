/**
 * @module hooks/useCanonEditors
 * The forms that add and change what is true about the world. Every change is saved to the story's
 * memory and filed again for the search that feeds the writer.
 */

import { sceneChoices } from '@/domain/continuity';
import {
    CANON_CATEGORY_LABELS,
    canonName,
    cloneUnifiedMemory,
    isStatusQuoTopic,
    linkTextToEntityIds,
    renamedTopic,
    statusQuoChange,
    storyMemoryOf
} from '@/domain/memory';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import type { FactForm } from './useFactEditors';

type WorldStory = { memory?: UnifiedStoryMemory; [key: string]: unknown };

export interface UseCanonEditorsParams<TStory extends WorldStory> {
    story: TStory;
    setStory: (change: (story: TStory) => TStory) => void;
    openForm: (form: FactForm) => unknown;
    /** Asks first, then deletes. */
    deleteEntry: (id: string) => void | Promise<void>;
    showToast?: (message: string, variant?: 'success') => void;
    refile?: (
        story: TStory,
        options?: { compilePrimer?: boolean; forcePrimerWhenEmpty?: boolean }
    ) => unknown;
}

export interface CanonEditors {
    addEntry: () => void;
    editEntry: (entry: Partial<CanonEntry>) => void;
}

const THE_START = '0.0';

export function useCanonEditors<TStory extends WorldStory>({
    story,
    setStory,
    openForm,
    deleteEntry,
    showToast,
    refile
}: UseCanonEditorsParams<TStory>): CanonEditors {
    const change = (
        edit: (memory: UnifiedStoryMemory) => void,
        options?: { compilePrimer: boolean },
        alongside: (prev: TStory) => object = () => ({})
    ): void => {
        let updated: TStory | null = null;
        setStory((prev) => {
            const memory = cloneUnifiedMemory(storyMemoryOf(prev));
            edit(memory);
            updated = { ...prev, ...alongside(prev), memory };
            return updated;
        });
        if (!updated || !refile) return;
        Promise.resolve(refile(updated, options && { ...options, forcePrimerWhenEmpty: true })).catch((err) =>
            console.warn('Filing the changed facts for the search did not work:', err)
        );
    };

    const fields = (entry?: Partial<CanonEntry>): FactForm['fields'] => {
        const category = entry?.category || 'general';
        const from = entry?.valid_from_coord || THE_START;
        const kinds = Object.entries(CANON_CATEGORY_LABELS)
            .filter(([value]) => value !== 'imported_doc' || value === category)
            .map(([value, label]) => ({ value, label }));
        const kind: FactForm['fields'][number] = {
            key: 'category',
            label: 'Kind',
            type: 'select',
            defaultValue: category,
            options: CANON_CATEGORY_LABELS[category]
                ? kinds
                : [...kinds, { value: category, label: category }]
        };
        const scenes = sceneChoices(story as Parameters<typeof sceneChoices>[0]);
        return [
            { key: 'name', label: 'Name', required: true, defaultValue: entry && canonName(entry) },
            {
                key: 'statement',
                label: 'Fact',
                type: 'textarea',
                rows: 6,
                required: true,
                defaultValue: entry?.statement
            },
            // The opening situation is a kind of its own, and stays one.
            ...(isStatusQuoTopic(entry?.topic) ? [] : [kind]),
            {
                key: 'from',
                label: 'True from',
                type: 'select',
                defaultValue: from,
                options: scenes.some(({ value }) => value === from)
                    ? scenes
                    : [...scenes, { value: from, label: `Scene ${from}` }]
            }
        ];
    };

    const read = (data: Record<string, string>, entry?: Partial<CanonEntry>) => ({
        name: (data.name || '').trim(),
        statement: (data.statement || '').trim(),
        category: data.category || entry?.category || 'general',
        from: data.from || THE_START
    });

    const addEntry = (): void => {
        openForm({
            title: 'Add a fact',
            submitLabel: 'Add',
            fields: fields(),
            onSubmit: (data) => {
                const { name, statement, category, from } = read(data);
                if (!name || !statement) return;
                change(
                    (memory) => {
                        memory.canon_entries.push({
                            id: `canon_ui_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
                            topic: name,
                            statement,
                            entity_ids: linkTextToEntityIds(memory, `${name} ${statement}`),
                            category,
                            scope: 'global',
                            authority: 'user_canon',
                            salience: 0.85,
                            created_coord: THE_START,
                            valid_from_coord: from,
                            parent_canon_id: null,
                            status: 'active'
                        });
                    },
                    { compilePrimer: true }
                );
                showToast?.(`“${name}” added`, 'success');
            }
        });
    };

    const editEntry = (entry: Partial<CanonEntry>): void => {
        const id = entry.id;
        if (!id) return;
        openForm({
            title: 'Edit fact',
            fields: fields(entry),
            removeLabel: 'Delete',
            onRemove: () => void deleteEntry(id),
            onSubmit: (data) => {
                const { name, statement, category, from } = read(data, entry);
                if (!name || !statement) return;
                const isReworded = name !== canonName(entry) || statement !== entry.statement;
                change(
                    (memory) => {
                        const at = memory.canon_entries.findIndex((stored) => stored.id === id);
                        if (at === -1) return;
                        memory.canon_entries[at] = {
                            ...memory.canon_entries[at],
                            topic: renamedTopic(entry, name),
                            statement,
                            category,
                            valid_from_coord: from,
                            // What the writer put in their own words is theirs: no later scene may replace it.
                            ...(isReworded ? { authority: 'user_canon' as const, user_edited: true } : {})
                        };
                    },
                    undefined,
                    (prev) => statusQuoChange(prev, id, statement)
                );
            }
        });
    };

    return { addEntry, editEntry };
}
