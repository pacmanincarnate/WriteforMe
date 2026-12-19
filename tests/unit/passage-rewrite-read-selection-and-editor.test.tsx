import { act, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { type PassageRewriteRequest, type PassageRewriteResult } from '@/pipeline/passageRewritePipeline';
import { PassageSelectionPopover } from '@/views/writer/PassageSelectionPopover';
import { SelectionEcho } from '@/views/writer/SelectionEcho';
import { useSceneChanges } from '@/hooks/useSceneChanges';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SCENE =
    'Mara closed the ledger room door. The lamp guttered in the draught. ' +
    'She felt very scared and her heart was beating very fast in her chest. ' +
    'Outside, the harbour bell rang twice.';
const START = SCENE.indexOf('She felt');
const END = SCENE.indexOf(' Outside');

describe('the selection menu in the read view', () => {
    const roots: Root[] = [];
    afterEach(() => {
        while (roots.length) {
            const root = roots.pop();
            act(() => root?.unmount());
        }
        document.body.innerHTML = '';
        vi.useRealTimers();
    });

    function mount(onRewrite?: (r: PassageRewriteRequest) => Promise<PassageRewriteResult>, rewriteDisabled = false) {
        const onSave = vi.fn();
        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);
        roots.push(root);
        act(() =>
            root.render(
                <PassageSelectionPopover
                    seqIdx={0}
                    sceneIdx={0}
                    text={SCENE}
                    html={`<p>${SCENE}</p>`}
                    onSave={onSave}
                    onRewrite={onRewrite}
                    rewriteDisabled={rewriteDisabled}
                />
            )
        );
        const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
        /** Selects stored characters [from, to) in the rendered paragraph, as a drag would. */
        const select = (from: number, to: number) => {
            const node = host.querySelector('p')!.firstChild!;
            const range = document.createRange();
            range.setStart(node, from);
            range.setEnd(node, to);
            // The test DOM does no layout; any box will do.
            range.getClientRects = () => [new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList;
            const selection = window.getSelection()!;
            selection.removeAllRanges();
            selection.addRange(range);
            vi.useFakeTimers();
            act(() => {
                document.dispatchEvent(new Event('selectionchange'));
                vi.advanceTimersByTime(300);
            });
            vi.useRealTimers();
        };
        return { host, onSave, button, select };
    }

    it('shows nothing until text is selected, then offers Edit and Rewrite', () => {
        const h = mount(async () => ({ ok: false, problem: 'x' }));
        expect(h.host.querySelectorAll('button').length).toBe(0);
        h.select(START, END);
        expect(h.button('Edit')).toBeDefined();
        expect(h.button('Rewrite')).toBeDefined();
    });

    it('offers only Edit for a few characters, and holds Rewrite while a run is in flight', () => {
        const short = mount(async () => ({ ok: false, problem: 'x' }));
        short.select(0, 4);
        expect(short.button('Edit')).toBeDefined();
        expect(short.button('Rewrite')).toBeUndefined();

        const busy = mount(async () => ({ ok: false, problem: 'x' }), true);
        busy.select(START, END);
        expect(busy.button('Rewrite')!.disabled).toBe(true);
    });

    it('saves a hand edit of only the selected words', () => {
        const h = mount();
        h.select(0, 4);
        act(() => h.button('Edit')!.click());
        const box = h.host.querySelector('textarea')!;
        expect(box.value).toBe('Mara');
        expect(h.button('Save')!.disabled).toBe(true);
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'Maren');
            box.dispatchEvent(new Event('input', { bubbles: true }));
        });
        act(() => h.button('Save')!.click());
        expect(h.onSave).toHaveBeenCalledWith(`Maren${SCENE.slice(4)}`);
        expect(h.host.querySelector('textarea')).toBeNull();
    });

    it('shows a rewrite and saves it only when kept', async () => {
        const rewrite = 'Her pulse hammered.';
        const onRewrite = vi.fn(async (req: PassageRewriteRequest): Promise<PassageRewriteResult> => ({
            ok: true,
            text: req.text.slice(0, req.start) + rewrite + req.text.slice(req.end),
            start: req.start,
            end: req.start + rewrite.length,
            original: req.text.slice(req.start, req.end),
            rewrite
        }));
        const h = mount(onRewrite);
        h.select(START, END);
        act(() => h.button('Rewrite')!.click());
        await act(async () => h.button('Rewrite')!.click());
        expect(onRewrite).toHaveBeenCalledWith({ seqIdx: 0, sceneIdx: 0, text: SCENE, start: START, end: END, instruction: '' });
        expect(h.host.querySelector('[data-testid="passage-result"]')!.textContent).toBe(rewrite);
        expect(h.onSave).not.toHaveBeenCalled();

        act(() => h.button('Discard')!.click());
        expect(h.onSave).not.toHaveBeenCalled();
        expect(h.host.querySelector('[data-testid="passage-panel"]')).toBeNull();

        h.select(START, END);
        act(() => h.button('Rewrite')!.click());
        await act(async () => h.button('Rewrite')!.click());
        act(() => h.button('Keep')!.click());
        expect(h.onSave).toHaveBeenCalledWith(SCENE.slice(0, START) + rewrite + SCENE.slice(END));
    });

    it('shows why a rewrite failed and lets it be asked again', async () => {
        const h = mount(async () => ({ ok: false, problem: 'The model returned nothing.' }));
        h.select(START, END);
        act(() => h.button('Rewrite')!.click());
        await act(async () => h.button('Rewrite')!.click());
        expect(h.host.textContent).toContain('The model returned nothing.');
        expect(h.button('Rewrite')!.disabled).toBe(false);
        expect(h.onSave).not.toHaveBeenCalled();
    });
    it('shows a rewrite as a redline, and after Keep marks the scene and offers Undo', async () => {
        const rewrite = 'She was afraid, and her heart was beating fast in her chest.';
        Range.prototype.getClientRects = () => [new DOMRect(0, 0, 10, 10)] as unknown as DOMRectList;
        const saved: string[] = [];
        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);
        roots.push(root);
        const Scene = () => {
            const [text, setText] = useState(SCENE);
            return (
                <PassageSelectionPopover
                    seqIdx={0}
                    sceneIdx={0}
                    text={text}
                    html={`<p>${text}</p>`}
                    onSave={(next) => {
                        saved.push(next);
                        setText(next);
                    }}
                    onRewrite={async (req) => ({
                        ok: true,
                        text: req.text.slice(0, req.start) + rewrite + req.text.slice(req.end),
                        start: req.start,
                        end: req.start + rewrite.length,
                        original: req.text.slice(req.start, req.end),
                        rewrite
                    })}
                />
            );
        };
        act(() => root.render(<Scene />));
        const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
        const node = host.querySelector('p')!.firstChild!;
        const range = document.createRange();
        range.setStart(node, START);
        range.setEnd(node, END);
        window.getSelection()!.removeAllRanges();
        window.getSelection()!.addRange(range);
        vi.useFakeTimers();
        act(() => {
            document.dispatchEvent(new Event('selectionchange'));
            vi.advanceTimersByTime(300);
        });
        vi.useRealTimers();
        act(() => button('Rewrite')!.click());
        await act(async () => button('Rewrite')!.click());

        const result = host.querySelector('[data-testid="passage-result"]')!;
        expect([...result.querySelectorAll('del')].map((d) => d.textContent)).toEqual(['felt very scared', ' very']);
        expect([...result.querySelectorAll('ins')].map((d) => d.textContent)).toEqual(['was afraid,']);

        act(() => button('Keep')!.click());
        const after = SCENE.slice(0, START) + rewrite + SCENE.slice(END);
        expect(saved).toEqual([after]);
        expect(host.querySelector('[data-testid="passage-panel"]')).toBeNull();
        expect(host.querySelector('[data-testid="passage-kept"]')).not.toBeNull();

        act(() => button('Undo')!.click());
        expect(saved).toEqual([after, SCENE]);
        expect(host.querySelector('p')!.textContent).toBe(SCENE);
        expect(host.querySelector('[data-testid="passage-kept"]')).toBeNull();

    });
});

describe('the full editor keeps its selection in view', () => {
    it('marks the selection while the text box is blurred, and lets go when it has focus again', () => {
        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);
        const Editor = () => {
            const ref = useRef<HTMLTextAreaElement | null>(null);
            return (
                <div>
                    <SelectionEcho boxRef={ref} text={SCENE} className="x" />
                    <textarea ref={ref} defaultValue={SCENE} />
                </div>
            );
        };
        act(() => root.render(<Editor />));
        const box = host.querySelector('textarea')!;
        act(() => {
            box.focus();
            box.setSelectionRange(START, END);
            box.dispatchEvent(new FocusEvent('blur'));
        });
        expect(host.querySelector('mark')!.textContent).toBe(SCENE.slice(START, END));
        act(() => {
            box.dispatchEvent(new FocusEvent('focus'));
        });
        expect(host.querySelector('mark')).toBeNull();
        act(() => root.unmount());
        host.remove();
    });
});

describe('the Edits switch', () => {
    it('is offered only for an edited scene, flips on E, and stays out of text boxes', () => {
        localStorage.clear();
        const host = document.createElement('div');
        document.body.appendChild(host);
        const root = createRoot(host);
        const after = SCENE.replace('rang twice', 'rang three times');
        const Probe = ({ before }: { before?: string }) => {
            const c = useSceneChanges(before, after);
            return (
                <div data-state={`${c.available}|${c.shown}|${c.spans?.length ?? 'none'}`}>
                    <input />
                </div>
            );
        };
        const state = () => host.firstElementChild!.getAttribute('data-state');
        const press = (target: Element, init: KeyboardEventInit = {}) =>
            act(() => {
                target.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', bubbles: true, ...init }));
            });

        act(() => root.render(<Probe />));
        expect(state()).toBe('false|false|none');
        press(document.body);
        expect(state()).toBe('false|false|none');

        act(() => root.render(<Probe before={SCENE} />));
        expect(state()).toBe('true|false|none');
        press(host.querySelector('input')!);
        press(document.body, { ctrlKey: true });
        expect(state()).toBe('true|false|none');
        press(document.body);
        expect(state()).toBe('true|true|1');
        act(() => root.unmount());
        host.remove();
        localStorage.clear();
    });
});
