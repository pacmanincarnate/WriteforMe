/**
 * @module views/lore/TrackedEntitiesOverview
 * Compact collapsible overview of tracked entities (`story.memory.entities`),
 * active temporal state slots, and the current story clock.
 */

import { FoldedSection } from '@/components';
import type { UnifiedStoryMemory } from '@/types';

export interface TrackedEntitiesOverviewProps {
    memory: UnifiedStoryMemory | undefined;
}

export function TrackedEntitiesOverview({ memory }: TrackedEntitiesOverviewProps) {
    if (!memory || memory.version !== 1) return null;
    const entities = Object.values(memory.entities).filter(
        (e) => e && !e.merged_into_id && e.primitive !== 'world'
    );
    const activeSlots = memory.state_slots.filter(
        (s) => s.valid_until_coord === null && !s.hidden_from_context
    );
    if (entities.length === 0 && activeSlots.length === 0) return null;

    const summary = `Day ${memory.world_clock?.story_day ?? 0} · ${entities.length} ${
        entities.length === 1 ? 'entity' : 'entities'
    } · ${activeSlots.length} active state${activeSlots.length === 1 ? '' : 's'}`;

    return (
        <FoldedSection title="Tracked Entities & World State" summary={summary}>
            <div className="space-y-4">
                {activeSlots.length > 0 && (
                    <div className="space-y-2">
                        <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-ink-500">
                            Active State Slots
                        </h4>
                        <div className="flex flex-wrap gap-2">
                            {activeSlots.map((slot) => {
                                const name = memory.entities[slot.entity_id]?.canonical_name || slot.entity_id;
                                return (
                                    <span
                                        key={slot.id}
                                        className="text-xs font-mono bg-inset border border-edge-strong rounded-lg px-2.5 py-1 text-ink-800"
                                        title={slot.detail_note || slot.quote_evidence || undefined}
                                    >
                                        <span className="font-bold">{name}</span>.{slot.slot_key}:{' '}
                                        <span className="text-gold-ink">{slot.value}</span>
                                    </span>
                                );
                            })}
                        </div>
                    </div>
                )}

                {entities.length > 0 && (
                    <div className="space-y-2">
                        <h4 className="text-xs font-mono font-bold uppercase tracking-wider text-ink-500">
                            Tracked Entities
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                            {entities.slice(0, 36).map((ent) => (
                                <div
                                    key={ent.id}
                                    className="bg-inset border border-edge-strong rounded-xl px-3 py-2 text-xs space-y-0.5"
                                >
                                    <div className="flex items-center justify-between gap-2">
                                        <span className="font-serif font-bold text-ink-900 truncate">
                                            {ent.canonical_name}
                                        </span>
                                        <span className="shrink-0 font-mono uppercase text-xs px-1.5 py-0.5 rounded bg-surface border border-edge text-ink-500">
                                            {ent.primitive === 'character_ref' ? 'cast' : ent.subtype || ent.primitive}
                                        </span>
                                    </div>
                                    {ent.aliases.length > 0 && (
                                        <p className="text-xs font-mono text-ink-500 truncate">
                                            Aliases: {ent.aliases.join(', ')}
                                        </p>
                                    )}
                                </div>
                            ))}
                        </div>
                        {entities.length > 36 && (
                            <p className="text-xs font-mono text-ink-400">
                                Showing 36 of {entities.length} tracked entities.
                            </p>
                        )}
                    </div>
                )}
            </div>
        </FoldedSection>
    );
}
