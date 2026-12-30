/**
 * @module components/common/TimeTaken
 * A clock that counts up from `since`. Kept from screen readers, which would read every second.
 */

import { useEffect, useState } from 'react';
import { formatElapsed } from '@/utils';

export function TimeTaken({ since }: { since: number }) {
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);
    return (
        <span aria-hidden="true" className="shrink-0 whitespace-nowrap tabular-nums">
            {formatElapsed(now - since)}
        </span>
    );
}
