/**
 * @module pipeline/initStoryConceptAudit
 * Parses Tier 0.1 relationship matrix (with baseline fallback) and runs the
 * upstream entity/place name audit with cascading renames.
 */

import {
    applyCascadingNameReplacements as domainApplyCascadingNameReplacements,
    auditEntityNamesAndPlaces as domainAuditEntityNamesAndPlaces,
    extractCandidatePlaceNames as domainExtractCandidatePlaceNames
} from '@/domain/slop';
import { extractRelationship } from '@/domain/story';
import type { CastMember, SlopConfig, Story } from '@/types';
import { decodeXmlEntities, extractAllTags, extractTag, extractTagList } from '@/utils';
import {
    asRecord,
    asString,
    type PipelineRuntimeContext,
    type PipelineStory
} from './context';
import { repairBannedEntitiesWithAI } from './continuityPipeline';

export interface RelationshipEntry {
    current: string;
    initial_feeling: string;
    hidden_tension: string;
    trust_level: number;
    history: Array<{ chapter: string; change: string }>;
}

/** Parses <relationship_matrix> XML or falls back to baseline pairwise dynamics. */
export function parseConceptRelationships(
    conceptOutput: string,
    startingCast: Array<CastMember & Record<string, unknown>>
): Record<string, RelationshipEntry> {
    const idToName: Record<string, string> = {};
    startingCast.forEach((c) => {
        if (c.id) idToName[c.id] = c.name;
    });

    const relationships: Record<string, RelationshipEntry> = {};
    const relMatrixBlock = extractTag(conceptOutput, 'relationship_matrix');
    if (relMatrixBlock) {
        const relList = extractTagList(relMatrixBlock, 'relationship');
        if (relList && relList.length > 0) {
            relList.forEach((rel) => {
                const from = extractTag(rel, 'source_id') || extractTag(rel, 'from');
                const to = extractTag(rel, 'target_id') || extractTag(rel, 'to');
                const feeling = decodeXmlEntities(
                    extractTag(rel, 'dynamic_summary') || extractTag(rel, 'feeling') || 'Neutral'
                );
                const hiddenTension = decodeXmlEntities(extractTag(rel, 'hidden_tension') || '');
                const trustLevel = parseInt(extractTag(rel, 'trust_level'), 10) || 5;
                const nameFrom = idToName[from] || from || 'Unknown';
                const nameTo = idToName[to] || to || 'Unknown';
                const key = `${nameFrom}->${nameTo}`;
                relationships[key] = {
                    current: feeling,
                    initial_feeling: feeling,
                    hidden_tension: hiddenTension,
                    trust_level: trustLevel,
                    history: [
                        { chapter: 'Act 1, Starting', change: `${feeling} (Initial Dynamic)` }
                    ]
                };
            });
        }
    }

    if (Object.keys(relationships).length === 0) {
        const rawRels = extractAllTags(conceptOutput, 'relationship_matrix').map(
            extractRelationship
        );
        rawRels.forEach((rel) => {
            const nameFrom = idToName[rel.from] || rel.from;
            const nameTo = idToName[rel.to] || rel.to;
            const key = `${nameFrom}->${nameTo}`;
            relationships[key] = {
                current: rel.feeling,
                initial_feeling: rel.feeling,
                hidden_tension: asString(asRecord(rel).hidden_tension),
                trust_level: Number(asRecord(rel).trust_level || 5),
                history: [
                    { chapter: 'Act 1, Starting', change: `${rel.feeling} (Initial Dynamic)` }
                ]
            };
        });
    }

    if (Object.keys(relationships).length === 0 && startingCast.length >= 2) {
        for (let i = 0; i < startingCast.length; i++) {
            for (let j = 0; j < startingCast.length; j++) {
                if (i !== j) {
                    const c1 = startingCast[i];
                    const c2 = startingCast[j];
                    const key = `${c1.name}->${c2.name}`;
                    const baselineFeeling =
                        j === 1 ? 'Complex alliance with underlying friction' : 'Guarded caution';
                    relationships[key] = {
                        current: baselineFeeling,
                        initial_feeling: baselineFeeling,
                        hidden_tension:
                            'Unspoken divergence in priorities and coping mechanisms.',
                        trust_level: j === 1 ? 5 : 3,
                        history: [
                            {
                                chapter: 'Act 1, Starting',
                                change: 'Initial dynamic established in status quo'
                            }
                        ]
                    };
                }
            }
        }
    }
    return relationships;
}

/** Audits Tier 0.1 cast and status-quo places, cascading any renames through cast, prose, and relationships. */
export async function auditTier01Entities(args: {
    ctx: PipelineRuntimeContext;
    conceptToUse: string;
    authorNoteToUse: string;
    primer: string | null;
    uploadedLoreChunks: Array<Record<string, unknown>>;
    statusQuo: string;
    startingCast: Array<CastMember & Record<string, unknown>>;
    relationships: Record<string, RelationshipEntry>;
}): Promise<{
    startingCast: Array<CastMember & Record<string, unknown>>;
    auditedStatusQuo: string;
    relationships: Record<string, RelationshipEntry>;
    slopConfig: SlopConfig | null;
}> {
    const {
        ctx,
        conceptToUse,
        authorNoteToUse,
        primer,
        uploadedLoreChunks,
        statusQuo,
        startingCast,
        relationships
    } = args;
    const auditFn = ctx.auditEntityNamesAndPlaces || domainAuditEntityNamesAndPlaces;
    const extractPlacesFn = ctx.extractCandidatePlaceNames || domainExtractCandidatePlaceNames;
    const replaceFn = ctx.applyCascadingNameReplacements || domainApplyCascadingNameReplacements;
    const slopConfig = ctx.getSlopConfig();
    let auditedStatusQuo = statusQuo || '';
    let nextCast = startingCast;
    let nextRelsOut = relationships;
    if (slopConfig?.enableSlopAudit !== false && slopConfig?.enableUpstreamNameAudit !== false) {
        try {
            const tier01CtxStory: PipelineStory = {
                concept: conceptToUse || '',
                author_note: authorNoteToUse || '',
                world_primer: primer || null,
                lore: uploadedLoreChunks
            };
            const placeCandidates = extractPlacesFn(auditedStatusQuo, startingCast);
            const tier01Audit = auditFn({
                characters: nextCast,
                places: placeCandidates,
                existingCast: [],
                slopConfig,
                story: tier01CtxStory as Partial<Story>
            });
            if (!tier01Audit.valid && tier01Audit.violations.length > 0) {
                const { renameMap } = await repairBannedEntitiesWithAI(ctx, {
                    violations: tier01Audit.violations,
                    existingNames: nextCast.map((c) => c.name),
                    storyContext: `${conceptToUse || ''}\n${auditedStatusQuo}`,
                    story: tier01CtxStory
                });
                if (Object.keys(renameMap).length > 0) {
                    nextCast = nextCast.map((c) => ({
                        ...c,
                        name: renameMap[c.name] || replaceFn(c.name, renameMap),
                        core_flaw: replaceFn(c.core_flaw || '', renameMap),
                        core_desire: replaceFn(c.core_desire || '', renameMap),
                        vocal_cadence: replaceFn(asString(c.vocal_cadence), renameMap)
                    }));
                    auditedStatusQuo = replaceFn(auditedStatusQuo, renameMap);
                    const nextRels: Record<string, RelationshipEntry> = {};
                    Object.keys(nextRelsOut).forEach((rk) => {
                        const parts = rk.split('->');
                        const fromName =
                            parts.length === 2
                                ? renameMap[parts[0]] || replaceFn(parts[0], renameMap)
                                : rk;
                        const toName =
                            parts.length === 2
                                ? renameMap[parts[1]] || replaceFn(parts[1], renameMap)
                                : '';
                        const newKey =
                            parts.length === 2 ? `${fromName}->${toName}` : replaceFn(rk, renameMap);
                        const relVal = nextRelsOut[rk];
                        nextRels[newKey] = {
                            ...relVal,
                            current: replaceFn(relVal.current || '', renameMap),
                            initial_feeling: replaceFn(relVal.initial_feeling || '', renameMap),
                            hidden_tension: replaceFn(relVal.hidden_tension || '', renameMap),
                            history: Array.isArray(relVal.history)
                                ? relVal.history.map((h) => ({
                                      ...h,
                                      change: replaceFn(h.change || '', renameMap)
                                  }))
                                : relVal.history
                        };
                    });
                    nextRelsOut = nextRels;
                    ctx.showToast(
                        `Upstream Name Audit renamed Tier 0.1 entities: ${Object.keys(renameMap)
                            .map((k) => `${k} → ${renameMap[k]}`)
                            .join(', ')}`,
                        'info'
                    );
                }
            }
        } catch (tier01AuditErr) {
            console.warn('[initStory Tier 0.1] Upstream name audit warning:', tier01AuditErr);
        }
    }
    return {
        startingCast: nextCast,
        auditedStatusQuo,
        relationships: nextRelsOut,
        slopConfig
    };
}

/**
 * Strips primary canonical street addresses when mistakenly attached to "next door" /
 * "neighbor" / "across the street" clauses in `<strict_anti_patterns>`.
 */
export function sanitizeDuplicateNeighborAddress(
    strictAntiPatterns: string,
    statusQuo: string,
    boundaries = ''
): string {
    const raw = String(strictAntiPatterns || '').trim();
    if (!raw) return raw;
    const sourceText = `${statusQuo || ''}\n${boundaries || ''}`;
    const addrRegex =
        /\b(\d{1,5}\s+[A-Z][A-Za-z0-9'.-]+(?:\s+[A-Z][A-Za-z0-9'.-]+){0,2}\s+(?:Street|St\.?|Avenue|Ave\.?|Road|Rd\.?|Lane|Ln\.?|Drive|Dr\.?|Court|Ct\.?|Way|Place|Pl\.?))\b/g;
    const primaryAddresses = new Set<string>();
    let m: RegExpExecArray | null;
    while ((m = addrRegex.exec(sourceText)) !== null) {
        if (m[1]) primaryAddresses.add(m[1].trim());
    }
    if (primaryAddresses.size === 0) return raw;

    let cleaned = raw;
    for (const addr of primaryAddresses) {
        const esc = addr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const neighborAddrRe = new RegExp(
            `(\\b(?:next\\s+door|neighbor(?:ing)?|across\\s+the\\s+street|down\\s+the\\s+(?:street|block)))\\s+(?:at|on)\\s+${esc}\\b`,
            'gi'
        );
        cleaned = cleaned.replace(neighborAddrRe, '$1');
    }
    return cleaned.replace(/\s{2,}/g, ' ').trim();
}
