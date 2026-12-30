/**
 * @module components/common/ToastNotification
 * Standard alert toast and miniature 3D imported book notification card.
 */

import {
    AlertCircle,
    AlertTriangle,
    Activity,
    Bell,
    BookOpen,
    CheckCircle,
    ChevronRight,
    Headphones,
    X
} from '@/components/icons';
import { VIEW_LABELS } from '@/config';
import { BookCoverAudioArt } from '../cover/BookCoverAudioArt';
import { StylizedBlankCover, type CoverStoryInput } from '../cover/StylizedBlankCover';

export interface ToastBookCardData {
    coverSrc?: string;
    title?: string;
    subtitle?: string;
    badge?: string;
    story?: CoverStoryInput & { writing_mode?: string };
    audioCount?: number;
    totalScenes?: number;
    onRead?: () => void;
    onListen?: () => void;
    onStudio?: () => void;
}

export interface ToastPayload {
    type?: 'success' | 'error' | 'warning' | 'info' | string;
    message?: string;
    actionLabel?: string;
    onAction?: () => void;
    bookCard?: ToastBookCardData;
}

export interface ActionToastPayload {
    type?: string;
    message?: string;
    /** View id the toast opens. */
    goTo?: string;
}

export interface ToastNotificationProps {
    toast: ToastPayload | null;
    onDismiss: () => void;
    /** Toasts that wait for the author; each one opens the view in its `goTo`. */
    actionToasts?: ActionToastPayload[];
    onOpenAction?: (goTo: string) => void;
    onDismissAction?: (goTo: string) => void;
    theme?: 'light' | 'dark' | string;
    position?: 'top' | 'bottom' | string;
}

const TOAST_TONE: Record<string, string> = {
    error: 'bg-blush-tint border-blush-edge text-blush-900 shadow-rose-900/10',
    warning: 'bg-ember-tint border-ember-edge text-ember-900 shadow-amber-900/10',
    info: 'bg-stone-900 border-stone-800 text-white shadow-stone-950/20',
    success: 'bg-sage-tint border-sage-edge text-sage-900 shadow-emerald-900/10'
};

const FOCUS_RING = 'outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gold';

function ToneIcon({ type }: { type?: string }) {
    if (type === 'error') return <AlertTriangle size={18} className="shrink-0 text-blush-600" />;
    if (type === 'warning') return <AlertCircle size={18} className="shrink-0 text-ember-600" />;
    if (type === 'info') return <Bell size={18} className="shrink-0 text-gold" />;
    return <CheckCircle size={18} className="shrink-0 text-sage-600" />;
}

/** The 44px dismiss column every toast row ends with, so the crosses line up down the stack. */
function DismissButton({ message, onDismiss }: { message?: string; onDismiss: () => void }) {
    return (
        <button
            type="button"
            onClick={onDismiss}
            className={`shrink-0 w-11 min-h-11 flex items-center justify-center rounded-r-2xl border-l border-edge hover:bg-wash transition-colors cursor-pointer ${FOCUS_RING}`}
            title="Dismiss"
            aria-label={message ? `Dismiss: ${message}` : 'Dismiss'}
        >
            <X size={14} />
        </button>
    );
}

/**
 * A toast that waits: the row is a button that opens the view where the author acts on it.
 * One neutral surface for every tone, so a stack reads as one list; the icon carries the tone.
 */
function ActionToast({
    toast,
    onOpen,
    onDismiss
}: {
    toast: ActionToastPayload;
    onOpen: () => void;
    onDismiss: () => void;
}) {
    return (
        <div
            className="pointer-events-auto w-full max-w-md rounded-2xl shadow-xl border border-edge-strong bg-surface text-ink-900 flex items-stretch animate-fade-in"
            role={toast.type === 'error' ? 'alert' : 'status'}
        >
            <button
                type="button"
                onClick={onOpen}
                className={`flex-1 min-w-0 min-h-11 flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-4 pr-3 py-2.5 text-left rounded-l-2xl cursor-pointer hover:bg-wash transition-colors ${FOCUS_RING}`}
            >
                <span className="flex-1 min-w-[8rem] flex items-center gap-3">
                    <ToneIcon type={toast.type} />
                    <span className="min-w-0 text-xs leading-snug break-words">{toast.message}</span>
                </span>
                <span className="ml-auto shrink-0 flex items-center gap-0.5 text-xs font-bold whitespace-nowrap">
                    {VIEW_LABELS[toast.goTo || ''] || toast.goTo}
                    <ChevronRight size={14} aria-hidden="true" />
                </span>
            </button>
            <DismissButton message={toast.message} onDismiss={onDismiss} />
        </div>
    );
}

/**
 * The toast stack: waiting toasts (see docs/TOASTS.md) above the one passing toast.
 */
export function ToastNotification({
    toast,
    onDismiss,
    actionToasts = [],
    onOpenAction,
    onDismissAction,
    theme = 'light',
    position = 'bottom'
}: ToastNotificationProps) {
    if (!toast && actionToasts.length === 0) return null;
    const bottom = toast?.bookCard
        ? 'calc(var(--bottom-bar) + max(1.25rem, calc(1rem + env(safe-area-inset-bottom, 0px))))'
        : 'calc(var(--bottom-bar) + max(1.5rem, calc(1rem + env(safe-area-inset-bottom, 0px))))';
    const isOnTop = position === 'top' && !toast?.bookCard;
    const place = {
        ...(isOnTop ? { top: 'max(4.5rem, calc(3.75rem + env(safe-area-inset-top, 0px)))' } : { bottom }),
        right: 'max(1rem, calc(1rem + env(safe-area-inset-right, 0px)))',
        left: 'max(1rem, calc(1rem + env(safe-area-inset-left, 0px)))'
    };
    const stack = `fixed flex ${isOnTop ? 'flex-col-reverse' : 'flex-col'} items-center gap-2 pointer-events-none`;
    const passing = toast && <PassingToast toast={toast} onDismiss={onDismiss} theme={theme} />;
    return (
        <>
            {actionToasts.length > 0 && (
                <section aria-label="Notifications" className={`${stack} z-50`} style={place}>
                    {actionToasts.map((waiting) => (
                        <ActionToast
                            key={waiting.goTo}
                            toast={waiting}
                            onOpen={() => waiting.goTo && onOpenAction?.(waiting.goTo)}
                            onDismiss={() => waiting.goTo && onDismissAction?.(waiting.goTo)}
                        />
                    ))}
                    {/* Keeps the room of the passing one, which is drawn over them. */}
                    {passing && <div className="invisible w-full flex justify-center">{passing}</div>}
                </section>
            )}
            {passing && (
                // Over a reader that is open: what it says may be about what was just done in it.
                <section aria-label="Notification" className={`${stack} z-[90]`} style={place}>
                    {passing}
                </section>
            )}
        </>
    );
}

function PassingToast({
    toast,
    onDismiss,
    theme
}: {
    toast: ToastPayload;
    onDismiss: () => void;
    theme: string;
}) {

    if (toast.bookCard) {
        const bc = toast.bookCard;
        const audioCount = bc.audioCount || 0;
        return (
            <div
                className="pointer-events-auto p-3.5 rounded-2xl shadow-2xl border border-edge-strong bg-surface/95 backdrop-blur-xl animate-fade-in transition-all w-full max-w-md"
                role="alert"
            >
                <div className="flex items-stretch gap-3.5">
                    {/* Miniature 3D Book Cover */}
                    <div
                        className="relative w-14 h-[5.25rem] rounded-[2px_5px_5px_2px] overflow-hidden shrink-0 shadow-md border border-edge-strong bg-stone-900"
                        aria-hidden="true"
                    >
                        <div className="book-spine-shadow" />
                        <div className="book-spine-crease" />
                        {bc.coverSrc ? (
                            <img src={bc.coverSrc} alt={bc.title || 'Book cover'} className="w-full h-full object-cover" />
                        ) : (
                            <div
                                style={{
                                    width: '160px',
                                    height: '240px',
                                    transform: 'scale(0.35)',
                                    transformOrigin: 'top left'
                                }}
                            >
                                <StylizedBlankCover
                                    story={bc.story || { title: bc.title }}
                                    theme={theme}
                                    isLarge={false}
                                />
                            </div>
                        )}
                        <BookCoverAudioArt
                            story={bc.story}
                            audioCount={audioCount}
                            totalScenes={bc.totalScenes || 0}
                            isMini={true}
                        />
                    </div>

                    {/* Details + Quick Actions */}
                    <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5">
                        <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                                <div className="text-xs font-bold text-gold-ink flex items-center gap-1.5">
                                    <CheckCircle size={11} className="text-sage-600 shrink-0" />
                                    <span>{bc.badge || 'Imported to Bookshelf'}</span>
                                </div>
                                <h4 className="font-serif font-bold text-sm text-ink-900 truncate mt-0.5">
                                    {bc.title || 'Untitled Story'}
                                </h4>
                                <p className="text-xs text-ink-500 truncate mt-0.5">
                                    {bc.subtitle ||
                                        (audioCount > 0
                                            ? `${audioCount} recorded scene${audioCount === 1 ? '' : 's'}`
                                            : 'Ready to read & listen')}
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={onDismiss}
                                className="text-ink-400 hover:text-ink-800 p-1 rounded-lg hover:bg-wash transition-colors shrink-0 cursor-pointer"
                                title="Close"
                                aria-label="Close import notification"
                            >
                                <X size={14} />
                            </button>
                        </div>

                        <div className="flex items-center gap-1.5 pt-2">
                            {bc.onRead && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onDismiss();
                                        bc.onRead?.();
                                    }}
                                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-btn hover:bg-btn-hover text-btn-ink text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 transition-all cursor-pointer"
                                >
                                    <BookOpen size={12} className="text-btn-accent" />
                                    <span>Read</span>
                                </button>
                            )}
                            {bc.onListen && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onDismiss();
                                        bc.onListen?.();
                                    }}
                                    className="flex-1 py-1.5 px-2.5 rounded-xl bg-gold-tint hover:bg-gold/25 border border-gold-edge text-gold-ink text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 transition-all cursor-pointer"
                                >
                                    <Headphones size={12} />
                                    <span>Listen</span>
                                </button>
                            )}
                            {bc.onStudio && (
                                <button
                                    type="button"
                                    onClick={() => {
                                        onDismiss();
                                        bc.onStudio?.();
                                    }}
                                    className="py-1.5 px-2.5 rounded-xl bg-surface hover:bg-wash border border-edge-strong text-ink-700 text-xs font-semibold flex items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer"
                                >
                                    <Activity size={12} />
                                    <span>{VIEW_LABELS.dashboard}</span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div
            className={`pointer-events-auto w-full max-w-md rounded-2xl shadow-xl border flex items-stretch animate-fade-in backdrop-blur-xl ${
                TOAST_TONE[toast.type || ''] || TOAST_TONE.success
            }`}
            role={toast.type === 'error' ? 'alert' : 'status'}
        >
            <div className="flex-1 min-w-0 min-h-11 flex items-center gap-3 pl-4 pr-3 py-2.5">
                <ToneIcon type={toast.type} />
                <p className="flex-1 min-w-0 text-xs leading-snug break-words">{toast.message}</p>
                {toast.actionLabel && toast.onAction && (
                    <button
                        type="button"
                        onClick={() => {
                            const fn = toast.onAction;
                            onDismiss();
                            fn?.();
                        }}
                        className="px-3 md:px-2.5 py-1 min-h-11 md:min-h-0 rounded-xl bg-btn text-btn-ink text-xs font-bold hover:bg-btn-hover active:scale-95 transition-all shrink-0 cursor-pointer"
                    >
                        {toast.actionLabel}
                    </button>
                )}
            </div>
            <DismissButton message={toast.message} onDismiss={onDismiss} />
        </div>
    );
}
