import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
    PipelineView,
    type PipelineAudioProgress,
    type PipelinePromptLogEntry
} from '@/views';
import type { NovelProgressEstimate } from '@/domain/story';
import type { Story } from '@/types';
import { buildSampleWriterStory } from './helpers/writerPipelineFixtures';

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


describe('Phase 5F: PipelineView', () => {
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

    it('renders PipelineView across Novel Creation, Audio Production, and Technical Graph modes', () => {
        const setView = vi.fn();
        const setSelectedSequence = vi.fn();
        const setSelectedScene = vi.fn();
        const handleAutopilot = vi.fn();
        const playSceneAudio = vi.fn();
        const setInspectedStepId = vi.fn();
        const openLogDetailModal = vi.fn();

        const pipelineStory: Story = {
            ...buildSampleWriterStory(),
            core_thematic_argument: 'Memory survives only when spoken aloud.'
        };

        const novelProgress: NovelProgressEstimate = {
            overallPct: 48,
            phases: {
                1: { pct: 100, status: 'complete', label: 'Established' },
                2: { pct: 100, status: 'complete', label: '2 Cast Ready' },
                3: { pct: 50, status: 'in_progress', label: 'In Progress' },
                4: { pct: 25, status: 'in_progress', label: '1 Drafted' },
                5: { pct: 0, status: 'pending', label: 'Standing By' }
            },
            sequences: [
                {
                    index: 0,
                    number: 1,
                    actNumber: 1,
                    title: 'The Cold Pier',
                    isWoven: true,
                    plannedScenes: 2,
                    estimatedScenes: 2,
                    completedScenes: 1,
                    draftedOnlyScenes: 1,
                    wordsWritten: 14,
                    pct: 50,
                    status: 'in_progress'
                }
            ],
            plannedTotalScenes: 2,
            estimatedTotalScenes: 16,
            isSceneCountEstimated: true,
            completedScenes: 1,
            draftedOnlyScenes: 1,
            wordsWritten: 14,
            targetWords: 60000,
            castCount: 2,
            interviewedCount: 2,
            actsCount: 1,
            seqCount: 1,
            formActCount: 3,
            formSeqCount: 8,
            wovenSeqCount: 1,
            editorialDone: false,
            enableEditorialHarness: true,
            nextUp: {
                elementType: 'scene',
                seqIdx: 0,
                sceneIdx: 1,
                title: 'Scene 2: Aftermath at Dawn',
                detail: 'Continue drafting Scene 2.'
            }
        };

        const audioProgress: PipelineAudioProgress = {
            overallPct: 50,
            totalDrafted: 2,
            readyCount: 1,
            staleCount: 1,
            totalDurationSec: 95,
            backendLabel: 'Kokoro Neural TTS',
            castCount: 2,
            voicedCastCount: 2,
            narratorReady: true,
            allAudioComplete: false,
            nextAudioScene: {
                seqIdx: 0,
                seqTitle: 'The Cold Pier',
                label: 'S1.2',
                title: 'Aftermath at Dawn',
                status: 'stale'
            },
            latestSavedAudio: {
                seqIdx: 0,
                sceneIdx: 0,
                seqTitle: 'The Cold Pier',
                label: 'S1.1',
                sceneTitle: 'Signal Fire',
                durationSec: 95,
                sizeBytes: 1524000,
                cueCount: 12
            },
            sequences: [
                {
                    seqIdx: 0,
                    number: 1,
                    title: 'The Cold Pier',
                    scenes: [
                        {
                            seqIdx: 0,
                            sceneIdx: 0,
                            label: 'S1.1',
                            title: 'Signal Fire',
                            status: 'ready',
                            durationSec: 95
                        },
                        {
                            seqIdx: 0,
                            sceneIdx: 1,
                            label: 'S1.2',
                            title: 'Aftermath at Dawn',
                            status: 'stale',
                            durationSec: 0
                        }
                    ]
                }
            ],
            stages: {
                parsing: 'done',
                casting: 'done',
                synthesis: 'standby',
                mastering: 'standby',
                archiving: 'in_progress'
            }
        };

        const promptLog: PipelinePromptLogEntry[] = [
            {
                id: 'log_1',
                stepId: 1,
                timestamp: '10:05:12',
                function: 'initStory() - Tier 0.1',
                status: 'success',
                durationSec: 4.2,
                thinkingTokens: 120,
                responseTokens: 450,
                prompt: 'Initialize story concept and thematic argument'
            }
        ];

        const PipelineHarness: React.FC = () => {
            const [displayMode, setDisplayMode] = useState<string>('stage');
            const [viewMode, setViewMode] = useState<string>('detailed');
            return (
                <PipelineView
                    view="pipeline"
                    setView={setView}
                    story={pipelineStory}
                    setSelectedSequence={setSelectedSequence}
                    setSelectedScene={setSelectedScene}
                    setSettingsTab={vi.fn()}
                    loading={false}
                    loadingStep=""
                    currentPipelineStep={1}
                    inspectedStepId={1}
                    setInspectedStepId={setInspectedStepId}
                    pipelineViewMode={viewMode}
                    setPipelineViewMode={setViewMode}
                    pipelineDisplayMode={displayMode}
                    setPipelineDisplayMode={setDisplayMode}
                    activePipelineWork={null}
                    promptLog={promptLog}
                    continuousAutopilot={false}
                    handleAutopilot={handleAutopilot}
                    toggleContinuousAutopilot={vi.fn()}
                    novelProgress={novelProgress}
                    audioProgress={audioProgress}
                    isAudioAutopilotRunning={false}
                    isAudioAutopilotQueued={false}
                    audioAutopilotProgress={null}
                    handleToggleAudioAutopilot={vi.fn()}
                    isAnyAudioPlaying={false}
                    playSceneAudio={playSceneAudio}
                    stopAllAudioPlayback={vi.fn()}
                    enterReaderMode={vi.fn()}
                    openLogDetailModal={openLogDetailModal}
                    copyVerboseLogToClipboard={vi.fn()}
                    showToast={vi.fn()}
                />
            );
        };

        renderIntoRoot(<PipelineHarness />);

        // Mode 1: Novel Creation
        expect(container.textContent).toContain('48%');
        expect(container.textContent).toContain('The Cold Pier');
        act(() => {
            findButton('Resume Autopilot').click();
        });
        expect(handleAutopilot).toHaveBeenCalledWith({ fromSetup: false });

        // Switch to Mode 2: Audio Production
        act(() => {
            findButton('Audio Production').click();
        });
        expect(container.textContent).toContain('Multi-Voice Audio Drama Production');
        expect(container.textContent).toContain('Kokoro Neural TTS');

        act(() => {
            findButton('S1.1').click();
        });
        expect(playSceneAudio).toHaveBeenCalledWith(0, 0, { autoplay: true, follow: false });

        // Switch to Mode 3: Technical Graph & toggle Simplified
        act(() => {
            findButton('Technical Graph').click();
        });
        expect(container.textContent).toContain('Conceptual Development Agent');
        expect(container.textContent).toContain('Story Arc Reviewer');

        act(() => {
            findButton('Simplified').click();
        });
        expect(container.textContent).not.toContain('Story Arc Reviewer');

        // Dossier button in Step Inspector
        act(() => {
            findButton('Dossier').click();
        });
        expect(openLogDetailModal).toHaveBeenCalledWith('verbose', promptLog[0]);
    });
});
