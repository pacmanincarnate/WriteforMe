/**
 * @module views/writer/SceneWritingStatus
 * What is happening to the scene that is being written; the header has the time and Stop. The
 * announced part stays on the page while nothing happens, so that a screen reader hears it change.
 */

import { Loader2 } from '@/components';
import { useIsStopping } from '@/hooks';
import { useSceneWritingStore } from '@/stores';

export function useIsSceneBeingWritten(sceneKey: string): boolean {
    return useSceneWritingStore((s) => s.sceneKey) === sceneKey;
}

export function SceneWritingStatus({ sceneKey, text }: { sceneKey: string; text: string }) {
    const isBeingWritten = useIsSceneBeingWritten(sceneKey);
    const isStopping = useIsStopping();
    return (
        <div className="flex items-center gap-2 text-sm text-ink-700 min-w-0">
            {isBeingWritten && (
                <Loader2 size={14} className="shrink-0 animate-spin text-gold-ink" aria-hidden="true" />
            )}
            <span role="status">{isBeingWritten && (isStopping ? 'Stopping' : text)}</span>
        </div>
    );
}
