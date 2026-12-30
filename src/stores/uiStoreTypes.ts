/**
 * @module stores/uiStoreTypes
 * Shared UI-store contracts: navigation/selection state, toast shapes, and the
 * imperative confirm/form modal promise options.
 */

import type { ThinkingBudgets } from '@/config';

export interface ToastBookCard {
    title: string;
    coverSrc?: string | null;
    badge?: string;
    story?: Record<string, unknown>;
    audioCount?: number;
    totalScenes?: number;
    onRead?: () => void;
    onListen?: () => void;
    onStudio?: () => void;
}

export interface ToastState {
    message: string;
    /** 'success' | 'error' | 'info' | 'warning'; callers also pass other labels, shown with the default style. */
    type?: string;
    bookCard?: ToastBookCard | null;
    /** View id this toast opens when clicked; set only on toasts held in `actionToasts`. */
    goTo?: string;
    /** The message says why a run ended: shown even after a dismissal, and in the Reading Room. */
    isRunEnd?: boolean;
    [key: string]: unknown;
}

export interface ConfirmModalState {
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    secondaryLabel: string | null;
    isSecondaryDestructive: boolean;
    danger: boolean;
    warning: boolean;
    onConfirm: (() => void) | null;
    onSecondary: (() => void) | null;
    onCancel: (() => void) | null;
}

export interface RequestConfirmOptions {
    title: string;
    message?: string;
    confirmLabel?: string;
    cancelLabel?: string;
    secondaryLabel?: string | null;
    /** Puts the second button far left, in the colour of a deletion. */
    isSecondaryDestructive?: boolean;
    danger?: boolean;
    warning?: boolean;
    onConfirm?: () => void;
    onSecondary?: () => void;
}

export interface FormModalField {
    name: string;
    label: string;
    type?: string;
    defaultValue?: string;
    placeholder?: string;
    required?: boolean;
    [key: string]: unknown;
}

export interface FormModalState {
    isOpen: boolean;
    title: string;
    subtitle: string;
    fields: FormModalField[];
    submitLabel: string;
    cancelLabel: string;
    /** With a label the form also offers to remove what it edits. */
    removeLabel?: string;
    onRemove?: () => void;
    onSubmit: ((formData: Record<string, unknown>) => void) | null;
    onCancel: (() => void) | null;
}

export interface ShowToastOptions {
    /** Milliseconds before the toast hides itself; 0 or less keeps it until dismissed. */
    durationMs?: number;
    bookCard?: ToastBookCard | null;
    /**
     * View id where the author acts on this message. The toast then stays until it is clicked
     * (which opens that view), dismissed, or the view is opened another way. Ignored when the
     * author is already there, or dismissed the last one for that view. See docs/TOASTS.md.
     */
    goTo?: string;
    /** The message says why a run ended: shown even after a dismissal, and in the Reading Room. */
    isRunEnd?: boolean;
    [key: string]: unknown;
}

export interface OpenFormModalOptions {
    title: string;
    subtitle?: string;
    fields: FormModalField[];
    submitLabel?: string;
    cancelLabel?: string;
    removeLabel?: string;
    onRemove?: () => void;
    onSubmit?: (formData: Record<string, unknown>) => void;
}

export interface UiState {
    view: string;
    selectedAct: number | null;
    selectedSequence: number | null;
    selectedScene: number | null;
    isInspectorMode: boolean;
    isSidebarOpen: boolean;
    isSidebarCollapsed: boolean;
    settingsTab: string;
    libraryViewMode: string;
    librarySortBy: string;
    librarySearchQuery: string;
    matrixView: 'grid' | 'list';
    /** The Writer's Changes switch: changed text in a scene is marked. */
    isShowingSceneEdits: boolean;
    /** The levels of "By step" in Settings, kept while one level for all steps is tried. */
    thinkingByStep: ThinkingBudgets | null;
    /** Text typed on Settings > Prompts and not saved yet, by prompt, kept while other pages are open. */
    promptDrafts: Record<string, string>;
    toast: ToastState | null;
    /** Toasts that wait for the author, one per destination view, oldest first. */
    actionToasts: ToastState[];
    confirmModalState: ConfirmModalState;
    formModalState: FormModalState;
}

export interface UiStoreActions {
    setView: (nextOrUpdater: string | ((prev: string) => string)) => string;
    setSelectedAct: (nextOrUpdater: (number | null) | ((prev: number | null) => number | null)) => void;
    setSelectedSequence: (
        nextOrUpdater: (number | null) | ((prev: number | null) => number | null)
    ) => void;
    setSelectedScene: (
        nextOrUpdater: (number | null) | ((prev: number | null) => number | null)
    ) => void;
    setIsInspectorMode: (nextOrUpdater: boolean | ((prev: boolean) => boolean)) => void;
    toggleInspectorMode: () => void;
    setIsSidebarOpen: (nextOrUpdater: boolean | ((prev: boolean) => boolean)) => void;
    setIsSidebarCollapsed: (nextOrUpdater: boolean | ((prev: boolean) => boolean)) => void;
    toggleSidebarCollapsed: () => void;
    setSettingsTab: (tab: string) => void;
    setThinkingByStep: (budgets: ThinkingBudgets) => void;
    /** `null` drops the draft. */
    setPromptDraft: (key: string, text: string | null) => void;
    /** Opens Settings on the model service and its key. */
    openModelSettings: () => void;
    setLibraryViewMode: (mode: string) => void;
    setLibrarySortBy: (sortBy: string) => void;
    setLibrarySearchQuery: (query: string) => void;
    setMatrixView: (mode: 'grid' | 'list') => void;
    setShowingSceneEdits: (isShowing: boolean) => void;
    /**
     * Shows a toast and schedules its dismissal; a newer toast replaces the current one.
     * With `options.goTo` the toast waits in `actionToasts` instead and does not time out.
     */
    showToast: (message: string, type?: ToastState['type'], options?: ShowToastOptions | null) => void;
    /** Hides the current toast and cancels its timer. */
    dismissToast: () => void;
    /** Removes the waiting toast for a view without going there. */
    dismissActionToast: (goTo: string) => void;
    /** Opens the view a waiting toast points at; opening a view clears its toast. */
    openActionToast: (goTo: string) => void;
    /** Drops every waiting toast; they belong to the story that was open. */
    clearActionToasts: () => void;
    requestConfirm: (opts: RequestConfirmOptions) => Promise<boolean | 'secondary'>;
    openFormModal: (opts: OpenFormModalOptions) => Promise<Record<string, unknown> | null>;
    hydrateFromStorage: () => void;
}

export type UiStore = UiState & UiStoreActions;
