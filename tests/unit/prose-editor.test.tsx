import 'fake-indexeddb/auto';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditModal, StudioFormModal } from '@/components';
import {
    applySceneBlueprintUpdate,
    insertSceneAt,
    locateScene,
    markProseMoved,
    SCENE_MOVED_REASON,
    type SceneEditableStory
} from '@/domain/story';
import { useProseEditor, type ProseEditor } from '@/hooks/useProseEditor';
import { storyStore } from '@/services/storage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type TestStory = SceneEditableStory & { id: string };

const makeStory = (): TestStory => ({
    id: 's1',
    sequences: [{ number: 1 }],
    scenes: {
        '0': [
            { number: '1.1', title: 'Arrival' },
            { number: '1.2', title: 'Storm' }
        ]
    } as never,
    prose: { '0-0': { final: 'She arrived.' }, '0-1': { final: 'It rained.' } }
});

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(storyStore, 'saveStory').mockResolvedValue(undefined as never);
    host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
});
afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
});

function mountEditor() {
    const storyRef = { current: makeStory() };
    const toasts: { message: string; actionLabel?: string; onAction?: () => void }[] = [];
    let editor: ProseEditor | null = null;
    let sceneIdx = 0;
    function Probe() {
        editor = useProseEditor<TestStory>({
            story: storyRef.current,
            seqIdx: 0,
            sceneIdx,
            storyRef,
            setStory: (updater) => {
                storyRef.current = updater(storyRef.current);
            },
            showToast: (message, _type, options) => toasts.push({ message, ...options })
        });
        return null;
    }
    const render = () => act(() => root.render(<Probe />));
    render();
    return {
        editor: () => editor!,
        text: (key: string) => (storyRef.current.prose?.[key] as { final?: string } | undefined)?.final,
        toasts,
        storyRef,
        type: (text: string) => act(() => editor!.setDraft(text)),
        /** Something other than the editor writes the scene. */
        setText: (key: string, final: string) => {
            storyRef.current = { ...storyRef.current, prose: { ...storyRef.current.prose, [key]: { final } } };
            render();
        },
        openScene: (next: number) => {
            sceneIdx = next;
            render();
        }
    };
}

describe('useProseEditor', () => {
    it('saves what is typed once the author pauses, and says so', async () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        h.type('She arrived late.');
        expect(h.text('0-0')).toBe('She arrived.');
        expect(h.editor().saveState).toBe('typing');
        await act(() => vi.advanceTimersByTimeAsync(1000));
        expect(h.text('0-0')).toBe('She arrived late.');
        expect(h.editor().saveState).toBe('saved');
        expect(h.editor().isEditing).toBe(true);
        expect(h.toasts).toEqual([]);
    });

    it('keeps the text when another scene is opened or the page is left mid-sentence', () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        h.type('She arrived la');
        h.openScene(1);
        expect(h.text('0-0')).toBe('She arrived la');
        expect(h.text('0-1')).toBe('It rained.');
        expect(h.editor().isEditing).toBe(false);

        act(() => h.editor().open('It rained.'));
        h.type('It poured.');
        act(() => root.unmount());
        expect(h.text('0-1')).toBe('It poured.');
        root = createRoot(host);
    });

    it('follows the scene when Autopilot put another one before it', () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        h.type('She arrived, soaked.');
        h.storyRef.current = insertSceneAt(h.storyRef.current, 0, 0).story;
        h.openScene(1);
        expect(h.text('0-1')).toBe('She arrived, soaked.');
        expect(h.text('0-0')).toBeUndefined();
    });

    it('offers Undo when an edit ends with changes, and nothing when there are none', () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        act(() => h.editor().close());
        expect(h.toasts).toEqual([]);

        act(() => h.editor().open('She arrived.'));
        h.type('She left.');
        act(() => h.editor().close());
        expect(h.text('0-0')).toBe('She left.');
        expect(h.toasts[0].message).toBe('Scene 1.1 saved');
        act(() => h.toasts[0].onAction?.());
        expect(h.text('0-0')).toBe('She arrived.');

        expect(h.toasts[1]).toMatchObject({ message: 'Scene 1.1 put back', actionLabel: 'Redo' });
        act(() => h.toasts[1].onAction?.());
        expect(h.text('0-0')).toBe('She left.');
    });

    it('does not undo over text that was written after the edit', () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        h.type('She left.');
        act(() => h.editor().close());
        h.setText('0-0', 'She left at dawn.');
        act(() => h.toasts[0].onAction?.());
        expect(h.text('0-0')).toBe('She left at dawn.');
        expect(h.toasts[1].message).toBe('Scene 1.1 has changed since');
    });

    it('saves someone who never pauses, and what is there when the tab is hidden', () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        for (let i = 1; i <= 12; i++) {
            h.type('She arrived.' + '!'.repeat(i));
            act(() => void vi.advanceTimersByTime(500));
        }
        expect(h.text('0-0')).toMatch(/!{9,}$/);

        h.type('She arrived. Then');
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
        act(() => void document.dispatchEvent(new Event('visibilitychange')));
        expect(h.text('0-0')).toBe('She arrived. Then');
        expect(h.editor().isEditing).toBe(true);
    });

    it('says when the text could not be saved', async () => {
        vi.spyOn(storyStore, 'saveStory').mockRejectedValue(new Error('disk full'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        h.type('She left.');
        await act(() => vi.advanceTimersByTimeAsync(1000));
        expect(h.editor().saveState).toBe('failed');
    });

    it('shows a rewrite made while the box was open, and refuses one that is too late', () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        h.setText('0-0', 'She arrived by sea.');
        expect(h.editor().draft).toBe('She arrived by sea.');

        h.type('She arrived by sea. Alone.');
        act(() => h.editor().replace('She came by sea.', 'She arrived by sea.'));
        expect(h.editor().draft).toBe('She arrived by sea. Alone.');
        expect(h.toasts.at(-1)!.message).toContain('changed meanwhile');

        act(() => h.editor().close());
        act(() => h.editor().replace('Alone, by sea.', 'She arrived by sea. Alone.'));
        expect(h.text('0-0')).toBe('Alone, by sea.');
        expect(h.toasts.at(-1)!.actionLabel).toBe('Undo');
    });

    it('does not save an emptied box while the author is still in it', () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        h.type('');
        act(() => void vi.advanceTimersByTime(5000));
        expect(h.text('0-0')).toBe('She arrived.');
        expect(h.editor().isEditing).toBe(true);
    });

    it('never writes into another story', () => {
        const h = mountEditor();
        act(() => h.editor().open('She arrived.'));
        h.type('She arrived la');
        h.storyRef.current = { ...makeStory(), id: 's2' };
        h.openScene(0);
        expect(h.text('0-0')).toBe('She arrived.');
    });
});

describe('scenes that change place', () => {
    it('locateScene finds a scene by what it holds, not by its number', () => {
        const story = makeStory();
        const storm = story.scenes!['0'][1];
        const later = insertSceneAt(story, 0, 0).story;
        expect(locateScene(later, 0, 1, storm)).toBe(2);
        expect(locateScene(story, 0, 1, storm)).toBe(1);
        expect(locateScene(story, 0, 0, { title: 'Gone' })).toBe(0);
    });

    it('markProseMoved marks a written scene until it is back where it was written', () => {
        const story = makeStory();
        expect(markProseMoved(story, '0-4', '0-5')).toBe(story);
        const marked = markProseMoved(story, '1-0', '0-0');
        expect(marked.prose?.['0-0']).toMatchObject({
            final: 'She arrived.',
            stale: { reason: SCENE_MOVED_REASON, moved_from: '1-0' }
        });
        expect(marked.prose?.['0-1']).toEqual({ final: 'It rained.' });

        const back = { ...marked, prose: { '1-0': marked.prose!['0-0'] } };
        expect(markProseMoved(back, '0-0', '1-0').prose?.['1-0']).toEqual({ final: 'She arrived.' });
    });

    it('a moved scene keeps the plan edits its text still owes', () => {
        const edited = applySceneBlueprintUpdate(makeStory(), 0, 0, { setting: 'Pier' }).story;
        const moved = markProseMoved(edited, '1-0', '0-0');
        expect(moved.prose?.['0-0']).toMatchObject({ stale: { changedFields: ['setting'], moved_from: '1-0' } });
        const again = applySceneBlueprintUpdate(moved, 0, 0, { exit_hook: 'A bell' }).story;
        expect(again.prose?.['0-0']).toMatchObject({
            stale: { changedFields: ['setting', 'exit_hook'], moved_from: '1-0' }
        });
    });
});

describe('EditModal', () => {
    it('keeps a hidden copy of the text under the box, so the box is as tall as what is typed', () => {
        act(() => root.render(<EditModal isOpen title="Concept" value={'A door\nA key'} onConfirm={vi.fn()} onCancel={vi.fn()} />));
        const copy = document.querySelector('.field-copy');
        expect(copy?.textContent).toBe('A door\nA key\n');
        expect(copy?.getAttribute('aria-hidden')).toBe('true');
        expect(copy?.parentElement).toBe(document.querySelector('textarea')?.parentElement);
    });

    const mountModal = () => {
        const [onConfirm, onCancel] = [vi.fn(), vi.fn()];
        act(() => root.render(<EditModal isOpen title="Concept" value="A door" onConfirm={onConfirm} onCancel={onCancel} />));
        const box = () => host.querySelector('textarea')!;
        return {
            onConfirm,
            onCancel,
            box,
            type: (text: string) =>
                act(() => {
                    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box(), text);
                    box().dispatchEvent(new Event('input', { bubbles: true }));
                }),
            escape: () => act(() => void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))),
            click: (label: string) =>
                act(() => [...document.querySelectorAll('button')].reverse().find((b) => b.textContent === label)!.click())
        };
    };

    it('closes at once when nothing was typed', () => {
        const h = mountModal();
        expect(document.activeElement).toBe(h.box());
        h.escape();
        expect(h.onCancel).toHaveBeenCalledTimes(1);
    });

    it('asks before typed text is thrown away', () => {
        const h = mountModal();
        h.type('A door in the sea');
        h.escape();
        expect(h.onCancel).not.toHaveBeenCalled();
        expect(document.body.textContent).toContain('Save your changes?');

        h.click('Keep editing');
        expect(document.body.textContent).not.toContain('Save your changes?');
        expect(h.box().value).toBe('A door in the sea');

        act(() => void host.firstElementChild!.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })));
        h.click('Save');
        expect(h.onConfirm).toHaveBeenCalledWith('A door in the sea');

        h.click('Discard');
        expect(h.onCancel).toHaveBeenCalledTimes(1);
    });
});

describe('StudioFormModal', () => {
    it('Enter on Cancel cancels, and the question on top of the form has the keyboard', () => {
        const [onSubmit, onCancel] = [vi.fn(), vi.fn()];
        const fields = [{ key: 'name', label: 'Name', defaultValue: 'Mara' }];
        act(() =>
            root.render(<StudioFormModal isOpen title="Add" fields={fields} onSubmit={onSubmit} onCancel={onCancel} />)
        );
        const input = host.querySelector('input')!;
        expect(document.activeElement).toBe(input);
        const button = (label: string) =>
            [...document.querySelectorAll('button')].find((b) => b.textContent === label)!;
        const press = (target: Element, key: string) =>
            act(() => void target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));

        press(button('Cancel'), 'Enter');
        expect(onSubmit).not.toHaveBeenCalled();

        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'Ilse');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        press(input, 'Escape');
        const question = [...document.querySelectorAll('[role="dialog"]')].at(-1)!;
        expect(question.textContent).toContain('Save your changes?');
        for (let i = 0; i < 5; i++) {
            press(document.activeElement!, 'Tab');
            expect(question.contains(document.activeElement)).toBe(true);
        }
    });
});
