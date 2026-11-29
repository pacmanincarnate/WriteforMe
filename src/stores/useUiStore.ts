/**
 * @module stores/useUiStore
 * Zustand store managing navigation (`view`, selected act/sequence/scene), sidebar chrome,
 * inspector toggle, toast notifications, and imperative confirm/form dialog promises.
 */

import { create } from 'zustand';
import { STORAGE_KEYS } from '@/config';
import {
    readStorageBool,
    readStorageNullableString,
    readStorageString,
    removeStorageKey,
    writeStorageValue
} from './storageHelpers';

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
    [key: string]: unknown;
}

export interface ConfirmModalState {
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    cancelLabel: string;
    secondaryLabel: string | null;
    danger: boolean;
    warning: boolean;
    onConfirm: (() => void) | null;
    onSecondary: (() => void) | null;
    onCancel: (() => void) | null;
}

export interface RequestConfirmOptions {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    secondaryLabel?: string | null;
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
    [key: string]: unknown;
}

export interface OpenFormModalOptions {
    title: string;
    subtitle?: string;
    fields: FormModalField[];
    submitLabel?: string;
    cancelLabel?: string;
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
    toast: ToastState | null;
    /** Toasts that wait for the author, one per destination view, oldest first. */
    actionToasts: ToastState[];
    confirmModalState: ConfirmModalState;
    formModalState: FormModalState;
}

export interface UiStoreActions {
    setView: (nextOrUpdater: string | ((prev: string) => string)) => string;
    isAutopilotProtectedView: (v?: string) => boolean;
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
    setLibraryViewMode: (mode: string) => void;
    setLibrarySortBy: (sortBy: string) => void;
    setLibrarySearchQuery: (query: string) => void;
    setMatrixView: (mode: 'grid' | 'list') => void;
    setToast: (toast: ToastState | null) => void;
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
    setConfirmModalState: (
        nextOrUpdater: ConfirmModalState | ((prev: ConfirmModalState) => ConfirmModalState)
    ) => void;
    requestConfirm: (opts: RequestConfirmOptions) => Promise<boolean | 'secondary'>;
    setFormModalState: (
        nextOrUpdater: FormModalState | ((prev: FormModalState) => FormModalState)
    ) => void;
    openFormModal: (opts: OpenFormModalOptions) => Promise<Record<string, unknown> | null>;
    hydrateFromStorage: () => void;
}

export type UiStore = UiState & UiStoreActions;

function readNullableInt(key: string): number | null {
    const raw = readStorageNullableString(key);
    if (raw === null) return null;
    const parsed = parseInt(raw, 10);
    return isNaN(parsed) ? null : parsed;
}

function resolveDefaultMatrixView(): 'grid' | 'list' {
    const saved = readStorageNullableString(STORAGE_KEYS.matrixView);
    if (saved === 'grid' || saved === 'list') return saved;
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
        return window.matchMedia('(max-width: 767px)').matches ? 'list' : 'grid';
    }
    return 'grid';
}

/** Selection indices are stored as their number, or removed when cleared. */
function writeNullableInt(key: string, value: number | null): void {
    if (value !== null) {
        writeStorageValue(key, String(value));
        return;
    }
    removeStorageKey(key);
}

function defaultToastDurationMs(type: ToastState['type'], options: ShowToastOptions): number {
    if (typeof options.durationMs === 'number') return options.durationMs;
    if (options.bookCard) return 14000;
    return type === 'error' ? 5000 : 3500;
}

/** Waiting toasts shown at once; an older one is dropped to make room. */
export const MAX_ACTION_TOASTS = 3;

/**
 * Views whose waiting toast the author dismissed. A step that raises it again (new lore after
 * every scene) stays quiet until the view is opened or the story changes.
 */
const dismissedActionViews = new Set<string>();

/** Updates the toast for a view where it sits, or appends it and drops one to stay in the limit. */
function withActionToast(waiting: ToastState[], next: ToastState): ToastState[] {
    if (waiting.some((t) => t.goTo === next.goTo)) {
        return waiting.map((t) => (t.goTo === next.goTo ? next : t));
    }
    const all = [...waiting, next];
    if (all.length <= MAX_ACTION_TOASTS) return all;
    // An error is the last to go: drop the oldest toast that is not one.
    const drop = all.findIndex((t) => t.type !== 'error');
    return all.filter((_, i) => i !== (drop === -1 ? 0 : drop));
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
function clearToastTimer(): void {
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = null;
}

const DEFAULT_CONFIRM_MODAL_STATE: ConfirmModalState = {
    isOpen: false,
    title: '',
    message: '',
    confirmLabel: 'Confirm',
    cancelLabel: 'Cancel',
    secondaryLabel: null,
    danger: false,
    warning: false,
    onConfirm: null,
    onSecondary: null,
    onCancel: null
};

const DEFAULT_FORM_MODAL_STATE: FormModalState = {
    isOpen: false,
    title: '',
    subtitle: '',
    fields: [],
    submitLabel: 'Save',
    cancelLabel: 'Cancel',
    onSubmit: null,
    onCancel: null
};

function readInitialUiStorageSlice(): Pick<
    UiState,
    | 'view'
    | 'selectedAct'
    | 'selectedSequence'
    | 'selectedScene'
    | 'isInspectorMode'
    | 'isSidebarCollapsed'
    | 'settingsTab'
    | 'libraryViewMode'
    | 'librarySortBy'
    | 'matrixView'
> {
    const seqSaved =
        readStorageNullableString(STORAGE_KEYS.selectedSequence) ||
        readStorageNullableString(STORAGE_KEYS.selectedChapter);
    const parsedSeq = seqSaved !== null ? parseInt(seqSaved, 10) : NaN;

    return {
        view: readStorageString(STORAGE_KEYS.view, 'setup'),
        selectedAct: readNullableInt(STORAGE_KEYS.selectedAct),
        selectedSequence: !isNaN(parsedSeq) ? parsedSeq : null,
        selectedScene: readNullableInt(STORAGE_KEYS.selectedScene),
        isInspectorMode: readStorageBool(STORAGE_KEYS.inspectorMode, false),
        isSidebarCollapsed: readStorageBool(STORAGE_KEYS.sidebarCollapsed, false),
        settingsTab: readStorageString(STORAGE_KEYS.settingsTab, 'models'),
        libraryViewMode: readStorageString(STORAGE_KEYS.libraryViewMode, 'grid'),
        librarySortBy: readStorageString(STORAGE_KEYS.librarySortBy, 'recent'),
        matrixView: resolveDefaultMatrixView()
    };
}

export const useUiStore = create<UiStore>((set, get) => ({
    ...readInitialUiStorageSlice(),
    isSidebarOpen: false,
    librarySearchQuery: '',
    toast: null,
    actionToasts: [],
    confirmModalState: DEFAULT_CONFIRM_MODAL_STATE,
    formModalState: DEFAULT_FORM_MODAL_STATE,

    setView: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function' ? nextOrUpdater(get().view) : nextOrUpdater;
        dismissedActionViews.delete(next);
        const waiting = get().actionToasts;
        const stillWaiting = waiting.filter((t) => t.goTo !== next);
        set(
            stillWaiting.length === waiting.length
                ? { view: next }
                : { view: next, actionToasts: stillWaiting }
        );
        writeStorageValue(STORAGE_KEYS.view, next);
        return next;
    },

    isAutopilotProtectedView: (v) => {
        const current = v ?? get().view;
        return current === 'reader' || current === 'pipeline';
    },

    setSelectedAct: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function' ? nextOrUpdater(get().selectedAct) : nextOrUpdater;
        set({ selectedAct: next });
        writeNullableInt(STORAGE_KEYS.selectedAct, next);
    },

    setSelectedSequence: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function'
                ? nextOrUpdater(get().selectedSequence)
                : nextOrUpdater;
        set({ selectedSequence: next });
        writeNullableInt(STORAGE_KEYS.selectedSequence, next);
    },

    setSelectedScene: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function' ? nextOrUpdater(get().selectedScene) : nextOrUpdater;
        set({ selectedScene: next });
        writeNullableInt(STORAGE_KEYS.selectedScene, next);
    },

    setIsInspectorMode: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function'
                ? nextOrUpdater(get().isInspectorMode)
                : nextOrUpdater;
        set({ isInspectorMode: next });
        writeStorageValue(STORAGE_KEYS.inspectorMode, String(next));
        if (typeof window !== 'undefined') {
            (window as unknown as { isInspectorMode?: boolean }).isInspectorMode = next;
        }
    },

    toggleInspectorMode: () => {
        const next = !get().isInspectorMode;
        get().setIsInspectorMode(next);
    },

    setIsSidebarOpen: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function' ? nextOrUpdater(get().isSidebarOpen) : nextOrUpdater;
        set({ isSidebarOpen: next });
    },

    setIsSidebarCollapsed: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function'
                ? nextOrUpdater(get().isSidebarCollapsed)
                : nextOrUpdater;
        set({ isSidebarCollapsed: next });
        writeStorageValue(STORAGE_KEYS.sidebarCollapsed, String(next));
    },

    toggleSidebarCollapsed: () => {
        const next = !get().isSidebarCollapsed;
        get().setIsSidebarCollapsed(next);
    },

    setSettingsTab: (tab) => {
        set({ settingsTab: tab });
        writeStorageValue(STORAGE_KEYS.settingsTab, tab);
    },

    setLibraryViewMode: (mode) => {
        set({ libraryViewMode: mode });
        writeStorageValue(STORAGE_KEYS.libraryViewMode, mode);
    },

    setLibrarySortBy: (sortBy) => {
        set({ librarySortBy: sortBy });
        writeStorageValue(STORAGE_KEYS.librarySortBy, sortBy);
    },

    setLibrarySearchQuery: (query) => {
        set({ librarySearchQuery: query });
    },

    setMatrixView: (mode) => {
        set({ matrixView: mode });
        writeStorageValue(STORAGE_KEYS.matrixView, mode);
    },

    setToast: (toast) => {
        set({ toast });
    },

    showToast: (message, type = 'success', options = null) => {
        const { goTo, ...opts }: ShowToastOptions =
            options && typeof options === 'object' ? options : {};
        const id = Date.now();
        if (goTo && goTo !== get().view) {
            if (dismissedActionViews.has(goTo)) return;
            set({ actionToasts: withActionToast(get().actionToasts, { id, message, type, goTo }) });
            return;
        }
        clearToastTimer();
        set({ toast: { id, message, type, ...opts } });
        const durationMs = defaultToastDurationMs(type, opts);
        if (durationMs > 0) {
            toastTimer = setTimeout(() => {
                toastTimer = null;
                if (get().toast?.id === id) set({ toast: null });
            }, durationMs);
        }
    },

    dismissToast: () => {
        clearToastTimer();
        set({ toast: null });
    },

    dismissActionToast: (goTo) => {
        dismissedActionViews.add(goTo);
        set({ actionToasts: get().actionToasts.filter((t) => t.goTo !== goTo) });
    },

    openActionToast: (goTo) => {
        get().setView(goTo);
    },

    clearActionToasts: () => {
        dismissedActionViews.clear();
        if (get().actionToasts.length > 0) set({ actionToasts: [] });
    },

    setConfirmModalState: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function'
                ? nextOrUpdater(get().confirmModalState)
                : nextOrUpdater;
        set({ confirmModalState: next });
    },

    requestConfirm: ({
        title,
        message,
        confirmLabel = 'Confirm',
        cancelLabel = 'Cancel',
        secondaryLabel = null,
        danger = false,
        warning = false,
        onConfirm,
        onSecondary
    }) =>
        new Promise<boolean | 'secondary'>((resolve) => {
            set({
                confirmModalState: {
                    isOpen: true,
                    title,
                    message,
                    confirmLabel,
                    cancelLabel,
                    secondaryLabel,
                    danger,
                    warning,
                    onConfirm: () => {
                        set((state) => ({
                            confirmModalState: { ...state.confirmModalState, isOpen: false }
                        }));
                        if (typeof onConfirm === 'function') onConfirm();
                        resolve(true);
                    },
                    onSecondary: secondaryLabel
                        ? () => {
                              set((state) => ({
                                  confirmModalState: { ...state.confirmModalState, isOpen: false }
                              }));
                              if (typeof onSecondary === 'function') onSecondary();
                              resolve('secondary');
                          }
                        : null,
                    onCancel: () => {
                        set((state) => ({
                            confirmModalState: { ...state.confirmModalState, isOpen: false }
                        }));
                        resolve(false);
                    }
                }
            });
        }),

    setFormModalState: (nextOrUpdater) => {
        const next =
            typeof nextOrUpdater === 'function'
                ? nextOrUpdater(get().formModalState)
                : nextOrUpdater;
        set({ formModalState: next });
    },

    openFormModal: ({
        title,
        subtitle = '',
        fields,
        submitLabel = 'Save',
        cancelLabel = 'Cancel',
        onSubmit
    }) =>
        new Promise<Record<string, unknown> | null>((resolve) => {
            set({
                formModalState: {
                    isOpen: true,
                    title,
                    subtitle,
                    fields,
                    submitLabel,
                    cancelLabel,
                    onSubmit: (formData) => {
                        set((state) => ({
                            formModalState: { ...state.formModalState, isOpen: false }
                        }));
                        if (typeof onSubmit === 'function') onSubmit(formData);
                        resolve(formData);
                    },
                    onCancel: () => {
                        set((state) => ({
                            formModalState: { ...state.formModalState, isOpen: false }
                        }));
                        resolve(null);
                    }
                }
            });
        }),

    hydrateFromStorage: () => {
        const hydrated = readInitialUiStorageSlice();
        set(hydrated);
        if (typeof window !== 'undefined') {
            (window as unknown as { isInspectorMode?: boolean }).isInspectorMode =
                hydrated.isInspectorMode;
        }
    }
}));
