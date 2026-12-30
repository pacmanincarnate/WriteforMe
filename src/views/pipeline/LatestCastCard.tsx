/**
 * @module views/pipeline/LatestCastCard
 * The newest character on Live Progress: who they are and how they talk, in a few lines.
 */

import { cornerRoleLabel } from '@/config';
import { isLegacyInterviewSample, spokenSample } from '@/domain/audio';
import { withShortRole } from '@/domain/cast';
import type { ExtendedCastArtifact } from './pipelineTypes';

export interface LatestCastCardProps {
    character: ExtendedCastArtifact;
}

/** What the character says, never the interviewer's question an older sample may still hold. */
function sampleOf(character: ExtendedCastArtifact): string {
    const interview = character.details?.deep_profile;
    const stored = character.voice_sample || character.sample_dialogue || '';
    return isLegacyInterviewSample(stored, interview) ? spokenSample(interview) : stored;
}

export function LatestCastCard({ character }: LatestCastCardProps) {
    // A story saved before roles were kept short can still hold a paragraph here.
    const c = withShortRole(character);
    const tags = [c.role || c.story_role, cornerRoleLabel(c.corner_role) || c.archetype].filter(
        (tag, i, all) => tag && all.indexOf(tag) === i
    );
    const sample = sampleOf(c);
    const summary = typeof c.summary === 'string' ? c.summary : '';

    if (!summary && !sample) return null;
    return (
        <section className="latest-cast-card p-5 sm:p-6 rounded-2xl bg-surface border border-edge shadow-sm space-y-3">
            <div className="space-y-1">
                <h3 className="font-serif font-bold text-ink-900 break-words">{c.name}</h3>
                {tags.length > 0 && <p className="text-sm text-ink-600">{tags.join(' · ')}</p>}
            </div>
            {summary && <p className="text-sm text-ink-700 leading-relaxed line-clamp-3">{summary}</p>}
            {sample && (
                <p className="font-serif text-ink-800 leading-relaxed line-clamp-4">&ldquo;{sample}&rdquo;</p>
            )}
        </section>
    );
}
