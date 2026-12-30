/**
 * @module stores/useUiStore
 * Zustand store managing navigation (`view`, selected act/sequence/scene), sidebar chrome,
 * inspector toggle, toast notifications, and imperative confirm/form dialog promises.
 */

import { create } from 'zustand';
import { STORAGE_KEYS, layoutWidthPx } from '@/config';
import {
    readStorageBool,
    readStorageNullableString,
    readStorageString,
    removeStorageKey,
    writeStorageValue
} from './storageHelpers';
import type {
    ConfirmModalState,
    FormModalState,
    ShowToastOptions,
    ToastState,
    UiState,
    UiStore
} from './uiStoreTypes';

export type {
    ConfirmModalState,
    FormModalField,
    FormModalState,
    OpenFormModalOptions,
    RequestConfirmOptions,
    ShowToastOptions,
    ToastBookCard,
    ToastState,
    UiState,
    UiStore,
    UiStoreActions
} from './uiStoreTypes';

function readNullableInt(key: string): number | null {
    const raw = readStorageNullableString(key);
    if (raw === null) return null;
    const parsed = parseInt(raw, 10);
    return isNaN(parsed) ? null : parsed;
}

function resolveDefaultMatrixView(): 'grid' | 'list' {
    const saved = readStorageNullableString(STORAGE_KEYS.matrixView);
    if (saved === 'grid' || saved === 'list') return saved;
    return layoutWidthPx() < 768 ? 'list' : 'grid';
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
    if (options.actionLabel) return 10000;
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
    isSecondaryDestructive: false,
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
    | 'isShowingSceneEdits'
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
        matrixView: resolveDefaultMatrixView(),
        isShowingSceneEdits: readStorageBool(STORAGE_KEYS.showSceneEdits, false)
    };
}

export const useUiStore = create<UiStore>((set, get) => ({
    ...readInitialUiStorageSlice(),
    isSidebarOpen: false,
    librarySearchQuery: '',
    thinkingByStep: null,
    promptDrafts: {},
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

    setThinkingByStep: (thinkingByStep) => set({ thinkingByStep }),

    setPromptDraft: (key, text) => {
        const promptDrafts = { ...get().promptDrafts };
        if (text === null) delete promptDrafts[key];
        else promptDrafts[key] = text;
        set({ promptDrafts });
    },

    openModelSettings: () => {
        get().setSettingsTab('models');
        get().setView('settings');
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

    setShowingSceneEdits: (isShowing) => {
        set({ isShowingSceneEdits: isShowing });
        writeStorageValue(STORAGE_KEYS.showSceneEdits, String(isShowing));
    },

    showToast: (message, type = 'success', options = null) => {
        const { goTo, isRunEnd = false, ...opts }: ShowToastOptions =
            options && typeof options === 'object' ? options : {};
        const id = Date.now();
        if (goTo && goTo !== get().view) {
            // An error answers something the author just did, so it is shown like a run that ended.
            if (type !== 'error' && !isRunEnd && dismissedActionViews.has(goTo)) return;
            const waiting: ToastState = { id, message, type, goTo, isRunEnd };
            set({ actionToasts: withActionToast(get().actionToasts, waiting) });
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
        // A toast only sends the author to Settings about the model service or its key.
        if (goTo === 'settings') get().openModelSettings();
        else get().setView(goTo);
    },

    clearActionToasts: () => {
        dismissedActionViews.clear();
        if (get().actionToasts.length > 0) set({ actionToasts: [] });
    },

    requestConfirm: ({
        title,
        message = '',
        confirmLabel = 'Confirm',
        cancelLabel = 'Cancel',
        secondaryLabel = null,
        isSecondaryDestructive = false,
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
                    isSecondaryDestructive,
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

    openFormModal: ({
        title,
        subtitle = '',
        fields,
        submitLabel = 'Save',
        cancelLabel = 'Cancel',
        removeLabel,
        onRemove,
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
                    removeLabel,
                    onRemove: () => {
                        set((state) => ({
                            formModalState: { ...state.formModalState, isOpen: false }
                        }));
                        onRemove?.();
                        resolve(null);
                    },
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
