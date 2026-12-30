/**
 * @module tests/unit/relationships-view
 * The Dynamics page: which pair is shown, how a feeling is added, and what a hand edit keeps.
 */

import { act, createRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanRelationshipsForRollback } from '@/domain/lifecycle';
import {
    pairToShow,
    relationshipSteps,
    trustOutOfTen,
    withRelationshipEdit,
    withoutHistory
} from '@/domain/story';
import {
    RelationshipsView,
    type RelationshipsOpenFormOptions,
    type RelationshipsStory
} from '@/views/relationships';
import type { RelationshipPair } from '@/domain/story';

const CAST = [{ name: 'Mara' }, { name: 'Elias' }, { name: 'Dov' }];
const STORED = {
    'Mara->Elias': {
        current: 'Open hostility',
        hidden_tension: 'He sold the boat',
        trust_level: 2,
        history: [{ chapter: 'Act 1', change: 'They met' }]
    }
};

describe('relationship edits', () => {
    const MARA_ELIAS = { from: 'Mara', to: 'Elias' };
    const TRUCE = { feeling: 'Uneasy truce', tension: '', trust: 5 };

    it('shows the chosen pair, else the first with a feeling, else none', () => {
        const two = { ...STORED, 'Dov->Mara': { current: 'Fond' } };
        expect(pairToShow(CAST, two, null)).toEqual(MARA_ELIAS);
        expect(pairToShow(CAST, two, { from: 'Dov', to: 'Mara' })).toEqual({ from: 'Dov', to: 'Mara' });
        expect(pairToShow(CAST, STORED, { from: 'Dov', to: 'Mara' })).toEqual(MARA_ELIAS);
        expect(pairToShow(CAST, two, { from: 'Gone', to: 'Mara' })).toEqual(MARA_ELIAS);
        expect(pairToShow(CAST, {}, null)).toBeNull();
        expect(pairToShow(undefined, undefined, null)).toBeNull();
    });

    it('files an edit after the steps that were there', () => {
        const next = withRelationshipEdit(STORED, MARA_ELIAS, TRUCE)['Mara->Elias'];
        expect(next).toMatchObject({ current: 'Uneasy truce', trust_level: 5 });
        expect(next.hidden_tension).toBeUndefined();
        expect(relationshipSteps(next)).toEqual([
            { when: 'Act 1', what: 'They met' },
            { when: 'Your edit', what: 'Uneasy truce' }
        ]);
        expect(withoutHistory(STORED, MARA_ELIAS)['Mara->Elias']).toMatchObject({
            current: 'Open hostility',
            history: []
        });
        expect(withoutHistory({}, MARA_ELIAS)).toEqual({});
    });

    it('survives a story reset, for an added pair and for an edited one', () => {
        const cast = CAST.map((member) => ({ ...member }));
        const added = withRelationshipEdit({}, { from: 'Dov', to: 'Mara' }, { ...TRUCE, tension: 'A debt' });
        const later = {
            'Dov->Mara': {
                ...added['Dov->Mara'],
                current: 'Hatred',
                initial_feeling: 'Something older',
                trust_level: 1,
                history: [
                    ...added['Dov->Mara'].history!,
                    { chapter: 'Act 1, Scene 1.2', change: 'Hatred (the fire)' }
                ]
            }
        };
        expect(cleanRelationshipsForRollback(later, cast, false)['Dov->Mara']).toMatchObject({
            current: 'Uneasy truce',
            hidden_tension: 'A debt',
            trust_level: 5
        });
        const planned = {
            'Mara->Elias': {
                current: 'Warm',
                history: [{ chapter: 'Act 1, Starting', change: 'Warm (Initial Dynamic)' }]
            }
        };
        const edited = withRelationshipEdit(planned, MARA_ELIAS, TRUCE);
        expect(cleanRelationshipsForRollback(edited, cast, true)['Mara->Elias'].current).toBe('Uneasy truce');
    });

    it('drops the filing notes, and a history that only repeats the feeling', () => {
        const history = (...changes: string[]) =>
            changes.map((change) => ({ chapter: 'Act 1, Starting', change }));
        expect(relationshipSteps({ current: 'Warm', history: history('Warm (Initial Dynamic)') })).toEqual(
            []
        );
        expect(
            relationshipSteps({
                current: 'Cold',
                history: [
                    ...history('Warm (Initial Dynamic)'),
                    { chapter: 'Manual Edit', change: 'Wary (Edited manually)' },
                    { chapter: 'Act 1, Scene 1.2', change: 'Cold (the letter)' },
                    { chapter: 'Act 1, Scene 1.3', change: 'Cold ()' }
                ]
            })
        ).toEqual([
            { when: 'At the start', what: 'Warm' },
            { when: 'Your edit', what: 'Wary' },
            { when: 'Act 1, Scene 1.2', what: 'Cold (the letter)' },
            { when: 'Act 1, Scene 1.3', what: 'Cold' }
        ]);
    });

    it('does not invent a trust score', () => {
        expect(trustOutOfTen({ trust_level: '7' })).toBe(7);
        expect(trustOutOfTen({ trust_level: 40 })).toBe(10);
        expect(trustOutOfTen({})).toBeNull();
        expect(trustOutOfTen(undefined)).toBeNull();
    });
});

describe('Dynamics page', () => {
    let container: HTMLDivElement;
    let root: Root;
    const openFormModal = vi.fn<(opts: RelationshipsOpenFormOptions) => void>();
    const requestConfirm = vi.fn();
    const setView = vi.fn();
    const showToast = vi.fn();
    const setMatrixView = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    function Page({ start, layout }: { start: RelationshipsStory; layout: string }) {
        const [story, setStory] = useState(start);
        const [pair, setPair] = useState<RelationshipPair | null>(null);
        return (
            <RelationshipsView
                view="relationships"
                setView={setView}
                story={story}
                setStory={setStory}
                isInspectorMode={false}
                selectedSequence={null}
                selectedScene={null}
                loadedImages={{}}
                matrixView={layout}
                setMatrixView={setMatrixView}
                matrixScroll={{ left: false, right: false }}
                matrixScrollRef={createRef<HTMLDivElement>()}
                measureMatrixScroll={vi.fn()}
                selectedPair={pair}
                setSelectedPair={setPair}
                openFormModal={openFormModal}
                requestConfirm={requestConfirm}
                showToast={showToast}
            />
        );
    }
    const mount = (start: RelationshipsStory, layout = 'grid') =>
        act(() => root.render(<Page start={start} layout={layout} />));
    const details = () => container.querySelector('section[aria-label^="How "]');
    const button = (find: (b: HTMLButtonElement) => boolean) =>
        Array.from(container.querySelectorAll('button')).find(find)!;

    it('opens on the first pair with a feeling, without a heart on it', () => {
        mount({ cast: CAST, relationships: STORED });
        expect(details()?.getAttribute('aria-label')).toBe('How Mara sees Elias');
        expect(details()?.textContent).toContain('He sold the boat');
        expect(details()?.textContent).toContain('2 out of 10');
        expect(container.querySelector('.lucide-heart')).toBeNull();
        expect(container.textContent).not.toMatch(/matrix|directional|diagonal|milestone/i);
    });

    it.each(['grid', 'list'])('asks for the feeling of an empty pair in the %s, then shows it', (layout) => {
        mount({ cast: CAST.slice(0, 2), relationships: STORED }, layout);
        act(() => button((b) => b.getAttribute('aria-label') === 'Elias about Mara: add a feeling').click());
        const form = openFormModal.mock.calls[0][0];
        expect(form.title).toBe('How Elias sees Mara');
        act(() => form.onSubmit?.({ feeling: ' Guilt ', tension: '', trust: '' }));
        expect(details()?.getAttribute('aria-label')).toBe('How Elias sees Mara');
        expect(container.textContent).toContain('Guilt');
        expect(details()?.textContent).not.toContain('out of 10');
        expect(details()?.textContent).not.toContain('How it got here');
    });

    it('edits the feeling, what is unspoken and the trust together', () => {
        mount({ cast: CAST, relationships: STORED });
        act(() => button((b) => b.title === 'Edit relationship').click());
        const form = openFormModal.mock.calls[0][0];
        expect(form.fields.map((field) => field.defaultValue)).toEqual([
            'Open hostility',
            'He sold the boat',
            '2'
        ]);
        act(() => form.onSubmit?.({ feeling: 'Devoted', tension: '', trust: '9' }));
        expect(details()?.textContent).toContain('9 out of 10');
        expect(details()?.textContent).not.toContain('He sold the boat');
    });

    it('opens the card under its row in the list, and folds it on a second tap', () => {
        mount({ cast: CAST, relationships: STORED }, 'list');
        const row = button((b) => b.getAttribute('aria-label') === 'Mara about Elias: Open hostility');
        const inRow = () => row.parentElement?.querySelector('section');
        expect(inRow()?.textContent).toContain('He sold the boat');
        act(() => row.click());
        expect(inRow()).toBeNull();
        act(() => row.click());
        expect(inRow()).not.toBeNull();
    });

    it('asks before the history goes, and the button goes with it', () => {
        mount({ cast: CAST, relationships: STORED });
        act(() => button((b) => b.textContent === 'Clear history').click());
        act(() => requestConfirm.mock.calls[0][0].onConfirm());
        expect(details()?.textContent).toContain('Open hostility');
        expect(details()?.textContent).not.toContain('They met');
        expect(button((b) => b.textContent === 'Clear history')).toBeUndefined();
    });

    it('switches layout, and sends a cast of one to the Cast page', () => {
        mount({ cast: CAST, relationships: STORED });
        const list = Array.from(container.querySelectorAll<HTMLInputElement>('input[type="radio"]')).find(
            (radio) => radio.value === 'list'
        )!;
        act(() => list.click());
        expect(setMatrixView).toHaveBeenCalledWith('list');
        act(() => root.unmount());
        root = createRoot(container);
        mount({ cast: CAST.slice(0, 1) });
        act(() => button((b) => b.textContent === 'Open Cast').click());
        expect(setView).toHaveBeenCalledWith('cast');
    });
});
