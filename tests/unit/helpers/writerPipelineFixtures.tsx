import { vi } from 'vitest';
import React, { useRef, useState } from 'react';
import type { SlopAuditReport } from '@/types';
import {
    WriterView,
    type SceneBlueprintDraft,
    type WriterStory
} from '@/views';

function buildSampleWriterStory(): WriterStory {
    return {
        id: 'story_writer_1',
        title: 'The Salt Observatory',
        writing_mode: 'novel',
        cast: [
            { id: 'c1', name: 'Nora Vale', role: 'Protagonist', core_flaw: 'Withholds trust' },
            { id: 'c2', name: 'Julian Vance', role: 'Counterpart' }
        ],
        sequences: [{ number: 1, parent_act: 1, title: 'The Cold Pier' }],
        scenes: {
            '0': [
                {
                    id: 'sc_0_0',
                    number: 1,
                    title: 'Signal Fire',
                    scene_type: 'PROACTIVE',
                    pov_character: 'Nora Vale',
                    setting: 'North Jetty, midnight',
                    transition_jump: 'Two hours after the lighthouse blackout',
                    characters_present: ['Nora Vale'],
                    dominant_narrative_mode: 'BASELINE_NEUTRAL',
                    objective: 'Recover the logbook before the tide rises.',
                    scene_events: 'Nora unlatches the brass housing.',
                    value_shift: { start_state: 'Guarded', end_state: 'Exposed' },
                    exit_hook: 'Someone whistles from the foghorn catwalk.',
                    surface_activity: 'Prying open the salt-crusted locker.',
                    the_hinge_moment: 'The ink inside the ledger is still wet.',
                    main_character_heart: 'Afraid the handwriting is hers.',
                    other_character_heart: 'Wait-listed to protect the harbour master.',
                    atmospheric_overview: 'Sodium mist curls around iron pilings.',
                    modality_hand: ['Tight Close Third'],
                    user_edited: true
                },
                {
                    id: 'sc_0_1',
                    number: 2,
                    title: 'Aftermath at Dawn',
                    scene_type: 'REACTIVE',
                    pov_character: 'Nora Vale',
                    setting: 'Chartroom'
                }
            ]
        },
        beats: {
            '0-0': [
                {
                    beat_type: 'Action',
                    initiator: 'Nora Vale',
                    action: 'Pulls the rusted pin free.'
                }
            ]
        },
        prose: {
            '0-0': {
                final: 'Sodium mist curled around the iron pilings as Nora forced the brass latch.',
                stale: { reason: 'Objective modified', changedFields: ['objective'] } as unknown as boolean
            }
        },
        slop_allowlist: ['sodium mist']
    };
}

const sampleSlopAudit: SlopAuditReport = {
    hardHits: [],
    closerHits: [],
    flagHits: [],
    clusteredFlagHits: [],
    patternHits: [],
    densityHits: [],
    allHits: [
        {
            id: 'h1',
            severity: 'hard',
            categoryId: 'cliche_verb',
            categoryTitle: 'Cliche Verb',
            match: 'eyes widened',
            line: 1,
            start: 10,
            end: 22,
            sentence: 'Her eyes widened in the dark.',
            context: 'Her eyes widened in the dark.',
            note: 'Avoid overused physical tell.',
            isTrailingCloser: false,
            isClustered: false
        },
        {
            id: 'h2',
            severity: 'high_closer',
            categoryId: 'trailing_punch',
            categoryTitle: 'Dramatic Trailing Line',
            match: 'Everything would change.',
            line: 4,
            start: 80,
            end: 104,
            sentence: 'Everything would change.',
            context: 'Everything would change.',
            note: 'Trailing summary closer.',
            isTrailingCloser: true,
            isClustered: false
        }
    ],
    phraseCounts: {},
    categoryCounts: {},
    summary: {
        wordCount: 15,
        hardCount: 1,
        closerCount: 1,
        flagCount: 0,
        clusteredFlagCount: 0,
        patternCount: 0,
        densityCount: 0,
        emDashCount: 0,
        emDashPer1k: 0,
        emClusterCount: 0,
        shouldTriggerSurgicalGate: true,
        hasActionableItems: true,
        reasons: []
    }
};

interface HarnessOptions {
    initialWorkspaceTab?: string;
    onUpdateSceneBlueprint?: (seqIdx: number, sceneIdx: number, updates: Record<string, unknown>) => void;
    onCascade?: (seqIdx: number, sceneIdx: number) => void;
    onSlopClean?: (seqIdx: number, sceneIdx: number) => void;
    onAllowlist?: (term: string) => void;
    onEnterReader?: (seqIdx?: number, sceneIdx?: number) => void;
    onAutoGenerate?: (seqIdx: number, sceneIdx: number, opts?: { forceFullRewrite?: boolean }) => void;
    onSetSelectedScene?: (sceneIdx: number | null) => void;
    onToast?: (msg: string, type?: string) => void;
    onRegenerateAudio?: (seqIdx: number, sceneIdx: number) => void;
    audioStatus?: 'none' | 'ready' | 'stale';
    isAnyAudioPlaying?: boolean;
}

const WriterHarness: React.FC<HarnessOptions> = ({
    initialWorkspaceTab = 'blueprint',
    onUpdateSceneBlueprint = vi.fn(),
    onCascade = vi.fn(),
    onSlopClean = vi.fn(),
    onAllowlist = vi.fn(),
    onEnterReader = vi.fn(),
    onAutoGenerate = vi.fn(),
    onSetSelectedScene = vi.fn(),
    onToast = vi.fn(),
    onRegenerateAudio = vi.fn(),
    audioStatus = 'ready',
    isAnyAudioPlaying = false
}) => {
    const [story, setStory] = useState<WriterStory>(() => buildSampleWriterStory());
    const storyRef = useRef<WriterStory>(story);
    storyRef.current = story;

    const [activeSceneDropdown, setActiveSceneDropdown] = useState<string | null>(null);
    const [sceneWorkspaceTab, setSceneWorkspaceTab] = useState<string>(initialWorkspaceTab);
    const [isSceneSplitView, setIsSceneSplitView] = useState<boolean>(false);
    const [, setIsBlueprintCollapsed] = useState<boolean>(false);
    const [blueprintActiveTab, setBlueprintActiveTab] = useState<string>('narrative');
    const [isEditingSceneBlueprint, setIsEditingSceneBlueprint] = useState<boolean>(false);
    const [sceneBlueprintDraft, setSceneBlueprintDraft] = useState<SceneBlueprintDraft | null>(null);
    const [isEditingProseInline, setIsEditingProseInline] = useState<boolean>(false);
    const [inlineProseDraft, setInlineProseDraft] = useState<string>('');
    const [enableNarrativeLenses, setEnableNarrativeLenses] = useState<boolean>(true);
    const [slopAuditDrawerOpen, setSlopAuditDrawerOpen] = useState<boolean>(false);
    const [slopAuditFilter, setSlopAuditFilter] = useState<string>('all');
    const [slopAllowlistExpanded, setSlopAllowlistExpanded] = useState<boolean>(false);

    return (
        <WriterView
            view="writer"
            setView={vi.fn()}
            story={story}
            storyRef={storyRef}
            setStory={setStory}
            isInspectorMode={false}
            selectedSequence={0}
            selectedScene={0}
            setSelectedScene={onSetSelectedScene}
            activeSceneDropdown={activeSceneDropdown}
            setActiveSceneDropdown={setActiveSceneDropdown}
            sceneWorkspaceTab={sceneWorkspaceTab}
            setSceneWorkspaceTab={setSceneWorkspaceTab}
            isSceneSplitView={isSceneSplitView}
            setIsSceneSplitView={setIsSceneSplitView}
            setIsBlueprintCollapsed={setIsBlueprintCollapsed}
            blueprintActiveTab={blueprintActiveTab}
            setBlueprintActiveTab={setBlueprintActiveTab}
            isEditingSceneBlueprint={isEditingSceneBlueprint}
            setIsEditingSceneBlueprint={setIsEditingSceneBlueprint}
            sceneBlueprintDraft={sceneBlueprintDraft}
            setSceneBlueprintDraft={setSceneBlueprintDraft}
            isEditingProseInline={isEditingProseInline}
            setIsEditingProseInline={setIsEditingProseInline}
            inlineProseDraft={inlineProseDraft}
            setInlineProseDraft={setInlineProseDraft}
            allNarrativeModes={{ BASELINE_NEUTRAL: {}, POETIC_LYRICAL: {} }}
            enableNarrativeLenses={enableNarrativeLenses}
            setEnableNarrativeLenses={setEnableNarrativeLenses}
            collapsedBeats={{}}
            toggleBeats={vi.fn()}
            expandedBeatAnalysis={{}}
            toggleBeatAnalysis={vi.fn()}
            loading={false}
            loadingImages={{}}
            loadedImages={{}}
            isExportingSceneAudio={false}
            isRegeneratingSceneAudio={false}
            isDirectingVoices={false}
            isAnyAudioPlaying={isAnyAudioPlaying}
            isRunningEditorialHarness={false}
            isRunningManualSlopClean={false}
            writerSlopAudit={sampleSlopAudit}
            slopAuditDrawerOpen={slopAuditDrawerOpen}
            setSlopAuditDrawerOpen={setSlopAuditDrawerOpen}
            slopAuditFilter={slopAuditFilter}
            setSlopAuditFilter={setSlopAuditFilter}
            slopAllowlistExpanded={slopAllowlistExpanded}
            setSlopAllowlistExpanded={setSlopAllowlistExpanded}
            getSceneAudioStatus={() => ({ status: audioStatus })}
            updateSceneBlueprint={onUpdateSceneBlueprint}
            updateCharacterStateForScene={vi.fn()}
            handleAutoGenerateScene={onAutoGenerate}
            handleCascadeSceneToProse={onCascade}
            handleDismissStaleProse={vi.fn()}
            handleDownloadSceneAudio={vi.fn()}
            handleRegenerateSceneAudio={onRegenerateAudio}
            handleDirectSceneVoices={vi.fn()}
            handleAddBeat={vi.fn()}
            handleBeatChange={vi.fn()}
            handleDeleteBeat={vi.fn()}
            generateSceneImage={vi.fn()}
            generateBeatImage={vi.fn()}
            deleteSceneImage={vi.fn()}
            deleteBeatImage={vi.fn()}
            copyFullScene={vi.fn()}
            enterReaderMode={onEnterReader}
            playSceneAudio={vi.fn()}
            stopAllAudioPlayback={vi.fn()}
            runAutonomousEditorialHarness={vi.fn()}
            setEditorialScopeSceneId={vi.fn()}
            handleRunManualSlopClean={onSlopClean}
            handleAddStoryAllowlistItem={onAllowlist}
            handleRemoveStoryAllowlistItem={vi.fn()}
            openEditModal={vi.fn()}
            openCritiqueModal={vi.fn()}
            showToast={onToast}
        />
    );
};

export { buildSampleWriterStory, WriterHarness };
