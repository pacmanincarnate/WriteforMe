/**
 * @module components/layout/StudioSidebar
 * Fixed collapsible studio navigation sidebar with workspace links, creative spaces,
 * manuscript hierarchy tree, system/settings links, and EPUB/TXT/JSON import & export actions.
 */

import React from 'react';
import {
    Activity,
    BookOpen,
    ChevronLeft,
    ChevronRight,
    Feather,
    Headphones,
    History,
    Layers,
    Library,
    RefreshCw,
    Plus,
    Settings,
    Workflow,
    X
} from '@/components/icons';
import { APP_VERSION, VIEW_LABELS } from '@/config';
import { hasStoryStarted } from '@/domain/lifecycle';
import type { Story } from '@/types';
import { SidebarStoryTree } from './SidebarStoryTree';

export interface SidebarAudioSummary {
    readyCount: number;
    totalDrafted: number;
}

export interface SidebarSceneAudioStatus {
    status: string;
    [key: string]: unknown;
}

export interface StudioSidebarProps {
    view: string;
    setView: (viewId: string) => void;
    story: Story;
    selectedSequence: number | null;
    setSelectedSequence: (seqIdx: number | null) => void;
    selectedScene: number | null;
    setSelectedScene: (sceneIdx: number | null) => void;
    isSidebarOpen: boolean;
    setIsSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>;
    isSidebarCollapsed: boolean;
    setIsSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
    collapsedActs: Record<number, boolean>;
    toggleAct: (actIdx: number) => void;
    loading: boolean;
    continuousAutopilot: boolean;
    isAudioAutopilotRunning: boolean;
    isAudioAutopilotQueued: boolean;
    storyAudioSummary: SidebarAudioSummary;
    refreshLibrary: () => void | Promise<void>;
    handleAutopilot: (opts?: { fromSetup?: boolean }) => void | Promise<void>;
    handleToggleAudioAutopilot: () => void;
    enterReaderMode: (seqIdx?: number, sceneIdx?: number) => void;
    getSceneProseText: (story: Story, seqIdx: number, sceneIdx: number) => string;
    getSceneAudioStatus: (seqIdx: number, sceneIdx: number) => SidebarSceneAudioStatus;
    hasAvailableUpdate?: boolean;
    availableUpdateVersion?: string | null;
    isCheckingUpdates?: boolean;
    onCheckForUpdates?: () => void;
    onOpenUpdateModal?: () => void;
}

export const StudioSidebar: React.FC<StudioSidebarProps> = ({
    view,
    setView,
    story,
    selectedSequence,
    setSelectedSequence,
    selectedScene,
    setSelectedScene,
    isSidebarOpen,
    setIsSidebarOpen,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    collapsedActs,
    toggleAct,
    loading,
    continuousAutopilot,
    isAudioAutopilotRunning,
    isAudioAutopilotQueued,
    storyAudioSummary,
    refreshLibrary,
    handleAutopilot,
    handleToggleAudioAutopilot,
    enterReaderMode,
    getSceneProseText,
    getSceneAudioStatus,
    hasAvailableUpdate = false,
    availableUpdateVersion = null,
    isCheckingUpdates = false,
    onCheckForUpdates,
    onOpenUpdateModal
}) => {
    // Places in a story, and runs over one, are only here while there is one.
    const hasStory = hasStoryStarted(story);

    return (
        <>
            {/* Mobile Backdrop Scrim Overlay */}
            {isSidebarOpen && view !== 'reader' && (
                <div
                    onClick={() => setIsSidebarOpen(false)}
                    className="fixed inset-0 z-40 bg-stone-900/40 backdrop-blur-xs md:hidden animate-fade-in"
                    aria-label="Dismiss sidebar overlay"
                />
            )}

            {/* FIXED SIDEBAR NAVIGATION (Light Scandinavian Parchment / Dark Atelier Nuit) */}
            <div
                className={`studio-sidebar ${
                    isSidebarCollapsed ? 'collapsed md:w-16' : ''
                } fixed inset-y-0 left-0 z-50 w-72 bg-sidebar border-r border-edge flex flex-col transform transition-all duration-300 md:translate-x-0 ${
                    isSidebarOpen ? 'translate-x-0' : '-translate-x-full'
                } ${view === 'reader' ? 'hidden md:hidden' : ''} shadow-sm`}
            >
                {/* Studio Logo Header */}
                <div className="sidebar-header relative h-[var(--studio-bar-h)] px-3.5 flex justify-between items-center border-b border-edge bg-surface/70 backdrop-blur-sm">
                    <div className="sidebar-brand flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-xl overflow-hidden border border-gold-edge shadow-sm flex-shrink-0 bg-btn flex items-center justify-center">
                            <img src="ELPIcon2.jpg" alt="EllipsisProse Icon" className="w-full h-full object-cover" />
                        </div>
                        <div className="nav-label">
                            <h2 className="font-bold text-sm text-ink-900 tracking-tight flex items-center gap-1.5 font-display">
                                EllipsisProse{' '}
                                {hasAvailableUpdate && onOpenUpdateModal ? (
                                    <button
                                        type="button"
                                        onClick={onOpenUpdateModal}
                                        className="font-sans text-xs tabular-nums font-bold bg-gold-tint text-gold-ink border border-gold-edge px-2 py-0.5 rounded-full inline-flex items-center gap-1 hover:brightness-95 transition-all cursor-pointer"
                                        title={`Version ${availableUpdateVersion || ''} is ready`}
                                    >
                                        <span>{APP_VERSION}</span>
                                        <span className="w-1.5 h-1.5 rounded-full bg-gold animate-pulse" />
                                    </button>
                                ) : (
                                    <span className="font-sans text-xs tabular-nums font-bold bg-mist-200/80 text-ink-700 px-2 py-0.5 rounded-full">
                                        {APP_VERSION}
                                    </span>
                                )}
                            </h2>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => setIsSidebarCollapsed((prev) => !prev)}
                        className="sidebar-toggle hidden md:flex shrink-0 items-center justify-center text-ink-400 hover:text-ink-800 p-1.5 rounded-lg hover:bg-wash transition-colors"
                        title={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                        aria-expanded={!isSidebarCollapsed}
                    >
                        {isSidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                    </button>
                    <button
                        onClick={() => setIsSidebarOpen(false)}
                        className="md:hidden text-ink-400 hover:text-ink-800 p-2 min-h-[2.75rem] min-w-[2.75rem] flex items-center justify-center rounded-lg hover:bg-wash transition-colors"
                        aria-label="Close Navigation Menu"
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Semantic Grouped Navigation */}
                <div
                    className="sidebar-nav flex-1 overflow-y-auto p-3 space-y-4"
                    onClick={(e) => {
                        // On a phone the sidebar is a drawer over the page: picking a place or starting a run closes it.
                        if ((e.target as HTMLElement).closest('.nav-btn')) setIsSidebarOpen(false);
                    }}
                >
                    {/* SPACE 1: STUDIO WORKSPACE */}
                    <div className="space-y-0.5">
                        <button
                            onClick={() => {
                                setView('library');
                                refreshLibrary();
                            }}
                            className={`nav-btn ${view === 'library' ? 'active' : ''}`}
                            title={VIEW_LABELS.library}
                        >
                            <Library size={15} /> <span className="nav-label">{VIEW_LABELS.library}</span>
                        </button>
                        <button
                            onClick={() => setView('setup')}
                            className={`nav-btn ${view === 'setup' ? 'active' : ''}`}
                            title={VIEW_LABELS.setup}
                        >
                            <Plus size={15} /> <span className="nav-label">{VIEW_LABELS.setup}</span>
                        </button>
                    </div>

                    {hasStory && (
                        <>
                            <div className="space-y-0.5">
                                <button
                                    onClick={() => setView('dashboard')}
                                    className={`nav-btn ${
                                        ['dashboard', 'cast', 'relationships', 'lore', 'inspector'].includes(view) ? 'active' : ''
                                    }`}
                                    title={VIEW_LABELS.dashboard}
                                >
                                    <Activity size={15} /> <span className="nav-label">{VIEW_LABELS.dashboard}</span>
                                </button>
                                <button
                                    onClick={() => setView('pipeline')}
                                    className={`nav-btn ${view === 'pipeline' ? 'active' : ''}`}
                                    title={VIEW_LABELS.pipeline}
                                >
                                    <div className="relative flex items-center">
                                        <Workflow size={15} />
                                        {(loading || continuousAutopilot || isAudioAutopilotRunning) && (
                                            <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                                        )}
                                    </div>
                                    <span className="nav-label flex items-center justify-between flex-1">
                                        <span>{VIEW_LABELS.pipeline}</span>
                                        {(loading || continuousAutopilot || isAudioAutopilotRunning) && (
                                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse ml-1" />
                                        )}
                                    </span>
                                </button>
                                <button
                                    onClick={() => setView('structure')}
                                    className={`nav-btn ${
                                        [
                                            'structure',
                                            'board',
                                            'sequence_dashboard',
                                            'chapter_dashboard',
                                            'writer',
                                            'directive',
                                            'editorial'
                                        ].includes(view)
                                            ? 'active'
                                            : ''
                                    }`}
                                    title={VIEW_LABELS.structure}
                                >
                                    <Layers size={15} /> <span className="nav-label">{VIEW_LABELS.structure}</span>
                                </button>
                                <button
                                    onClick={() => enterReaderMode()}
                                    className={`nav-btn ${view === 'reader' ? 'active' : ''}`}
                                    title={VIEW_LABELS.reader}
                                >
                                    <BookOpen size={15} /> <span className="nav-label">{VIEW_LABELS.reader}</span>
                                </button>
                            </div>

                            {/* Runs, not places: each row says what a click does. Autopilot asks before it starts. */}
                            <div className="space-y-0.5">
                                <button
                                    type="button"
                                    onClick={() => handleAutopilot({ fromSetup: view === 'setup' })}
                                    disabled={!continuousAutopilot && (loading || isAudioAutopilotRunning)}
                                    className={`nav-btn ${continuousAutopilot ? 'active' : ''}`}
                                    title={continuousAutopilot ? 'Stop Autopilot' : 'Start Autopilot'}
                                >
                                    <Feather size={15} />
                                    <span className="nav-label flex items-center justify-between flex-1 gap-2">
                                        <span>Autopilot</span>
                                        <span className="text-xs font-normal text-ink-500">
                                            {continuousAutopilot ? 'Stop' : 'Start'}
                                        </span>
                                    </span>
                                </button>
                                <button
                                    type="button"
                                    onClick={handleToggleAudioAutopilot}
                                    disabled={loading && !continuousAutopilot && !isAudioAutopilotRunning}
                                    className={`nav-btn ${isAudioAutopilotRunning ? 'active' : ''}`}
                                    title={
                                        isAudioAutopilotRunning
                                            ? `Stop Audio Autopilot (${storyAudioSummary.readyCount} of ${storyAudioSummary.totalDrafted} scenes recorded)`
                                            : isAudioAutopilotQueued
                                              ? 'Audio Autopilot starts when Autopilot finishes. Click to cancel.'
                                              : 'Start Audio Autopilot'
                                    }
                                >
                                    <Headphones size={15} />
                                    <span className="nav-label flex items-center justify-between flex-1 gap-2 min-w-0">
                                        <span className="truncate">Audio Autopilot</span>
                                        <span className="text-xs font-normal text-ink-500 tabular-nums shrink-0">
                                            {isAudioAutopilotRunning
                                                ? `${storyAudioSummary.readyCount} of ${storyAudioSummary.totalDrafted} · Stop`
                                                : isAudioAutopilotQueued
                                                  ? 'Queued'
                                                  : 'Start'}
                                        </span>
                                    </span>
                                </button>
                            </div>

                            <SidebarStoryTree
                                view={view}
                                setView={setView}
                                story={story}
                                selectedSequence={selectedSequence}
                                setSelectedSequence={setSelectedSequence}
                                selectedScene={selectedScene}
                                setSelectedScene={setSelectedScene}
                                setIsSidebarOpen={setIsSidebarOpen}
                                collapsedActs={collapsedActs}
                                toggleAct={toggleAct}
                                getSceneProseText={getSceneProseText}
                                getSceneAudioStatus={getSceneAudioStatus}
                            />
                        </>
                    )}

                    {/* SYSTEM & SETTINGS */}
                    <div className="space-y-0.5 pt-2 border-t border-edge">
                        <button
                            onClick={() => setView('settings')}
                            className={`nav-btn ${view === 'settings' ? 'active' : ''}`}
                            title={VIEW_LABELS.settings}
                        >
                            <Settings size={15} /> <span className="nav-label">{VIEW_LABELS.settings}</span>
                        </button>
                        <button
                            onClick={() => setView('logs')}
                            className={`nav-btn ${view === 'logs' ? 'active' : ''}`}
                            title={VIEW_LABELS.logs}
                        >
                            <History size={15} /> <span className="nav-label">{VIEW_LABELS.logs}</span>
                        </button>
                        {onCheckForUpdates && (
                            <button
                                type="button"
                                onClick={hasAvailableUpdate && onOpenUpdateModal ? onOpenUpdateModal : onCheckForUpdates}
                                disabled={isCheckingUpdates}
                                className="nav-btn"
                                title={
                                    hasAvailableUpdate
                                        ? `Version ${availableUpdateVersion || ''} is ready`
                                        : 'Check for updates'
                                }
                            >
                                <div className="relative flex items-center">
                                    <RefreshCw size={15} className={isCheckingUpdates ? 'animate-spin' : ''} />
                                    {hasAvailableUpdate && (
                                        <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-gold animate-pulse" />
                                    )}
                                </div>
                                <span className="nav-label flex items-center justify-between flex-1 gap-1.5">
                                    <span>{isCheckingUpdates ? 'Checking…' : 'Check for Updates'}</span>
                                    {hasAvailableUpdate && (
                                        <span className="text-xs font-bold bg-gold-tint text-gold-ink px-1.5 py-0.5 rounded-full border border-gold-edge shrink-0">
                                            Update
                                        </span>
                                    )}
                                </span>
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
};
