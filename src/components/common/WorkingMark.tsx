/**
 * @module components/common/WorkingMark
 * Marks the part of the story that Autopilot, or a step the author started, is working on.
 */

import { Loader2 } from '../icons';

export function WorkingMark({ label, size = 10 }: { label: string; size?: number }) {
    return (
        <span role="img" aria-label={label} title={label} className="inline-flex shrink-0">
            <Loader2 size={size} className="animate-spin text-gold-ink" aria-hidden="true" />
        </span>
    );
}
