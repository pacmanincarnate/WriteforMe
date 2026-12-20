/**
 * @module domain/continuity/ledgerPromptFormatting
 * Chronologically active continuity ledger formatting in prefix-cacheable
 * Tier 3 (axioms) -> Tier 1 (entity match) -> Tier 2 (temporal recency) order.
 */

import type { CastMember } from '@/types';
import { STOPWORDS, parseNum, tokenMatch } from '@/utils';
import { isLegacyValenceEntry } from '@/domain/story';
import { isFactKnownAt, parseSceneCoordinates } from './ledgerCoordinates';
import { classifyLedgerTiers } from './ledgerTierClassifier';
import type { ContinuityStoryState } from './ledgerTypes';

/** Formats chronologically active continuity facts in prefix-cacheable Tier 3 -> Tier 1 -> Tier 2 order. */
export function formatContinuityLedgerForPrompt(
    storyState: ContinuityStoryState = {},
    targetScope: unknown = null
): string {
    const ledger = storyState.continuity_ledger || [];
    if (!Array.isArray(ledger) || ledger.length === 0) return 'No active continuity items.';

    const chronologicallyActive = ledger.filter(
        (e) =>
            e &&
            e.status !== 'resolved' &&
            !isLegacyValenceEntry(e) &&
            isFactKnownAt(e, targetScope, storyState)
    );
    if (chronologicallyActive.length === 0) return 'No active continuity items.';

    const formatEntryLine = (e: Record<string, unknown> | string): string => {
        if (typeof e === 'string') return `- ${e}`;
        if (!e || typeof e !== 'object') return `- ${String(e)}`;
        const cat = e.category ? `[${e.category}] ` : '';
        const src = e.source_scene ? ` (${e.source_scene})` : '';
        const key = e.key || e.fact || e.name || 'Fact';
        const valObj = typeof e.value === 'object' && e.value !== null ? (e.value as Record<string, unknown>) : null;
        const val = valObj
            ? valObj.description || valObj.detail || '[Object]'
            : e.value ?? e.detail ?? e.description ?? '';
        return `- ${cat}${key}: ${val}${src}`;
    };

    let targetAct: number | null = null;
    let targetSeq: number | null = null;
    let targetScn: number | null = null;
    let targetSceneObj: Record<string, unknown> | null = null;
    const targetScenesList: Array<Record<string, unknown>> = [];
    const activeCharacters = new Set<string>();
    const sceneSettings = new Set<string>();
    const activeItems = new Set<string>();

    const addCleanSetting = (st: unknown): void => {
        if (!st || typeof st !== 'string') return;
        const clean = st.trim().toLowerCase();
        if (!clean) return;
        sceneSettings.add(clean);
        const stripped = clean.replace(/^(?:the|a|an)\s+/i, '').trim();
        if (stripped && stripped.length >= 2) sceneSettings.add(stripped);
    };

    const addCleanItem = (it: unknown): void => {
        if (!it) return;
        const str =
            typeof it === 'string'
                ? it
                : typeof it === 'object' && (it as { name?: unknown }).name
                  ? String((it as { name: unknown }).name)
                  : '';
        const clean = str.trim().toLowerCase();
        if (!clean) return;
        activeItems.add(clean);
        const stripped = clean.replace(/^(?:the|a|an)\s+/i, '').trim();
        if (stripped && stripped.length >= 2) activeItems.add(stripped);
    };

    if (typeof targetScope === 'object' && targetScope !== null) {
        const scope = targetScope as Record<string, unknown>;
        if (parseNum(scope.act) !== null) targetAct = parseNum(scope.act);
        if (parseNum(scope.parent_act) !== null) targetAct = parseNum(scope.parent_act);
        if (parseNum(scope.actIndex) !== null) targetAct = parseNum(scope.actIndex)! + 1;
        if (parseNum(scope.act_index) !== null) targetAct = parseNum(scope.act_index)! + 1;
        if (parseNum(scope.actIdx) !== null) targetAct = parseNum(scope.actIdx)! + 1;

        if (parseNum(scope.sequence) !== null) targetSeq = parseNum(scope.sequence);
        if (parseNum(scope.seq) !== null) targetSeq = parseNum(scope.seq);
        if (parseNum(scope.sequenceIndex) !== null) targetSeq = parseNum(scope.sequenceIndex)! + 1;
        if (parseNum(scope.sequence_index) !== null) targetSeq = parseNum(scope.sequence_index)! + 1;
        if (parseNum(scope.seqIdx) !== null) targetSeq = parseNum(scope.seqIdx)! + 1;

        if (parseNum(scope.scene) !== null) targetScn = parseNum(scope.scene);
        if (parseNum(scope.sceneIndex) !== null) targetScn = parseNum(scope.sceneIndex)! + 1;
        if (parseNum(scope.scene_index) !== null) targetScn = parseNum(scope.scene_index)! + 1;
        if (parseNum(scope.sceneIdx) !== null) targetScn = parseNum(scope.sceneIdx)! + 1;

        if (typeof scope.scene === 'string') {
            const p = parseSceneCoordinates(scope.scene, storyState);
            if (targetSeq === null) targetSeq = p.sequence;
            if (targetScn === null) targetScn = p.scene;
            if (targetAct === null) targetAct = p.act;
        } else if (typeof scope.scene === 'object' && scope.scene !== null) {
            targetSceneObj = scope.scene as Record<string, unknown>;
        }

        if (scope.sceneObj && typeof scope.sceneObj === 'object') {
            targetSceneObj = scope.sceneObj as Record<string, unknown>;
        }
        if (scope.targetScene && typeof scope.targetScene === 'object') {
            targetSceneObj = scope.targetScene as Record<string, unknown>;
        }

        if (Array.isArray(scope.scenes)) {
            let maxScn = 0;
            scope.scenes.forEach((sc) => {
                if (!sc) return;
                targetScenesList.push(sc as Record<string, unknown>);
                const p = parseSceneCoordinates(sc, storyState);
                if (p.scene && p.scene > maxScn) maxScn = p.scene;
                if (targetSeq === null && p.sequence) targetSeq = p.sequence;
                if (targetAct === null && p.act) targetAct = p.act;
            });
            if (maxScn > 0 && targetScn === null) targetScn = maxScn;
        }

        const rawChars = [
            ...(Array.isArray(scope.activeCast) ? scope.activeCast : []),
            ...(Array.isArray(scope.active_cast) ? scope.active_cast : []),
            ...(Array.isArray(scope.cast) ? scope.cast : []),
            ...(Array.isArray(scope.characters) ? scope.characters : []),
            ...(Array.isArray(scope.characters_present) ? scope.characters_present : [])
        ];
        rawChars.forEach((ch) => {
            if (typeof ch === 'string') {
                const clean = ch.trim().toLowerCase();
                if (clean) {
                    activeCharacters.add(clean);
                    const stripped = clean.replace(/^(?:the|a|an)\s+/i, '').trim();
                    if (stripped && stripped.length >= 2) activeCharacters.add(stripped);
                }
            } else if (ch && typeof ch === 'object') {
                const chObj = ch as Record<string, unknown>;
                if (chObj.name) {
                    const clean = String(chObj.name).trim().toLowerCase();
                    activeCharacters.add(clean);
                    const stripped = clean.replace(/^(?:the|a|an)\s+/i, '').trim();
                    if (stripped && stripped.length >= 2) activeCharacters.add(stripped);
                }
                if (chObj.id) activeCharacters.add(String(chObj.id).trim().toLowerCase());
            }
        });

        ['setting', 'environment', 'location'].forEach((prop) => {
            addCleanSetting(scope[prop]);
        });

        ['items', 'active_items', 'inventory'].forEach((prop) => {
            if (Array.isArray(scope[prop])) {
                (scope[prop] as unknown[]).forEach(addCleanItem);
            }
        });
    } else if (typeof targetScope === 'string' || typeof targetScope === 'number') {
        const p = parseSceneCoordinates(targetScope, storyState);
        targetAct = p.act;
        targetSeq = p.sequence;
        targetScn = p.scene;
    }

    if (targetSceneObj) {
        targetScenesList.push(targetSceneObj);
        const p = parseSceneCoordinates(targetSceneObj, storyState);
        if (targetSeq === null && p.sequence) targetSeq = p.sequence;
        if (targetScn === null && p.scene) targetScn = p.scene;
        if (targetAct === null && p.act) targetAct = p.act;
    }

    if (typeof targetScope === 'object' && targetScope !== null) {
        const scope = targetScope as Record<string, unknown>;
        if (typeof scope.number === 'string' || typeof scope.id === 'string') {
            const p = parseSceneCoordinates(scope.number || scope.id, storyState);
            if (targetSeq === null && p.sequence) targetSeq = p.sequence;
            if (targetScn === null && p.scene) targetScn = p.scene;
            if (targetAct === null && p.act) targetAct = p.act;
        }
    }
    void targetAct;

    if (
        targetScenesList.length === 0 &&
        targetSeq !== null &&
        targetScn !== null &&
        storyState.scenes
    ) {
        const scenesRecord = storyState.scenes as Record<string, Array<Record<string, unknown>>>;
        const seqKeys = [
            `${targetSeq - 1}`,
            String(targetSeq - 1),
            `${targetSeq}`,
            `${targetSeq - 1}-0`,
            `0-${targetSeq - 1}`
        ];
        for (const k of seqKeys) {
            if (Array.isArray(scenesRecord[k])) {
                const found =
                    scenesRecord[k][targetScn - 1] ||
                    scenesRecord[k].find(
                        (s) =>
                            s &&
                            (s.number === targetScn ||
                                s.number === `${targetSeq}.${targetScn}` ||
                                s.id === `${targetSeq}.${targetScn}`)
                    );
                if (found) {
                    targetScenesList.push(found);
                    break;
                }
            }
        }
    }

    targetScenesList.forEach((sc) => {
        if (!sc) return;
        const collectField = (v: unknown): unknown[] =>
            Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,;\n]+/) : [];
        const scCast = [
            ...collectField(sc.characters_present),
            ...collectField(sc.cast_ids),
            ...collectField(sc.characters),
            ...collectField(sc.cast)
        ];
        scCast.forEach((c) => {
            if (typeof c === 'string') {
                const clean = c.trim().toLowerCase();
                if (clean) {
                    activeCharacters.add(clean);
                    const stripped = clean.replace(/^(?:the|a|an)\s+/i, '').trim();
                    if (stripped && stripped.length >= 2) activeCharacters.add(stripped);
                }
            } else if (c && typeof c === 'object') {
                const cObj = c as Record<string, unknown>;
                if (cObj.name) {
                    const clean = String(cObj.name).trim().toLowerCase();
                    activeCharacters.add(clean);
                    const stripped = clean.replace(/^(?:the|a|an)\s+/i, '').trim();
                    if (stripped && stripped.length >= 2) activeCharacters.add(stripped);
                } else if (cObj.id) {
                    activeCharacters.add(String(cObj.id).trim().toLowerCase());
                }
            }
        });
        ['setting', 'environment', 'location'].forEach((prop) => {
            addCleanSetting(sc[prop]);
        });
        ['items', 'active_items', 'inventory'].forEach((prop) => {
            if (Array.isArray(sc[prop])) {
                (sc[prop] as unknown[]).forEach(addCleanItem);
            }
        });
    });

    if (Array.isArray(storyState.cast)) {
        (storyState.cast as Array<CastMember & Record<string, unknown>>).forEach((c) => {
            if (!c) return;
            const cName = String(c.name || '').trim().toLowerCase();
            const cId = String(c.id || '').trim().toLowerCase();
            const cAliases = (
                Array.isArray(c.aliases)
                    ? (c.aliases as unknown[])
                    : Array.isArray(c.details?.aliases)
                      ? (c.details!.aliases as unknown[])
                      : []
            ).map((a) => String(a).trim().toLowerCase());
            const isMatched =
                (cId && activeCharacters.has(cId)) ||
                (cName && activeCharacters.has(cName)) ||
                cAliases.some((a) => activeCharacters.has(a));

            if (isMatched) {
                if (cName) {
                    activeCharacters.add(cName);
                    const stripped = cName.replace(/^(?:the|a|an)\s+/i, '').trim();
                    if (stripped && stripped.length >= 2) activeCharacters.add(stripped);
                }
                if (cId) activeCharacters.add(cId);
                cAliases.forEach((a) => {
                    if (a) activeCharacters.add(a);
                });
                const parts = cName.split(/\s+/);
                parts.forEach((p) => {
                    if (p.length >= 2 && !STOPWORDS.has(p)) {
                        activeCharacters.add(p);
                    }
                });
            }
        });
    }

    const isSceneScoped =
        targetScn !== null ||
        targetScenesList.length > 0 ||
        activeCharacters.size > 0 ||
        sceneSettings.size > 0;

    if (!isSceneScoped) {
        return chronologicallyActive.map(formatEntryLine).join('\n');
    }

    const povTokens = new Set<string>();
    const addPovToken = (raw: unknown): void => {
        const clean = String(raw || '').trim().toLowerCase();
        if (!clean || STOPWORDS.has(clean)) return;
        povTokens.add(clean);
        clean.split(/\s+/).forEach((part) => {
            if (part.length >= 2 && !STOPWORDS.has(part)) povTokens.add(part);
        });
    };
    if (targetSceneObj?.pov_character) {
        addPovToken(targetSceneObj.pov_character);
    } else if (Array.isArray(storyState.cast) && storyState.cast[0]) {
        const c0 = storyState.cast[0];
        addPovToken(typeof c0 === 'string' ? c0 : (c0 as { name?: unknown }).name);
    }

    const { tier1, tier2, tier3 } = classifyLedgerTiers(chronologicallyActive, {
        storyState,
        ledger,
        targetScn,
        targetSeq,
        activeCharacters,
        povTokens,
        sceneSettings,
        activeItems
    });

    const stableChronoSort = (arr: Array<Record<string, unknown>>): Array<Record<string, unknown>> =>
        arr
            .map((item, idx) => ({ item, idx }))
            .sort((a, b) => {
                const ca = Number(a.item?.created_at) || 0;
                const cb = Number(b.item?.created_at) || 0;
                if (ca !== cb) return ca - cb;
                return a.idx - b.idx;
            })
            .map((x) => x.item);

    let orderedTier1 = stableChronoSort(tier1);
    const primaryProtagonist = Array.isArray(storyState.cast) ? storyState.cast[0] : null;
    if (primaryProtagonist && tier1.length > 1) {
        const protagTokens = new Set<string>();
        const addProtagToken = (raw: unknown): void => {
            const clean = String(raw || '').trim().toLowerCase();
            if (!clean || STOPWORDS.has(clean)) return;
            protagTokens.add(clean);
            const stripped = clean.replace(/^(?:the|a|an)\s+/i, '').trim();
            if (stripped && stripped.length >= 2 && !STOPWORDS.has(stripped)) {
                protagTokens.add(stripped);
            }
        };
        if (typeof primaryProtagonist === 'string') {
            addProtagToken(primaryProtagonist);
            (primaryProtagonist as string)
                .trim()
                .toLowerCase()
                .split(/\s+/)
                .forEach((p) => {
                    if (p.length >= 2) addProtagToken(p);
                });
        } else if (typeof primaryProtagonist === 'object') {
            const prot = primaryProtagonist as CastMember & Record<string, unknown>;
            if (prot.name) {
                addProtagToken(prot.name);
                String(prot.name)
                    .trim()
                    .toLowerCase()
                    .split(/\s+/)
                    .forEach((p) => {
                        if (p.length >= 2) addProtagToken(p);
                    });
            }
            if (prot.id) addProtagToken(prot.id);
            const pAliases = Array.isArray(prot.aliases)
                ? (prot.aliases as unknown[])
                : Array.isArray(prot.details?.aliases)
                  ? (prot.details!.aliases as unknown[])
                  : [];
            pAliases.forEach(addProtagToken);
        }
        if (protagTokens.size > 0) {
            const protagBucket: Array<Record<string, unknown>> = [];
            const otherBucket: Array<Record<string, unknown>> = [];
            orderedTier1.forEach((e) => {
                const isStr = typeof e === 'string';
                const k = String(isStr ? e : e.key || e.fact || e.name || e.subject || '').toLowerCase();
                const valObj =
                    !isStr && typeof e.value === 'object' && e.value !== null
                        ? (e.value as Record<string, unknown>)
                        : null;
                const v = String(
                    isStr
                        ? e
                        : valObj
                          ? valObj.description || valObj.detail || JSON.stringify(e.value)
                          : e.value ?? e.detail ?? e.description ?? ''
                ).toLowerCase();
                const t = String(isStr ? '' : e.tracking_tag || '').toLowerCase();
                const ent = String(
                    isStr ? '' : e.entity_id ?? e.character_id ?? e.character ?? ''
                ).toLowerCase();
                const fCh = String(isStr ? '' : e.from_character || '').toLowerCase();
                const tCh = String(isStr ? '' : e.to_character || '').toLowerCase();
                let matchesProtag = false;
                for (const pt of protagTokens) {
                    if (
                        ent === pt ||
                        tokenMatch(ent, pt) ||
                        tokenMatch(t, pt) ||
                        tokenMatch(fCh, pt) ||
                        tokenMatch(tCh, pt) ||
                        tokenMatch(k, pt) ||
                        tokenMatch(v, pt)
                    ) {
                        matchesProtag = true;
                        break;
                    }
                }
                if (matchesProtag) protagBucket.push(e);
                else otherBucket.push(e);
            });
            orderedTier1 = [...protagBucket, ...otherBucket];
        }
    }

    const categoryPriority = (e: Record<string, unknown>): number => {
        const cat = String(e.category || '').trim().toLowerCase();
        if (cat === 'agreement' || cat === 'promise' || cat === 'directive') return 5;
        if (cat === 'condition' || cat === 'physical_state' || cat === 'injury') return 4;
        if (cat === 'attire') return 3;
        if (cat === 'object' || cat === 'item') return 2;
        if (cat === 'place' || cat === 'location' || cat === 'setting') return 1;
        return 0;
    };
    const capByRecencyAndPriority = (
        arr: Array<Record<string, unknown>>,
        limit: number,
        prioritizeCategory: boolean
    ): Array<Record<string, unknown>> => {
        if (arr.length <= limit) return arr;
        const ranked = arr
            .map((item, idx) => ({ item, idx }))
            .sort((a, b) => {
                if (prioritizeCategory) {
                    const pa = categoryPriority(a.item);
                    const pb = categoryPriority(b.item);
                    if (pa !== pb) return pb - pa;
                }
                const ca = Number(a.item?.created_at) || 0;
                const cb = Number(b.item?.created_at) || 0;
                if (ca !== cb) return cb - ca;
                return b.idx - a.idx;
            })
            .slice(0, limit)
            .sort((a, b) => a.idx - b.idx);
        return ranked.map((x) => x.item);
    };

    const MAX_SCENE_LEDGER_LINES = 24;
    const cappedTier3 = capByRecencyAndPriority(stableChronoSort(tier3), 6, false);
    const remainingAfterT3 = Math.max(0, MAX_SCENE_LEDGER_LINES - cappedTier3.length);
    const tier1Budget = Math.min(14, remainingAfterT3);
    const cappedTier1 = capByRecencyAndPriority(orderedTier1, tier1Budget, true);
    const remainingAfterT1 = Math.max(0, MAX_SCENE_LEDGER_LINES - cappedTier3.length - cappedTier1.length);
    const cappedTier2 = capByRecencyAndPriority(
        stableChronoSort(tier2),
        Math.min(6, remainingAfterT1),
        false
    );

    const tier1Lines = cappedTier1.map(formatEntryLine);
    const tier2Lines = cappedTier2.map(formatEntryLine);
    const tier3Lines = cappedTier3.map(formatEntryLine);

    if (tier1Lines.length === 0 && tier2Lines.length === 0 && tier3Lines.length === 0) {
        return 'No active continuity items.';
    }

    const sections: string[] = [];
    if (tier3Lines.length > 0) {
        sections.push(`### Tier 3 (Universal Axioms):\n${tier3Lines.join('\n')}`);
    }
    if (tier1Lines.length > 0) {
        sections.push(`### Tier 1 (Direct Entity Match):\n${tier1Lines.join('\n')}`);
    }
    if (tier2Lines.length > 0) {
        sections.push(`### Tier 2 (Temporal Recency):\n${tier2Lines.join('\n')}`);
    }
    return sections.join('\n\n');
}
