import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CritiqueModal, InterventionModal } from '@/components';
import { runAgentWithEscalation } from '@/pipeline';
import type { InterventionModalPayload } from '@/pipeline/context';
import { isModelStop, ModelStopError } from '@/services/llm';
import { makeTestContext } from './helpers/pipelineCoreContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const REJECTED =
    '<response><critique_analysis>Thin.</critique_analysis><issues></issues><status>FAIL</status><deviation_reasons><reason>The record leaves out the fire</reason></deviation_reasons></response>';

/** A step whose every version is turned down, with a repair that never fits. */
function runRejectedStep(
    options: {
        isAutopilot?: boolean;
        parses?: boolean;
        callAI?: (name: string) => string;
        tierName?: string;
        firstDraft?: string;
        parserFn?: (raw: string) => { record: string };
    } = {}
) {
    const callAI = vi.fn(async (_p: string, _s: string, _j: boolean, name: string) => {
        if (options.callAI) return options.callAI(name);
        if (name.includes('Reviewer')) return REJECTED;
        return name.startsWith('Surgical')
            ? ''
            : '<character_record>Mara keeps the ledger.</character_record>';
    });
    const made = makeTestContext({ id: 'story_steps', cast: [], lore: [] }, callAI as never);
    let asked: InterventionModalPayload | null = null;
    const isAsked = new Promise<InterventionModalPayload>((resolve) => {
        made.ctx.setInterventionState = (next) => {
            if (typeof next === 'function') return;
            asked = next;
            resolve(next);
        };
    });
    const result = runAgentWithEscalation<{ record: string }>(made.ctx, {
        tierName: options.tierName || 'Character Record Keeper',
        isAutopilot: options.isAutopilot,
        initialGenOutput:
            options.firstDraft || `<character_record>${'The first draft. '.repeat(10)}</character_record>`,
        generatorPromptFn: () => 'Write the record.',
        systemPrompt: 'System',
        reviewerSystemPrompt: 'Reviewer',
        reviewerPromptFn: (out) => `Review: ${out}`,
        parserFn: options.parserFn || ((raw) => {
            if (options.parses === false) throw new Error('Parser returned null output.');
            return { record: raw.replace(/<[^>]+>/g, '') };
        })
    });
    result.catch(() => undefined);
    return { ...made, callAI, result, isAsked, wasAsked: () => asked !== null };
}

describe('a step that no version of passes its checks', () => {
    it('asks once, and says nothing while it is still trying', async () => {
        const { ctx, isAsked, result, toasts, validations } = runRejectedStep();
        const asked = await isAsked;
        expect(asked).toMatchObject({ canKeep: true, deviationReasons: ['The record leaves out the fire'] });
        expect(toasts).toEqual([]);
        expect(ctx.setLoadingStep).toHaveBeenLastCalledWith('Waiting for your answer');
        const said = validations.map((v) => v.stageName);
        expect(said).toContain('Character Record Keeper Review Result (Attempt 1/3)');
        expect(said).toContain('Character Record Keeper Repair Result (Pass 1/2, Attempt 1/3)');
        expect(said.at(-1)).toBe('Character Record Keeper Out of Tries');

        void asked.onResolve!('accept');
        expect((await result).parsedData.record).toBe('Mara keeps the ledger.');
    });

    it('writes it anew on "Try again", not from the draft that failed', async () => {
        const { isAsked, callAI } = runRejectedStep();
        const asked = await isAsked;
        const isWriting = (call: unknown[]) =>
            String(call[3]).startsWith('Character Record Keeper (Attempt 1');
        expect(callAI.mock.calls.filter(isWriting)).toHaveLength(0);
        void asked.onResolve!('retry');
        await vi.waitFor(() => expect(callAI.mock.calls.filter(isWriting)).toHaveLength(1));
    });

    it('ends like a stop when the author discards it, so nothing is reported as broken', async () => {
        const { isAsked, result, toasts } = runRejectedStep();
        void (await isAsked).onResolve!('abort');
        const error = await result.catch((err: unknown) => err);
        expect(isModelStop(error)).toBe(true);
        expect(toasts).toEqual([]);
    });

    it('does not offer to keep an answer it cannot read', async () => {
        const { isAsked } = runRejectedStep({ parses: false });
        expect((await isAsked).canKeep).toBe(false);
    });

    it('keeps the last version on Autopilot and says so', async () => {
        const { result, toasts, wasAsked } = runRejectedStep({ isAutopilot: true });
        expect((await result).parsedData.record).toBe('Mara keeps the ledger.');
        expect(wasAsked()).toBe(false);
        expect(toasts.map((t) => t.message)).toEqual([
            'Kept the last version of the character record, which did not pass the checks'
        ]);
    });

    describe('a scene', () => {
        const TEXT = `Mara counts the steps down to the water. ${'The bell rings twice. '.repeat(40)}`;
        const runRejectedScene = (options: { isAutopilot?: boolean } = {}) =>
            runRejectedStep({
                ...options,
                tierName: 'Writing Agent',
                firstDraft: `<prose_text>${TEXT}</prose_text>`,
                callAI: (name) => (name.includes('Reviewer') ? REJECTED : `<prose_text>${TEXT}</prose_text>`),
                parserFn: (raw) => ({ prose: raw.replace(/<[^>]+>/g, ''), record: '' })
            });

        it('keeps what is wrong with it when Autopilot keeps it', async () => {
            const { result } = runRejectedScene({ isAutopilot: true });
            expect(await result).toMatchObject({ failed: true, critique: 'The record leaves out the fire' });
        });

        it('is the author’s own choice when the author keeps it, and the old text stays on "Discard"', async () => {
            const kept = runRejectedScene();
            void (await kept.isAsked).onResolve!('accept');
            expect((await kept.result).failed).toBeUndefined();
            const discarded = runRejectedScene();
            void (await discarded.isAsked).onResolve!('abort');
            expect(isModelStop(await discarded.result.catch((err: unknown) => err))).toBe(true);
        });
    });

    it('stops at once when a repair is stopped', async () => {
        const { result, callAI } = runRejectedStep({
            callAI: (name) => {
                if (name.startsWith('Surgical')) throw new ModelStopError();
                return REJECTED;
            }
        });
        expect(isModelStop(await result.catch((err: unknown) => err))).toBe(true);
        expect(callAI).toHaveBeenCalledTimes(2);
    });
});

describe('the dialogs about a check', () => {
    let container: HTMLDivElement;
    let root: Root;
    const show = (node: React.ReactNode) => act(() => root.render(node));
    const button = (label: string) =>
        [...document.body.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
    const press = (key: string) =>
        act(() => void document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true })));

    beforeEach(() => {
        container = document.body.appendChild(document.createElement('div'));
        root = createRoot(container);
    });
    afterEach(() => {
        act(() => root.unmount());
        container.remove();
    });

    const asked = (extra: Partial<InterventionModalPayload>): InterventionModalPayload => ({
        isOpen: true,
        tierName: 'Act Agent',
        deviationReasons: ['Act Agent: Act 2 is missing <title>'],
        rawOutput: '<acts><act><title>Low water</title><act_mandate>Mara runs</act_mandate></act></acts>',
        canKeep: true,
        onResolve: vi.fn(),
        ...extra
    });

    it('shows what was found and the plan in words, and leaves only by its buttons', () => {
        const props = asked({});
        show(<InterventionModal {...props} />);
        const dialog = document.querySelector('.intervention-dialog')!;
        expect(dialog.getAttribute('aria-label')).toBe('The acts did not pass the checks');
        expect(dialog.textContent).toContain('Act 2 is missing “Title”');
        expect(dialog.textContent).toContain('Title: Low water\nWhat happens: Mara runs');
        expect(dialog.textContent).not.toMatch(/[<>]|Agent/);
        expect(dialog.contains(document.activeElement)).toBe(true);

        press('Escape');
        act(() => (dialog as HTMLElement).click());
        expect(dialog.querySelector('[aria-label="Close"]')).toBeNull();
        expect(props.onResolve).not.toHaveBeenCalled();
        for (const [label, action] of [
            ['Keep it', 'accept'],
            ['Try again', 'retry'],
            ['Discard', 'abort']
        ]) {
            act(() => button(label)!.click());
            expect(props.onResolve).toHaveBeenLastCalledWith(action);
        }
    });

    it('offers to keep only what can be read', () => {
        show(<InterventionModal {...asked({ canKeep: false })} />);
        expect(button('Keep it')).toBeUndefined();
        expect(document.body.textContent).toContain('so it cannot be kept');
        show(<InterventionModal {...asked({ isOpen: false })} />);
        expect(document.querySelector('.intervention-dialog')).toBeNull();
    });

    it('shows what the reviewer objects to in a kept scene', () => {
        const onClose = vi.fn();
        show(<CritiqueModal isOpen critique="**Needs sharper subtext**" onClose={onClose} />);
        const dialog = document.querySelector('[role="dialog"]')!;
        expect(dialog.getAttribute('aria-label')).toBe('The reviewer still objects');
        expect(dialog.querySelector('strong')?.textContent).toBe('Needs sharper subtext');
        press('Escape');
        expect(onClose).toHaveBeenCalledOnce();
    });
});
