/**
 * @module views/relationships/RelationshipDetails
 * One character's view of another: the feeling, what is left unsaid, the trust between them and
 * how it came to be so.
 */

import { EditButton } from '@/components';
import { relationshipSteps, trustOutOfTen, type RelationshipPair } from '@/domain/story';
import type { Relationship } from '@/types';

export interface RelationshipDetailsProps {
    pair: RelationshipPair;
    relationship: Relationship;
    onEdit: () => void;
    onClearHistory: () => void;
    /** Under its own row in the list, which already says who, whom and what. */
    inRow?: boolean;
}

export function RelationshipDetails({
    pair,
    relationship,
    onEdit,
    onClearHistory,
    inRow = false
}: RelationshipDetailsProps) {
    const steps = relationshipSteps(relationship);
    const trust = trustOutOfTen(relationship);
    const title = `How ${pair.from} sees ${pair.to}`;
    return (
        <section aria-label={title} className={inRow ? 'px-4 pb-4 pt-1 space-y-4' : 'p-6 space-y-5'}>
            {!inRow && (
                <div className="space-y-2">
                    <div className="flex items-start gap-2">
                        <h3 className="flex-1 min-w-0 break-words text-sm font-bold font-serif text-ink-900">
                            {title}
                        </h3>
                        <EditButton title="relationship" about={title} onSave={onEdit} />
                    </div>
                    <p className="text-lg font-serif italic text-ink-800 leading-snug break-words">
                        {relationship.current}
                    </p>
                </div>
            )}

            {(relationship.hidden_tension || trust !== null) && (
                <dl className={`text-sm space-y-3 ${inRow ? '' : 'border-t border-edge pt-4'}`}>
                    {relationship.hidden_tension && (
                        <div>
                            <dt className="text-xs font-semibold text-ink-500">Unspoken</dt>
                            <dd className="text-ink-700 leading-relaxed break-words">
                                {relationship.hidden_tension}
                            </dd>
                        </div>
                    )}
                    {trust !== null && (
                        <div>
                            <dt className="text-xs font-semibold text-ink-500">Trust</dt>
                            <dd className="text-ink-700 tabular-nums">{trust} out of 10</dd>
                        </div>
                    )}
                </dl>
            )}

            {steps.length > 0 && (
                <div className="border-t border-edge pt-4 space-y-4">
                    <h4 className="text-xs font-semibold text-ink-500">How it got here</h4>
                    <ol className="border-l border-edge-strong pl-4 space-y-4">
                        {steps.map((step, index) => (
                            <li key={index} className="text-sm space-y-0.5">
                                {step.when && <div className="text-xs text-ink-500">{step.when}</div>}
                                <div className="text-ink-700 leading-relaxed break-words">{step.what}</div>
                            </li>
                        ))}
                    </ol>
                </div>
            )}

            {(steps.length > 0 || inRow) && (
                <div className="flex items-center justify-between gap-4">
                    {steps.length > 0 && (
                        <button
                            type="button"
                            onClick={onClearHistory}
                            className="text-xs font-semibold text-ink-500 hover:text-blush-700 min-h-11 md:min-h-0"
                        >
                            Clear history
                        </button>
                    )}
                    {inRow && (
                        <button
                            type="button"
                            onClick={onEdit}
                            aria-label={`Edit ${title.charAt(0).toLowerCase()}${title.slice(1)}`}
                            className="ml-auto text-xs font-semibold text-ink-700 border border-edge-strong rounded-xl px-4 min-h-11 md:min-h-[2.25rem] bg-surface"
                        >
                            Edit
                        </button>
                    )}
                </div>
            )}
        </section>
    );
}
