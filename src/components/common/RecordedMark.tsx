/**
 * @module components/common/RecordedMark
 * What a scene's row says about its recording: headphones for one that can be played, and that it
 * is out of date for one made from other text or voices. A scene without a recording has no mark.
 */

import { Headphones, RefreshCw } from '@/components/icons';

export interface RecordedMarkProps {
    /** What `getSceneAudioStatus` says. */
    status: string | undefined;
    /** For a row with room to say it in words. */
    hasRoom?: boolean;
}

export function RecordedMark({ status, hasRoom = false }: RecordedMarkProps) {
    if (status !== 'ready' && status !== 'stale') return null;
    if (status === 'stale' && hasRoom) {
        return <span className="shrink-0 text-xs font-bold text-ember-700">Out of date</span>;
    }
    const label = status === 'ready' ? 'Recorded' : 'The recording is out of date';
    return (
        <span role="img" aria-label={label} title={label} className="inline-flex shrink-0">
            {status === 'ready' ? (
                <Headphones size={11} className="text-sage-600" />
            ) : (
                <RefreshCw size={11} className="text-ember-700" />
            )}
        </span>
    );
}
