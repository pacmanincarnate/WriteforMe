/**
 * @module components/cards/SequenceArchitecturePanel
 * Collapsible, editable panel displaying enriched per-sequence bridge fields
 * (canonical locations, opposition move, setups/payoffs, relationship shifts, thread weaving).
 */

import { useState } from 'react';
import type {
    ActRelationshipShift,
    ActSetupPayoffItem,
    SequenceThreadStoryline
} from '@/types';
import { EditButton } from '../common';
import { ChevronDown, ChevronUp } from '../icons';

export interface SequenceArchitecturePanelSequence {
    number?: number;
    title?: string;
    canonical_locations?: string[];
    opposition_move?: string;
    setups_and_payoffs?: ActSetupPayoffItem[];
    relationship_shifts?: ActRelationshipShift[];
    thread_storylines?: SequenceThreadStoryline[];
}

export interface SequenceArchitecturePanelProps {
    sequence: SequenceArchitecturePanelSequence;
    seqNum: number;
    onUpdateSequence: (patch: Partial<SequenceArchitecturePanelSequence>) => void;
    openEditModal: (title: string, initialVal: string, onSave: (val: string) => void) => void;
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

function serializeLocations(locs: string[]): string {
    return locs.map((l) => l.trim()).filter(Boolean).join('\n');
}

function parseLocationsText(raw: string): string[] {
    return raw
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
}

function serializeSetups(items: ActSetupPayoffItem[]): string {
    return items
        .map((sp) =>
            [
                sp.kind === 'payoff' ? 'Payoff' : 'Plant',
                str(sp.target_id),
                str(sp.detail),
                sp.kind === 'payoff' ? str(sp.expectation_vs_reality) : str(sp.benign_cover)
            ]
                .filter(Boolean)
                .join(' | ')
        )
        .join('\n');
}

function parseSetupsText(raw: string): ActSetupPayoffItem[] {
    return raw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const parts = line.split('|').map((p) => p.trim());
            const firstLower = (parts[0] || '').toLowerCase();
            const isExplicitKind = firstLower === 'plant' || firstLower === 'payoff';
            const kind: 'plant' | 'payoff' = firstLower === 'payoff' ? 'payoff' : 'plant';
            const rest = isExplicitKind ? parts.slice(1) : parts;
            if (rest.length >= 3) {
                return kind === 'payoff'
                    ? {
                          kind,
                          target_id: rest[0],
                          detail: rest[1],
                          expectation_vs_reality: rest.slice(2).join(' | ')
                      }
                    : {
                          kind,
                          target_id: rest[0],
                          detail: rest[1],
                          benign_cover: rest.slice(2).join(' | ')
                      };
            }
            if (rest.length === 2) {
                return { kind, target_id: rest[0], detail: rest[1] };
            }
            return { kind, detail: rest[0] || line };
        });
}

function serializeShifts(shifts: ActRelationshipShift[]): string {
    return shifts
        .map((rs) =>
            [str(rs.from), str(rs.to), str(rs.target_dynamic), str(rs.catalyst)]
                .filter((p, idx) => idx < 3 || Boolean(p))
                .join(' | ')
        )
        .join('\n');
}

function parseShiftsText(raw: string): ActRelationshipShift[] {
    return raw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const parts = line.split('|').map((p) => p.trim());
            return {
                from: parts[0] || 'Character A',
                to: parts[1] || 'Character B',
                target_dynamic: parts[2] || '',
                ...(parts[3] ? { catalyst: parts.slice(3).join(' | ') } : {})
            };
        });
}

function serializeThreadStorylines(items: SequenceThreadStoryline[]): string {
    return items
        .map((ts) =>
            [str(ts.thread_id), str(ts.storyline_advancement), str(ts.weaving_interaction)]
                .filter((p, idx) => idx < 2 || Boolean(p))
                .join(' | ')
        )
        .join('\n');
}

function parseThreadStorylinesText(raw: string): SequenceThreadStoryline[] {
    return raw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const parts = line.split('|').map((p) => p.trim());
            return {
                thread_id: parts[0] || 'T1',
                storyline_advancement: parts[1] || '',
                weaving_interaction: parts.slice(2).join(' | ')
            };
        });
}

/** Collapsible, inline-editable architectural breakdown for an enriched Sequence card. */
export function SequenceArchitecturePanel({
    sequence,
    seqNum,
    onUpdateSequence,
    openEditModal
}: SequenceArchitecturePanelProps) {
    const [open, setOpen] = useState(false);

    const locs = Array.isArray(sequence.canonical_locations)
        ? sequence.canonical_locations.filter(Boolean)
        : [];
    const oppMove = str(sequence.opposition_move);
    const setups = Array.isArray(sequence.setups_and_payoffs) ? sequence.setups_and_payoffs : [];
    const shifts = Array.isArray(sequence.relationship_shifts) ? sequence.relationship_shifts : [];
    const storylines = Array.isArray(sequence.thread_storylines) ? sequence.thread_storylines : [];

    const itemCount =
        (locs.length > 0 ? 1 : 0) +
        (oppMove ? 1 : 0) +
        setups.length +
        shifts.length +
        storylines.length;

    if (itemCount === 0) return null;

    return (
        <div
            className="mt-2.5 border border-edge bg-wash/40 rounded-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
        >
            <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-xs font-bold text-ink-700 hover:bg-wash/70 transition-colors cursor-pointer"
                aria-expanded={open}
            >
                <span className="flex items-center gap-2 min-w-0">
                    <span className="uppercase tracking-wider font-mono text-gold-ink">
                        Sequence Architecture
                    </span>
                    <span className="text-ink-500 font-normal truncate">
                        ({itemCount} {itemCount === 1 ? 'note' : 'notes'})
                    </span>
                </span>
                {open ? (
                    <ChevronUp size={14} className="text-ink-500 shrink-0" />
                ) : (
                    <ChevronDown size={14} className="text-ink-500 shrink-0" />
                )}
            </button>

            {open && (
                <div className="px-3 pb-3 pt-1.5 border-t border-edge space-y-3 text-xs bg-surface/60">
                    {locs.length > 0 && (
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-bold uppercase tracking-wider text-ink-600 font-mono">
                                    Canonical Locations
                                </span>
                                <EditButton
                                    title={`Edit Sequence ${seqNum} Canonical Locations`}
                                    value={serializeLocations(locs)}
                                    onSave={() =>
                                        openEditModal(
                                            `Sequence ${seqNum} Canonical Locations (one per line or comma-separated)`,
                                            serializeLocations(locs),
                                            (val) =>
                                                onUpdateSequence({
                                                    canonical_locations: parseLocationsText(val)
                                                })
                                        )
                                    }
                                />
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                                {locs.map((loc, idx) => (
                                    <span
                                        key={idx}
                                        className="px-2 py-0.5 rounded-md bg-mist-100 border border-edge-strong text-ink-800 font-medium break-words"
                                    >
                                        {loc}
                                    </span>
                                ))}
                            </div>
                        </div>
                    )}

                    {oppMove && (
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-bold uppercase tracking-wider text-ink-600 font-mono">
                                    Opposition & Counter-Pressure
                                </span>
                                <EditButton
                                    title={`Edit Sequence ${seqNum} Opposition Move`}
                                    value={oppMove}
                                    onSave={() =>
                                        openEditModal(
                                            `Sequence ${seqNum} Opposition & Counter-Pressure`,
                                            oppMove,
                                            (val) => onUpdateSequence({ opposition_move: val })
                                        )
                                    }
                                />
                            </div>
                            <p className="text-ink-800 leading-relaxed break-words">{oppMove}</p>
                        </div>
                    )}

                    {storylines.length > 0 && (
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-bold uppercase tracking-wider text-ink-600 font-mono">
                                    Thread Weaving
                                </span>
                                <EditButton
                                    title={`Edit Sequence ${seqNum} Thread Weaving`}
                                    value={serializeThreadStorylines(storylines)}
                                    onSave={() =>
                                        openEditModal(
                                            `Sequence ${seqNum} Thread Weaving (thread_id | advancement | cross-pressure)`,
                                            serializeThreadStorylines(storylines),
                                            (val) =>
                                                onUpdateSequence({
                                                    thread_storylines: parseThreadStorylinesText(val)
                                                })
                                        )
                                    }
                                />
                            </div>
                            <ul className="space-y-1.5">
                                {storylines.map((ts, idx) => (
                                    <li
                                        key={idx}
                                        className="p-2 rounded-lg bg-surface border border-edge break-words"
                                    >
                                        <span className="font-mono font-bold text-gold-ink mr-1.5">
                                            [{ts.thread_id}]
                                        </span>
                                        <span className="text-ink-800">{ts.storyline_advancement}</span>
                                        {ts.weaving_interaction && (
                                            <span className="block text-ink-600 mt-0.5">
                                                Cross-pressure: {ts.weaving_interaction}
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {setups.length > 0 && (
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-bold uppercase tracking-wider text-ink-600 font-mono">
                                    Setups & Payoffs
                                </span>
                                <EditButton
                                    title={`Edit Sequence ${seqNum} Setups & Payoffs`}
                                    value={serializeSetups(setups)}
                                    onSave={() =>
                                        openEditModal(
                                            `Sequence ${seqNum} Setups & Payoffs (Plant/Payoff | target_id | detail | cover or reversal)`,
                                            serializeSetups(setups),
                                            (val) =>
                                                onUpdateSequence({
                                                    setups_and_payoffs: parseSetupsText(val)
                                                })
                                        )
                                    }
                                />
                            </div>
                            <ul className="space-y-1.5">
                                {setups.map((sp, idx) => (
                                    <li
                                        key={idx}
                                        className="p-2 rounded-lg bg-surface border border-edge break-words"
                                    >
                                        <span className="font-mono font-bold uppercase text-ink-700 mr-1.5">
                                            {sp.kind === 'payoff' ? 'Payoff' : 'Plant'}
                                            {sp.target_id ? ` (${sp.target_id})` : ''}:
                                        </span>
                                        <span className="text-ink-800">{sp.detail}</span>
                                        {sp.benign_cover && (
                                            <span className="block text-ink-600 mt-0.5">
                                                Cover: {sp.benign_cover}
                                            </span>
                                        )}
                                        {sp.expectation_vs_reality && (
                                            <span className="block text-ink-600 mt-0.5">
                                                Expectation vs Reality: {sp.expectation_vs_reality}
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {shifts.length > 0 && (
                        <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-bold uppercase tracking-wider text-ink-600 font-mono">
                                    Relationship Shifts
                                </span>
                                <EditButton
                                    title={`Edit Sequence ${seqNum} Relationship Shifts`}
                                    value={serializeShifts(shifts)}
                                    onSave={() =>
                                        openEditModal(
                                            `Sequence ${seqNum} Relationship Shifts (from | to | dynamic | catalyst)`,
                                            serializeShifts(shifts),
                                            (val) =>
                                                onUpdateSequence({
                                                    relationship_shifts: parseShiftsText(val)
                                                })
                                        )
                                    }
                                />
                            </div>
                            <ul className="space-y-1">
                                {shifts.map((rs, idx) => (
                                    <li
                                        key={idx}
                                        className="p-2 rounded-lg bg-surface border border-edge break-words text-ink-800"
                                    >
                                        <span className="font-semibold">
                                            {rs.from} &rarr; {rs.to}:
                                        </span>{' '}
                                        {rs.target_dynamic}
                                        {rs.catalyst && (
                                            <span className="text-ink-600">
                                                {' '}
                                                (Catalyst: {rs.catalyst})
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
