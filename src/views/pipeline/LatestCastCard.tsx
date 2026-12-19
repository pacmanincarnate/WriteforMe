/**
 * @module views/pipeline/LatestCastCard
 * The newest character on Live Progress: who they are in a few lines, and the way to the cast.
 */

import { Users } from '@/components';
import { cornerRoleLabel, VIEW_LABELS } from '@/config';
import { isLegacyInterviewSample, spokenSample } from '@/domain/audio';
import { withShortRole } from '@/domain/cast';
import type { ExtendedCastArtifact } from './pipelineTypes';

export interface LatestCastCardProps {
    character: ExtendedCastArtifact;
    onOpenCast: () => void;
}

/** What the character says, never the interviewer's question an older sample may still hold. */
function sampleOf(character: ExtendedCastArtifact): string {
    const interview = character.details?.deep_profile;
    const stored = character.voice_sample || character.sample_dialogue || '';
    return isLegacyInterviewSample(stored, interview) ? spokenSample(interview) : stored;
}

export function LatestCastCard({ character, onOpenCast }: LatestCastCardProps) {
    // A story saved before roles were kept short can still hold a paragraph here.
    const c = withShortRole(character);
    const tags = [c.role || c.story_role, cornerRoleLabel(c.corner_role) || c.archetype].filter(
        (tag, i, all) => tag && all.indexOf(tag) === i
    );
    const sample = sampleOf(c);
    const summary = typeof c.summary === 'string' ? c.summary : '';

    return (
        <div className="latest-cast-card p-5 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
            <div className="flex items-center gap-2 min-w-0">
                <span className="text-[0.625rem] uppercase font-mono px-2 py-0.5 rounded-full bg-sage-tint border border-sage-edge text-sage-800 font-bold shrink-0">
                    Cast Member
                </span>
                <span className="font-serif font-bold text-ink-900 text-sm truncate min-w-0">
                    {c.name}
                </span>
            </div>

            {tags.length > 0 && <p className="text-xs text-ink-500">{tags.join(' · ')}</p>}

            {summary && (
                <p className="text-sm text-ink-700 leading-relaxed line-clamp-2 sm:line-clamp-3">
                    {summary}
                </p>
            )}

            {sample && (
                <p className="font-serif text-ink-800 text-sm italic leading-relaxed border-l-2 border-edge-strong pl-3 line-clamp-4">
                    &ldquo;{sample}&rdquo;
                </p>
            )}

            <div className="flex items-center justify-end">
                <button
                    type="button"
                    onClick={onOpenCast}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-ink-700 bg-surface hover:bg-wash border border-edge-strong flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                    <Users size={12} />
                    <span>{VIEW_LABELS.cast}</span>
                </button>
            </div>
        </div>
    );
}
