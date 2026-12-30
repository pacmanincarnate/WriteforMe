/**
 * @module components/modals/InterventionModal
 * Asks what to do with a step whose last version still did not pass the checks: keep it, write it
 * again, or give it up. It has no way out besides its buttons, since the step waits for an answer
 * and a stray Escape would throw away what took minutes to write.
 */

import { Findings } from '@/components/common/Findings';
import { ReaderDialog } from '@/components/common/ReaderDialog';
import { RETRY_LIMITS, tierWork } from '@/config';
import { plainFindings, readableDraft } from '@/domain/story';
import type { InterventionModalPayload } from '@/pipeline/context';

const BUTTON = 'min-h-11 md:min-h-9 px-4 rounded-xl text-xs font-bold transition-colors';
const QUIET = `${BUTTON} text-ink-800 bg-surface hover:bg-wash border border-edge-strong`;

export function InterventionModal({
    isOpen,
    tierName,
    deviationReasons,
    rawOutput,
    canKeep,
    onResolve
}: InterventionModalPayload) {
    if (!isOpen || !onResolve) return null;
    const work = tierWork(tierName);
    const title = `${work.charAt(0).toUpperCase()}${work.slice(1)} did not pass the checks`;
    const draft = readableDraft(rawOutput);
    const findings = canKeep
        ? plainFindings(deviationReasons)
        : ['The answer was not in the form the app reads, so it cannot be kept.'];

    return (
        <ReaderDialog
            className="intervention-dialog"
            label={title}
            noun="version"
            title={title}
            subtitle={`The last of ${RETRY_LIMITS.escalationMaxAttempts} versions`}
            footer={
                <footer className="flex items-center gap-2 px-4 md:px-6 py-3 border-t border-edge">
                    <button
                        type="button"
                        className={`${BUTTON} mr-auto text-blush-700 hover:bg-blush-tint`}
                        onClick={() => onResolve('abort')}
                    >
                        Discard
                    </button>
                    <button type="button" className={QUIET} onClick={() => onResolve('retry')}>
                        Try again
                    </button>
                    {canKeep && (
                        <button
                            type="button"
                            className={`${BUTTON} text-btn-ink bg-btn hover:bg-btn-hover`}
                            onClick={() => onResolve('accept')}
                        >
                            Keep it
                        </button>
                    )}
                </footer>
            }
        >
            <div className="flex-1 min-w-0 overflow-y-auto px-4 md:px-6 py-4 space-y-4">
                <Findings reasons={findings.length > 0 ? findings : ['The reviewer gave no reason.']} />
                {draft && (
                    <p className="text-sm leading-relaxed text-ink-800 whitespace-pre-wrap break-words max-w-prose">
                        {draft}
                    </p>
                )}
            </div>
        </ReaderDialog>
    );
}
