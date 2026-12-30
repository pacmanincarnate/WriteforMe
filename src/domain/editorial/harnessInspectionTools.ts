/**
 * @module domain/editorial/harnessInspectionTools
 * 11 read-only manuscript inspection tools for Autonomous Investigation workers.
 */

import { searchTokens } from '@/domain/lore/searchTokens';
import { migrateLegacyStoryToUnifiedMemory, type LegacyMigratableStory } from '@/domain/memory';
import { escapeRegExp } from '@/utils';
import { getDraftedStoryScenesList, type EditorialStoryInput } from './xmlNormalization';
import type { FullManuscriptTelemetryReport } from './nlpTelemetryTypes';
import type { NarrativeStateGraph } from './stateGraphCompiler';
import type { Layer0EvaluationReport } from './stateGraphEvaluation';

/** Creates the 11 read-only manuscript inspection tools for Autonomous Investigation workers. */
export function createHarnessInspectionTools(
    story: EditorialStoryInput | null | undefined,
    nsg: NarrativeStateGraph | null | undefined,
    fullTelemetry: FullManuscriptTelemetryReport | null | undefined,
    layer0Map: Record<string, Layer0EvaluationReport> | null | undefined
) {
    const scenesList = fullTelemetry?.scenesList || getDraftedStoryScenesList(story);
    const telemetryMap = fullTelemetry?.sceneTelemetryMap || {};

    return {
        inspect_narrative_hierarchy: ({
            target_id = null
        }: { scope?: string; target_id?: string | null } = {}) => {
            if (target_id) {
                const sc = (nsg?.sceneContracts || []).find(
                    (s) => s.id === target_id || s.displayCoord === target_id
                );
                return sc ? JSON.stringify(sc, null, 2) : `No scene found for ${target_id}`;
            }
            return JSON.stringify(
                (nsg?.sceneContracts || []).map((s) => ({
                    id: s.id,
                    coord: s.displayCoord,
                    title: s.title,
                    pov: s.pov,
                    valueShift: s.valueShift
                })),
                null,
                2
            );
        },
        get_epistemic_ledger: ({
            character_id = 'ALL'
        }: { character_id?: string; scene_id?: string | null } = {}) => {
            const chars = (nsg?.characterEntities || []).filter(
                (c) => character_id === 'ALL' || c.id === character_id || c.name === character_id
            );
            return JSON.stringify(
                chars.map((c) => ({ id: c.id, name: c.name, beliefs: c.epistemicBeliefs })),
                null,
                2
            );
        },
        trace_thread_or_motif: ({ thread_id = null }: { thread_id?: string | null } = {}) => {
            const threads = (nsg?.threadsLedger || []).filter(
                (t) =>
                    !thread_id ||
                    t.id === thread_id ||
                    t.name.toLowerCase().includes(String(thread_id).toLowerCase())
            );
            return JSON.stringify(threads, null, 2);
        },
        query_lore_contract: ({ query = '' }: { query?: string } = {}) => {
            const q = String(query || '').trim();
            if (story?.memory?.version === 1 || story?.lore?.length) {
                const mem =
                    story?.memory?.version === 1
                        ? story.memory
                        : migrateLegacyStoryToUnifiedMemory({ ...(story || {}) } as LegacyMigratableStory);
                const active = mem.canon_entries.filter((c) => c.status === 'active');
                if (!q) {
                    return JSON.stringify(
                        active.slice(0, 8).map((c) => ({ id: c.id, topic: c.topic || c.category, invariant: c.statement.slice(0, 280) })),
                        null,
                        2
                    );
                }
                const tokens = searchTokens(q);
                const ql = q.toLowerCase();
                const scored = active
                    .map((c) => {
                        const topic = String(c.topic || c.category || '').toLowerCase();
                        const stmt = String(c.statement || '').toLowerCase();
                        let score = 0;
                        if (topic.includes(ql)) score += 3;
                        if (stmt.includes(ql)) score += 2;
                        for (const tok of tokens) {
                            if (topic.includes(tok)) score += 1.5;
                            if (stmt.includes(tok)) score += 1;
                        }
                        return { entry: c, score };
                    })
                    .filter((item) => item.score > 0)
                    .sort((a, b) => b.score - a.score)
                    .slice(0, 8);
                return JSON.stringify(
                    scored.map(({ entry: c }) => ({ id: c.id, topic: c.topic || c.category, invariant: c.statement.slice(0, 280) })),
                    null,
                    2
                );
            }
            const ql = q.toLowerCase();
            const matches = (nsg?.loreContracts || []).filter(
                (l) => !ql || l.topic.toLowerCase().includes(ql) || l.invariant.toLowerCase().includes(ql)
            );
            return JSON.stringify(matches.slice(0, 8), null, 2);
        },
        grep_manuscript: ({ pattern = '' }: { pattern?: string } = {}) => {
            if (!pattern) return '[]';
            const rgx = new RegExp(escapeRegExp(pattern), 'i');
            const hits: Array<{ anchor: string; text: string }> = [];
            scenesList.forEach((sc) => {
                sc.normalized.paragraphs.forEach((p) => {
                    p.sentences.forEach((s) => {
                        if (rgx.test(s.text)) {
                            hits.push({ anchor: s.id, text: s.text });
                        }
                    });
                });
            });
            return JSON.stringify(hits.slice(0, 15), null, 2);
        },
        semantic_passage_search: ({
            query = '',
            top_k = 5
        }: { query?: string; top_k?: number } = {}) => {
            const tokens = String(query || '')
                .toLowerCase()
                .split(/\s+/)
                .filter((w) => w.length >= 4);
            const scored: Array<{ anchor: string; score: number; text: string }> = [];
            scenesList.forEach((sc) => {
                sc.normalized.paragraphs.forEach((p) => {
                    const lower = p.text.toLowerCase();
                    const score = tokens.reduce((acc, t) => acc + (lower.includes(t) ? 1 : 0), 0);
                    if (score > 0) scored.push({ anchor: p.id, score, text: p.text.slice(0, 260) });
                });
            });
            scored.sort((a, b) => b.score - a.score);
            return JSON.stringify(scored.slice(0, top_k), null, 2);
        },
        read_scene_span: ({
            start_anchor = 'sc_0_0:p1',
            end_anchor = null,
            context_paragraphs = 1
        }: {
            start_anchor?: string;
            end_anchor?: string | null;
            context_paragraphs?: number;
        } = {}) => {
            const scenePrefix = String(start_anchor).split(':')[0];
            const sc = scenesList.find((s) => s.sceneId === scenePrefix) || scenesList[0];
            if (!sc) return 'No scene available.';
            const pMatch = String(start_anchor).match(/:p(\d+)/);
            const endPMatch = end_anchor ? String(end_anchor).match(/:p(\d+)/) : pMatch;
            const startIdx = Math.max(
                0,
                (pMatch ? parseInt(pMatch[1], 10) - 1 : 0) - context_paragraphs
            );
            const endIdx = Math.min(
                sc.normalized.paragraphs.length - 1,
                (endPMatch ? parseInt(endPMatch[1], 10) - 1 : startIdx) + context_paragraphs
            );
            return sc.normalized.paragraphs
                .slice(startIdx, endIdx + 1)
                .map((p) => `[${p.id}] ${p.text}`)
                .join('\n\n');
        },
        extract_dialogue_slice: ({
            character_id = '',
            scene_id = null
        }: { character_id?: string; scene_id?: string | null } = {}) => {
            const turns: Array<{ anchor: string; speaker: string; text: string }> = [];
            scenesList.forEach((sc) => {
                if (scene_id && sc.sceneId !== scene_id) return;
                sc.normalized.paragraphs.forEach((p) => {
                    p.sentences.forEach((s) => {
                        if (
                            s.speaker_ref &&
                            (!character_id ||
                                s.speaker_ref.toLowerCase().includes(character_id.toLowerCase()))
                        ) {
                            turns.push({ anchor: s.id, speaker: s.speaker_ref, text: s.text });
                        }
                    });
                });
            });
            return JSON.stringify(turns.slice(0, 20), null, 2);
        },
        diff_intent_vs_naive_reader: ({ scene_id = 'sc_0_0' }: { scene_id?: string } = {}) => {
            const l0 = layer0Map?.[scene_id];
            return l0 ? JSON.stringify(l0, null, 2) : `No Layer 0 log for ${scene_id}`;
        },
        run_prose_telemetry: ({ scene_id = 'sc_0_0' }: { scene_id?: string } = {}) => {
            const t = telemetryMap[scene_id];
            return t ? t.xml : `No telemetry for ${scene_id}`;
        },
        simulate_blast_radius: ({
            scene_id = 'sc_0_0',
            proposed_change = ''
        }: { scene_id?: string; proposed_change?: string } = {}) => {
            const downstreamEdges = (nsg?.causalEdges || []).filter((e) => e.from_scene === scene_id);
            return JSON.stringify(
                {
                    targetScene: scene_id,
                    proposedChange: proposed_change,
                    affectedDownstreamEdges: downstreamEdges,
                    blastRadiusRisk: downstreamEdges.length > 2 ? 'MODERATE' : 'LOW_CONTAINED'
                },
                null,
                2
            );
        }
    };
}
