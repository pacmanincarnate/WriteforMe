/**
 * @module pipeline/sceneBlueprintBlockHelpers
 * Sub-block parsers for scene threads, story commitments, relationship shifts,
 * and knowledge shifts (with hard pre-reveal clamping).
 */

import { isHiddenThisBook } from '@/domain/series';
import { formOf, getRevealSeq } from '@/domain/story';
import type { Story } from '@/types';
import { decodeXmlEntities, extractTag, isSerializationPlaceholder } from '@/utils';
import { asArray, asString, type PipelineStory } from './context';

function mapKnowledgeChangeToDelta(rawChange: string): {
    operation: string;
    to_stance: string;
    to_confidence: number;
} {
    const c = rawChange.trim().toUpperCase();
    if (c === 'LEARNS' || c === 'ACQUIRE' || c === 'BELIEVES_TRUE') {
        return { operation: 'ACQUIRE', to_stance: 'BELIEVES_TRUE', to_confidence: 0.9 };
    }
    if (c === 'DOUBTS' || c === 'INVALIDATE') {
        return { operation: 'INVALIDATE', to_stance: 'DOUBTS', to_confidence: 0.25 };
    }
    if (c === 'BELIEVES_FALSE') {
        return { operation: 'INVALIDATE', to_stance: 'BELIEVES_FALSE', to_confidence: 0.25 };
    }
    return { operation: 'ELEVATE_SUSPICION', to_stance: 'SUSPECTS_TRUE', to_confidence: 0.45 };
}

export function parseActiveThreadsBlock(rawThreadsBlock: string): {
    activeThreadIds: string[];
    threadStorylines: Array<{ thread_id: string; scene_storyline: string }>;
} {
    const activeThreadIds: string[] = [];
    const threadStorylines: Array<{ thread_id: string; scene_storyline: string }> = [];
    if (!rawThreadsBlock) return { activeThreadIds, threadStorylines };

    const threadTagRx = /<thread\s+([^>]*?)>([\s\S]*?)<\/thread>/gi;
    let tm: RegExpExecArray | null;
    while ((tm = threadTagRx.exec(rawThreadsBlock)) !== null) {
        const attr = tm[1];
        const idMatch = attr.match(/id=["']([^"']+)["']/i);
        const tid = idMatch ? idMatch[1].trim() : '';
        const body = decodeXmlEntities(tm[2].trim());
        if (tid) {
            if (!activeThreadIds.includes(tid)) activeThreadIds.push(tid);
            if (body) threadStorylines.push({ thread_id: tid, scene_storyline: body });
        }
    }
    if (activeThreadIds.length === 0) {
        rawThreadsBlock
            .split(/[,;\n]+/)
            .map((s) => s.replace(/^[-*]\s*/, '').trim())
            .filter(Boolean)
            .forEach((tok) => {
                const colonIdx = tok.indexOf(':');
                if (colonIdx > 0 && colonIdx < 16) {
                    const tid = tok.slice(0, colonIdx).trim();
                    const body = tok.slice(colonIdx + 1).trim();
                    if (tid && !activeThreadIds.includes(tid)) activeThreadIds.push(tid);
                    if (tid && body) threadStorylines.push({ thread_id: tid, scene_storyline: body });
                } else if (!activeThreadIds.includes(tok)) {
                    activeThreadIds.push(tok);
                }
            });
    }
    return { activeThreadIds, threadStorylines };
}

export function parseCommitmentsBlock(
    rawCommitmentsBlock: string
): Array<string | Record<string, unknown>> {
    const plotCommitments: Array<string | Record<string, unknown>> = [];
    if (!rawCommitmentsBlock) return plotCommitments;

    const commRx = /<commitment(?:\s+([^>]*))?>([\s\S]*?)<\/commitment>/gi;
    let cm: RegExpExecArray | null;
    while ((cm = commRx.exec(rawCommitmentsBlock)) !== null) {
        const attrStr = cm[1] || '';
        const inner = cm[2].trim();
        if (!inner) continue;
        const getAttr = (name: string) => {
            const m = attrStr.match(new RegExp(`${name}=["']([^"']*)["']`, 'i'));
            return m ? decodeXmlEntities(m[1].trim()) : '';
        };
        const kind = getAttr('kind');
        const target = getAttr('target');
        const cover = getAttr('cover');
        const desc = extractTag(inner, 'description');
        const terms = extractTag(inner, 'exact_terms');
        const cons = extractTag(inner, 'consequence');
        if (desc || terms || cons || kind || target || cover) {
            plotCommitments.push({
                description: desc || decodeXmlEntities(inner),
                exact_terms: terms || cover,
                consequence: cons,
                ...(kind ? { kind } : {}),
                ...(target ? { target } : {}),
                ...(cover ? { cover } : {})
            });
        } else {
            plotCommitments.push(decodeXmlEntities(inner));
        }
    }
    if (plotCommitments.length === 0) {
        rawCommitmentsBlock
            .split(/\n+/)
            .map((s) => s.replace(/^[-*]\s*/, '').trim())
            .filter((s) => Boolean(s) && !isSerializationPlaceholder(s))
            .forEach((s) => plotCommitments.push(s));
    }
    return plotCommitments;
}

export function parseRelationshipShiftsBlock(rawRelBlock: string): Array<Record<string, unknown>> {
    const relationshipChanges: Array<Record<string, unknown>> = [];
    if (!rawRelBlock) return relationshipChanges;

    const shiftAttrRx = /<shift\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/shift>)/gi;
    let sm: RegExpExecArray | null;
    while ((sm = shiftAttrRx.exec(rawRelBlock)) !== null) {
        const attrStr = sm[1] || '';
        const inner = sm[2] || '';
        const getAttr = (name: string) => {
            const m = attrStr.match(new RegExp(`${name}=["']([^"']*)["']`, 'i'));
            return m ? decodeXmlEntities(m[1].trim()) : '';
        };
        const from = getAttr('from') || extractTag(inner, 'from') || extractTag(inner, 'source_id');
        const to = getAttr('to') || extractTag(inner, 'to') || extractTag(inner, 'target_id');
        const feeling =
            getAttr('feeling') ||
            getAttr('dynamic') ||
            extractTag(inner, 'feeling') ||
            extractTag(inner, 'target_dynamic');
        const trigger =
            getAttr('trigger') || extractTag(inner, 'trigger') || extractTag(inner, 'catalyst');
        if (from || to || feeling || trigger) {
            relationshipChanges.push({ from, to, feeling, trigger });
        }
    }
    return relationshipChanges;
}

export function parseKnowledgeShiftsBlock(
    rawShiftsXml: string,
    pov: string,
    storyToUse: PipelineStory,
    currentSeqNum: number
): Array<Record<string, unknown>> {
    const parsedDeltas: Array<Record<string, unknown>> = [];
    if (!rawShiftsXml) return parsedDeltas;

    const shiftRx = /<shift\s+([^>]*?)(?:\/>|>([\s\S]*?)<\/shift>)/gi;
    let sMatch: RegExpExecArray | null;
    while ((sMatch = shiftRx.exec(rawShiftsXml)) !== null) {
        const attrStr = sMatch[1] || '';
        const inner = sMatch[2] || '';
        const getAttr = (attrName: string) => {
            const m = attrStr.match(new RegExp(`${attrName}=["']([^"']*)["']`, 'i'));
            return m ? decodeXmlEntities(m[1].trim()) : '';
        };
        const holder =
            getAttr('character') ||
            getAttr('holder') ||
            extractTag(inner, 'character') ||
            pov ||
            'Protagonist';
        const prop =
            getAttr('about') ||
            getAttr('proposition') ||
            getAttr('proposition_id') ||
            extractTag(inner, 'about');
        const change =
            getAttr('change') || getAttr('operation') || extractTag(inner, 'change') || 'SUSPECTS';
        const mapped = mapKnowledgeChangeToDelta(change);
        const trigger = getAttr('trigger') || getAttr('trigger_clue') || extractTag(inner, 'trigger');
        if (prop || holder) {
            parsedDeltas.push({
                holder,
                proposition_id: prop,
                operation: mapped.operation,
                to_stance: mapped.to_stance,
                to_confidence: mapped.to_confidence,
                trigger_clue: trigger
            });
        }
    }

    const deltaRegex = /<delta\s+([^>]*?)\/?>(?:<\/delta>)?/gi;
    let dMatch: RegExpExecArray | null;
    while ((dMatch = deltaRegex.exec(rawShiftsXml)) !== null) {
        const attrStr = dMatch[1];
        const getAttr = (attrName: string) => {
            const m = attrStr.match(new RegExp(`${attrName}=["']([^"']*)["']`, 'i'));
            return m ? decodeXmlEntities(m[1].trim()) : '';
        };
        const holder = getAttr('holder') || pov || 'Protagonist';
        const prop = getAttr('proposition') || getAttr('proposition_id') || '';
        const op = getAttr('operation') || 'ELEVATE_SUSPICION';
        const toStance = getAttr('to_stance') || 'SUSPECTS_TRUE';
        const toConf = parseFloat(getAttr('to_confidence') || '0.45');
        const trigger = getAttr('trigger_clue') || getAttr('trigger') || '';
        if (prop || holder) {
            parsedDeltas.push({
                holder,
                proposition_id: prop,
                operation: op,
                to_stance: toStance,
                to_confidence: Number.isNaN(toConf) ? 0.45 : toConf,
                trigger_clue: trigger
            });
        }
    }

    if (parsedDeltas.length > 0 && Array.isArray(storyToUse.secret_vault)) {
        const form = formOf(storyToUse as Partial<Story>);
        const unrevealed = asArray<Record<string, unknown>>(storyToUse.secret_vault).filter(
            (sec) => {
                if (!sec || asString(sec.status).toLowerCase() === 'revealed') return false;
                if (
                    isHiddenThisBook(
                        sec as Parameters<typeof isHiddenThisBook>[0],
                        storyToUse as Partial<Story>
                    )
                ) {
                    return true;
                }
                return getRevealSeq(sec, form) > currentSeqNum;
            }
        );
        for (const delta of parsedDeltas) {
            const propLower = asString(delta.proposition_id).toLowerCase();
            if (!propLower) continue;
            const matchesSecret = unrevealed.some((sec) => {
                const idLower = asString(sec.id).toLowerCase();
                const titleLower = asString(sec.title).toLowerCase();
                return (
                    (idLower &&
                        (propLower === idLower ||
                            propLower === `prop_${idLower}_truth` ||
                            propLower === `prop_${idLower}_cover`)) ||
                    (titleLower && propLower === titleLower)
                );
            });
            if (matchesSecret) {
                const op = asString(delta.operation).toUpperCase();
                const stance = asString(delta.to_stance).toUpperCase();
                const conf = Number(delta.to_confidence || 0.45);
                if (op === 'ACQUIRE' || stance === 'BELIEVES_TRUE' || conf >= 0.6) {
                    delta.operation = 'ELEVATE_SUSPICION';
                    delta.to_stance = 'SUSPECTS_TRUE';
                    delta.to_confidence = Math.min(0.55, Number.isFinite(conf) ? conf : 0.45);
                }
            }
        }
    }
    return parsedDeltas;
}
