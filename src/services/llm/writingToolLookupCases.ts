/**
 * @module services/llm/writingToolLookupCases
 * Sandboxed local runners for the 6 Author's-Desk tools:
 * `lookup_world_bible`, `read_earlier_scene`, `lookup_character_dossier`,
 * `search_story_record`, `check_upcoming_scene`, and `draw_scene_complication`.
 */

import { drawProseComplication } from '@/config';
import { compareSceneCoordinates } from '@/domain/continuity';
import { migrateLegacyStoryToUnifiedMemory, type LegacyMigratableStory } from '@/domain/memory';
import { searchCanonBm25 } from '@/services/rag/canonBm25';
import type { UnifiedStoryMemory } from '@/types';
import type { LocalToolExecContext } from './writingToolExecContext';
import { redactToolSecrets } from './writingToolRecordCases';

export {
    handleLookupCharacterDossier,
    handleSearchStoryRecord
} from './writingToolRecordCases';

function lexicalScore(queryTokens: string[], text: string): number {
    if (queryTokens.length === 0 || !text) return 0;
    const lower = text.toLowerCase();
    let hits = 0;
    for (const tok of queryTokens) {
        if (lower.includes(tok)) hits++;
    }
    return hits / queryTokens.length;
}

export async function handleLookupWorldBible(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Promise<Record<string, unknown>> {
    const query = String(args.query || '').trim();
    if (!query) return { ok: false, error: 'Please provide a query string.' };
    const maxResults = Math.max(1, Math.min(6, Number(args.max_results) || 3));
    const queryTokens = query
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length >= 2);

    const results: Array<{ title: string; content: string; category?: string; score: number }> = [];

    if (typeof ctx.context.semanticLoreSearch === 'function') {
        try {
            const semHits = await ctx.context.semanticLoreSearch(query, maxResults);
            for (const h of semHits || []) {
                results.push({
                    title: redactToolSecrets(h.title || 'Lore Entry', ctx),
                    content: redactToolSecrets(h.content || '', ctx),
                    category: h.category,
                    score: typeof h.score === 'number' ? h.score : 0.8
                });
            }
        } catch {
            // Fall back cleanly to lexical search below
        }
    }

    const memory: UnifiedStoryMemory =
        (ctx.story.memory as UnifiedStoryMemory | undefined)?.version === 1
            ? (ctx.story.memory as UnifiedStoryMemory)
            : migrateLegacyStoryToUnifiedMemory({ ...ctx.story } as LegacyMigratableStory);
    const eligibleCanon = memory.canon_entries.filter((e) => {
        if (!e || e.status !== 'active') return false;
        const validFrom = e.valid_from_coord || e.created_coord || '0.0';
        if (
            ctx.resolvedCoord &&
            validFrom !== '0.0' &&
            compareSceneCoordinates(validFrom, ctx.resolvedCoord, ctx.story) >= 0
        ) {
            return false;
        }
        return true;
    });
    const bm25Hits = searchCanonBm25(query, eligibleCanon, memory.entities, {
        minBm25Score: 0.4,
        limit: maxResults * 2
    });
    for (const h of bm25Hits) {
        const title = String(h.entry.topic || h.entry.category || 'World Note').trim();
        const content = String(h.entry.statement || '').trim();
        if (!content && !title) continue;
        if (!results.some((r) => r.title.toLowerCase() === title.toLowerCase() && r.content === content)) {
            results.push({
                title: redactToolSecrets(title, ctx),
                content: redactToolSecrets(content, ctx),
                category: h.entry.category,
                score: h.bm25Score / (h.bm25Score + 4)
            });
        }
    }

    if (ctx.story.world_primer && results.length < maxResults) {
        const paragraphs = String(ctx.story.world_primer)
            .split(/\n{2,}/)
            .map((p) => p.trim())
            .filter(Boolean);
        for (const p of paragraphs) {
            const score = lexicalScore(queryTokens, p);
            if (score > 0) {
                results.push({
                    title: 'World Primer',
                    content: redactToolSecrets(p, ctx),
                    score: score * 0.9
                });
            }
        }
    }

    const top = results.sort((a, b) => b.score - a.score).slice(0, maxResults);
    if (top.length === 0) {
        return {
            ok: true,
            query,
            entries: [],
            message: `No world-bible entries matched "${query}".`
        };
    }
    return {
        ok: true,
        query,
        entries: top.map(({ title, content, category }) => ({
            title,
            ...(category ? { category } : {}),
            content
        }))
    };
}

function parseProseMapKey(key: string): { seq: number; scene: number; coord: string } | null {
    const m = /^(\d+)(?:-0)?-(\d+)$/.exec(key);
    if (!m) return null;
    const seq = Number(m[1]) + 1;
    const scene = Number(m[2]) + 1;
    return { seq, scene, coord: `${seq}.${scene}` };
}

function extractProseText(entry: unknown): string {
    if (typeof entry === 'string') return entry.trim();
    if (entry && typeof entry === 'object') {
        const rec = entry as Record<string, unknown>;
        return String(rec.final || rec.prose || rec.draft || '').trim();
    }
    return '';
}

function excerptByFocus(prose: string, focus: string, query: string): string {
    const words = prose.split(/\s+/).filter(Boolean);
    if (focus === 'opening') {
        return words.length > 450 ? `${words.slice(0, 450).join(' ')}...` : prose;
    }
    if (focus === 'ending') {
        return words.length > 450 ? `...${words.slice(-450).join(' ')}` : prose;
    }
    if (focus === 'matching_passage' && query) {
        const lower = prose.toLowerCase();
        const idx = lower.indexOf(query.toLowerCase());
        if (idx >= 0) {
            const start = Math.max(0, idx - 600);
            const end = Math.min(prose.length, idx + 1400);
            return `${start > 0 ? '...' : ''}${prose.slice(start, end)}${end < prose.length ? '...' : ''}`;
        }
    }
    if (words.length > 1200) {
        return `${words.slice(0, 1200).join(' ')}...\n[Excerpt truncated at 1200 words]`;
    }
    return prose;
}

export function handleReadEarlierScene(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const requestedCoord = String(args.scene_coord || '').trim();
    const query = String(args.query || '').trim();
    const focus = String(args.excerpt_focus || (query ? 'matching_passage' : 'ending')).toLowerCase();
    const currentCoord = ctx.resolvedCoord || '999.999';

    if (
        requestedCoord &&
        ctx.resolvedCoord &&
        compareSceneCoordinates(requestedCoord, currentCoord, ctx.story) >= 0
    ) {
        return {
            ok: false,
            error: `Scene ${requestedCoord} is not an earlier scene (current scene is ${currentCoord}). Only scenes strictly before the current scene can be read.`
        };
    }

    const proseMap = (ctx.story.prose || {}) as Record<string, unknown>;
    const scenesMap = (ctx.story.scenes || {}) as Record<string, Array<Record<string, unknown>>>;
    const candidates: Array<{
        coord: string;
        seq: number;
        scene: number;
        title: string;
        pov: string;
        prose: string;
    }> = [];

    for (const [key, val] of Object.entries(proseMap)) {
        const parsed = parseProseMapKey(key);
        if (!parsed) continue;
        if (ctx.resolvedCoord && compareSceneCoordinates(parsed.coord, currentCoord, ctx.story) >= 0) {
            continue;
        }
        const prose = extractProseText(val);
        if (!prose) continue;
        const seqScenes = scenesMap[String(parsed.seq - 1)] || [];
        const scMeta = seqScenes[parsed.scene - 1] || {};
        candidates.push({
            coord: parsed.coord,
            seq: parsed.seq,
            scene: parsed.scene,
            title: String(scMeta.title || `Scene ${parsed.coord}`),
            pov: String(scMeta.pov_character || ''),
            prose
        });
    }

    if (candidates.length === 0) {
        return { ok: true, found: false, message: 'No earlier drafted scenes are available yet.' };
    }

    let picked = requestedCoord
        ? candidates.find((c) => c.coord === requestedCoord)
        : undefined;

    if (!picked && query) {
        const tokens = query
            .toLowerCase()
            .split(/\s+/)
            .filter((t) => t.length >= 2);
        picked = [...candidates]
            .sort(
                (a, b) =>
                    lexicalScore(tokens, `${b.title} ${b.prose}`) -
                    lexicalScore(tokens, `${a.title} ${a.prose}`)
            )[0];
    }

    if (!picked && !requestedCoord) {
        picked = [...candidates].sort((a, b) => b.seq - a.seq || b.scene - a.scene)[0];
    }

    if (!picked) {
        return {
            ok: false,
            error: `No drafted prose found for earlier scene "${requestedCoord}".`
        };
    }

    let safeProse = redactToolSecrets(excerptByFocus(picked.prose, focus, query), ctx);
    if (
        ctx.context.povMode !== 'omniscient' &&
        ctx.context.povName &&
        picked.pov &&
        picked.pov.toLowerCase() !== ctx.context.povName.toLowerCase()
    ) {
        safeProse = redactToolSecrets(safeProse, ctx);
    }

    return {
        ok: true,
        scene_coord: picked.coord,
        title: picked.title,
        excerpt_focus: focus,
        prose_excerpt: safeProse
    };
}

export function handleCheckUpcomingScene(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const aspect = String(args.aspect || 'both').toLowerCase();
    const nextScene = ctx.context.nextScene;
    if (!nextScene) {
        return {
            ok: true,
            is_sequence_end: true,
            boundary: 'This is the final planned scene of the current sequence.',
            handoff: ctx.currentScene.exit_hook || 'Bring this sequence beat to a clean close.'
        };
    }

    const res: Record<string, unknown> = {
        ok: true,
        upcoming_scene_number: nextScene.number || 'Next Scene'
    };
    if (aspect === 'boundary' || aspect === 'both') {
        res.stop_before = `Do not dramatize or pre-empt the events of Scene ${nextScene.number || 'next'} ("${
            nextScene.title || 'Next Scene'
        }").`;
    }
    if (aspect === 'handoff' || aspect === 'both') {
        res.handoff_threshold = {
            current_exit_target: ctx.currentScene.exit_hook || ctx.currentScene.exit_conditions || 'Natural scene transition',
            next_scene_setting: nextScene.setting || nextScene.environment || 'Next planned setting',
            next_scene_entrance: nextScene.entrance_conditions || 'Standard continuation'
        };
    }
    return res;
}

export function handleDrawSceneComplication(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const kind = typeof args.kind === 'string' ? args.kind : undefined;
    const hint = String(args.context_hint || ctx.currentScene.title || '').trim();
    const seed = `${ctx.resolvedCoord || '1.1'}:${hint}`;
    const drawn = drawProseComplication(kind, seed);
    return {
        ok: true,
        kind: drawn.kind,
        complication: drawn.prompt,
        note: 'Optional: weave this into a beat if it sharpens the tension; skip it if your scene already moves cleanly.'
    };
}
