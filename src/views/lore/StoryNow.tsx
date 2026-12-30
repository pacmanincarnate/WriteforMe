/**
 * @module views/lore/StoryNow
 * Where the story stands: the day, and what people, places and things are like right now. A scene
 * is written with this in mind, so the writer can see here what the notes say and settle a slip.
 */

import { useState } from 'react';
import { FoldedSection } from '@/components';
import { buildStoryNow, formatStoryClockLabel, type NowGroup } from '@/domain/memory';
import type { UnifiedStoryMemory } from '@/types';

interface StoryNowProps {
    memory: UnifiedStoryMemory;
    isInspectorMode: boolean;
    /** Changes a copy of the memory and keeps it. */
    changeMemory: (edit: (memory: UnifiedStoryMemory) => void) => void;
}

const QUIET_BUTTON =
    'min-h-11 md:min-h-0 px-3 py-1.5 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-xs font-semibold text-ink-800 transition-colors';

const sizeOf = (groups: NowGroup[]): number => groups.reduce((sum, group) => sum + group.items.length, 0);

export function StoryNow({ memory, isInspectorMode, changeMemory }: StoryNowProps) {
    const [isAll, setIsAll] = useState(false);
    const { groups, fixes, notes } = buildStoryNow(memory);
    if (groups.length === 0 && fixes.length === 0) return null;

    // First only what is out of the ordinary; the rest of the list is one press away.
    const changed = groups
        .map((group) => ({ ...group, items: group.items.filter((item) => item.states.length > 0) }))
        .filter((group) => group.items.length > 0);
    const day = formatStoryClockLabel(memory.world_clock);

    return (
        <FoldedSection
            title="Where things stand"
            summary={fixes.length > 0 ? `${day} · ${fixes.length} to check` : day}
        >
            <p className="text-sm text-ink-700">{day}</p>
            {fixes.length > 0 && (
                <ul className="divide-y divide-gold-edge border-y border-gold-edge">
                    {fixes.map((fix) => (
                        <li key={fix.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-x-4 gap-y-2">
                            <p className="min-w-0 flex-1 text-sm text-ink-800 break-words">{fix.text}</p>
                            <button
                                type="button"
                                aria-label={`${fix.action}: ${fix.text}`}
                                onClick={() => changeMemory(fix.apply)}
                                className={`${QUIET_BUTTON} self-start`}
                            >
                                {fix.action}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {(isAll ? groups : changed).map((group) => (
                <section key={group.title} className="space-y-2">
                    <h4 className="text-xs font-semibold text-ink-500">{group.title}</h4>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-3">
                        {group.items.map((item) => (
                            <li key={item.id} className="min-w-0">
                                {item.name && <p className="text-sm font-serif text-ink-900 break-words">{item.name}</p>}
                                <p className="text-xs text-ink-500 break-words">
                                    {item.states.length > 0 && (
                                        <span className="font-semibold text-ink-700">{item.states.join(' · ')}</span>
                                    )}
                                    {item.states.length > 0 && item.kind && ' · '}
                                    {item.kind}
                                    {item.alsoCalled.length > 0 &&
                                        `${item.kind ? ', also' : ' Also'} called ${item.alsoCalled.join(', ')}`}
                                </p>
                            </li>
                        ))}
                    </ul>
                </section>
            ))}
            {sizeOf(groups) > sizeOf(changed) && (
                <button type="button" aria-expanded={isAll} onClick={() => setIsAll(!isAll)} className={QUIET_BUTTON}>
                    {isAll ? 'Show only what changed' : `Show all ${sizeOf(groups)}`}
                </button>
            )}
            {isInspectorMode && notes.length > 0 && (
                <ul className="font-mono text-xs text-ink-500 space-y-1">
                    {notes.map((note, index) => (
                        <li key={index}>{note}</li>
                    ))}
                </ul>
            )}
        </FoldedSection>
    );
}
