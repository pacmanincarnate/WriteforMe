/**
 * @module views/pipeline/PipelineLatest
 * The newest thing in the story, to read while the rest is being made: the last written scene,
 * or the newest character while there is no text yet.
 */

import { BookOpen } from '@/components';
import type { RecentStoryArtifacts } from '@/domain/story';
import { LatestCastCard } from './LatestCastCard';
import type { ExtendedCastArtifact } from './pipelineTypes';

export interface PipelineLatestProps {
    artifacts: RecentStoryArtifacts;
    enterReaderMode: (seqIdx?: number, sceneIdx?: number) => void;
}

export function PipelineLatest({ artifacts, enterReaderMode }: PipelineLatestProps) {
    const { latestProse, latestCharacter } = artifacts;
    if (!latestProse) {
        return latestCharacter && <LatestCastCard character={latestCharacter as ExtendedCastArtifact} />;
    }
    return (
        <section className="p-5 sm:p-6 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
            <h3 className="font-serif font-bold text-ink-900 break-words">
                Scene {latestProse.seqNumber}.{latestProse.sceneIdx + 1}, {latestProse.sceneTitle}
            </h3>
            <p className="font-serif text-ink-900 leading-relaxed line-clamp-6">
                {latestProse.text.slice(0, 900)}
            </p>
            <button
                type="button"
                onClick={() => enterReaderMode(latestProse.seqIdx, latestProse.sceneIdx)}
                className="min-h-11 md:min-h-9 px-4 rounded-xl text-sm font-bold bg-surface hover:bg-wash border border-edge-strong text-ink-800 flex items-center gap-2 transition-colors cursor-pointer"
            >
                <BookOpen size={14} />
                Read
            </button>
        </section>
    );
}
