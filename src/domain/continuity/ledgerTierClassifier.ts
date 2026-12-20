/**
 * @module domain/continuity/ledgerTierClassifier
 * Classifies chronologically active ledger entries into Tier 1 (direct entity match),
 * Tier 2 (temporal recency), and Tier 3 (universal axioms) buckets.
 */

import { STOPWORDS, parseNum, tokenMatch } from '@/utils';
import { parseSceneCoordinates } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';

export interface LedgerTierBuckets {
    tier1: Array<Record<string, unknown>>;
    tier2: Array<Record<string, unknown>>;
    tier3: Array<Record<string, unknown>>;
}

export interface LedgerTierContext {
    storyState: ContinuityStoryState;
    ledger: Array<Record<string, unknown>>;
    targetScn: number | null;
    targetSeq: number | null;
    activeCharacters: Set<string>;
    povTokens?: Set<string>;
    sceneSettings: Set<string>;
    activeItems: Set<string>;
}

export function classifyLedgerTiers(
    chronologicallyActive: Array<Record<string, unknown> | string>,
    ctx: LedgerTierContext
): LedgerTierBuckets {
    const {
        storyState,
        ledger,
        targetScn,
        targetSeq,
        activeCharacters,
        povTokens,
        sceneSettings,
        activeItems
    } = ctx;
    const tier1: Array<Record<string, unknown>> = [];
    const tier2: Array<Record<string, unknown>> = [];
    const tier3: Array<Record<string, unknown>> = [];

chronologicallyActive.forEach((rawEntry) => {
    if (!rawEntry) return;
    const e = rawEntry as Record<string, unknown>;
    const isStringEntry = typeof rawEntry === 'string';
    const cat = String(isStringEntry ? '' : e.category || '').toLowerCase();
    if (cat === 'opinion' && (storyState?.epistemic_graph as Record<string, unknown> | undefined)?.propositions) {
        return;
    }
    const key = String(isStringEntry ? e : e.key || e.fact || e.name || e.subject || '').toLowerCase();
    const valObj =
        !isStringEntry && typeof e.value === 'object' && e.value !== null
            ? (e.value as Record<string, unknown>)
            : null;
    const val = String(
        isStringEntry
            ? e
            : valObj
              ? valObj.description || valObj.detail || JSON.stringify(e.value)
              : e.value ?? e.detail ?? e.description ?? ''
    ).toLowerCase();
    const tag = String(isStringEntry ? '' : e.tracking_tag || '').toLowerCase();
    const entId = String(
        isStringEntry ? '' : e.entity_id ?? e.character_id ?? e.character ?? ''
    ).toLowerCase();
    const fromCh = String(isStringEntry ? '' : e.from_character || '').toLowerCase();
    const toCh = String(isStringEntry ? '' : e.to_character || '').toLowerCase();
    const relEntities = !isStringEntry && Array.isArray(e.related_entities)
        ? (e.related_entities as unknown[]).map((r) => String(r || '').trim().toLowerCase()).filter(Boolean)
        : [];
    const srcScene = String(isStringEntry ? '' : e.source_scene || e.scene_introduced || '').toLowerCase();
    const isPlaceCat =
        cat === 'place' || cat === 'location' || cat === 'setting' || cat === 'environment';

    let isTier1 = false;
    if (!isPlaceCat) {
        for (const ch of activeCharacters) {
            if (!ch || ch.length < 1 || STOPWORDS.has(ch)) continue;
            const isPovToken = Boolean(povTokens && povTokens.has(ch));
            const matchesRelated = relEntities.some((re) => re === ch || tokenMatch(re, ch));
            if (
                entId === ch ||
                matchesRelated ||
                tokenMatch(entId, ch) ||
                tokenMatch(tag, ch) ||
                tokenMatch(fromCh, ch) ||
                tokenMatch(toCh, ch) ||
                tokenMatch(key, ch) ||
                (!isPovToken && tokenMatch(val, ch))
            ) {
                isTier1 = true;
                break;
            }
        }
    }
    if (!isTier1) {
        for (const st of sceneSettings) {
            if (!st || st.length < 2) continue;
            if (
                tokenMatch(key, st) ||
                tokenMatch(val, st) ||
                tokenMatch(tag, st) ||
                (key && key.length >= 3 && !STOPWORDS.has(key) && tokenMatch(st, key))
            ) {
                isTier1 = true;
                break;
            }
            if (
                (cat === 'place' ||
                    cat === 'location' ||
                    cat === 'setting' ||
                    cat === 'environment') &&
                key &&
                key.length >= 3 &&
                (tokenMatch(st, key) || tokenMatch(key, st) || tokenMatch(val, st))
            ) {
                isTier1 = true;
                break;
            }
        }
    }
    if (!isTier1) {
        for (const it of activeItems) {
            if (!it || it.length < 2) continue;
            if (
                tokenMatch(key, it) ||
                tokenMatch(val, it) ||
                tokenMatch(tag, it) ||
                (key && key.length >= 3 && !STOPWORDS.has(key) && tokenMatch(it, key))
            ) {
                isTier1 = true;
                break;
            }
        }
    }

    if (isTier1) {
        tier1.push(e);
        return;
    }

    // Off-site Place entries stay dormant until a scene's setting matches them.
    if (isPlaceCat && sceneSettings.size > 0) {
        return;
    }

    let isTier2 = false;
    let fSeq = parseNum(e.valid_from_sequence) ?? parseNum(e.sequence) ?? parseNum(e.seq);
    let fScn = parseNum(e.valid_from_scene) ?? parseNum(e.scene);
    if (fSeq === null && fScn === null && srcScene) {
        const p = parseSceneCoordinates(srcScene, storyState);
        fSeq = p.sequence;
        fScn = p.scene;
    }

    if (targetSeq !== null && fSeq !== null) {
        let prevSeqScenes: unknown[] = [];
        if (storyState.scenes) {
            const scenesRecord = storyState.scenes as Record<string, unknown[]>;
            const candidateKeys = [`${targetSeq - 2}`, `${targetSeq - 1}`];
            for (const k of candidateKeys) {
                if (Array.isArray(scenesRecord[k])) {
                    prevSeqScenes = scenesRecord[k];
                    break;
                }
            }
        }
        const prevSeqLen = prevSeqScenes.length;
        const isClimaxOrTrans =
            srcScene.includes('climax') ||
            srcScene.includes('transition') ||
            key.includes('climax') ||
            key.includes('transition') ||
            val.includes('climax') ||
            val.includes('transition') ||
            cat.includes('climax') ||
            cat.includes('transition');

        if (targetScn !== null) {
            if (fSeq === targetSeq) {
                if (fScn !== null && fScn <= targetScn && fScn >= targetScn - 2) {
                    isTier2 = true;
                }
            } else if (fSeq === targetSeq - 1) {
                let maxPriorScn = 0;
                if (Array.isArray(ledger)) {
                    for (const itm of ledger) {
                        if (!itm) continue;
                        const itmSeq = parseNum(itm.valid_from_sequence) ?? parseNum(itm.sequence);
                        const itmScn = parseNum(itm.valid_from_scene) ?? parseNum(itm.scene);
                        if (itmSeq === targetSeq - 1 && itmScn !== null && itmScn > maxPriorScn) {
                            maxPriorScn = itmScn;
                        }
                    }
                }

                if (targetScn === 1) {
                    if (prevSeqLen > 0) {
                        if (fScn !== null && fScn >= Math.max(1, prevSeqLen - 1)) isTier2 = true;
                    } else if (maxPriorScn > 1) {
                        if (fScn !== null && fScn >= maxPriorScn - 1) isTier2 = true;
                    } else if (fScn === null || isClimaxOrTrans) {
                        isTier2 = true;
                    }
                } else if (targetScn === 2) {
                    if (prevSeqLen > 0) {
                        if (fScn !== null && fScn >= prevSeqLen) isTier2 = true;
                    } else if (maxPriorScn > 1) {
                        if (fScn !== null && fScn >= maxPriorScn) isTier2 = true;
                    } else if (isClimaxOrTrans) {
                        isTier2 = true;
                    }
                }
                if (!isTier2 && isClimaxOrTrans && targetScn <= 2) {
                    isTier2 = true;
                }
            }
        } else if (
            fSeq === targetSeq ||
            (fSeq === targetSeq - 1 &&
                (isClimaxOrTrans || (prevSeqLen > 0 && fScn !== null && fScn >= prevSeqLen)))
        ) {
            isTier2 = true;
        }
    }

    if (
        !isTier2 &&
        (srcScene.includes('transition') ||
            cat.includes('transition') ||
            key.includes('transition') ||
            val.includes('transition'))
    ) {
        isTier2 = true;
    }

    if (isTier2) {
        tier2.push(e);
        return;
    }

    const isAxiomCat =
        /^(?:lore|world|rule|rules|axiom|axioms|universal|global|law|laws|magic|physics|constraint|worldbuilding|canon)$/i.test(
            cat
        ) ||
        cat.includes('rule') ||
        cat.includes('axiom') ||
        cat.includes('law') ||
        cat.includes('world') ||
        cat.includes('magic') ||
        cat.includes('lore') ||
        cat.includes('physics') ||
        cat.includes('system');
    const isAxiomKey = /rule|axiom|law|world_rule|world rule|global rule|canon/i.test(key);
    const isAxiomSrc = /universal|global|story bible|canon|manual|world rule|axiom/i.test(
        srcScene
    );
    const isAxiomTag = /^(?:rule|lore|axiom|global|universal):/i.test(tag);
    const isAxiomFlag =
        e.valid_from_sequence === 0 ||
        e.is_universal === true ||
        e.universal === true ||
        e.is_axiom === true;

    if (isAxiomCat || isAxiomKey || isAxiomSrc || isAxiomTag || isAxiomFlag) {
        tier3.push(e);
    }
});
    return { tier1, tier2, tier3 };
}
