/**
 * @module views/dashboard/SecretList
 * Every secret: the truth, how long it stays hidden, what people believe instead, and its clues.
 */

import { Check, EditButton } from '@/components';
import type { SecretClue, SecretReport } from '@/domain/continuity';

interface SecretListProps {
    secrets: SecretReport[];
    /** Whether some step is running. */
    isBusy: boolean;
    onEdit: (secret: SecretReport) => void;
    onWriteIn: (secret: SecretReport, clue: SecretClue) => void;
}

const LABEL = 'text-xs font-semibold text-ink-500';

export function SecretList({ secrets, isBusy, onEdit, onWriteIn }: SecretListProps) {
    if (secrets.length === 0) return <p className="text-sm text-ink-500">No secrets</p>;
    return (
        <ul className="divide-y divide-edge">
            {secrets.map((secret) => (
                <li key={secret.id} className="py-5 first:pt-0 last:pb-0 space-y-4">
                    <div>
                        <div className="flex items-start gap-2">
                            <h4 className="min-w-0 flex-1 text-sm font-semibold text-ink-900 break-words">{secret.title}</h4>
                            <EditButton
                                title="secret"
                                about={secret.title}
                                disabled={isBusy}
                                onSave={() => onEdit(secret)}
                                className="shrink-0 max-md:w-11 max-md:h-11 max-md:-my-3 max-md:-mr-3"
                            />
                        </div>
                        <p className="text-xs text-ink-500 mt-0.5">{secret.state}</p>
                        <p className="mt-2 text-sm text-ink-800 font-serif leading-relaxed break-words">{secret.truth}</p>
                    </div>
                    {secret.cover && (
                        <div className="space-y-1">
                            <h5 className={LABEL}>What people believe instead</h5>
                            <p className="text-sm text-ink-800 font-serif leading-relaxed break-words">{secret.cover}</p>
                        </div>
                    )}
                    {secret.masks.length > 0 && (
                        <div className="space-y-1">
                            <h5 className={LABEL}>How they hide it</h5>
                            {secret.masks.map((mask) => (
                                <p key={mask.name} className="text-sm text-ink-800 leading-relaxed break-words">
                                    <span className="font-semibold">{mask.name}:</span> {mask.text}
                                </p>
                            ))}
                        </div>
                    )}
                    {secret.impact && (
                        <div className="space-y-1">
                            <h5 className={LABEL}>What changes when it is out</h5>
                            <p className="text-sm text-ink-800 font-serif leading-relaxed break-words">{secret.impact}</p>
                        </div>
                    )}
                    {secret.clues.length > 0 && (
                        <div className="space-y-1">
                            <h5 className={LABEL}>Clues</h5>
                            <ul className="space-y-2">
                                {secret.clues.map((clue) => (
                                    <li key={clue.index} className="flex flex-col sm:flex-row sm:items-start gap-x-4 gap-y-1">
                                        <p className="min-w-0 flex-1 text-sm text-ink-800 leading-relaxed break-words">{clue.text}</p>
                                        {clue.placed ? (
                                            <span className="shrink-0 pt-0.5 text-xs text-sage-700 flex items-center gap-1">
                                                <Check size={12} aria-hidden="true" /> {clue.placed}
                                            </span>
                                        ) : (
                                            <span className="shrink-0 flex items-center gap-3 text-xs text-ink-500">
                                                Sequence {clue.sequence}
                                                {clue.canWriteIn && (
                                                    <button
                                                        type="button"
                                                        disabled={isBusy}
                                                        onClick={() => onWriteIn(secret, clue)}
                                                        className="min-h-11 md:min-h-0 px-3 py-1.5 rounded-lg border border-edge-strong bg-surface hover:bg-wash text-xs font-semibold text-ink-800 transition-colors disabled:opacity-50"
                                                    >
                                                        Write it in
                                                    </button>
                                                )}
                                            </span>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </li>
            ))}
        </ul>
    );
}
