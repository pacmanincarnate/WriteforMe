import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VIEW_LABELS } from '@/config';
import { computeNovelProgressEstimate } from '@/domain/story';
import React, { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
    DashboardView,
    type DashboardStory
} from '@/views';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function renderIntoRoot(element: React.ReactElement): void {
    act(() => {
        root.render(element);
    });
}

describe('Overview', () => {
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

    it('renders DashboardView stats, opens the Reading Room and Polish, and lists the secrets', () => {
        const setView = vi.fn();
        const enterReaderMode = vi.fn();
        const handleExportEpub = vi.fn();
        const story: DashboardStory = {
            id: 'story_dash_1',
            title: 'The Salt Observatory',
            concept: 'An astronomer tracks ghost tides above an underwater city.',
            writing_mode: 'novel',
            acts: [{ number: 1, title: 'Act I' }],
            sequences: [{ number: 1, parent_act: 1, title: 'Seq 1' }],
            scenes: { '0': [{ id: 'sc_0_0', number: 1, title: 'Signal Fire' }] },
            prose: {
                '0-0': { final: 'Brass sextants glinted beneath the sodium lamps of the pier.' }
            },
            cast: [{ id: 'c1', name: 'Nora Vale', role: 'Protagonist' }],
            threads: [{ id: 'T1', name: 'Bell Frequency', description: 'Tide bell mystery' }],
            secret_vault: [
                {
                    id: 'sec_1',
                    title: 'Submerged Relay',
                    truth: 'The tower broadcasts backwards in time.',
                    status: 'dormant'
                }
            ]
        };

        const overview = (shown: typeof story) => (
            <DashboardView
                view="dashboard"
                setView={setView}
                story={shown}
                setStory={vi.fn()}
                theme="light"
                isInspectorMode={false}
                selectedSequence={0}
                selectedScene={0}
                loadedImages={{}}
                loadingCover={false}
                coverUploadInputRef={createRef<HTMLInputElement>()}
                generateCoverImage={vi.fn()}
                handleCoverUpload={vi.fn()}
                deleteCoverImage={vi.fn()}
                storyAudioSummary={{ readyCount: 0, totalDrafted: 1, staleCount: 0 }}
                availableSceneAudioMap={{}}
                readingProgress={{}}
                enterReaderMode={enterReaderMode}
                loading={false}
                loadingStep=""
                initializingStoryId={null}
                continuousAutopilot={false}
                setEditorialScopeSceneId={vi.fn()}
                handleExportEpub={handleExportEpub}
                handleDownloadStoryAudio={vi.fn()}
                handleExportAudioDramaTxt={vi.fn()}
                handleExportMarkdown={vi.fn()}
                handleExportPdf={vi.fn()}
                isExportingStoryAudio={false}
                isExportingSequenceAudio={false}
                isExportingSceneAudio={false}
                isAudioAutopilotRunning={false}
                isAudioAutopilotQueued={false}
                handleToggleAudioAutopilot={vi.fn()}
                handleResetStoryStage={vi.fn()}
                initStory={vi.fn()}
                finishCreation={vi.fn()}
                generateStoryArc={vi.fn()}
                retroactivelyInjectClue={vi.fn()}
                openEditModal={vi.fn()}
                openFormModal={vi.fn()}
                requestConfirm={vi.fn()}
                showToast={vi.fn()}
            />
        );
        renderIntoRoot(overview({ ...story, prose: {}, story_so_far: '' }));
        for (const early of ['Start reading', 'Review & Polish', 'Story so far']) {
            expect(container.textContent).not.toContain(early);
        }

        act(() => root.render(overview(story)));
        expect(container.textContent).toContain('Story so far');

        expect(container.textContent).toContain('The Salt Observatory');
        expect(container.textContent).toContain('Start reading');
        expect(container.textContent).toContain('1 secret');
        expect(container.textContent).toContain('The tower broadcasts backwards in time.');

        const readBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Start reading')
        );
        const exportBtn = container.querySelector<HTMLButtonElement>(
            '[data-testid="export-menu-trigger"]'
        );

        act(() => {
            readBtn?.click();
        });

        // The exports sit in one menu: closed until asked for, and closed again after a pick.
        expect(container.querySelector('[role="menu"]')).toBeNull();
        act(() => exportBtn?.click());
        const exportItems = Array.from(
            container.querySelectorAll<HTMLButtonElement>('[role="menu"] [role="menuitem"]')
        );
        expect(exportItems.map((item) => item.textContent)).toEqual([
            'EPUB',
            'EPUB with cast and lore',
            'PDF',
            'Markdown',
            'MP3'
        ]);
        act(() => exportItems[0].click());
        expect(container.querySelector('[role="menu"]')).toBeNull();

        expect(enterReaderMode).toHaveBeenCalledTimes(1);

        // Polish is offered once every scene is written. It costs money, so Overview only opens it.
        const polish = () => [...container.querySelectorAll('button')].filter((b) => b.textContent === VIEW_LABELS.editorial);
        const tabs = polish().length;
        const sequences = Array.from({ length: computeNovelProgressEstimate({}).formSeqCount }, (_, i) => ({ number: i + 1, parent_act: 1 }));
        const each = <T,>(make: (at: number) => [string, T]) => Object.fromEntries(sequences.map((_, at) => make(at)));
        const finished = {
            ...story,
            sequences,
            scenes: each((at) => [`${at}`, [{ number: `${at + 1}.1`, title: 'Signal Fire' }]]),
            prose: each((at) => [`${at}-0`, { final: 'Brass sextants glinted.' }])
        } as DashboardStory;
        act(() => root.render(overview(finished)));
        expect(polish()).toHaveLength(tabs + 1);
        act(() => polish().at(-1)?.click());
        expect(setView).toHaveBeenLastCalledWith('editorial');
        expect(handleExportEpub.mock.calls).toEqual([[]]);
    });
});
