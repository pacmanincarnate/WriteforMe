/**
 * @module pipeline/worldPrimerCompiler
 * Auto-Primer compiler: compiles `story.world_primer` via `distillLore` whenever
 * active `user_canon` exceeds 2,000 chars and the primer is missing or stale.
 */

import type { UnifiedStoryMemory } from '@/types';
import { asString, type PipelineRuntimeContext, type PipelineStory } from './context';
import { distillLore } from './loreDistillation';

const AUTO_PRIMER_THRESHOLD_CHARS = 2000;
const FORCE_EMPTY_MIN_CHARS = 400;

function canonFingerprint(text: string): string {
    let h = 5381;
    for (let i = 0; i < text.length; i++) {
        h = ((h << 5) + h + text.charCodeAt(i)) | 0;
    }
    return `${text.length}:${(h >>> 0).toString(36)}`;
}

const lastCompiledHashByStory = new Map<string, string>();

/**
 * Compiles `story.world_primer` from active `user_canon` entries when total text
 * exceeds 2,000 chars (or 400 chars when `forceWhenEmpty` is set on an empty primer)
 * and no fresh primer exists for the current canon hash.
 */
export async function ensureWorldPrimerCompiled(
    ctx: PipelineRuntimeContext,
    story: PipelineStory,
    options: { forceWhenEmpty?: boolean } = {}
): Promise<string | null> {
    const mem = story.memory as UnifiedStoryMemory | undefined;
    if (!mem || mem.version !== 1) return asString(story.world_primer) || null;

    const userCanon = mem.canon_entries.filter(
        (c) => c.status === 'active' && c.authority === 'user_canon'
    );
    if (userCanon.length === 0) return asString(story.world_primer) || null;

    const combined = userCanon
        .map((c) => (c.topic ? `## ${c.topic}\n${c.statement}` : c.statement))
        .join('\n\n');
    const existingPrimer = asString(story.world_primer).trim();
    const minChars =
        options.forceWhenEmpty && !existingPrimer
            ? FORCE_EMPTY_MIN_CHARS
            : AUTO_PRIMER_THRESHOLD_CHARS;
    if (combined.length < minChars || (!options.forceWhenEmpty && combined.length === AUTO_PRIMER_THRESHOLD_CHARS)) {
        return existingPrimer || null;
    }

    const storyId = asString(story.id) || 'default';
    const hash = canonFingerprint(combined);
    if (existingPrimer && lastCompiledHashByStory.get(storyId) === hash) {
        return existingPrimer;
    }

    try {
        const primer = await distillLore(ctx, combined, { storyId });
        if (primer && primer.trim().length > 0) {
            const clean = primer.trim();
            lastCompiledHashByStory.set(storyId, hash);
            ctx.setWorldPrimer?.(clean);
            ctx.setStory((prev) => ({ ...prev, world_primer: clean }));
            return clean;
        }
    } catch (err) {
        console.warn('[worldPrimerCompiler] Auto-primer distillation skipped:', err);
    }
    return existingPrimer || null;
}
