/**
 * @module components/common/LiveCreationIsland
 * The step that is running, for as long as it runs: what it is, what it is doing now and how long
 * it has taken. Opens Live Progress when that shows more of it.
 */

import { VIEW_LABELS } from '@/config';
import { TimeTaken } from './TimeTaken';

export interface LiveCreationIslandProps {
    title: string;
    detail: string;
    since: number;
    onOpen?: () => void;
}

const SHAPE =
    'live-creation-island min-h-11 md:min-h-0 min-w-0 flex items-center gap-2.5 px-3 py-1 rounded-full bg-surface border border-edge-strong text-left animate-fade-in';

export function LiveCreationIsland({ title, detail, since, onOpen }: LiveCreationIslandProps) {
    const content = (
        <>
            <span className="w-2 h-2 rounded-full bg-gold animate-pulse shrink-0" aria-hidden="true" />
            <span className="min-w-0 text-xs leading-tight">
                <span className="block truncate font-semibold text-ink-900">{title}</span>
                <span className="flex gap-1.5 text-ink-500">
                    {detail && <span className="truncate max-w-[14rem]">{detail}</span>}
                    <TimeTaken since={since} />
                </span>
            </span>
        </>
    );
    if (!onOpen) return <div className={SHAPE}>{content}</div>;
    return (
        <button
            type="button"
            onClick={onOpen}
            title={`Open ${VIEW_LABELS.pipeline}`}
            className={`${SHAPE} hover:bg-wash transition-colors cursor-pointer`}
        >
            {content}
        </button>
    );
}
