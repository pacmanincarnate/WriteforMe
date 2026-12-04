/**
 * @module components/cards/CharacterStoryPulse
 * Compact collapsible cross-tab summary on CharacterCard surfacing live character state,
 * psychological arc preview, and top relationships without duplicating Dashboard/Relationships editors.
 */

import { useState } from 'react';
import { ChevronDown, ChevronRight, ExternalLink } from 'lucide-react';
import type { AudioStoryLike } from '@/domain/audio';

export interface StoryPulseCharacter {
    id?: string;
    name?: string;
    aliases?: string[];
}

export interface CharacterStoryPulseProps {
    c: StoryPulseCharacter;
    story?: (AudioStoryLike & Record<string, unknown>) | null;
    onNavigateView?: (viewId: string) => void;
}

function findMatchingState(
    c: StoryPulseCharacter,
    states: Record<string, Record<string, unknown>> | undefined
): Record<string, unknown> | null {
    if (!states || typeof states !== 'object') return null;
    const candidates = [c.name, c.id, ...(Array.isArray(c.aliases) ? c.aliases : [])]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);
    for (const [key, val] of Object.entries(states)) {
        if (val && typeof val === 'object' && candidates.includes(key.trim().toLowerCase())) {
            return val;
        }
    }
    return null;
}

function findMatchingArc(
    c: StoryPulseCharacter,
    arcs: Array<Record<string, unknown>> | undefined
): Record<string, unknown> | null {
    if (!Array.isArray(arcs)) return null;
    const candidates = [c.id, c.name, ...(Array.isArray(c.aliases) ? c.aliases : [])]
        .map((v) => String(v || '').trim().toLowerCase())
        .filter(Boolean);
    return (
        arcs.find((arc) => {
            if (!arc || typeof arc !== 'object') return false;
            return [arc.char_id, arc.id, arc.character_name].some((v) =>
                v ? candidates.includes(String(v).trim().toLowerCase()) : false
            );
        }) || null
    );
}

export function CharacterStoryPulse({ c, story, onNavigateView }: CharacterStoryPulseProps) {
    const [expanded, setExpanded] = useState(false);
    if (!story) return null;

    const states = story.character_states as Record<string, Record<string, unknown>> | undefined;
    const arcs = story.character_arcs as Array<Record<string, unknown>> | undefined;
    const rels = story.relationships as Record<string, Record<string, unknown>> | undefined;

    const charState = findMatchingState(c, states);
    const charArc = findMatchingArc(c, arcs);
    const charNameLower = String(c.name || '').trim().toLowerCase();
    const charRels =
        rels && charNameLower
            ? Object.entries(rels)
                  .filter(([key, val]) => {
                      if (!val || typeof val !== 'object') return false;
                      const [from, to] = key.split('->').map((s) => s.trim().toLowerCase());
                      return from === charNameLower || to === charNameLower;
                  })
                  .slice(0, 4)
            : [];

    if (!charState && !charArc && charRels.length === 0) return null;

    const summaryBadges = [
        charState
            ? `State${charState.last_updated_scene ? ` (${String(charState.last_updated_scene)})` : ''}`
            : '',
        charArc ? 'Arc' : '',
        charRels.length > 0 ? `${charRels.length} Relationship${charRels.length === 1 ? '' : 's'}` : ''
    ].filter(Boolean);

    return (
        <div className="bg-inset rounded-xl border border-edge-strong overflow-hidden">
            <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                aria-expanded={expanded}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-wash transition-colors cursor-pointer"
            >
                <span className="flex items-center gap-2 text-[0.6875rem] font-mono font-bold uppercase tracking-wider text-ink-600">
                    {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    Story Pulse
                </span>
                <span className="text-[0.625rem] font-mono text-ink-500">
                    {summaryBadges.join(' • ')}
                </span>
            </button>

            {expanded && (
                <div className="px-4 pb-4 pt-2 border-t border-edge-soft space-y-3 text-xs">
                    {charState && (
                        <div className="space-y-1">
                            <div className="text-[0.625rem] font-mono font-bold uppercase tracking-wider text-ink-500">
                                Live Scene State
                                {charState.last_updated_scene
                                    ? ` (${String(charState.last_updated_scene)})`
                                    : ''}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-ink-800">
                                {Boolean(charState.location) && (
                                    <div>
                                        <span className="font-semibold text-ink-600">Location:</span>{' '}
                                        {String(charState.location)}
                                    </div>
                                )}
                                {Boolean(charState.emotional_state) && (
                                    <div>
                                        <span className="font-semibold text-ink-600">Mood:</span>{' '}
                                        {String(charState.emotional_state)}
                                    </div>
                                )}
                                {Boolean(charState.physical_state) && (
                                    <div>
                                        <span className="font-semibold text-ink-600">Physical:</span>{' '}
                                        {String(charState.physical_state)}
                                    </div>
                                )}
                                {Boolean(charState.unresolved_tension) && (
                                    <div>
                                        <span className="font-semibold text-ink-600">Tension:</span>{' '}
                                        {String(charState.unresolved_tension)}
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {charArc && (
                        <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[0.625rem] font-mono font-bold uppercase tracking-wider text-ink-500">
                                    Psychological Arc
                                </span>
                                {onNavigateView && (
                                    <button
                                        type="button"
                                        onClick={() => onNavigateView('dashboard')}
                                        className="text-[0.625rem] font-semibold text-gold-ink hover:underline inline-flex items-center gap-1 cursor-pointer"
                                    >
                                        Edit Arc in Dashboard <ExternalLink size={10} />
                                    </button>
                                )}
                            </div>
                            {Boolean(charArc.description) && (
                                <p className="text-ink-800 leading-relaxed">{String(charArc.description)}</p>
                            )}
                            {Boolean(charArc.arc_catalyst) && (
                                <p className="text-ink-700">
                                    <span className="font-semibold text-ink-600">Catalyst:</span>{' '}
                                    {String(charArc.arc_catalyst)}
                                </p>
                            )}
                        </div>
                    )}

                    {charRels.length > 0 && (
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-[0.625rem] font-mono font-bold uppercase tracking-wider text-ink-500">
                                    Key Relationships
                                </span>
                                {onNavigateView && (
                                    <button
                                        type="button"
                                        onClick={() => onNavigateView('relationships')}
                                        className="text-[0.625rem] font-semibold text-gold-ink hover:underline inline-flex items-center gap-1 cursor-pointer"
                                    >
                                        View Web <ExternalLink size={10} />
                                    </button>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {charRels.map(([key, rel]) => (
                                    <span
                                        key={key}
                                        className="px-2 py-1 rounded-lg bg-surface border border-edge text-[0.6875rem] text-ink-700"
                                    >
                                        <strong className="text-ink-900">{key}:</strong>{' '}
                                        {String(rel.current || rel.dynamic || 'Connected')}
                                        {rel.trust_level !== undefined && rel.trust_level !== ''
                                            ? ` (Trust ${String(rel.trust_level)}/10)`
                                            : ''}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
