/**
 * @module components/cards/CharacterCardDilemma
 * Four-Corner dilemma banner: the nine relationship fields, shown when any is filled, with inline editing.
 */

import { cornerRoleLabel } from '@/config';
import { EditButton } from '../common/EditButton';
import type { CharacterCardProps } from './CharacterCard';

type CharacterCardDilemmaProps = Pick<
    CharacterCardProps,
    | 'c'
    | 'onEdit'
>;

export function CharacterCardDilemma({
    c,
    onEdit,
}: CharacterCardDilemmaProps) {
if (!c) return null;

    return (
        <>
                {(c.corner_role ||
                    c.why_it_makes_sense ||
                    c.what_it_costs_them ||
                    c.way_of_living ||
                    c.shared_outlook ||
                    c.why_they_are_tempting ||
                    c.how_they_ended_up ||
                    c.human_sympathy ||
                    c.the_wake_up_call) && (
                    <div className="bg-gold-tint/30 p-4 rounded-xl border border-gold-edge/60 space-y-2">
                        <div className="flex justify-between items-center text-[0.625rem] font-mono font-bold uppercase tracking-wider text-gold-ink">
                            <span>
                                ⚖️ Four-Corner Dilemma Dynamic (
                                {cornerRoleLabel(c.corner_role) || 'Web Reflection'})
                            </span>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-serif">
                            {(c.why_it_makes_sense || c.corner_role === 'MAIN_CHARACTER') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            Why It Makes Sense (Safety Habit):
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="Why It Makes Sense"
                                                value={c.why_it_makes_sense || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'why_it_makes_sense',
                                                        'Why It Makes Sense',
                                                        c.why_it_makes_sense || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.why_it_makes_sense || (
                                            <span className="italic text-ink-400">
                                                Click edit to define why this habit makes sense.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {(c.what_it_costs_them || c.corner_role === 'MAIN_CHARACTER') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            What It Costs Them:
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="What It Costs Them"
                                                value={c.what_it_costs_them || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'what_it_costs_them',
                                                        'What It Costs Them',
                                                        c.what_it_costs_them || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.what_it_costs_them || (
                                            <span className="italic text-ink-400">
                                                Click edit to define personal cost.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {(c.way_of_living || c.corner_role === 'THE_CHALLENGER') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            Way of Living (Foil Perspective):
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="Way of Living"
                                                value={c.way_of_living || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'way_of_living',
                                                        'Way of Living',
                                                        c.way_of_living || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.way_of_living || (
                                            <span className="italic text-ink-400">
                                                Click edit to define challenger&apos;s way of living.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {(c.why_it_is_appealing || c.corner_role === 'THE_CHALLENGER') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            Why It Pulls Protagonist:
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="Why It Pulls Protagonist"
                                                value={c.why_it_is_appealing || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'why_it_is_appealing',
                                                        'Why It Pulls Protagonist',
                                                        c.why_it_is_appealing || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.why_it_is_appealing || (
                                            <span className="italic text-ink-400">
                                                Click edit to define magnetic appeal.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {(c.shared_outlook || c.corner_role === 'THE_COMFORTER') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            Shared Outlook:
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="Shared Outlook"
                                                value={c.shared_outlook || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'shared_outlook',
                                                        'Shared Outlook',
                                                        c.shared_outlook || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.shared_outlook || (
                                            <span className="italic text-ink-400">
                                                Click edit to define shared comfort outlook.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {(c.why_they_are_tempting || c.corner_role === 'THE_COMFORTER') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            Why They Are Tempting:
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="Why They Are Tempting"
                                                value={c.why_they_are_tempting || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'why_they_are_tempting',
                                                        'Why They Are Tempting',
                                                        c.why_they_are_tempting || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.why_they_are_tempting || (
                                            <span className="italic text-ink-400">
                                                Click edit to define why their comfort is tempting.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {(c.the_hidden_trap || c.corner_role === 'THE_COMFORTER') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            The Hidden Trap (Stagnation):
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="The Hidden Trap"
                                                value={c.the_hidden_trap || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'the_hidden_trap',
                                                        'The Hidden Trap',
                                                        c.the_hidden_trap || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.the_hidden_trap || (
                                            <span className="italic text-ink-400">
                                                Click edit to define the hidden stagnation trap.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {(c.how_they_ended_up || c.corner_role === 'THE_WARNING') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            How They Ended Up:
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="How They Ended Up"
                                                value={c.how_they_ended_up || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'how_they_ended_up',
                                                        'How They Ended Up',
                                                        c.how_they_ended_up || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.how_they_ended_up || (
                                            <span className="italic text-ink-400">
                                                Click edit to define how they ended up here.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {(c.the_wake_up_call || c.corner_role === 'THE_WARNING') && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            The Wake-Up Call:
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="The Wake-Up Call"
                                                value={c.the_wake_up_call || ''}
                                                onSave={() =>
                                                    onEdit(
                                                        'the_wake_up_call',
                                                        'The Wake-Up Call',
                                                        c.the_wake_up_call || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.the_wake_up_call || (
                                            <span className="italic text-ink-400">
                                                Click edit to define the wake-up call mirror.
                                            </span>
                                        )}
                                    </span>
                                </div>
                            )}
                            {c.human_sympathy && (
                                <div className="p-2.5 bg-surface/80 rounded-lg border border-edge md:col-span-2">
                                    <div className="flex justify-between items-center mb-0.5">
                                        <strong className="text-[0.625rem] font-mono uppercase text-ink-500">
                                            Human Sympathy:
                                        </strong>
                                        {onEdit && (
                                            <EditButton
                                                className="p-1 min-w-6 min-h-6 shrink-0"
                                                title="Human Sympathy"
                                                value={c.human_sympathy}
                                                onSave={() =>
                                                    onEdit(
                                                        'human_sympathy',
                                                        'Human Sympathy',
                                                        c.human_sympathy || ''
                                                    )
                                                }
                                            />
                                        )}
                                    </div>
                                    <span className="text-ink-800 leading-snug">
                                        {c.human_sympathy}
                                    </span>
                                </div>
                            )}
                        </div>
                    </div>
                )}
        </>
    );
}
