import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveBelief, saveProposition, type ContinuityStoryState, type EpistemicGraph } from '@/domain/continuity';
import { StudioFormModal } from '@/components';
import type { DashboardOpenFormOptions, DashboardStory } from '@/views/dashboard/dashboardTypes';
import { SecretsAndBeliefs } from '@/views/dashboard/SecretsAndBeliefs';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
let story: DashboardStory;
let forms: DashboardOpenFormOptions[];
let confirms: Array<{ onConfirm?: () => void }>;
const writeIn = vi.fn();

function newStory(): DashboardStory {
    const start = {
        id: 'story_1',
        cast: [
            { id: 'c1', name: 'Jo' },
            { id: 'c2', name: 'Hubert' }
        ],
        sequences: [{ number: 1 }],
        scenes: { '0': [{ title: 'The Pier' }] },
        prose: { '0-0': { final: 'Fog.' } },
        secret_vault: [{ id: 's1', title: 'The key', truth: 'Jo has it', clues: [{ sequence_number: 1, directive: 'A rattle' }] }]
    } as unknown as ContinuityStoryState;
    const withFact = saveProposition(start, { id: 'p1', claim_text: 'Hubert forged the letter', predicate: 'FORGED' });
    return saveBelief(withFact, { holder_id: 'Jo', proposition_id: 'p1' }) as unknown as DashboardStory;
}

function show(isInspectorMode = false, loading = false): void {
    act(() =>
        root.render(
            <SecretsAndBeliefs
                story={story}
                setStory={(next) => {
                    story = typeof next === 'function' ? next(story) : next;
                }}
                isInspectorMode={isInspectorMode}
                openFormModal={(form) => forms.push(form)}
                requestConfirm={(question) => confirms.push(question)}
                retroactivelyInjectClue={writeIn}
                loading={loading}
            />
        )
    );
}

const press = (text: string, within: ParentNode = container) =>
    act(() => {
        const all = Array.from(within.querySelectorAll<HTMLElement>('button, label'));
        const found = all.find((el) => el.textContent?.includes(text) || el.title === text);
        if (!found) throw new Error(`Nothing says "${text}"`);
        found.click();
    });

/** The secret is a fact too, so there are two of everything. */
const factItem = (text: string) =>
    Array.from(container.querySelectorAll('li')).find((li) => li.textContent?.startsWith(text)) as HTMLElement;

/** What the form would send when only `changes` were typed. */
const submit = (changes: Record<string, string>) => {
    const form = forms.at(-1) as DashboardOpenFormOptions;
    const values = Object.fromEntries(form.fields.map(({ key, defaultValue }) => [key, defaultValue || '']));
    form.onSubmit?.({ ...values, ...changes });
    show();
};

const graph = () => story.epistemic_graph as unknown as EpistemicGraph;

beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    story = newStory();
    forms = [];
    confirms = [];
    writeIn.mockClear();
});

afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

describe('SecretsAndBeliefs', () => {
    it('opens on the secrets, and writes a clue in by its place in the secret', () => {
        show();
        expect(container.textContent).toContain('Jo has it');
        press('Write it in');
        expect(writeIn).toHaveBeenCalledWith('s1', 0, story);
        press('Edit secret');
        submit({ truth: 'Hubert has it' });
        expect(container.textContent).toContain('Hubert has it');
    });

    it('shows no codes or ids outside inspector mode', () => {
        show();
        press('Who knows what');
        expect(container.textContent).toContain('Jo knows\u00a0it');
        expect(container.textContent).not.toMatch(/p1|FORGED|BELIEVES_TRUE|char_|What changed/);
        show(true);
        expect(container.textContent).toMatch(/p1.*FORGED.*Jo knows\u00a0it.*BELIEVES_TRUE 85%/);
    });

    it('adds a fact that holds from the scene shown', () => {
        show();
        press('Who knows what');
        press('Add a fact');
        submit({ claim_text: 'The pier is shut' });
        const added = Object.values(graph().propositions).find((fact) => fact.claim_text === 'The pier is shut');
        expect(added).toMatchObject({ world_valid_from_scene: '1.1', world_valid_to_scene: null, objective_truth: 'TRUE' });
        expect(container.textContent).toContain('The pier is shut');
    });

    it('saves a fact without touching what the form does not show, and asks before deleting it', () => {
        show();
        press('Who knows what');
        press('Edit fact', factItem('Hubert forged'));
        submit({ claim_text: 'Hubert wrote the letter' });
        expect(graph().propositions.p1).toMatchObject({ claim_text: 'Hubert wrote the letter', predicate: 'FORGED' });
        press('Edit fact', factItem('Hubert wrote'));
        forms.at(-1)?.onRemove?.();
        expect(graph().propositions.p1).toBeDefined();
        act(() => confirms[0].onConfirm?.());
        expect(graph().propositions.p1).toBeUndefined();
    });

    it('changes what someone thinks from the scene picked', () => {
        show();
        press('Who knows what');
        press('Jo knows');
        expect(forms[0]).toMatchObject({ title: 'What Jo thinks', subtitle: 'Hubert forged the letter' });
        submit({ stance: 'DOUBTS' });
        expect(container.textContent).toContain('Jo doubts\u00a0it');
        press('Add who knows', factItem('Hubert forged'));
        const [who] = forms.at(-1)?.fields || [];
        expect(who.label).toBe('Who');
        expect(who.options).toContainEqual({ value: 'char_c1', label: 'Jo (now doubts it)' });
        // Someone who has no opinion yet, so that saving replaces nobody's.
        expect(who.defaultValue).toBe('char_c2');
        submit({ holder_id: 'meta_reader', stance: 'HALF_BELIEVES' });
        expect(container.textContent).toContain('The reader half believes\u00a0it');
    });
});

describe('SecretsAndBeliefs, what is kept elsewhere', () => {
    it('opens the secret for a fact that is one, so both tabs say the same', () => {
        show();
        press('Who knows what');
        press('Edit secret', factItem('Jo has it'));
        expect(forms[0]).toMatchObject({ title: 'Edit secret' });
        expect(forms[0].removeLabel).toBeUndefined();
        submit({ truth: 'Hubert has it' });
        expect(factItem('Hubert has it')).toBeDefined();
        expect(factItem('Jo has it')).toBeUndefined();
    });

    it('leaves the lie of an arc to the arc', () => {
        story = {
            ...story,
            character_arcs: [{ character_name: 'Jo', lie_believed: 'Nobody helps', truth_needed: 'Some do' }]
        } as unknown as DashboardStory;
        show();
        press('Who knows what');
        const lie = factItem('Nobody helps');
        expect(lie.textContent).toContain('Jo believes\u00a0it · always believed\u00a0it');
        expect(lie.querySelector('[title="Edit fact"]')).toBeNull();
        expect(factItem('Some do')).toBeUndefined();
    });

    it('takes no edits while a step runs, which may be writing the same', () => {
        show(false, true);
        press('Who knows what');
        const buttons = Array.from(container.querySelectorAll('ul button, ul + div button'));
        expect(buttons.length).toBeGreaterThan(3);
        expect(buttons.every((button) => (button as HTMLButtonElement).disabled)).toBe(true);
    });

    it('says a crowd in three names', () => {
        story = {
            ...story,
            cast: ['Ada', 'Bo', 'Cy', 'Di', 'Ed'].map((name, at) => ({ id: `c${at + 1}`, name }))
        } as unknown as DashboardStory;
        for (const at of [2, 3, 4, 5]) {
            story = saveBelief(story as unknown as ContinuityStoryState, { holder_id: `c${at}`, proposition_id: 'p1' }) as unknown as DashboardStory;
        }
        show();
        press('Who knows what');
        expect(container.textContent).toContain('Ada, Bo, Cy and 2 others know\u00a0it');
        press('Ada, Bo, Cy');
        expect(forms[0].fields[0].options).toHaveLength(5);
    });
});

describe('StudioFormModal', () => {
    it('points out an empty required field instead of saving it', () => {
        const onSubmit = vi.fn();
        const fields = [{ key: 'a', label: 'Fact', type: 'textarea', required: true }];
        act(() => root.render(<StudioFormModal isOpen title="New fact" fields={fields} onSubmit={onSubmit} />));
        const enter = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true }));
        act(() => void enter());
        expect(onSubmit).not.toHaveBeenCalled();
    });


    it('ties each label to its field, and offers to remove only when asked', () => {
        const onRemove = vi.fn();
        const form = { isOpen: true, title: 'Edit fact', fields: [{ key: 'a', label: 'Fact' }] };
        act(() => root.render(<StudioFormModal {...form} />));
        const label = container.querySelector('label');
        expect(container.querySelector('input')?.id).toBe(label?.htmlFor);
        expect(container.textContent).not.toContain('Delete');
        act(() => root.render(<StudioFormModal {...form} removeLabel="Delete" onRemove={onRemove} />));
        press('Delete');
        expect(onRemove).toHaveBeenCalledTimes(1);
    });
});
