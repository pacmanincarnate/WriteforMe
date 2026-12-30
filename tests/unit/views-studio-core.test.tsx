import 'fake-indexeddb/auto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VIEW_LABELS } from '@/config';
import React, { act, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
    CastView,
    InspectorView,
    LibraryView,
    LoreView,
    SetupView,
    StructureView,
    type LibraryStoryRecord
} from '@/views';
import { castAudio } from './helpers/castPage';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;

function renderIntoRoot(element: React.ReactElement): void {
    act(() => {
        root.render(element);
    });
}

describe('Phase 5D: Extracted core Studio views', () => {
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

    it('renders SetupView and wires concept/bookType/storyIdeas and start callbacks', () => {
        const setInputTitle = vi.fn();
        const setInputConcept = vi.fn();
        const setInputAuthorNote = vi.fn();
        const setInputBookType = vi.fn();
        const setInputCustomWords = vi.fn();
        const initStory = vi.fn();
        const handleAutopilot = vi.fn();

        renderIntoRoot(
            <SetupView
                inputTitle="Glass Harbor"
                setInputTitle={setInputTitle}
                inputConcept="A cartographer maps disappearing islands."
                setInputConcept={setInputConcept}
                inputAuthorNote=""
                setInputAuthorNote={setInputAuthorNote}
                inputBookType="popular"
                setInputBookType={setInputBookType}
                inputCustomWords={80000}
                setInputCustomWords={setInputCustomWords}
                inputWritingMode="novel"
                setInputWritingMode={vi.fn()}
                importedLoreFiles={[]}
                importingLore={false}
                isDraggingSetupLore={false}
                setIsDraggingSetupLore={vi.fn()}
                loreInputRef={createRef<HTMLInputElement>()}
                handleLoreImport={vi.fn()}
                handleUpdateLoreFile={vi.fn()}
                handleRemoveLoreFile={vi.fn()}
                clearImportedLore={vi.fn()}
                loading={false}
                continuousAutopilot={false}
                initStory={initStory}
                handleAutopilot={handleAutopilot}
            />
        );

        expect(container.textContent).toContain('New Story');
        const length = container.querySelector('select[aria-label="Length"]') as HTMLSelectElement;
        act(() => {
            length.value = 'novella';
            length.dispatchEvent(new Event('change', { bubbles: true }));
        });
        expect(setInputBookType).toHaveBeenCalledWith('novella');
        expect(setInputCustomWords).toHaveBeenCalled();

        const ideaTrigger = container.querySelector('[data-testid="story-idea-trigger"]') as HTMLButtonElement;
        act(() => {
            ideaTrigger.click();
        });
        const firstCard = document.querySelector('[data-testid="story-idea-card"]') as HTMLButtonElement;
        expect(firstCard).not.toBeNull();
        act(() => {
            firstCard.click();
        });
        expect(setInputTitle).toHaveBeenCalledTimes(1);
        expect(setInputConcept).toHaveBeenCalledTimes(1);
        expect(setInputAuthorNote).toHaveBeenCalledTimes(1);

        const initBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Create Story')
        );
        const autopilotBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Start Autopilot')
        );
        act(() => {
            initBtn?.click();
            autopilotBtn?.click();
        });
        expect(initStory).toHaveBeenCalledWith(false, { fromSetup: true });
        expect(handleAutopilot).toHaveBeenCalledWith({ fromSetup: true });
    });

    it('renders InspectorView with the world in short, what it found and the scores', async () => {
        const handleRagTest = vi.fn();
        const harborWards = {
            id: 'c1',
            topic: 'Harbor Wards',
            statement: 'Wards ring every lighthouse.',
            entity_ids: ['world_main'],
            category: 'general',
            scope: 'global' as const,
            authority: 'user_canon' as const,
            salience: 0.8,
            created_coord: '0.0',
            valid_from_coord: '0.0',
            parent_canon_id: null,
            status: 'active' as const
        };

        renderIntoRoot(
            <InspectorView
                view="inspector"
                setView={vi.fn()}
                story={{ cast: [], lore: [], sequences: [] }}
                isInspectorMode={true}
                selectedSequence={0}
                selectedScene={0}
                worldPrimer="Tide magic is banned inside the harbor."
                ragTestQuery="harbor magic"
                setRagTestQuery={vi.fn()}
                ragTestLoading={false}
                ragTestResults={[
                    {
                        score: 0.912,
                        entry: harborWards,
                        metadata: { scope: 'global' }
                    }
                ]}
                handleRagTest={handleRagTest}
                facts={[harborWards]}
                editFact={vi.fn()}
                isRebuilding={false}
                rebuildSearch={vi.fn()}
            />
        );

        expect(container.textContent).toContain(VIEW_LABELS.inspector);
        expect(container.textContent).toContain('The world in short');
        expect(container.textContent).toContain('Wards ring every lighthouse.');
        expect(container.textContent).toContain('"score":0.912');

        const searchBtn = Array.from(container.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === 'Search'
        );
        await act(async () => {
            searchBtn?.click();
        });
        expect(handleRagTest).toHaveBeenCalledTimes(1);
    });

    it('renders LibraryView empty/search states and triggers onSelectStory & duplication', () => {
        const setLibrarySearchQuery = vi.fn();
        const onSelectStory = vi.fn();
        const handleDuplicateStory = vi.fn();
        const storyItem: LibraryStoryRecord = {
            id: 'story_1700000000000',
            timestamp: 1700000000000,
            data: {
                title: 'Amber Tides',
                concept: 'A diver recovers sunken clocks.',
                sequences: [{ number: 1, title: 'Seq 1' }],
                scenes: { '0': [{ number: 1, title: 'Scene 1' }] },
                prose: { '0-0': { final: 'Salt crusted the brass astrolabe in the harbor.' } }
            }
        };

        renderIntoRoot(
            <LibraryView
                activeStoryId="story_1700000000000"
                theme="light"
                libraryStories={[storyItem]}
                libraryCovers={{}}
                libraryAudioCounts={{}}
                librarySearchQuery=""
                setLibrarySearchQuery={setLibrarySearchQuery}
                initializingStoryId={null}
                setView={vi.fn()}
                handleImport={vi.fn()}
                handleDeleteLibraryStory={vi.fn()}
                handleDuplicateStory={handleDuplicateStory}
                handleUpdateStoryCoverStyle={vi.fn()}
                onSelectStory={onSelectStory}
            />
        );

        expect(container.textContent).toContain('Amber Tides');
        expect(container.textContent).toContain('1 story');

        const readBtn = Array.from(container.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === 'Read'
        );
        const dupBtn = Array.from(container.querySelectorAll('button')).find(
            (b) => b.getAttribute('title') === 'Duplicate story'
        );
        act(() => {
            readBtn?.click();
            dupBtn?.click();
        });
        expect(onSelectStory).toHaveBeenCalledWith(
            expect.objectContaining({ id: storyItem.id, data: storyItem.data }),
            'reader'
        );
        expect(handleDuplicateStory).toHaveBeenCalledWith(
            expect.objectContaining({ id: storyItem.id, data: storyItem.data })
        );

        // Filtered empty results state
        renderIntoRoot(
            <LibraryView
                activeStoryId="story_1700000000000"
                theme="light"
                libraryStories={[storyItem]}
                libraryCovers={{}}
                libraryAudioCounts={{}}
                librarySearchQuery="nonexistent"
                setLibrarySearchQuery={setLibrarySearchQuery}
                initializingStoryId={null}
                setView={vi.fn()}
                handleImport={vi.fn()}
                handleDeleteLibraryStory={vi.fn()}
                handleDuplicateStory={handleDuplicateStory}
                handleUpdateStoryCoverStyle={vi.fn()}
                onSelectStory={onSelectStory}
            />
        );
        expect(container.textContent).toContain('No stories match your search.');
        const clearBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Clear search')
        );
        act(() => {
            clearBtn?.click();
        });
        expect(setLibrarySearchQuery).toHaveBeenCalledWith('');
    });

    it('renders CastView and opens Introduce Character form modal', () => {
        const openFormModal = vi.fn();

        renderIntoRoot(
            <CastView
                view="cast"
                setView={vi.fn()}
                story={{
                    cast: [{ id: 'c1', name: 'Mara Vance', role: 'Protagonist' }],
                    sequences: [],
                    lore: []
                }}
                storyRef={createRef() as React.MutableRefObject<never>}
                setStory={vi.fn()}
                isInspectorMode={false}
                selectedSequence={null}
                selectedScene={null}
                loadedImages={{}}
                portraitLoading={{}}
                openEditModal={vi.fn()}
                openFormModal={openFormModal}
                showToast={vi.fn()}
                generateCharacterPortrait={vi.fn()}
                uploadCharacterPortrait={vi.fn()}
                removeCharacterPortrait={vi.fn()}
                audio={castAudio()}
            />
        );

        expect(container.textContent).toContain('Mara Vance');
        const addBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Add character')
        );
        act(() => {
            addBtn?.click();
        });
        expect(openFormModal).toHaveBeenCalledTimes(1);
    });

    it('renders LoreView with its facts and the buttons between pages', () => {
        const setLorePage = vi.fn();
        const loreItems = [
            { id: 'l1', topic: 'Old Harbor Law', detail: 'Curfew at dusk.', valid_from_act: 1 }
        ];

        renderIntoRoot(
            <LoreView
                view="lore"
                setView={vi.fn()}
                story={{ acts: [{ number: 1, title: 'Act I' }], lore: loreItems }}
                setStory={vi.fn()}
                isInspectorMode={false}
                selectedSequence={null}
                selectedScene={null}
                loreSearch=""
                setLoreSearch={vi.fn()}
                lorePage={1}
                setLorePage={setLorePage}
                filteredLore={loreItems}
                paginatedLore={loreItems}
                totalLorePages={2}
                isDraggingLoreTab={false}
                setIsDraggingLoreTab={vi.fn()}
                ragStatus="idle"
                handlePostGenLoreImport={vi.fn()}
                addFact={vi.fn()}
                editFact={vi.fn()}
                showToast={vi.fn()}
            />
        );

        expect(container.textContent).toContain('Old Harbor Law');
        const nextBtn = Array.from(container.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === 'Next'
        );
        act(() => {
            nextBtn?.click();
        });
        expect(setLorePage).toHaveBeenCalledTimes(1);
    });

    it('renders StructureView outline & sequence_dashboard and handles expand and add', () => {
        const toggleSequence = vi.fn();
        const handleAddScene = vi.fn();

        const sharedProps = {
            setView: vi.fn(),
            story: {
                acts: [{ number: 1, title: 'Act I', description: 'Setup' }],
                sequences: [
                    { number: 1, parent_act: 1, title: 'The Arrival', description: 'Arrive.' }
                ],
                scenes: {
                    '0': [{ number: 1, title: 'Harbor Pier', pov_character: 'Mara' }]
                },
                prose: {}
            },
            setStory: vi.fn(),
            isInspectorMode: false,
            selectedSequence: 0,
            setSelectedSequence: vi.fn(),
            selectedScene: null,
            setSelectedScene: vi.fn(),
            activeActTab: 0,
            setActiveActTab: vi.fn(),
            expandedSequences: { 0: true },
            toggleSequence,
            toggleAllSequencesInAct: vi.fn(),
            loading: false,
            runningStep: '',
            writeScene: vi.fn(),
            enableNarrativeLenses: false,
            allNarrativeModes: {},
            getSceneProseText: () => '',
            getSceneAudioStatus: () => ({ status: 'none' }),
            availableSceneAudioMap: {},
            availableSequenceAudioMap: {},
            isAnyAudioPlaying: false,
            isExportingSceneAudio: false,
            isExportingSequenceAudio: false,
            isExportingStoryAudio: false,
            enterReaderMode: vi.fn(),
            generateActsAndSequences: vi.fn(),
            handleResetStoryStage: vi.fn(),
            handleAddScene,
            handleDeleteScene: vi.fn(),
            handleMoveScene: vi.fn(),
            handleDownloadSceneAudio: vi.fn(),
            handleDownloadSequenceAudio: vi.fn(),
            playSceneAudio: vi.fn(),
            playStoredOrLiveSceneAudio: vi.fn(),
            stopAllAudioPlayback: vi.fn(),
            requestConfirm: vi.fn(),
            requestSceneWeaving: vi.fn(),
            requestSequenceWeaving: vi.fn(),
            updateSceneBlueprint: vi.fn(),
            openEditModal: vi.fn(),
            openFormModal: vi.fn(),
            showToast: vi.fn()
        };

        renderIntoRoot(<StructureView view="structure" {...sharedProps} />);
        expect(container.textContent).toContain('The Arrival');
        expect(container.textContent).toContain('Harbor Pier');

        renderIntoRoot(
            <StructureView
                view="sequence_dashboard"
                {...sharedProps}
                story={{
                    ...sharedProps.story,
                    scenes: {}
                }}
            />
        );
        const manualBtn = Array.from(container.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Add scene')
        );
        act(() => {
            manualBtn?.click();
        });
        expect(handleAddScene).toHaveBeenCalledWith(0);
    });
});
