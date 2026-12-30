import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useAudioStore } from '@/stores';
import { WriterHarness } from './helpers/writerPipelineFixtures';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function renderIntoRoot(element: React.ReactElement): void {
    act(() => {
        root.render(element);
    });
}

function findButton(text: string): HTMLButtonElement {
    const btn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes(text)
    );
    if (!btn) {
        throw new Error(`Button containing "${text}" not found`);
    }
    return btn;
}


describe('the scene page', () => {
    beforeEach(() => {
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(() => {
        act(() => {
            root.unmount();
        });
        container.remove();
        vi.restoreAllMocks();
    });

    it('says what changed in the plan, and offers to update the text or write it again', () => {
        const handleCascadeSceneToProse = vi.fn();
        const handleAutoGenerateScene = vi.fn();
        const enterReaderMode = vi.fn();
        const setSelectedScene = vi.fn();
        renderIntoRoot(
            <WriterHarness
                onCascade={handleCascadeSceneToProse}
                onAutoGenerate={handleAutoGenerateScene}
                onEnterReader={enterReaderMode}
                onSetSelectedScene={setSelectedScene}
            />
        );
        expect(container.textContent).toContain('Signal Fire');
        expect(container.textContent).toContain('Edited by you');
        expect(findButton('Sequence 1: The Cold Pier')).toBeTruthy();

        act(() => container.querySelector<HTMLButtonElement>('[aria-label="Next scene"]')!.click());
        expect(setSelectedScene).toHaveBeenCalledWith(1);

        expect(container.textContent).toContain('The plan changed after this was written: Goal');
        act(() => findButton('Update the text').click());
        expect(handleCascadeSceneToProse).toHaveBeenCalledWith(0, 0);
        act(() => findButton('Write again').click());
        expect(handleAutoGenerateScene).toHaveBeenCalledWith(0, 0, { forceFullRewrite: true });

        act(() => findButton('More').click());
        expect(findButton('Polish this scene').disabled).toBe(false);
        act(() => findButton('Read').click());
        expect(enterReaderMode).toHaveBeenCalledWith(0, 0);
    });

    it('edits each part of the plan where it is read', () => {
        const updateSceneBlueprint = vi.fn();
        const updateState = vi.fn();
        const openEditor = vi.fn();
        const openForm = vi.fn();
        renderIntoRoot(
            <WriterHarness
                onUpdateSceneBlueprint={updateSceneBlueprint}
                onUpdateState={updateState}
                onOpenEditor={openEditor}
                onOpenForm={openForm}
            />
        );
        const press = (label: string) =>
            act(() => container.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click());

        press('Edit Goal: Scene 1');
        const [title, value, save] = openEditor.mock.calls[0];
        expect([title, value]).toEqual(['Scene 1: Goal', 'Recover the logbook before the tide rises.']);
        save(' Burn it. ');
        expect(updateSceneBlueprint).toHaveBeenLastCalledWith(0, 0, { objective: 'Burn it.', goal: 'Burn it.' });

        press('Take Nora Vale out of the scene');
        expect(updateSceneBlueprint).toHaveBeenLastCalledWith(0, 0, { characters_present: [] });

        // What the plan does not have yet is offered, what it has is not.
        const offeredIn = (place: ParentNode) =>
            [...place.querySelectorAll('[aria-label^="Add "]')].map((b) => b.textContent);
        const offered = offeredIn(container);
        expect(offered).toContain('What stands in the way');
        const details = offeredIn(container.querySelector('details')!);
        expect(details).toContain('Pace');
        expect(details).not.toContain('What stands in the way');
        // The story has no threads to pick from.
        expect(offered).not.toContain('Threads');
        expect(offered).not.toContain('Goal');
        expect(offered).not.toContain('Place and mood');
        press('Add Risk to the secrets');
        const risk = openForm.mock.calls[0][0];
        expect(risk.title).toBe('Scene 1: Risk to the secrets');
        risk.onSubmit({ level: 'HIGH' });
        expect(updateSceneBlueprint).toHaveBeenLastCalledWith(0, 0, { epistemic_friction_level: 'HIGH' });

        press('Edit state: Nora Vale');
        const state = openForm.mock.calls[1][0];
        expect(state.title).toBe('Nora Vale');
        state.onSubmit({ holding: 'The logbook' });
        expect(updateState).toHaveBeenCalledWith('Nora Vale', { holding: 'The logbook' });
    });

    it('offers to write a scene without text, once', () => {
        const handleAutoGenerateScene = vi.fn();
        renderIntoRoot(<WriterHarness selectedScene={1} audioStatus="none" onAutoGenerate={handleAutoGenerateScene} />);
        const actions = () => container.querySelector('.scene-action-tiles-wrap')!.textContent;
        expect(actions()).toBe(' Write scene');
        act(() => findButton('Text').click());
        expect(actions()).toBe('');
        act(() => findButton('Write scene').click());
        expect(handleAutoGenerateScene).toHaveBeenCalled();
    });

    it('records a scene that has text but no finished audio, and waits while audio plays', () => {
        const handleRegenerateSceneAudio = vi.fn();

        // A run that stopped part-way leaves no saved audio: recording is still offered.
        renderIntoRoot(<WriterHarness audioStatus="none" onRegenerateAudio={handleRegenerateSceneAudio} />);
        act(() => {
            findButton('Audio').click();
        });
        expect(findButton('Record').disabled).toBe(false);
        act(() => {
            findButton('Record').click();
        });
        expect(handleRegenerateSceneAudio).toHaveBeenCalledWith(0, 0);

        // While audio is playing or being made, it waits.
        renderIntoRoot(
            <WriterHarness audioStatus="none" isAnyAudioPlaying onRegenerateAudio={handleRegenerateSceneAudio} />
        );
        act(() => {
            findButton('Audio').click();
        });
        expect(findButton('Pause').disabled).toBe(false);
        expect(findButton('Record').disabled).toBe(true);
    });

    it('offers to stop the recording of this scene in place of a second one', () => {
        const stop = vi.fn();
        const job = { id: Symbol('scene 1.1'), title: 'Recording scene 1.1', detail: '', sceneKey: '0-0', stop };
        const { putAudioJob, dropAudioJob } = useAudioStore.getState();
        renderIntoRoot(<WriterHarness audioStatus="none" />);
        act(() => putAudioJob({ ...job, isStopping: false }));
        act(() => findButton('Audio').click());
        expect(container.textContent).not.toContain('Save as MP3');
        act(() => findButton('Stop recording').click());
        expect(stop).toHaveBeenCalledOnce();

        act(() => putAudioJob({ ...job, isStopping: true }));
        act(() => findButton('Audio').click());
        expect(findButton('Stopping').disabled).toBe(true);
        act(() => dropAudioJob(job.id));
        expect(findButton('Save as MP3').disabled).toBe(false);
    });

    it('opens the slop audit, allows a word, rewrites the hits and edits the text', () => {
        const handleRunManualSlopClean = vi.fn();
        const handleAddStoryAllowlistItem = vi.fn();
        const showToast = vi.fn();

        renderIntoRoot(
            <WriterHarness
                initialWorkspaceTab="manuscript"
                onSlopClean={handleRunManualSlopClean}
                onAllowlist={handleAddStoryAllowlistItem}
                onToast={showToast}
            />
        );

        // Open the slop audit via badge
        const slopBadge = container.querySelector('[data-testid="writer-slop-badge"]') as HTMLButtonElement;
        expect(slopBadge).toBeTruthy();
        act(() => {
            slopBadge.click();
        });
        const drawer = container.querySelector('[data-testid="writer-slop-drawer"]');
        expect(drawer).toBeTruthy();
        expect(drawer?.textContent).toContain('eyes widened');

        expect(slopBadge.textContent).toBe('Slop audit · 2');
        expect(drawer?.textContent).toContain('Everything would change.');

        const allowBtn = container.querySelector('[data-testid="slop-allow-btn"]') as HTMLButtonElement;
        act(() => {
            allowBtn.click();
        });
        expect(handleAddStoryAllowlistItem).toHaveBeenCalledWith('eyes widened');

        act(() => {
            findButton('Rewrite all 2').click();
        });
        expect(handleRunManualSlopClean).toHaveBeenCalledWith(0, 0, 'main');

        act(() => drawer!.querySelector<HTMLButtonElement>('[aria-label="Close"]')!.click());
        expect(container.querySelector('[data-testid="writer-slop-drawer"]')).toBeNull();
        expect(document.activeElement).toBe(slopBadge);

        // The whole text opens in one box and closes with Done
        const button = (label: string) =>
            Array.from(container.querySelectorAll('button')).find((b) => b.textContent === label);
        act(() => button('Edit')!.click());
        expect(container.querySelector('textarea[aria-label="Scene text"]')).toBeTruthy();
        act(() => button('Done')!.click());
        expect(container.querySelector('textarea[aria-label="Scene text"]')).toBeNull();
        expect(showToast).not.toHaveBeenCalled();
    });
});
