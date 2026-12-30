import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    canonFacts,
    canonName,
    createEmptyUnifiedMemory,
    renamedTopic,
    splitStatusQuoChunksWithTopics,
    statusQuoChange
} from '@/domain/memory';
import { useCanonEditors, type FactForm } from '@/hooks';
import type { CanonEntry, UnifiedStoryMemory } from '@/types';
import { InspectorView, type MemorySearchResult } from '@/views/inspector/InspectorView';

const fact = (change: Partial<CanonEntry> = {}): CanonEntry => ({
    id: 'canon_1',
    topic: 'Harbour law',
    statement: 'Curfew at dusk.',
    entity_ids: ['world_main'],
    category: 'general',
    scope: 'global',
    authority: 'user_canon',
    salience: 0.8,
    created_coord: '0.0',
    valid_from_coord: '0.0',
    parent_canon_id: null,
    status: 'active',
    ...change
});

describe('what a fact says of itself', () => {
    it('keeps quiet about a planned fact that is true from the start', () => {
        expect(canonFacts(fact())).toEqual([]);
        expect(canonFacts(fact({ valid_from_coord: '1.1' }))).toEqual([]);
    });

    it('names the kind, the source and a later start', () => {
        expect(canonFacts(fact({ category: 'world_rule', valid_from_coord: '2.3' }))).toEqual([
            'Rule',
            'True from Scene 2.3'
        ]);
        expect(
            canonFacts(fact({ authority: 'prose_derived', created_coord: '1.4', valid_from_coord: '1.4' }))
        ).toEqual(['Found in Scene 1.4']);
        expect(canonFacts(fact({ id: 'canon_imp_1', doc_title: 'Harbour notes' }))).toEqual([
            'From Harbour notes'
        ]);
        expect(canonFacts(fact({ id: 'canon_ui_1' }))).toEqual(['Added by you']);
        expect(canonFacts(fact({ user_edited: true, doc_title: 'Harbour notes' }))).toEqual([
            'Edited by you'
        ]);
    });

    it('calls a part of the opening situation by its own heading and keeps its mark on a rename', () => {
        const part = fact({ topic: 'Status Quo — Rules & Norms (2)' });
        expect(canonName(part)).toBe('Rules & Norms (2)');
        expect(renamedTopic(part, 'Rules & Norms (2)')).toBe('Status Quo — Rules & Norms (2)');
        expect(renamedTopic(part, 'House rules')).toBe('Status Quo — House rules');
        expect(renamedTopic(fact(), 'Harbour rules')).toBe('Harbour rules');
    });
});

describe('the opening situation', () => {
    const rule = (word: string): string =>
        `${word} must be paid before the gate is lifted for any boat at all. `.repeat(4).trim();

    it('keeps short paragraphs about one thing in one fact', () => {
        const parts = splitStatusQuoChunksWithTopics(
            [rule('Toll'), rule('Salt'), rule('Rope'), rule('Tar')].join('\n\n')
        );
        expect(parts).toHaveLength(2);
        expect(parts[0].statement).toContain('Toll must be paid');
        expect(parts[0].statement).toContain('Rope must be paid');
        expect(parts.every((part) => part.statement.length <= 900)).toBe(true);
    });

    it('gives a paragraph with its own heading its own fact', () => {
        const parts = splitStatusQuoChunksWithTopics(
            [rule('Toll'), `Gate duty:\n${rule('Salt')}`, rule('Rope'), rule('Tar')].join('\n\n')
        );
        expect(parts.map((part) => part.topic)).toEqual([
            'Status Quo — Rules and norms',
            'Status Quo — Gate duty'
        ]);
    });
});

describe('a changed part of the opening situation', () => {
    const toll = fact({ id: 'sq_p0', topic: 'Status Quo — Rules and norms', statement: 'Every boat pays.' });
    const gate = fact({ id: 'sq_p1', topic: 'Status Quo — Layout', statement: 'The gate faces north.' });
    const story = (status_quo: string) => ({
        status_quo,
        memory: { ...createEmptyUnifiedMemory(), canon_entries: [toll, gate] }
    });

    it('changes the text on the Overview, so the next outline keeps the change', () => {
        const text = 'Every boat pays.\n\nThe gate faces north.';
        expect(statusQuoChange(story(text), 'sq_p0', 'No boat pays.')).toEqual({
            status_quo: 'No boat pays.\n\nThe gate faces north.'
        });
        expect(statusQuoChange(story(text), 'sq_p1', null)).toEqual({ status_quo: 'Every boat pays.' });
    });

    it('finds the part in a text the writer has added to, and leaves any other text alone', () => {
        expect(statusQuoChange(story('A preface.\n\nEvery boat pays.'), 'sq_p0', 'No boat pays.')).toEqual({
            status_quo: 'A preface.\n\nNo boat pays.'
        });
        expect(statusQuoChange(story('Something else.'), 'sq_p0', 'No boat pays.')).toEqual({});
        expect(statusQuoChange(story('Every boat pays.'), 'other', 'x')).toEqual({});
    });
});

describe('useCanonEditors', () => {
    const setup = (entries: CanonEntry[]) => {
        let story: { memory: UnifiedStoryMemory; [key: string]: unknown } = {
            memory: { ...createEmptyUnifiedMemory(), canon_entries: entries },
            sequences: [{ number: 1, title: 'Arrival' }],
            scenes: {
                0: [
                    { number: 1, title: 'The pier' },
                    { number: 2, title: 'The gate' }
                ]
            }
        };
        const forms: FactForm[] = [];
        const refile = vi.fn();
        const deleteEntry = vi.fn();
        const editors = useCanonEditors({
            story,
            setStory: (change) => {
                story = change(story);
            },
            openForm: (form) => forms.push(form),
            deleteEntry,
            refile
        });
        return { editors, forms, refile, deleteEntry, entries: () => story.memory.canon_entries };
    };

    it('adds a fact and files it for the search', () => {
        const world = setup([]);
        world.editors.addEntry();
        world.forms[0].onSubmit({
            name: ' Gate toll ',
            statement: 'Two coins.',
            category: 'world_rule',
            from: '1.2'
        });
        expect(world.entries()).toHaveLength(1);
        expect(world.entries()[0]).toMatchObject({
            topic: 'Gate toll',
            statement: 'Two coins.',
            category: 'world_rule',
            valid_from_coord: '1.2',
            authority: 'user_canon'
        });
        expect(world.refile).toHaveBeenCalledTimes(1);
    });

    it('shows when the fact starts to be true and makes a reworded one the writer’s own', () => {
        const world = setup([fact({ authority: 'prose_derived', valid_from_coord: '1.2' })]);
        world.editors.editEntry(world.entries()[0]);
        const form = world.forms[0];
        const from = form.fields.find((field) => field.key === 'from');
        expect(from?.defaultValue).toBe('1.2');
        expect(
            from?.options?.map((option) => (typeof option === 'string' ? option : option.value))
        ).toContain('1.2');

        form.onSubmit({
            name: 'Harbour law',
            statement: 'Curfew at dusk.',
            category: 'culture',
            from: '1.2'
        });
        expect(world.entries()[0]).toMatchObject({ category: 'culture', authority: 'prose_derived' });

        form.onSubmit({
            name: 'Harbour law',
            statement: 'Curfew at nine.',
            category: 'culture',
            from: '1.2'
        });
        expect(world.entries()[0]).toMatchObject({
            statement: 'Curfew at nine.',
            authority: 'user_canon',
            user_edited: true
        });
    });

    it('offers no kind for a part of the opening situation, and "Document" only where it is stored', () => {
        const world = setup([
            fact({ topic: 'Status Quo — Layout', category: 'world_rule' }),
            fact({ id: 'c2' })
        ]);
        world.editors.editEntry(world.entries()[0]);
        expect(world.forms[0].fields.map((field) => field.key)).toEqual(['name', 'statement', 'from']);
        world.forms[0].onSubmit({ name: 'Layout', statement: 'The gate faces south.', from: '0.0' });
        expect(world.entries()[0]).toMatchObject({ topic: 'Status Quo — Layout', category: 'world_rule' });
        world.editors.editEntry(world.entries()[1]);
        expect(JSON.stringify(world.forms[1].fields)).not.toContain('imported_doc');
    });

    it('deletes from the form', () => {
        const world = setup([fact()]);
        world.editors.editEntry(world.entries()[0]);
        world.forms[0].onRemove?.();
        expect(world.deleteEntry).toHaveBeenCalledWith('canon_1');
    });
});

describe('the Memory page', () => {
    let host: HTMLElement;
    let root: Root;
    const render = (node: ReactNode) => act(() => root.render(node));
    const editFact = vi.fn();

    beforeEach(() => {
        (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        host = document.createElement('div');
        document.body.appendChild(host);
        root = createRoot(host);
    });
    afterEach(() => {
        act(() => root.unmount());
        host.remove();
    });

    const page = (results: MemorySearchResult[] | null, isInspectorMode = false, facts = [fact()]) => (
        <InspectorView
            view="inspector"
            setView={vi.fn()}
            story={{ cast: [], lore: [], sequences: [] }}
            isInspectorMode={isInspectorMode}
            selectedSequence={0}
            selectedScene={0}
            worldPrimer={null}
            ragTestQuery="who holds the gate"
            setRagTestQuery={vi.fn()}
            ragTestLoading={false}
            ragTestResults={results}
            handleRagTest={vi.fn()}
            facts={facts}
            editFact={editFact}
            isRebuilding={false}
            rebuildSearch={vi.fn()}
        />
    );

    it('says nothing before a search and one line when nothing is found', () => {
        render(page(null));
        expect(host.querySelector('[role="status"]')?.textContent).toBe('');
        render(page([]));
        expect(host.querySelector('[role="status"]')?.textContent).toBe('Nothing found');
    });

    it('has nothing to search in a story without facts', () => {
        render(page(null, false, []));
        expect(host.textContent).toContain('No facts about the world yet');
        expect(host.querySelector('form')).toBeNull();
    });

    it('shows a found fact as it is now, to be edited, and the ranking only in inspector mode', () => {
        const now = fact({ doc_title: 'Harbour notes', statement: 'Curfew at nine.' });
        const found = { score: 0.81, entry: fact(), metadata: { denseScore: 0.81 } };
        render(page([found], false, [now]));
        expect(host.querySelector('[role="status"]')?.textContent).toBe('1 fact found');
        expect(host.textContent).toContain('From Harbour notes');
        expect(host.textContent).toContain('Curfew at nine.');
        expect(host.textContent).not.toContain('0.81');
        act(() => host.querySelector<HTMLButtonElement>('article button')?.click());
        expect(editFact).toHaveBeenCalledWith(now);

        render(page([found], true, [now]));
        expect(host.textContent).toContain('0.81');
        // Deleted since the search.
        render(page([found], false, [fact({ id: 'canon_2' })]));
        expect(host.querySelector('[role="status"]')?.textContent).toBe('Nothing found');
    });
});
