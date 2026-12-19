/**
 * @module components/cards/ActArchitecturePanel
 * Collapsible, editable panel displaying all enriched per-act architectural fields
 * (opposition, world developments, thread knots, setups/payoffs, relationship shifts, handoff).
 */

import { useState } from 'react';
import { EditButton } from '../common';
import { ChevronDown, ChevronUp } from '../icons';
import type {
    ActEndHandoff,
    ActKnot,
    ActRelationshipShift,
    ActSetupPayoffItem
} from '@/types';

export interface ActArchitecturePanelAct {
    number?: number;
    title?: string;
    opposition_and_counterpressure?: string;
    world_building_developments?: string;
    knots?: ActKnot[];
    setups_and_payoffs?: ActSetupPayoffItem[];
    relationship_shifts?: ActRelationshipShift[];
    act_end_handoff?: ActEndHandoff;
}

export interface ActArchitecturePanelProps {
    act: ActArchitecturePanelAct;
    actNum: number;
    onUpdateAct: (patch: Partial<ActArchitecturePanelAct>) => void;
    openEditModal: (title: string, initialVal: string, onSave: (val: string) => void) => void;
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

function serializeKnots(knots: ActKnot[]): string {
    return knots
        .map((k) =>
            [
                str(k.threads_involved),
                str(k.collision || k.description),
                str(k.irreversible_cost || k.interaction)
            ].join(' | ')
        )
        .join('\n');
}

function parseKnotsText(raw: string): ActKnot[] {
    return raw
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const parts = line.split('|').map((p) => p.trim());
            if (parts.length >= 3) {
                return {
                    threads_involved: parts[0],
                    collision: parts[1],
                    irreversible_cost: parts.slice(2).join(' | ')
                };
            }
            if (parts.length === 2) {
                return { collision: parts[0], irreversible_cost: parts[1] };
            }
            return { collision: line, irreversible_cost: '' };
        });
}

function serializeSetups(items: ActSetupPayoffItem[]): string {
    return items
        .map((sp) =>
            [
                sp.kind === 'payoff' ? 'Payoff' : 'Plant',
                str(sp.target_id),
                str(sp.detail),
                str(sp.expectation_vs_reality)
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
                return {
                    kind,
                    target_id: rest[0],
                    detail: rest[1],
                    expectation_vs_reality: rest.slice(2).join(' | ')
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
                target_dynamic: parts[2] || line,
                ...(parts[3] ? { catalyst: parts.slice(3).join(' | ') } : {})
            };
        });
}

export function ActArchitecturePanel({
    act,
    actNum,
    onUpdateAct,
    openEditModal
}: ActArchitecturePanelProps) {
    const [expanded, setExpanded] = useState(true);

    const opposition = str(act.opposition_and_counterpressure);
    const worldDev = str(act.world_building_developments);
    const knots = Array.isArray(act.knots) ? act.knots : [];
    const setups = Array.isArray(act.setups_and_payoffs) ? act.setups_and_payoffs : [];
    const shifts = Array.isArray(act.relationship_shifts) ? act.relationship_shifts : [];
    const handoff = act.act_end_handoff;
    const pnr = str(handoff?.point_of_no_return);
    const threadPositions = Array.isArray(handoff?.thread_positions) ? handoff.thread_positions : [];

    const hasAnyRich =
        Boolean(opposition) ||
        Boolean(worldDev) ||
        knots.length > 0 ||
        setups.length > 0 ||
        shifts.length > 0 ||
        Boolean(pnr) ||
        threadPositions.length > 0;

    if (!hasAnyRich) return null;

    const countsSummary = [
        knots.length > 0 ? `${knots.length} ${knots.length === 1 ? 'Knot' : 'Knots'}` : '',
        setups.length > 0 ? `${setups.length} ${setups.length === 1 ? 'Setup/Payoff' : 'Setups/Payoffs'}` : '',
        shifts.length > 0 ? `${shifts.length} ${shifts.length === 1 ? 'Shift' : 'Shifts'}` : '',
        pnr || threadPositions.length > 0 ? 'Handoff' : ''
    ]
        .filter(Boolean)
        .join(' · ');

    return (
        <div className="@container mt-4 pt-3.5 border-t border-edge-soft">
            <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpanded((prev) => !prev)}
                className="w-full flex items-center justify-between gap-2 text-left py-1.5 px-2.5 rounded-lg bg-surface border border-edge hover:bg-lift transition-colors cursor-pointer"
            >
                <span className="text-xs font-bold font-mono uppercase tracking-wider text-ink-700 min-w-0 truncate">
                    Act Blueprint{countsSummary ? ` (${countsSummary})` : ''}
                </span>
                {expanded ? (
                    <ChevronUp size={14} className="shrink-0 text-ink-500" />
                ) : (
                    <ChevronDown size={14} className="shrink-0 text-ink-500" />
                )}
            </button>

            {expanded && (
                <div className="mt-3 grid grid-cols-1 @2xl:grid-cols-2 gap-3">
                    {opposition && (
                        <div className="bg-surface rounded-xl border border-edge p-3.5 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-xs font-bold font-mono uppercase text-ink-600">
                                    Opposition &amp; Counter-Pressure
                                </span>
                                <EditButton
                                    title={`Edit Act ${actNum} Opposition`}
                                    value={opposition}
                                    onSave={() =>
                                        openEditModal(
                                            `Act ${actNum} Opposition & Counter-Pressure`,
                                            opposition,
                                            (val) => onUpdateAct({ opposition_and_counterpressure: val })
                                        )
                                    }
                                />
                            </div>
                            <p className="text-sm text-ink-800 leading-relaxed break-words">{opposition}</p>
                        </div>
                    )}

                    {worldDev && (
                        <div className="bg-surface rounded-xl border border-edge p-3.5 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-xs font-bold font-mono uppercase text-ink-600">
                                    World Developments
                                </span>
                                <EditButton
                                    title={`Edit Act ${actNum} World Developments`}
                                    value={worldDev}
                                    onSave={() =>
                                        openEditModal(
                                            `Act ${actNum} World Developments`,
                                            worldDev,
                                            (val) => onUpdateAct({ world_building_developments: val })
                                        )
                                    }
                                />
                            </div>
                            <p className="text-sm text-ink-800 leading-relaxed break-words">{worldDev}</p>
                        </div>
                    )}

                    {knots.length > 0 && (
                        <div className="bg-surface rounded-xl border border-edge p-3.5 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <span className="text-xs font-bold font-mono uppercase text-ink-600">
                                    Thread Knots
                                </span>
                                <EditButton
                                    title={`Edit Act ${actNum} Thread Knots`}
                                    value={serializeKnots(knots)}
                                    onSave={() =>
                                        openEditModal(
                                            `Act ${actNum} Thread Knots (Threads | Collision | Cost)`,
                                            serializeKnots(knots),
                                            (val) => onUpdateAct({ knots: parseKnotsText(val) })
                                        )
                                    }
                                />
                            </div>
                            <ul className="space-y-2">
                                {knots.map((k, kIdx) => {
                                    const col = str(k.collision || k.description);
                                    const cost = str(k.irreversible_cost || k.interaction);
                                    return (
                                        <li key={kIdx} className="text-sm text-ink-800 break-words">
                                            {str(k.threads_involved) && (
                                                <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-inset border border-edge text-xs font-mono font-semibold text-ink-700">
                                                    {str(k.threads_involved)}
                                                </span>
                                            )}
                                            <span>{col}</span>
                                            {cost && (
                                                <span className="block text-xs text-ink-600 mt-0.5">
                                                    Cost: {cost}
                                                </span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    {setups.length > 0 && (
                        <div className="bg-surface rounded-xl border border-edge p-3.5 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <span className="text-xs font-bold font-mono uppercase text-ink-600">
                                    Setups &amp; Payoffs
                                </span>
                                <EditButton
                                    title={`Edit Act ${actNum} Setups & Payoffs`}
                                    value={serializeSetups(setups)}
                                    onSave={() =>
                                        openEditModal(
                                            `Act ${actNum} Setups & Payoffs (Plant/Payoff | Target | Detail)`,
                                            serializeSetups(setups),
                                            (val) => onUpdateAct({ setups_and_payoffs: parseSetupsText(val) })
                                        )
                                    }
                                />
                            </div>
                            <ul className="space-y-2">
                                {setups.map((sp, spIdx) => (
                                    <li key={spIdx} className="text-sm text-ink-800 break-words">
                                        <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-inset border border-edge text-xs font-mono font-semibold uppercase text-ink-700">
                                            {sp.kind === 'payoff' ? 'Payoff' : 'Plant'}
                                        </span>
                                        {str(sp.target_id) && (
                                            <span className="text-xs font-mono text-ink-500 mr-1.5">
                                                [{str(sp.target_id)}]
                                            </span>
                                        )}
                                        <span>{str(sp.detail)}</span>
                                        {str(sp.expectation_vs_reality) && (
                                            <span className="block text-xs text-ink-600 mt-0.5">
                                                Turn: {str(sp.expectation_vs_reality)}
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {shifts.length > 0 && (
                        <div className="bg-surface rounded-xl border border-edge p-3.5 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-2">
                                <span className="text-xs font-bold font-mono uppercase text-ink-600">
                                    Target Relationship Shifts
                                </span>
                                <EditButton
                                    title={`Edit Act ${actNum} Relationship Shifts`}
                                    value={serializeShifts(shifts)}
                                    onSave={() =>
                                        openEditModal(
                                            `Act ${actNum} Relationship Shifts (From | To | Dynamic | Catalyst)`,
                                            serializeShifts(shifts),
                                            (val) => onUpdateAct({ relationship_shifts: parseShiftsText(val) })
                                        )
                                    }
                                />
                            </div>
                            <ul className="space-y-1.5">
                                {shifts.map((rs, rIdx) => (
                                    <li key={rIdx} className="text-sm text-ink-800 break-words">
                                        <span className="font-semibold">
                                            {str(rs.from)} ➔ {str(rs.to)}:
                                        </span>{' '}
                                        <span>{str(rs.target_dynamic)}</span>
                                        {str(rs.catalyst) && (
                                            <span className="block text-xs text-ink-600">
                                                Catalyst: {str(rs.catalyst)}
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}

                    {(pnr || threadPositions.length > 0) && (
                        <div className="bg-surface rounded-xl border border-edge p-3.5 min-w-0">
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                                <span className="text-xs font-bold font-mono uppercase text-ink-600">
                                    End-of-Act Handoff
                                </span>
                                <EditButton
                                    title={`Edit Act ${actNum} Point of No Return`}
                                    value={pnr}
                                    onSave={() =>
                                        openEditModal(
                                            `Act ${actNum} Point of No Return`,
                                            pnr,
                                            (val) =>
                                                onUpdateAct({
                                                    act_end_handoff: {
                                                        point_of_no_return: val,
                                                        thread_positions: threadPositions
                                                    }
                                                })
                                        )
                                    }
                                />
                            </div>
                            {pnr && (
                                <p className="text-sm text-ink-800 leading-relaxed break-words mb-2">
                                    {pnr}
                                </p>
                            )}
                            {threadPositions.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                    {threadPositions.map((tp, tIdx) => (
                                        <span
                                            key={tIdx}
                                            className="px-2 py-0.5 rounded-lg bg-inset border border-edge text-xs text-ink-700 break-words"
                                        >
                                            <strong className="font-mono">{str(tp.thread_id)}:</strong>{' '}
                                            {str(tp.state)}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
