/**
 * @module domain/continuity/activeState
 * Pre-Flight `<active_state>` compiler combining Continuity Ledger + canonical
 * cast/relationships/lore + GESM Epistemic Graph, and Tier 4 Continuity Auditor.
 */

import type { CastMember } from '@/types';
import { isSerializationPlaceholder, tokenMatch } from '@/utils';
import { buildRelationshipFrictionBlock, resolveCharacter } from '@/domain/story/entities';
import { scrubSecretFromText } from './secretScrub';
import { formatSceneCoord, parseSceneCoordinates } from './ledgerCoordinates';
import type { ContinuityStoryState } from './ledgerTypes';
import {
    computeEffectiveStoryDay,
    extractSceneTransitionText,
    formatBudgetedPhysicalStateLines,
    getStoryDayAtCoord,
    inferEmptyTransitionContinuity,
    migrateLegacyStoryToUnifiedMemory,
    parseTransition,
    resolveBlueprintEntities,
    runDeterministicPull,
    type DeterministicPullResult,
    type LegacyMigratableStory
} from '@/domain/memory';
import { isSecretRevealedBefore } from './secretTimeline';
import { compileEpistemicAsymmetryAndIrony, projectFocalizedSubgraph } from './epistemicGraph';
import { queryRecentSceneMemory } from './sceneMemoryQuery';

export * from './sceneMemoryQuery';
export * from './continuityAuditor';

/** Tier 3 Pre-Flight Router: compiles `<active_state>` combining Ledger, canonical cast/relationships/lore, States, and GESM. */
export function compileActiveState(
    storyState: ContinuityStoryState = {},
    scene: Record<string, unknown> = {},
    activeCast: Array<CastMember | string> = [],
    scopeOpts: {
        sequence?: number;
        scene?: number;
        includeRecentEvents?: boolean;
        previousScene?: Record<string, unknown> | null;
        prevCoord?: string | null;
        precomputedPull?: DeterministicPullResult | null;
    } & Record<string, unknown> = {}
): string {
    const rawChars: unknown[] = [
        ...(Array.isArray(scene.characters_present)
            ? scene.characters_present
            : scene.characters_present
              ? [scene.characters_present]
              : []),
        ...(Array.isArray(activeCast) ? activeCast : activeCast ? [activeCast] : [])
    ];
    const charNames: string[] = [];
    rawChars.forEach((c) => {
        if (!c) return;
        if (typeof c === 'string') {
            c.split(/[,;\n]+|(?:\band\b)/i)
                .map((s) => s.trim().replace(/^-\s*/, ''))
                .filter((x) => Boolean(x) && !isSerializationPlaceholder(x))
                .forEach((x) => {
                    if (!charNames.some((cn) => cn.toLowerCase() === x.toLowerCase())) {
                        charNames.push(x);
                    }
                });
        } else if (typeof c === 'object' && typeof (c as { name?: unknown }).name === 'string') {
            const cn = String((c as { name: string }).name).trim();
            if (
                cn &&
                !isSerializationPlaceholder(cn) &&
                !charNames.some((existing) => existing.toLowerCase() === cn.toLowerCase())
            ) {
                charNames.push(cn);
            }
        }
    });

    const settingStr = String(
        scene.setting || scene.environment || scene.setting_anchor || ''
    ).trim();
    const isActiveCharName = (nameStr: string): boolean => {
        const nLower = String(nameStr || '').trim().toLowerCase();
        if (!nLower) return false;
        return charNames.some((cn) => cn.toLowerCase() === nLower);
    };
    const connectedEntityNames = new Set<string>();
    Object.entries(storyState.relationships || {}).forEach(([relKey]) => {
        const parts = relKey.split('->');
        if (parts.length !== 2) return;
        const from = parts[0].trim();
        const to = parts[1].trim();
        if (!from || !to) return;
        if (!isActiveCharName(from) && !isActiveCharName(to)) return;
        connectedEntityNames.add(from.toLowerCase());
        connectedEntityNames.add(to.toLowerCase());
    });

    if (storyState.memory?.version === 1) {
        storyState.memory.canon_entries.forEach((entry) => {
            if (!entry || entry.status !== 'active') return;
            const topic = String(entry.topic || '').trim();
            if (!topic) return;
            const topLower = topic.toLowerCase();
            const cat = String(entry.category || '').toLowerCase();
            const isItem =
                topLower.includes('item') ||
                topLower.includes('object') ||
                topLower.includes('artifact') ||
                topLower.includes('weapon') ||
                topLower.includes('key') ||
                cat.includes('object') ||
                cat.includes('item');
            if (isItem) return;
            if (Boolean(settingStr) && tokenMatch(settingStr, topic)) {
                connectedEntityNames.add(topLower);
            }
        });
    } else {
        ((storyState.lore || []) as Array<Record<string, unknown>>).forEach((l) => {
            if (!l || typeof l.topic !== 'string' || !l.topic.trim()) return;
            const topLower = l.topic.trim().toLowerCase();
            const cat = String(l.category || l.type || '').toLowerCase();
            const isItem =
                topLower.includes('item') ||
                topLower.includes('object') ||
                topLower.includes('artifact') ||
                topLower.includes('weapon') ||
                topLower.includes('key') ||
                cat.includes('object') ||
                cat.includes('item');
            if (isItem) return;
            if (Boolean(settingStr) && tokenMatch(settingStr, l.topic)) {
                connectedEntityNames.add(topLower);
            }
        });
    }

    const castPool = (Array.isArray(storyState.cast) ? storyState.cast : []) as CastMember[];
    const resolvedActiveCast: CastMember[] = [];
    const seenResolved = new Set<string>();
    const pushResolvedMember = (member: CastMember | undefined) => {
        if (!member || !member.name) return;
        const key = member.name.trim().toLowerCase();
        if (!key || seenResolved.has(key)) return;
        seenResolved.add(key);
        resolvedActiveCast.push(member);
    };
    (Array.isArray(activeCast) ? activeCast : []).forEach((item) => {
        if (item && typeof item === 'object') {
            pushResolvedMember(item);
        } else if (typeof item === 'string') {
            pushResolvedMember(resolveCharacter(item, castPool) || undefined);
        }
    });
    charNames.forEach((cn) => {
        if (!seenResolved.has(cn.toLowerCase())) {
            pushResolvedMember(resolveCharacter(cn, castPool) || undefined);
        }
    });

    const proseMode = scopeOpts?.proseMode === true;
    const povMode = (scopeOpts?.povMode as 'first' | 'close_third' | 'omniscient' | undefined) || 'close_third';
    const povName = typeof scopeOpts?.povName === 'string' ? scopeOpts.povName : '';

    const relationshipsMap = Array.isArray(storyState.relationships)
        ? {}
        : ((storyState.relationships || {}) as Record<string, Record<string, unknown>>);
    const relationalGroundTruthBody = buildRelationshipFrictionBlock(
        resolvedActiveCast,
        relationshipsMap,
        { proseMode, povMode, povName }
    );

    const rawSceneNumStrForCoord = scene && scene.number ? String(scene.number).trim() : '';
    const resolvedSceneCoord =
        rawSceneNumStrForCoord && rawSceneNumStrForCoord.includes('.')
            ? rawSceneNumStrForCoord
            : formatSceneCoord(
                  scopeOpts.sequence || 1,
                  scopeOpts.scene ||
                      (Number(rawSceneNumStrForCoord) > 0 ? Number(rawSceneNumStrForCoord) : 1)
              );

    const includeRecentEvents = scopeOpts?.includeRecentEvents === true;
    const recentEvents = includeRecentEvents
        ? queryRecentSceneMemory(storyState, {
              entityNames: charNames,
              limit: 4,
              beforeCoord: resolvedSceneCoord
          })
        : [];
    const recentEventChronologySnippet = includeRecentEvents
        ? `<recent_event_chronology>\n${
              recentEvents.length > 0
                  ? recentEvents
                        .map((ev) => `- ${ev.scene_id ? `[Scene ${ev.scene_id}] ` : ''}${ev.summary}`)
                        .join('\n')
                  : 'No prior recorded historical events for these entities.'
          }\n</recent_event_chronology>\n`
        : '';

    const currentSeqNum =
        Number(
            scopeOpts?.sequence ||
                scene?.sequence ||
                parseSceneCoordinates(scene, storyState)?.sequence
        ) || 1;
    const unrevealedSecrets = Array.isArray(storyState.secret_vault)
        ? storyState.secret_vault.filter(
              (sec) =>
                  sec &&
                  !isSecretRevealedBefore(sec, resolvedSceneCoord, storyState) &&
                  Number(sec.reveal_anchor?.sequence_number || 7) > currentSeqNum
          )
        : [];
    const secretIgnoreWords = (Array.isArray(storyState.cast) ? storyState.cast : []).map((c) => String(c?.name || '')).filter(Boolean);
    const maskSecretText = (val: unknown): string => {
        let textVal = String(val || '');
        if (!textVal || unrevealedSecrets.length === 0) return textVal;
        unrevealedSecrets.forEach((sec) => {
            textVal = scrubSecretFromText(textVal, sec, { placeholder: '[Private Tension]', ignoreWords: secretIgnoreWords });
        });
        return textVal;
    };

    const charStateMap = (storyState.character_states || {}) as Record<
        string,
        Record<string, unknown>
    >;
    const stateLines: string[] = [];
    const seenStateNames = new Set<string>();
    const formatCharStateLine = (cs: Record<string, unknown>, fallbackName: string): string => {
        const displayName = String(cs.name || cs.character || fallbackName);
        const upd =
            cs.last_updated_scene || cs.updated_at_scene || cs.updated || cs.last_scene || 'Current';
        const emo = maskSecretText(cs.emotional_state || 'Baseline');
        const tension = maskSecretText(cs.unresolved_tension || 'None recorded');
        return `- ${displayName}: Location: ${cs.location || 'See scene setting'} | Physical State: ${cs.physical_state || 'Active condition'} | Emotional State: ${emo} | Unresolved Tension: ${tension} | Updated: ${upd}`;
    };
    charNames.forEach((cName) => {
        const cs =
            charStateMap[cName] ||
            Object.values(charStateMap).find(
                (st) =>
                    st &&
                    ((st.name && String(st.name).toLowerCase() === cName.toLowerCase()) ||
                        (st.character && String(st.character).toLowerCase() === cName.toLowerCase()))
            );
        if (cs) {
            const keyName = String(cs.name || cs.character || cName).toLowerCase();
            if (!seenStateNames.has(keyName)) {
                seenStateNames.add(keyName);
                stateLines.push(formatCharStateLine(cs, cName));
            }
        }
    });
    if (stateLines.length === 0) {
        Object.entries(charStateMap).forEach(([k, cs]) => {
            if (!cs) return;
            const keyName = String(cs.name || cs.character || k).toLowerCase();
            if (!seenStateNames.has(keyName)) {
                seenStateNames.add(keyName);
                stateLines.push(formatCharStateLine(cs, k));
            }
        });
    }
    const characterStatesSnippet = `<verified_character_locations_and_states>\n${stateLines.length > 0 ? stateLines.join('\n') : 'No tracked character location/state snapshots recorded yet.'}\n</verified_character_locations_and_states>\n`;

    const rawSceneNumStr = scene && scene.number ? String(scene.number).trim() : '';
    const sceneCoord =
        rawSceneNumStr && rawSceneNumStr.includes('.')
            ? rawSceneNumStr
            : formatSceneCoord(
                  scopeOpts.sequence || 1,
                  scopeOpts.scene || (Number(rawSceneNumStr) > 0 ? Number(rawSceneNumStr) : 1)
              );
    const memory =
        storyState.memory?.version === 1
            ? storyState.memory
            : migrateLegacyStoryToUnifiedMemory({ ...storyState } as LegacyMigratableStory);
    const pull = (() => {
        if (scopeOpts.precomputedPull) return scopeOpts.precomputedPull;
        const rawTransText = extractSceneTransitionText(scene);
        const rawParsedTrans = parseTransition(rawTransText);
        const prevScene = scopeOpts.previousScene || null;
        const parsedTrans =
            !rawTransText && prevScene && inferEmptyTransitionContinuity(scene, prevScene)
                ? { ...rawParsedTrans, isContinuous: true }
                : rawParsedTrans;
        const priorDay = getStoryDayAtCoord(memory, sceneCoord, storyState);
        const { effectiveStoryDay, timelineMode } = computeEffectiveStoryDay(
            priorDay,
            parsedTrans,
            scene.timeline_mode as 'linear' | 'flashback' | 'parallel' | undefined
        );
        const resolverCast = castPool.length > 0 ? castPool : resolvedActiveCast;
        const prevResolved = prevScene
            ? resolveBlueprintEntities(memory, resolverCast, prevScene as never)
            : null;
        const derivedPrevCoord =
            scopeOpts.prevCoord ??
            (prevScene && typeof prevScene.number === 'string' && prevScene.number.includes('.')
                ? prevScene.number
                : null);
        const resolvedEntities = resolveBlueprintEntities(
            memory,
            resolverCast,
            scene as never,
            prevResolved?.settingId
        );
        return runDeterministicPull(memory, resolvedEntities, {
            targetCoord: sceneCoord,
            effectiveStoryDay,
            isContinuous: parsedTrans.isContinuous,
            timelineMode,
            prevCoord: derivedPrevCoord,
            storyState,
            strictBefore: true
        });
    })();
    const formattedPhysical = formatBudgetedPhysicalStateLines(memory, pull, {
        maskText: maskSecretText
    });
    const continuityLedgerText =
        formattedPhysical.allLines.length > 0
            ? formattedPhysical.allLines.join('\n')
            : 'No active continuity items.';
    const continuityLedgerSnippet = `<story_state>\n${continuityLedgerText}\n</story_state>\n`;

    let epistemicProjectionSnippet = '';
    let epistemicDirectivesSnippet = '';
    try {
        const rawSceneNumStr = scene && scene.number ? String(scene.number).trim() : '';
        const sceneCoord =
            rawSceneNumStr && rawSceneNumStr.includes('.')
                ? rawSceneNumStr
                : formatSceneCoord(
                      scopeOpts.sequence || 1,
                      scopeOpts.scene || (Number(rawSceneNumStr) > 0 ? Number(rawSceneNumStr) : 1)
                  );
        const povChar = String(scene.pov_character || charNames[0] || 'Protagonist');
        const partnerChars = charNames.filter((cn) => cn.toLowerCase() !== povChar.toLowerCase());

        const projection = projectFocalizedSubgraph(storyState, {
            povCharId: povChar,
            partnerCharIds: partnerChars,
            sceneEntityIds: Array.from(connectedEntityNames),
            sceneCoord,
            strictBefore: true
        });

        const compiledEpistemic = compileEpistemicAsymmetryAndIrony(
            projection,
            scene,
            storyState,
            sceneCoord,
            { proseMode, povMode }
        );
        if (compiledEpistemic.activeStateSnippet) {
            epistemicProjectionSnippet = compiledEpistemic.activeStateSnippet + '\n';
        }
        if (compiledEpistemic.directivesBlock) {
            epistemicDirectivesSnippet = compiledEpistemic.directivesBlock + '\n';
        }
    } catch (epistemicErr) {
        console.warn('[compileActiveState] GESM projection bypassed:', epistemicErr);
    }

    if (proseMode) {
        const blocks: string[] = [];
        const hasLedger =
            continuityLedgerText &&
            continuityLedgerText !== 'No active continuity items.' &&
            continuityLedgerText !== 'No active world-state facts recorded yet.';
        if (hasLedger) {
            blocks.push(`<continuity_facts>\n${continuityLedgerText}\n</continuity_facts>`);
        }
        if (relationalGroundTruthBody.trim()) {
            blocks.push(`<character_dynamics>\n${relationalGroundTruthBody.trim()}\n</character_dynamics>`);
        }
        if (stateLines.length > 0) {
            blocks.push(`<character_locations>\n${stateLines.join('\n')}\n</character_locations>`);
        }
        if (epistemicProjectionSnippet.trim()) {
            blocks.push(epistemicProjectionSnippet.trim());
        }
        if (epistemicDirectivesSnippet.trim()) {
            blocks.push(epistemicDirectivesSnippet.trim());
        }
        return blocks.length > 0 ? `<story_state>\n${blocks.join('\n')}\n</story_state>` : '';
    }

    return `<active_state>
${continuityLedgerSnippet}<relational_ground_truth>
${relationalGroundTruthBody}
</relational_ground_truth>
${characterStatesSnippet}${recentEventChronologySnippet}${epistemicProjectionSnippet}${epistemicDirectivesSnippet}</active_state>`;
}
