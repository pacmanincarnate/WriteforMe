/**
 * @module hooks/useSceneWorkspaceState
 * UI state of the scene page: focus mode, whether the plan or the text shows, or both side by side,
 * the menu of scene actions, and the slop audit drawer. The menu and the drawer close whenever the
 * writer moves to another scene or view.
 */

import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

type Setter<T> = Dispatch<SetStateAction<T>>;

/** 'write' | 'audio' | null */
export type SceneActionDropdown = string | null;

/** The dropdown stays open for clicks inside an element with this class. */
export const SCENE_ACTION_DROPDOWN_CONTAINER_SELECTOR = '.scene-action-tiles-wrap';

export interface UseSceneWorkspaceStateParams {
    selectedSequence: number | null;
    selectedScene: number | null;
    view: string;
}

export interface UseSceneWorkspaceStateResult {
    isWriterFocusMode: boolean;
    setIsWriterFocusMode: Setter<boolean>;
    /** The plan is 'blueprint', the text 'manuscript'. */
    sceneWorkspaceTab: string;
    setSceneWorkspaceTab: Setter<string>;
    /** The plan and the text side by side, where the window is wide. */
    isSceneSplitView: boolean;
    setIsSceneSplitView: Setter<boolean>;
    activeSceneDropdown: SceneActionDropdown;
    setActiveSceneDropdown: Setter<SceneActionDropdown>;
    slopAuditDrawerOpen: boolean;
    setSlopAuditDrawerOpen: Setter<boolean>;
    isRunningManualSlopClean: boolean;
    setIsRunningManualSlopClean: Setter<boolean>;
}

export function useSceneWorkspaceState({
    selectedSequence,
    selectedScene,
    view
}: UseSceneWorkspaceStateParams): UseSceneWorkspaceStateResult {
    const [slopAuditDrawerOpen, setSlopAuditDrawerOpen] = useState(false);
    const [isRunningManualSlopClean, setIsRunningManualSlopClean] = useState(false);

    const [isWriterFocusMode, setIsWriterFocusMode] = useState(false);

    const [sceneWorkspaceTab, setSceneWorkspaceTab] = useState('blueprint');
    const [isSceneSplitView, setIsSceneSplitView] = useState(false);
    const [activeSceneDropdown, setActiveSceneDropdown] = useState<SceneActionDropdown>(null);

    // Leaving a scene or view closes its transient panels.
    useEffect(() => {
        setActiveSceneDropdown(null);
        setSlopAuditDrawerOpen(false);
    }, [selectedSequence, selectedScene, view]);

    // An open scene action dropdown closes on Escape or a click outside its container.
    useEffect(() => {
        if (!activeSceneDropdown) return;
        const handleOutsideClick = (event: MouseEvent) => {
            const target = event.target as Element | null;
            if (!target?.closest?.(SCENE_ACTION_DROPDOWN_CONTAINER_SELECTOR)) {
                setActiveSceneDropdown(null);
            }
        };
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setActiveSceneDropdown(null);
        };
        document.addEventListener('mousedown', handleOutsideClick);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handleOutsideClick);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [activeSceneDropdown]);

    return {
        isWriterFocusMode,
        setIsWriterFocusMode,
        sceneWorkspaceTab,
        setSceneWorkspaceTab,
        isSceneSplitView,
        setIsSceneSplitView,
        activeSceneDropdown,
        setActiveSceneDropdown,
        slopAuditDrawerOpen,
        setSlopAuditDrawerOpen,
        isRunningManualSlopClean,
        setIsRunningManualSlopClean,
    };
}
