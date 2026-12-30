/**
 * @module views/directive/ChangeBar
 * What can be done with the plan, always in sight below it: apply it or leave it, and once it
 * is applied put it back, make what is left, or go on to the next request.
 */

import { RotateCcw } from '@/components';

export interface ChangeBarProps {
    /** Changes Apply would make now. */
    toMake: number;
    /** Changes already made. */
    made: number;
    /** Some of the plan is in the story, so it can be put back but no longer just dropped. */
    hasBegun: boolean;
    isExecuting: boolean;
    isBusy: boolean;
    onApply: () => void;
    onDiscard: () => void;
    onRevert: () => void;
    onNewRequest: () => void;
}

const base =
    'min-h-11 rounded-xl text-sm font-bold whitespace-nowrap cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
const main = `${base} px-4 sm:px-6 bg-btn hover:bg-btn-hover text-btn-ink`;
const quiet = `${base} px-3 inline-flex items-center gap-1.5 text-ink-700 hover:text-ink-900 hover:bg-wash`;

export function ChangeBar(props: ChangeBarProps) {
    const { toMake, made, isBusy } = props;
    const applyLabel = made ? `Apply ${toMake} more` : toMake === 1 ? 'Apply 1 change' : `Apply ${toMake} changes`;
    return (
        <div data-bottom-bar className="sticky -bottom-4 md:-bottom-8 z-20 mt-6 -mx-4 -mb-4 md:mx-0 md:-mb-8 px-4 md:px-7 py-3 bg-surface border-t md:border-x border-edge md:rounded-t-2xl shadow-lg">
            <div className="flex items-center gap-2">
                {props.hasBegun ? (
                    <button type="button" className={`${quiet} -ml-3`} disabled={isBusy} onClick={props.onRevert}>
                        <RotateCcw size={14} /> Revert
                    </button>
                ) : (
                    <button type="button" className={`${quiet} -ml-3`} disabled={isBusy} onClick={props.onDiscard}>
                        Discard
                    </button>
                )}
                <span className="flex-1" />
                {props.hasBegun && !toMake && !props.isExecuting ? (
                    <button type="button" className={main} disabled={isBusy} onClick={props.onNewRequest}>
                        New request
                    </button>
                ) : (
                    <button type="button" className={main} disabled={isBusy || !toMake} onClick={props.onApply}>
                        {props.isExecuting ? 'Applying…' : toMake ? applyLabel : 'Apply'}
                    </button>
                )}
            </div>
        </div>
    );
}
