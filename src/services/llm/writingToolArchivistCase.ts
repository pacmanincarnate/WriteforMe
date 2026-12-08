/**
 * @module services/llm/writingToolArchivistCase
 * Local tool runner for `query_archivist`: epistemic subgraph projection and recent
 * scene-memory recall scoped to the active cast.
 */

import { projectFocalizedSubgraph, queryRecentSceneMemory } from '@/domain/continuity';
import type { LocalToolExecContext } from './writingToolExecContext';

export function runQueryArchivist(
    args: Record<string, unknown>,
    ctx: LocalToolExecContext
): Record<string, unknown> {
    const { story, currentScene, activeCast, context } = ctx;
    const q = String(args?.query || '').trim();
    const focus = String(args?.focus_entity || '')
        .trim()
        .toLowerCase();
    if (!q) return { error: 'No query provided to query_archivist.' };

    const qLower = q.toLowerCase();
    const castList = Array.isArray(story.cast) ? story.cast : [];
    const matchingEntities = castList
        .filter((c) => {
            if (!c || !c.name) return false;
            const nameLower = c.name.toLowerCase();
            const searchable = `${c.name} ${c.role || ''} ${c.archetype || ''} ${c.core_desire || ''} ${c.core_flaw || ''}`.toLowerCase();
            return (
                (focus && nameLower.includes(focus)) ||
                qLower.includes(nameLower) ||
                searchable.includes(qLower)
            );
        })
        .map((c) => ({
            name: c.name,
            role: c.role || 'Character',
            archetype: c.archetype || '',
            core_desire: c.core_desire || '',
            core_flaw: c.core_flaw || ''
        }));

    const matchingRelationships: Array<{
        from: string;
        to: string;
        current: string;
    }> = [];
    Object.entries(story.relationships || {}).forEach(([relKey, relData]) => {
        const parts = relKey.split('->');
        if (parts.length !== 2) return;
        const from = parts[0].trim();
        const to = parts[1].trim();
        const relObj = (relData && typeof relData === 'object' ? relData : {}) as {
            current?: unknown;
        };
        const current =
            typeof relObj.current === 'string' ? relObj.current : String(relData || '');
        const matchesFocus =
            focus &&
            (from.toLowerCase().includes(focus) || to.toLowerCase().includes(focus));
        const matchesQuery =
            qLower.includes(from.toLowerCase()) ||
            qLower.includes(to.toLowerCase()) ||
            current.toLowerCase().includes(qLower);
        if (matchesFocus || matchesQuery) {
            matchingRelationships.push({ from, to, current });
        }
    });

    const eventMatches = queryRecentSceneMemory(story, {
        entityNames: focus ? [focus] : [],
        query: q,
        limit: 4
    });

    const ledger = story.continuity_ledger || [];
    const ledgerMatches = ledger
        .filter((e) => {
            const str = `${e.key || ''} ${e.value || ''} ${e.category || ''}`.toLowerCase();
            return (focus && str.includes(focus)) || str.includes(q.toLowerCase());
        })
        .slice(0, 4);

    const loreList = Array.isArray(story.lore) ? story.lore : [];
    const loreMatches = loreList
        .filter((l) => {
            const top = String(l.topic || '').toLowerCase();
            const det = String(l.detail || (l as { text?: unknown }).text || '').toLowerCase();
            return (
                top.includes(q.toLowerCase()) ||
                (focus && top.includes(focus)) ||
                det.includes(q.toLowerCase())
            );
        })
        .slice(0, 3);

    const epistemicMatches: Array<{
        claim: string;
        stance: string;
        confidence: unknown;
        source_type: unknown;
    }> = [];
    if (story.epistemic_graph && story.epistemic_graph.propositions) {
        const povChar = currentScene?.pov_character || activeCast[0]?.name || '';
        const rawCoordStr =
            currentScene && currentScene.number ? String(currentScene.number).trim() : '';
        let currentCoord = rawCoordStr && rawCoordStr.includes('.') ? rawCoordStr : '';
        if (!currentCoord) {
            const seqNumFromCtx = Number(
                context.sequenceData?.number ||
                    (currentScene as Record<string, unknown> | undefined)?.sequence_number ||
                    0
            );
            const scnNumFromCtx = Number(
                (currentScene as Record<string, unknown> | undefined)?.scene_number ||
                    (rawCoordStr && Number(rawCoordStr) > 0 ? Number(rawCoordStr) : 0) ||
                    context.sceneNumber ||
                    0
            );
            currentCoord =
                seqNumFromCtx > 0 || scnNumFromCtx > 0
                    ? `${seqNumFromCtx || 1}.${scnNumFromCtx || 1}`
                    : '1.1';
        }
        const proj = projectFocalizedSubgraph(story, {
            povCharId: povChar,
            sceneCoord: currentCoord
        });
        Object.values(story.epistemic_graph.propositions).forEach((p) => {
            const edge = proj.povBeliefs[p.id];
            if (!edge || edge.stance === 'UNAWARE') return;
            if (
                p.claim_text.toLowerCase().includes(q.toLowerCase()) ||
                (focus &&
                    (p.subject_id.includes(focus) || p.object_id.includes(focus)))
            ) {
                epistemicMatches.push({
                    claim: p.claim_text,
                    stance: edge.stance,
                    confidence: edge.confidence,
                    source_type: edge.source_type
                });
            }
        });
    }

    return {
        query: q,
        historical_ground_truth: {
            entities: matchingEntities,
            relationships: matchingRelationships,
            recent_events: eventMatches.map((ev) => ({
                scene: ev.scene_id,
                summary: ev.summary
            })),
            continuity_facts: ledgerMatches.map((l) => ({
                key: l.key,
                value: l.value,
                category: l.category,
                scene: l.source_scene
            })),
            world_lore: loreMatches.map((lm) => ({
                topic: lm.topic,
                detail: lm.detail || (lm as { text?: string }).text
            })),
            focalized_character_beliefs: epistemicMatches
        },
        guidance:
            "Use this historical record to ground the scene's dialogue and subtext without contradicting established canon."
    };

}
