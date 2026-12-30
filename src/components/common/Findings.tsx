/**
 * @module components/common/Findings
 * What a check found, or why a call failed: one reason is a sentence, more are a list. `next` says
 * what was done about it. The Author's Log and the dialog about a failed check both show it.
 */

export interface FindingsProps {
    reasons: string[];
    next?: string;
    /** False for something that is told but did not go wrong, such as a stop. */
    failed?: boolean;
}

export function Findings({ reasons, next, failed = true }: FindingsProps) {
    return (
        <div
            className={`rounded-xl px-4 py-3 text-sm space-y-2 break-words ${failed ? 'bg-blush-tint text-blush-900' : 'bg-inset text-ink-900'}`}
        >
            {reasons.length > 1 ? (
                <ul className="list-disc pl-4 space-y-1">
                    {reasons.map((reason, i) => (
                        <li key={i}>{reason}</li>
                    ))}
                </ul>
            ) : (
                <p className="font-bold whitespace-pre-wrap">{reasons[0]}</p>
            )}
            {next && <p>{next}</p>}
        </div>
    );
}
