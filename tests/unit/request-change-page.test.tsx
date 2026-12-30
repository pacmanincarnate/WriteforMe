/** Request Change, the page: the plan can be read, edited, applied, and put back. */

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DirectiveView, type DirectiveActionItem, type DirectiveStory, type DirectiveViewProps } from '@/views/directive';

const story: DirectiveStory = {
    title: 'The Salt Clock',
    acts: [{ number: 1, title: 'Act I' }],
    sequences: [{ number: 1, parent_act: 1, title: 'The Ledger' }],
    scenes: { '0': [{ number: '1.1', title: 'The Page', exit_hook: 'Keys at the door.', objective: 'Copy it.' }] },
    prose: { '0-0': { final: 'It is November, she said.' } },
    cast: [{ id: 'c1', name: 'Maren Vance' }]
};
const change = (more: Partial<DirectiveActionItem> = {}): DirectiveActionItem => ({
    action_type: 'MODIFY_SCENE',
    description: 'Maren lies about the `scene_events`.',
    target_act_idx: 0,
    target_seq_idx: 0,
    target_scene_idx: 0,
    details: { exit_hook: 'He leaves the key on the table.' },
    ...more
});

let container: HTMLDivElement;
let root: Root;
let props: DirectiveViewProps;

const render = (more: Partial<DirectiveViewProps> = {}): void => {
    props = { ...props, ...more };
    act(() => root.render(<DirectiveView {...props} />));
};
const withPlan = (...actions: DirectiveActionItem[]): Partial<DirectiveViewProps> => ({
    directiveInput: 'She should lie.',
    directivePlan: { evaluation: 'One **small** change.', actions }
});
const button = (name: string | RegExp): HTMLButtonElement | undefined =>
    [...container.querySelectorAll('button')].find((b) => {
        const label = b.getAttribute('aria-label') || b.textContent?.trim() || '';
        return typeof name === 'string' ? label === name : name.test(label);
    });
const click = (el: Element | null | undefined): void => {
    expect(el).toBeTruthy();
    act(() => (el as HTMLElement).click());
};
const box = (): HTMLInputElement | null => container.querySelector('li input[type="checkbox"]');

beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    props = {
        view: 'directive',
        setView: vi.fn(),
        story,
        isInspectorMode: false,
        selectedSequence: 0,
        selectedScene: 0,
        allNarrativeModes: {},
        isWorking: false,
        directiveInput: '',
        setDirectiveInput: vi.fn(),
        protectWrittenProse: false,
        setProtectWrittenProse: vi.fn(),
        cascadeSceneChanges: true,
        setCascadeSceneChanges: vi.fn(),
        isPlanningDirective: false,
        isExecutingDirective: false,
        directivePlan: null,
        directivePlanHistory: [],
        directiveRefinement: '',
        setDirectiveRefinement: vi.fn(),
        expandedDirectiveActions: {},
        setExpandedDirectiveActions: vi.fn(),
        directiveUndoSnapshot: null,
        runDirectivePlanner: vi.fn(),
        executeDirectivePlan: vi.fn(),
        revertDirectivePlan: vi.fn(),
        restorePreviousDirectivePlan: vi.fn(),
        discardDirectivePlan: vi.fn(),
        startNewDirectiveRequest: vi.fn(),
        handleAddManualDirectiveAction: vi.fn(),
        handleToggleDirectiveActionSkip: vi.fn(),
        handleRemoveDirectiveAction: vi.fn(),
        handleUpdateActionField: vi.fn(),
        handleUpdateActionDetail: vi.fn(),
        handleUndoSurgicalEdit: vi.fn(),
        handleFixDirectiveReview: vi.fn()
    };
});
afterEach(() => {
    act(() => root.unmount());
    container.remove();
});

describe('asking', () => {
    it('plans what is typed, and offers ideas only while nothing is', () => {
        render();
        expect(button('Plan the change')?.disabled).toBe(true);
        click(button('Deepen Maren Vance'));
        expect(props.setDirectiveInput).toHaveBeenCalledWith(expect.stringContaining('Maren Vance'));
        render({ directiveInput: 'She should lie.' });
        expect(button('Deepen Maren Vance')).toBeUndefined();
        click(button('Plan the change'));
        expect(props.runDirectivePlanner).toHaveBeenCalledWith();
    });

    it('asks one question about written scenes, and none before there are any', () => {
        render();
        const pick = container.querySelector('select[aria-label="Written scenes"]') as HTMLSelectElement;
        expect(pick.value).toBe('both');
        act(() => {
            pick.value = 'text';
            pick.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(props.setProtectWrittenProse).toHaveBeenCalledWith(true);
        render({ story: { ...story, prose: {} } });
        expect(container.querySelector('select')).toBeNull();
    });

    it('waits while another step of the story runs', () => {
        render({ ...withPlan(change()), isWorking: true });
        expect(button('Apply 1 change')?.disabled).toBe(true);
        expect(box()?.disabled).toBe(true);
    });
});

describe('the plan', () => {
    it('shows what stands there and what will, without code names or raw marks', () => {
        render(withPlan(change()));
        const text = container.textContent || '';
        expect(text).toContain('Change scene 1.1 · The Page');
        expect(text).toContain('Keys at the door.');
        expect(text).toContain('He leaves the key on the table.');
        expect(text).toContain('Maren lies about “What happens”.');
        expect(text).not.toMatch(/MODIFY_SCENE|scene_events|\*\*/);
        expect(text).not.toContain('Copy it.');
    });

    it('applies what is ticked and leaves out the rest', () => {
        const left = change({ skipped: true });
        render(withPlan(change(), left, change({ details: {} })));
        expect(container.textContent).toContain('Nothing to change yet');
        click(button('Apply 1 change'));
        const sent = vi.mocked(props.executeDirectivePlan).mock.calls[0][0];
        expect(sent.map((item) => item.skipped === true)).toEqual([false, true, true]);
    });

    it('asks before a written part is changed when only the text may change', () => {
        render({ ...withPlan(change()), protectWrittenProse: true });
        expect(box()?.checked).toBe(false);
        expect(container.textContent).toContain('Left out, because this part is written');
        expect(button('Apply')?.disabled).toBe(true);
        click(box());
        expect(props.handleUpdateActionField).toHaveBeenCalledWith(0, 'allow_protected', true);
    });

    it('opens the fields it changes, with the others folded', () => {
        render({ ...withPlan(change()), expandedDirectiveActions: { 0: true } });
        const open = [...container.querySelectorAll('li textarea')].filter((el) => !el.closest('details'));
        expect(open.map((el) => el.getAttribute('aria-label'))).toEqual(['How it ends']);
        const folded = [...container.querySelectorAll('li details textarea')].map((el) => el.getAttribute('aria-label'));
        expect(folded).toContain('What happens');
        click(button('Remove'));
        expect(props.handleRemoveDirectiveAction).toHaveBeenCalledWith(0);
    });

    it('takes the keyboard into the editor and back to its pencil', () => {
        render(withPlan(change()));
        const pencil = (): Element | null => container.querySelector('li [title="Edit “Change scene 1.1 · The Page”"]');
        expect(pencil()).toBeTruthy();
        render({ expandedDirectiveActions: { 0: true } });
        expect(document.activeElement?.getAttribute('aria-label')).toBe('Kind of change');
        render({ expandedDirectiveActions: {} });
        expect(document.activeElement).toBe(pencil());
    });

    it('says that written text follows, unless only the outline may change', () => {
        render(withPlan(change()));
        expect(container.textContent).toContain('Edited to match when you apply');
        render({ cascadeSceneChanges: false });
        expect(container.textContent).not.toContain('Edited to match');
    });

    it('shows the first of a long new scene and folds the rest', () => {
        const details = {
            title: 'The Key', scene_events: 'She takes it.', pov_character: 'Maren Vance', setting: 'Office',
            characters_present: 'Maren Vance', objective: 'Get in.', conflict: 'He is awake.', exit_hook: 'A step.'
        };
        render(withPlan(change({ action_type: 'ADD_SCENE', details })));
        const labels = (within: string): Array<string | null> => [...container.querySelectorAll(within)].map((el) => el.textContent);
        const folded = labels('li details dt');
        expect(folded).toContain('Goal');
        expect(labels('li dt').filter((label) => !folded.includes(label))).toEqual([
            'Place', 'What happens', 'Point of view', 'Setting', 'Who is there'
        ]);
    });

    it('keeps the request in sight as text', () => {
        render(withPlan(change()));
        expect(container.textContent).toContain('She should lie.');
        expect(container.querySelector('textarea')).toBeNull();
    });

    it('can be changed in words, set aside, and brought back', () => {
        render({ ...withPlan(change()), directiveRefinement: 'Less key.' });
        click(button('Change the plan'));
        expect(props.runDirectivePlanner).toHaveBeenCalledWith('Less key.');
        click(button('Discard'));
        expect(props.discardDirectivePlan).toHaveBeenCalled();
        render({ directivePlan: null, directivePlanHistory: [{ actions: [change()] }] });
        click(button('Back to the last plan'));
        expect(props.restorePreviousDirectivePlan).toHaveBeenCalled();
    });
});

describe('after applying', () => {
    const made = change({
        result: {
            status: 'applied',
            proseSceneId: '0-0',
            cascade: { status: 'applied', appliedEdits: [{ before: 'It is December, she said.', after: 'It is November, she said.' }] },
            review: { issues: [{ description: 'The spine still says December.' }] }
        }
    });

    it('cannot be applied twice, and can be put back', () => {
        render({ ...withPlan(made), directiveUndoSnapshot: story });
        expect(container.querySelector('[role="img"][aria-label="Done"]')).toBeTruthy();
        expect(box()).toBeNull();
        expect(button(/^Apply/)).toBeUndefined();
        click(button('Revert'));
        expect(props.revertDirectivePlan).toHaveBeenCalledWith(story);
        click(button('New request'));
        expect(props.startNewDirectiveRequest).toHaveBeenCalled();
    });

    it('shows the edits in the text, each with its own way back, and what the check found', () => {
        render({ ...withPlan(made), directiveUndoSnapshot: story });
        click(button('Undo this edit'));
        expect(props.handleUndoSurgicalEdit).toHaveBeenCalledWith(0, 0, true);
        expect(container.textContent).toContain('The spine still says December.');
        click(button('Fix it'));
        expect(props.handleFixDirectiveReview).toHaveBeenCalledWith(0);
    });

    it('can finish or put back a change that was stopped halfway', () => {
        const half = change({ result: { status: 'stopped', message: 'Stopped', pendingCascade: 'exit hook' } });
        const now = { ...story, scenes: { '0': [{ ...story.scenes?.['0'][0], exit_hook: 'He leaves the key on the table.' }] } };
        render({ ...withPlan(half), story: now, directiveUndoSnapshot: story });
        expect(container.textContent).toContain('Keys at the door.');
        expect(container.textContent).toContain('The outline is changed, the text is not');
        expect(container.textContent).not.toContain('Edited to match');
        expect(button('Apply 1 change')?.disabled).toBe(false);
        expect(button('Revert')).toBeTruthy();
        expect(button('Discard')).toBeUndefined();
    });

    it('says why a change was not made and offers the rest again', () => {
        const failed = change({
            action_type: 'SURGICAL_PATCH_PROSE',
            details: { instructions: 'Rewrite it all.' },
            result: { status: 'failed', message: 'It would replace 80% of the scene', isTooLarge: true }
        });
        render({ ...withPlan(made, failed), directiveUndoSnapshot: story });
        expect(button('New request')).toBeUndefined();
        expect(container.textContent).toContain('Not made: It would replace 80% of the scene');
        const allow = [...container.querySelectorAll('label')].find((l) => l.textContent?.includes('this large'));
        click(allow?.querySelector('input'));
        expect(props.handleUpdateActionField).toHaveBeenCalledWith(1, 'allow_large_change', true);
        click(button('Apply 1 more'));
        expect(vi.mocked(props.executeDirectivePlan).mock.calls[0][0]).toHaveLength(2);
    });
});
