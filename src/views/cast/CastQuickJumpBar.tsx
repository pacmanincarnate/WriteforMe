/**
 * @module views/cast/CastQuickJumpBar
 * Horizontally scrolling character index at the top of the Cast tab.
 * Shows each character's square top-center-aligned portrait (when available) and scrolls to their card on click.
 */

import { type CastCharacterRecord } from './CastView';

export interface CastQuickJumpBarProps {
    cast: CastCharacterRecord[];
    portraits?: Record<string, string | null>;
    onSelectCharacter?: (index: number, character: CastCharacterRecord) => void;
}

export const castCardAnchorId = (index: number): string => `cast-card-${index}`;

export function CastQuickJumpBar({ cast, portraits, onSelectCharacter }: CastQuickJumpBarProps) {
    if (!Array.isArray(cast) || cast.length === 0) return null;

    const handleJump = (index: number, character: CastCharacterRecord) => {
        if (onSelectCharacter) {
            onSelectCharacter(index, character);
            return;
        }
        const target = document.getElementById(castCardAnchorId(index));
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    return (
        <nav
            aria-label="Character quick jump"
            className="bg-surface p-4 rounded-2xl border border-edge shadow-sm"
        >
            <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-[0.6875rem] font-mono font-bold uppercase tracking-wider text-ink-500">
                    Cast Directory ({cast.length})
                </span>
            </div>
            <div
                data-overflow-ok="horizontally scrolling character quick-jump strip"
                className="flex flex-nowrap items-stretch gap-3 overflow-x-auto pb-1"
            >
                {cast.map((c, i) => {
                    const portraitSrc = c.id ? portraits?.[c.id] ?? null : null;
                    const initial = (c.name || '?').trim().charAt(0).toUpperCase() || '?';
                    return (
                        <button
                            key={c.id || `${c.name}-${i}`}
                            type="button"
                            onClick={() => handleJump(i, c)}
                            className="shrink-0 w-24 flex flex-col items-center text-center gap-1.5 p-2 rounded-xl border border-edge bg-inset hover:bg-wash hover:border-gold-edge transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-ink"
                            title={`Jump to ${c.name || `Character ${i + 1}`}`}
                        >
                            <div className="w-14 h-14 aspect-square rounded-lg overflow-hidden bg-surface border border-edge-strong flex items-center justify-center shrink-0">
                                {portraitSrc ? (
                                    <img
                                        src={portraitSrc}
                                        alt={c.name || `Character ${i + 1}`}
                                        className="w-full h-full object-cover object-top"
                                    />
                                ) : (
                                    <span className="text-base font-serif font-bold text-ink-500 select-none">
                                        {initial}
                                    </span>
                                )}
                            </div>
                            <span className="text-xs font-semibold text-ink-900 truncate w-full">
                                {c.name || `Character ${i + 1}`}
                            </span>
                            {c.role && (
                                <span className="text-[0.625rem] text-ink-500 truncate w-full">
                                    {c.role}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>
        </nav>
    );
}
