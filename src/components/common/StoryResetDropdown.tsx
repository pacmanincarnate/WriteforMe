/**
 * @module components/common/StoryResetDropdown
 * The "Reset story" menu: what can be planned again, then what can be deleted, with how much there
 * is of it. What goes with each part is said in the question that follows (`STORY_RESET_STAGES`).
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    ChevronDown,
    Feather,
    Film,
    Layers,
    List,
    RefreshCw,
    RotateCcw,
    VolumeX,
    type LucideIcon
} from '@/components/icons';
import { STORY_RESET_STAGES, type StoryResetStageKey } from '@/domain/lifecycle';

export interface StoryResetDropdownProps {
    story?: {
        scenes?: Record<string, unknown[]>;
        prose?: Record<string, unknown>;
        sequences?: unknown[];
        acts?: unknown[];
    } | null;
    onResetStage?: (stage: StoryResetStageKey) => void;
    availableSceneAudioMap?: Record<string, unknown>;
    disabled?: boolean;
    compact?: boolean;
    align?: 'left' | 'right';
    fullWidth?: boolean;
    dropUp?: boolean;
    /** Parts that can be made again in one go; they stand above the parts to delete. */
    remakes?: Array<{ label: string; onSelect: () => void }>;
}

interface ResetOption {
    stage: StoryResetStageKey;
    count: number;
    icon: LucideIcon;
}

const ROW =
    'w-full text-left px-3 rounded-xl min-h-11 flex items-center gap-2.5 text-xs font-bold text-ink-900 transition-colors';

export function StoryResetDropdown({
    story,
    onResetStage,
    availableSceneAudioMap = {},
    disabled = false,
    compact = false,
    align = 'right',
    fullWidth = false,
    dropUp = false,
    remakes = []
}: StoryResetDropdownProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [menuHorizontalStyle, setMenuHorizontalStyle] = useState<{
        left: string;
        right: string;
        maxHeight: string;
    } | null>(null);
    const [effectiveDropUp, setEffectiveDropUp] = useState(Boolean(dropUp));
    const dropdownRef = useRef<HTMLDivElement | null>(null);
    const menuRef = useRef<HTMLDivElement | null>(null);

    useLayoutEffect(() => {
        if (!isOpen) {
            setMenuHorizontalStyle(null);
            setEffectiveDropUp(Boolean(dropUp));
            return;
        }
        const updatePosition = () => {
            if (!dropdownRef.current || !menuRef.current) return;
            const triggerRect = dropdownRef.current.getBoundingClientRect();
            const vw = window.innerWidth || document.documentElement.clientWidth || 390;
            const vh = window.innerHeight || document.documentElement.clientHeight || 844;
            const pad = 12;
            const menuWidth = menuRef.current.offsetWidth || Math.min(320, vw - 32);
            const menuHeight = menuRef.current.offsetHeight || 360;
            const preferredLeft =
                align === 'left' ? triggerRect.left : triggerRect.right - menuWidth;
            const maxLeft = Math.max(pad, vw - pad - menuWidth);
            const clampedLeft = Math.min(Math.max(preferredLeft, pad), maxLeft);
            const spaceBelow = vh - triggerRect.bottom - pad;
            const spaceAbove = triggerRect.top - pad;
            const nextDropUp = dropUp
                ? !(spaceAbove < menuHeight && spaceBelow > spaceAbove)
                : spaceBelow < menuHeight && spaceAbove > spaceBelow;
            const availableVerticalSpace = (nextDropUp ? spaceAbove : spaceBelow) - 8;
            setMenuHorizontalStyle({
                left: `${Math.round(clampedLeft - triggerRect.left)}px`,
                right: 'auto',
                maxHeight: `${Math.max(160, Math.floor(availableVerticalSpace))}px`
            });
            setEffectiveDropUp(nextDropUp);
        };
        updatePosition();
        window.addEventListener('resize', updatePosition);
        return () => window.removeEventListener('resize', updatePosition);
    }, [isOpen, align, dropUp]);

    useEffect(() => {
        if (!isOpen) return;
        const handlePointerDown = (e: MouseEvent | TouchEvent) => {
            if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
                setIsOpen(false);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setIsOpen(false);
        };
        document.addEventListener('mousedown', handlePointerDown);
        document.addEventListener('touchstart', handlePointerDown, { passive: true });
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('mousedown', handlePointerDown);
            document.removeEventListener('touchstart', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    const scenesMap = story?.scenes && typeof story.scenes === 'object' ? story.scenes : {};
    const sceneCount = Object.values(scenesMap).reduce(
        (total, list) => total + (Array.isArray(list) ? list.length : 0),
        0
    );
    const proseMap = story?.prose && typeof story.prose === 'object' ? story.prose : {};
    const proseCount = Object.values(proseMap).reduce<number>((count, entry) => {
        if (typeof entry === 'string') return count + (entry.trim() ? 1 : 0);
        if (entry && typeof entry === 'object') {
            const rec = entry as { final?: unknown; draft?: unknown };
            if (
                (rec.final && String(rec.final).trim()) ||
                (rec.draft && String(rec.draft).trim())
            ) {
                return count + 1;
            }
        }
        return count;
    }, 0);
    const seqCount = Array.isArray(story?.sequences) ? story.sequences.length : 0;
    const actCount = Array.isArray(story?.acts) ? story.acts.length : 0;
    const ttsAudioCount =
        availableSceneAudioMap && typeof availableSceneAudioMap === 'object'
            ? Object.keys(availableSceneAudioMap).length
            : 0;

    const resetOptions: ResetOption[] = [
        { stage: 'tts', count: ttsAudioCount, icon: VolumeX },
        { stage: 'prose', count: proseCount, icon: Feather },
        { stage: 'scenes', count: sceneCount, icon: Film },
        { stage: 'sequences', count: seqCount, icon: List },
        { stage: 'acts', count: actCount, icon: Layers }
    ];

    const handleSelect = (stage: StoryResetStageKey) => {
        setIsOpen(false);
        if (typeof onResetStage === 'function') {
            onResetStage(stage);
        }
    };

    return (
        <div ref={dropdownRef} className={`relative ${fullWidth ? 'w-full' : 'inline-block'}`}>
            <button
                type="button"
                disabled={disabled}
                onClick={() => setIsOpen((prev) => !prev)}
                aria-haspopup="menu"
                aria-expanded={isOpen}
                data-testid="story-reset-dropdown-trigger"
                className={`${fullWidth ? 'w-full justify-between' : 'justify-center'} ${
                    compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2.5 text-xs'
                } min-h-11 md:min-h-[2.375rem] rounded-xl font-bold bg-surface hover:bg-blush-tint border border-edge-strong hover:border-blush-edge text-ink-700 hover:text-blush-800 shadow-2xs transition-all active:scale-95 flex items-center gap-2 disabled:opacity-50 cursor-pointer`}
            >
                <span className="flex items-center gap-1.5">
                    <RotateCcw size={13} className="text-blush-600 shrink-0" />
                    <span>Reset story</span>
                </span>
                <ChevronDown
                    size={13}
                    className={`text-ink-400 transition-transform duration-200 shrink-0 ${
                        isOpen ? 'rotate-180' : ''
                    }`}
                />
            </button>

            {isOpen && (
                <div
                    ref={menuRef}
                    role="menu"
                    aria-label="Reset story"
                    data-testid="story-reset-dropdown-menu"
                    style={menuHorizontalStyle || undefined}
                    className={`absolute ${align === 'left' ? 'left-0' : 'right-0'} ${
                        effectiveDropUp ? 'bottom-full mb-2' : 'top-full mt-2'
                    } w-80 max-w-[calc(100vw-2rem)] max-h-[calc(100vh-2rem)] overflow-y-auto z-50 rounded-2xl border border-edge-strong bg-surface shadow-2xl p-2 space-y-1 animate-fade-in`}
                >
                    {remakes.map(({ label, onSelect }) => (
                        <button
                            key={label}
                            type="button"
                            role="menuitem"
                            onClick={() => {
                                setIsOpen(false);
                                onSelect();
                            }}
                            className={`${ROW} cursor-pointer hover:bg-wash`}
                        >
                            <RefreshCw size={15} className="text-gold-ink shrink-0" />
                            {label}
                        </button>
                    ))}
                    {resetOptions.map(({ stage, count, icon: Icon }, idx) => (
                        <button
                            key={stage}
                            type="button"
                            role="menuitem"
                            data-testid={`reset-stage-${stage}`}
                            disabled={count === 0}
                            onClick={() => handleSelect(stage)}
                            className={`${ROW} enabled:cursor-pointer enabled:hover:bg-blush-tint disabled:text-ink-500 disabled:font-medium ${
                                idx === 0 && remakes.length > 0 ? 'border-t border-edge-soft rounded-t-none' : ''
                            }`}
                        >
                            <Icon size={15} className="text-blush-600 shrink-0" />
                            <span className="flex-1">Delete the {STORY_RESET_STAGES[stage].what}</span>
                            <span className="font-medium tabular-nums text-ink-500">{count}</span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}
