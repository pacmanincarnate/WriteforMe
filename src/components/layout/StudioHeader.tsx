/**
 * @module components/layout/StudioHeader
 * Sticky top header: navigation menu on a phone, Bookshelf and story links, the running step with
 * its Stop button (Autopilot's button when nothing runs), and the theme switch.
 */

import React from 'react';
import { LiveCreationIsland } from '@/components/common';
import { ChevronRight, Feather, Menu, Moon, Square, Sun } from '@/components/icons';
import { VIEW_LABELS } from '@/config';
import { BLANK_STORY_TITLE, hasStoryStarted } from '@/domain/lifecycle';
import type { RunningWork } from '@/domain/story';
import { useRunningWork, type PipelineTab } from '@/hooks';
import type { Story } from '@/types';

export interface StudioHeaderProps {
    view: string;
    setView: (viewId: string) => void;
    story: Story;
    theme: string;
    toggleTheme: () => void;
    setIsSidebarOpen: (open: boolean) => void;
    refreshLibrary: () => void | Promise<void>;
    loading: boolean;
    loadingStep: string;
    continuousAutopilot: boolean;
    handleAutopilot: (opts?: { fromSetup?: boolean }) => void | Promise<void>;
    isAudioAutopilotRunning: boolean;
    handleToggleAudioAutopilot: () => void;
    isMcpConnected: boolean;
    activePipelineWork: RunningWork | null;
    setPipelineDisplayMode: (tab: PipelineTab) => void;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({
    view,
    setView,
    story,
    theme,
    toggleTheme,
    setIsSidebarOpen,
    refreshLibrary,
    loading,
    loadingStep,
    continuousAutopilot,
    handleAutopilot,
    isAudioAutopilotRunning,
    handleToggleAudioAutopilot,
    isMcpConnected,
    activePipelineWork,
    setPipelineDisplayMode
}) => {
    const toggleAutopilot = () => void handleAutopilot({ fromSetup: view === 'setup' });
    const running = useRunningWork({
        loading,
        loadingStep,
        work: activePipelineWork,
        continuousAutopilot,
        toggleAutopilot,
        isAudioAutopilotRunning,
        toggleAudioAutopilot: handleToggleAudioAutopilot
    });
    if (view === 'reader') return null;
    const hasStory = hasStoryStarted(story);

    return (
        <header className="studio-top-header border-b border-edge backdrop-blur-md z-30 sticky top-0 shadow-2xs flex flex-col justify-center">
            <div
                className="w-full flex items-center justify-between gap-3 overflow-x-auto overflow-y-hidden no-scrollbar touch-scroll touch-scroll-x py-2 md:py-0 md:h-full px-2 md:px-6 min-w-0"
                style={{
                    WebkitOverflowScrolling: 'touch',
                    touchAction: 'pan-x pan-y',
                    overscrollBehaviorX: 'contain'
                }}
                onWheel={(e) => {
                    if (
                        e.deltaY &&
                        !e.deltaX &&
                        e.currentTarget.scrollWidth > e.currentTarget.clientWidth
                    ) {
                        e.currentTarget.scrollLeft += e.deltaY;
                    }
                }}
            >
                <div className="flex items-center gap-2.5 flex-1 min-w-11 sm:min-w-0">
                    <button
                        onClick={() => setIsSidebarOpen(true)}
                        className="md:hidden text-ink-600 hover:text-ink-900 p-2 min-h-[2.75rem] min-w-[2.75rem] flex items-center justify-center rounded-xl bg-mist-100 hover:bg-wash border border-edge-strong transition-colors shrink-0 shadow-2xs cursor-pointer active:scale-95"
                        aria-label="Open menu"
                    >
                        <Menu size={18} />
                    </button>

                    {/* Breadcrumbs */}
                    <div className="flex items-center gap-2 text-xs text-ink-500 min-w-0">
                        {hasStory && (
                            <>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setView('library');
                                        refreshLibrary();
                                    }}
                                    className="hidden sm:inline hover:text-gold-ink cursor-pointer font-medium transition-colors whitespace-nowrap"
                                >
                                    {VIEW_LABELS.library}
                                </button>
                                <ChevronRight size={12} className="hidden sm:block text-ink-300 shrink-0" />
                                <button
                                    type="button"
                                    onClick={() => setView('dashboard')}
                                    className={`font-serif font-bold text-ink-900 hover:text-gold-ink cursor-pointer min-w-0 max-w-[8.75rem] sm:max-w-[15rem] truncate transition-colors whitespace-nowrap ${
                                        // On a phone the running step takes the title's room.
                                        running.isRunning ? 'hidden sm:inline' : ''
                                    }`}
                                >
                                    {story.title || BLANK_STORY_TITLE}
                                </button>
                            </>
                        )}
                    </div>

                    {isMcpConnected && (
                        <span
                            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gold-tint text-gold-ink border border-gold-edge shadow-2xs whitespace-nowrap ml-1"
                            title="Connected on port 3002"
                        >
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            MCP
                        </span>
                    )}
                </div>

                <div
                    className={`flex items-center gap-2 min-w-0 sm:max-w-[60%] ml-auto pr-1 ${
                        running.isRunning ? 'max-sm:flex-auto' : 'pl-2'
                    }`}
                >
                    <span role="status" className="sr-only">
                        {running.announcement}
                    </span>
                    {running.isRunning && (
                        <LiveCreationIsland
                            title={running.title}
                            detail={running.detail}
                            since={running.since}
                            onOpen={
                                running.isAudioJob
                                    ? undefined
                                    : () => {
                                          setPipelineDisplayMode(isAudioAutopilotRunning ? 'audio' : 'story');
                                          setView('pipeline');
                                      }
                            }
                        />
                    )}
                    {(hasStory || running.isRunning) && (
                        <button
                            onClick={running.isRunning ? running.stop : toggleAutopilot}
                            disabled={running.isStopping}
                            aria-label={running.isRunning ? undefined : 'Start Autopilot'}
                            className="px-3 py-1.5 min-h-11 md:min-h-0 max-sm:ml-auto rounded-full font-bold text-xs flex items-center gap-1.5 shadow-2xs transition-all active:scale-95 border shrink-0 whitespace-nowrap bg-surface border-edge-strong hover:border-edge-300 text-ink-800 disabled:opacity-60"
                        >
                            {running.isRunning ? (
                                <Square size={11} className="text-blush-600 fill-current" aria-hidden="true" />
                            ) : (
                                <Feather size={13} className="text-ember-600" aria-hidden="true" />
                            )}
                            {running.isStopping ? 'Stopping' : running.isRunning ? 'Stop' : 'Autopilot'}
                        </button>
                    )}

                    {/* THEME SWITCH BUTTON */}
                    <button
                        onClick={toggleTheme}
                        className={`p-2 min-h-[2.375rem] min-w-[2.375rem] rounded-full border border-edge-strong hover:border-edge-300 bg-surface text-ink-700 hover:text-ink-900 shadow-2xs hover:scale-105 active:scale-95 transition-all flex items-center justify-center shrink-0 cursor-pointer ${
                            // A phone has no room for it beside the running step; Settings has it too.
                            running.isRunning ? 'max-sm:hidden' : ''
                        }`}
                        title={theme === 'dark' ? 'Use light mode' : 'Use dark mode'}
                        aria-label={theme === 'dark' ? 'Use light mode' : 'Use dark mode'}
                    >
                        {theme === 'dark' ? (
                            <Sun size={15} className="text-[#C9A96E]" />
                        ) : (
                            <Moon size={15} className="text-ink-600" />
                        )}
                    </button>
                </div>
            </div>
        </header>
    );
};
