/**
 * @module domain/slop/slopHitGroups
 * Splits what the slop audit found into the hits a scene should not keep and the smaller notes,
 * which are only habits to know about. Scene Studio counts the first kind alone. Pure.
 */

import type { SlopAuditReport, SlopHit } from '@/types/slop';

export type SlopHitGroup = 'main' | 'minor';

const isMain = (hit: SlopHit): boolean => hit.severity === 'hard' || hit.severity === 'high_closer';

const isInside = (hit: SlopHit, other: SlopHit): boolean => other.start <= hit.start && other.end >= hit.end;

/** "Thorne" says nothing new beside "Elias Thorne": of two hits on the same words the longer stays. */
const withoutNested = (hits: SlopHit[]): SlopHit[] =>
    hits.filter(
        (hit, index) =>
            !hits.some(
                (other, at) => at !== index && isInside(hit, other) && (!isInside(other, hit) || at < index)
            )
    );

export function groupSlopHits(audit: Partial<SlopAuditReport> | null | undefined): Record<SlopHitGroup, SlopHit[]> {
    const hits = Array.isArray(audit?.allHits) ? audit.allHits : [];
    const main = withoutNested(hits.filter(isMain));
    return { main, minor: hits.filter((hit) => !isMain(hit) && !main.some((other) => isInside(hit, other))) };
}

/** What a scene is sent back for, one finding per hit: the hits that count and the clusters. */
export function slopFindings(audit: Partial<SlopAuditReport> | null | undefined): string[] {
    const { main, minor } = groupSlopHits(audit);
    const hits = [...main, ...minor.filter((hit) => hit.isClustered)];
    return [...new Set(hits.map((hit) => `${hit.categoryTitle}: “${hit.match}”`))];
}

/** The part of a report that holds one group, for the prompt that repairs it. */
export function reportOfGroup(audit: SlopAuditReport, group: SlopHitGroup): Partial<SlopAuditReport> {
    const chosen = new Set(groupSlopHits(audit)[group].map((hit) => hit.id));
    const pick = (hits: SlopHit[]): SlopHit[] => hits.filter((hit) => chosen.has(hit.id));
    return group === 'main'
        ? { hardHits: pick(audit.hardHits), closerHits: pick(audit.closerHits) }
        : {
              clusteredFlagHits: pick(audit.flagHits),
              patternHits: pick(audit.patternHits),
              densityHits: pick(audit.densityHits)
          };
}
