/**
 * @module domain/continuity/activeState
 * Recent scene memory queries, Pre-Flight `<active_state>` compiler
 * combining Continuity Ledger + canonical cast/relationships/lore + GESM Epistemic Graph,
 * and Tier 4 Continuity Auditor.
 */

import type { CastMember } from '@/types';
import { PROMPTS } from '@/prompts';
import { isSerializationPlaceholder, tokenMatch } from '@/utils';
import { scrubSecretFromText } from './secretScrub';
import { isAudioDramaScriptText } from '@/domain/audio';
import { applySurgicalEditsDetailed } from '@/domain/editing';
import {
    formatContinuityLedgerForPrompt,
    formatSceneCoord,
    parseSceneCoordinates
} from './ledger';
import type { ContinuityStoryState } from './ledger';
import { compileEpistemicAsymmetryAndIrony, projectFocalizedSubgraph } from './epistemicGraph';
import { extractProseTextTail, formatSceneCharactersList } from './contextBuilders';

export interface RecentSceneMemoryEntry {
    scene_id: string;
    title?: string;
    summary: string;
}

export type ContinuityAuditCallAIFn = (
    prompt: string,
    sysPrompt: string,
    useSchema: boolean,
    label: string,
    tier: string
) => Promise<string>;

export interface ContinuityAuditParams {
    proseText?: string;
    activeStateBlock?: string;
    systemPrompt?: string;
    scene?: Record<string, unknown>;
    previousScene?: Record<string, unknown> | null;
    previousSceneProseText?: string;
    upcomingBoundaryInfo?: string;
    callAIFn?: ContinuityAuditCallAIFn | null;
    isAutopilot?: boolean;
    isAudioDrama?: boolean;
}

export interface ContinuityAuditResult {
    prose: string;
    status: 'SKIPPED' | 'PASS' | 'PATCHED';
    patchesApplied: number;
}

/** Queries canonical `story_memory.scenes` (with fallback to completed sequence scenes) in reverse chronological order. */
export function queryRecentSceneMemory(
    storyState: ContinuityStoryState = {},
    opts: { entityNames?: string[]; query?: string; limit?: number } = {}
): RecentSceneMemoryEntry[] {
    const { entityNames = [], query = '', limit = 5 } = opts;
    const cleanEntities = (Array.isArray(entityNames) ? entityNames : [])
        .map((e) => String(e || '').toLowerCase().trim())
        .filter(Boolean);
    const cleanQuery = String(query || '').toLowerCase().trim();

    const collected: Array<RecentSceneMemoryEntry & { sortOrder: number; searchText: string }> = [];
    const mem = (storyState as Record<string, unknown>).story_memory as
        | { scenes?: unknown }
        | undefined;
    const rawMemScenes = mem?.scenes;

    if (rawMemScenes) {
        const list: Array<Record<string, unknown>> = Array.isArray(rawMemScenes)
            ? (rawMemScenes as Array<Record<string, unknown>>)
            : typeof rawMemScenes === 'object'
              ? Object.values(rawMemScenes as Record<string, Record<string, unknown>>)
              : [];

        list.forEach((sc, idx) => {
            if (!sc || typeof sc !== 'object') return;
            const summary = String(sc.synopsis || sc.summary || '').trim();
            if (!summary) return;
            const sceneId = String(sc.sceneNumber || sc.coord || sc.key || '').trim();
            const title = typeof sc.title === 'string' ? sc.title.trim() : undefined;
            const seqIdx = Number(sc.seqIdx) || 0;
            const sceneIdx = Number(sc.sceneIdx) || 0;
            const sortOrder =
                seqIdx > 0 || sceneIdx > 0
                    ? seqIdx * 1000 + sceneIdx
                    : Number(sc.updatedAt) || idx + 1;
            const pov = String(sc.pov || sc.pov_character || '');
            collected.push({
                scene_id: sceneId,
                title,
                summary,
                sortOrder,
                searchText: `${sceneId} ${title || ''} ${pov} ${summary}`.toLowerCase()
            });
        });
    }

    if (collected.length === 0 && Array.isArray(storyState.sequences)) {
        (storyState.sequences as Array<Record<string, unknown>>).forEach((seq, sIdx) => {
            const seqNum = Number(seq?.number) || sIdx + 1;
            const scenes = Array.isArray(seq?.scenes)
                ? (seq.scenes as Array<Record<string, unknown>>)
                : [];
            scenes.forEach((scn, scIdx) => {
                if (!scn || typeof scn !== 'object') return;
                const summary = String(scn.summary || scn.synopsis || '').trim();
                if (!summary) return;
                const sceneId = String(scn.number || `${seqNum}.${scIdx + 1}`).trim();
                const title = typeof scn.title === 'string' ? scn.title.trim() : undefined;
                const pov = String(scn.pov_character || '');
                collected.push({
                    scene_id: sceneId,
                    title,
                    summary,
                    sortOrder: seqNum * 1000 + (scIdx + 1),
                    searchText: `${sceneId} ${title || ''} ${pov} ${summary}`.toLowerCase()
                });
            });
        });
    }

    collected.sort((a, b) => b.sortOrder - a.sortOrder);

    const matches: RecentSceneMemoryEntry[] = [];
    for (const item of collected) {
        let isMatch = false;
        if (cleanEntities.length > 0 && cleanEntities.some((en) => item.searchText.includes(en))) {
            isMatch = true;
        }
        if (cleanQuery && item.searchText.includes(cleanQuery)) {
            isMatch = true;
        }
        if (isMatch || (cleanEntities.length === 0 && !cleanQuery)) {
            matches.push({
                scene_id: item.scene_id,
                ...(item.title ? { title: item.title } : {}),
                summary: item.summary
            });
            if (matches.length >= limit) break;
        }
    }
    return matches;
}

/** Tier 3 Pre-Flight Router: compiles `<active_state>` combining Ledger, canonical cast/relationships/lore, States, and GESM. */
export function compileActiveState(
    storyState: ContinuityStoryState = {},
    scene: Record<string, unknown> = {},
    activeCast: Array<CastMember | string> = [],
    scopeOpts: Record<string, unknown> = {}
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
    const ledgerPlaceKeys = new Set(
        (storyState.continuity_ledger || [])
            .filter(
                (e) =>
                    e &&
                    e.status !== 'resolved' &&
                    /^(?:place|location|setting|environment)$/i.test(String(e.category || ''))
            )
            .map((e) => String(e.key || e.subject || e.name || '').trim().toLowerCase())
            .filter(Boolean)
    );

    const activeEdges: Array<{ source: string; target: string; relation: string }> = [];
    const connectedEntityNames = new Set<string>();
    Object.entries(storyState.relationships || {}).forEach(([relKey, relData]) => {
        const parts = relKey.split('->');
        if (parts.length !== 2) return;
        const from = parts[0].trim();
        const to = parts[1].trim();
        if (!from || !to) return;
        if (!isActiveCharName(from) && !isActiveCharName(to)) return;
        const relObj = (relData && typeof relData === 'object' ? relData : {}) as {
            current?: unknown;
        };
        const currentFeeling =
            typeof relObj.current === 'string' ? relObj.current : String(relData || '');
        activeEdges.push({
            source: from,
            target: to,
            relation: currentFeeling || 'neutral'
        });
        connectedEntityNames.add(from.toLowerCase());
        connectedEntityNames.add(to.toLowerCase());
    });

    const loreNodes: Array<{ type: string; name: string; status: string; summary: string }> = [];
    ((storyState.lore || []) as Array<Record<string, unknown>>).forEach((l) => {
        if (!l || typeof l.topic !== 'string' || !l.topic.trim()) return;
        const topLower = l.topic.trim().toLowerCase();
        const cat = String(l.category || l.type || '').toLowerCase();
        const isLoc =
            topLower.includes('location') ||
            topLower.includes('setting') ||
            topLower.includes('place') ||
            topLower.includes('vault') ||
            topLower.includes('bunker') ||
            topLower.includes('station') ||
            topLower.includes('room') ||
            topLower.includes('city') ||
            cat.includes('place') ||
            cat.includes('location');
        const isItem =
            topLower.includes('item') ||
            topLower.includes('object') ||
            topLower.includes('artifact') ||
            topLower.includes('weapon') ||
            topLower.includes('key') ||
            cat.includes('object') ||
            cat.includes('item');
        if (isItem) return;
        if (isLoc && ledgerPlaceKeys.has(topLower)) return;
        const isRelevant =
            (Boolean(settingStr) && tokenMatch(settingStr, l.topic)) ||
            connectedEntityNames.has(topLower);
        if (!isRelevant) return;
        const summary = (
            (typeof l.detail === 'string' ? l.detail : '') ||
            (typeof l.text === 'string' ? l.text : '')
        )
            .trim()
            .slice(0, 150);
        loreNodes.push({
            type: isLoc ? 'location' : 'lore',
            name: l.topic.trim(),
            status: 'established',
            summary
        });
    });

    const castNodes = (storyState.cast || []).filter((c) => {
        if (!c || !c.name) return false;
        const cLower = c.name.trim().toLowerCase();
        return isActiveCharName(c.name) || connectedEntityNames.has(cLower);
    });

    const recentEvents = queryRecentSceneMemory(storyState, { entityNames: charNames, limit: 4 });

    const entityLines = [
        ...loreNodes.map(
            (n) =>
                `- [${n.type.toUpperCase()}] ${n.name}: Status: ${n.status}${n.summary ? ` (detail: ${n.summary})` : ''}`
        ),
        ...castNodes.map((c) => {
            if (!isActiveCharName(c.name || '')) {
                return `- [CHARACTER] ${c.name} (Off-scene): Status: ${c.core_flaw || 'Active'}`;
            }
            return `- [CHARACTER] ${c.name}: Status: ${c.core_flaw || 'Active'}`;
        })
    ];

    const edgeLines = activeEdges.map((e) => {
        const rel = String(e.relation || '').trim();
        return `- [RELATIONSHIP] ${e.source} -> ${e.target}: ${rel} [Status: Active]`;
    });

    const eventLines = recentEvents.map(
        (ev) => `- ${ev.scene_id ? `[Scene ${ev.scene_id}] ` : ''}${ev.summary}`
    );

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
                  sec.status !== 'revealed' &&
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

    let continuityLedgerText = 'No active continuity items.';
    const formattedLedger = formatContinuityLedgerForPrompt(storyState, {
        ...(scopeOpts || {}),
        sceneObj: scene,
        activeCast
    });
    if (formattedLedger && String(formattedLedger).trim()) {
        continuityLedgerText = String(formattedLedger).trim();
    }
    const continuityLedgerSnippet = `<continuity_ledger>\n${continuityLedgerText}\n</continuity_ledger>\n`;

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
            sceneCoord
        });

        const compiledEpistemic = compileEpistemicAsymmetryAndIrony(
            projection,
            scene,
            storyState,
            sceneCoord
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

    return `<active_state>
${continuityLedgerSnippet}<relational_ground_truth>
${entityLines.length > 0 ? `Entities Present:\n${entityLines.join('\n')}\n` : 'Entities Present: Baseline cast condition.\n'}${edgeLines.length > 0 ? `Current Dynamics:\n${edgeLines.join('\n')}\n` : 'Current Dynamics: Baseline active relationships.\n'}</relational_ground_truth>
${characterStatesSnippet}<recent_event_chronology>
${eventLines.length > 0 ? eventLines.join('\n') : 'No prior recorded historical events for these entities.'}
</recent_event_chronology>
${epistemicProjectionSnippet}${epistemicDirectivesSnippet}</active_state>`;
}

/** Tier 4 Dedicated Continuity Auditor: checks drafted scene prose against `<active_state>` and patches contradictions. */
export async function runContinuityAuditor({
    proseText = '',
    activeStateBlock = '',
    systemPrompt = '',
    scene = {},
    previousScene = null,
    previousSceneProseText = '',
    upcomingBoundaryInfo = '',
    callAIFn = null,
    isAudioDrama = false
}: ContinuityAuditParams = {}): Promise<ContinuityAuditResult> {
    if (!proseText || proseText.length < 100 || !activeStateBlock) {
        return { prose: proseText, status: 'SKIPPED', patchesApplied: 0 };
    }

    try {
        // The LLM entry point must be passed in (`callAIFn`); the domain layer does not reach for globals.
        const effectiveCallAI = callAIFn;
        if (!effectiveCallAI) return { prose: proseText, status: 'SKIPPED', patchesApplied: 0 };

        const isAudioDramaMode = Boolean(isAudioDrama || isAudioDramaScriptText(proseText));

        const sceneCastStr = formatSceneCharactersList(scene);
        const sceneBlueprintConstraints = `<scene_blueprint_constraints>
Title: ${scene?.title || 'Scene'}
Scene Number: ${scene?.number || ''}
POV Character: ${scene?.pov_character || ''}
Setting: ${scene?.setting || scene?.environment || ''}
Transition Jump: ${scene?.transition_jump || ''}
Entrance Conditions: ${scene?.entrance_conditions || scene?.entrance_condition || ''}
Characters Present: ${sceneCastStr}
Goal/Objective: ${scene?.objective || scene?.goal || ''}
Exit Hook: ${scene?.exit_hook || scene?.exit_conditions || ''}
</scene_blueprint_constraints>`;

        const prevTail = previousSceneProseText
            ? extractProseTextTail(previousSceneProseText, 300)
            : '';
        const prevCastStr = previousScene ? formatSceneCharactersList(previousScene) : '';
        const prevHandoffBlock =
            previousScene || prevTail
                ? `\n\n<previous_scene_handoff_context>
${
    previousScene
        ? `Previous Scene: ${previousScene.number ? `${previousScene.number} - ` : ''}${previousScene.title || 'Previous Scene'}
Previous Scene Setting: ${previousScene.setting || previousScene.environment || 'Unspecified'}
${prevCastStr ? `Previous Scene Characters: ${prevCastStr}\n` : ''}Previous Scene Exit Hook: ${previousScene.exit_hook || previousScene.exit_conditions || 'None recorded'}
`
        : ''
}${prevTail ? `Ending Prose of Previous Scene (last ~300 words):\n${prevTail}` : ''}
</previous_scene_handoff_context>`
                : '';

        const upcomingGuardBlock = upcomingBoundaryInfo
            ? `\n\n<upcoming_boundary_guard>\n${upcomingBoundaryInfo}\n</upcoming_boundary_guard>`
            : '';

        const baseAuditorSystemPrompt =
            systemPrompt ||
            (PROMPTS as Record<string, string | undefined>)?.continuityAuditor ||
            'You are a dedicated narrative continuity auditor. Compare drafted prose strictly against verified <active_state>.';
        const effectiveSystemPrompt = isAudioDramaMode
            ? `${baseAuditorSystemPrompt}\n\nAUDIO DRAMA SCRIPT FORMAT: This draft is a multi-voice audio drama script. Every <search> and <replace> MUST preserve exact 'SpeakerName: [voice instruction] Spoken text' line formatting. Never introduce unattributed narrative paragraphs or place physical blocking inside brackets/parentheses.`
            : baseAuditorSystemPrompt;

        const hasSchemaInSystem =
            effectiveSystemPrompt.includes('<surgical_patch>') &&
            effectiveSystemPrompt.includes('<audit_status>');
        const auditorTail = hasSchemaInSystem
            ? 'Carefully audit <scene_draft> strictly against <active_state>, <scene_blueprint_constraints>, <previous_scene_handoff_context>, and <upcoming_boundary_guard> across all 5 continuity vectors.\nOutput <surgical_patch> blocks for any continuity violation, or <audit_status>PASS</audit_status> if continuity is intact.'
            : `Carefully audit the scene draft strictly against <active_state>, <scene_blueprint_constraints>, <previous_scene_handoff_context>, and <upcoming_boundary_guard>. Check all 5 continuity vectors:
1. Spatial & Entrance Continuity: Opening location and physical transitions match the previous scene's ending, <verified_character_locations_and_states>, and <scene_blueprint_constraints> (Setting, Transition Jump, Entrance Conditions) with zero unexplained teleportation.
2. Character Introduction & Prior Interaction Continuity: Never re-introduce as a stranger or erase prior interactions with any character already met in <previous_scene_handoff_context>, <recent_event_chronology>, or <continuity_ledger>.
3. Physical & Prop Continuity: Injuries, held items, objects left behind, clothing, and physical status strictly obey <active_state> and <continuity_ledger>.
4. Relational & Epistemic Continuity: Interpersonal trust/hostility and concealed knowledge strictly obey <relational_ground_truth>, <focalized_epistemic_projection>, and prior interactions.
5. Terminal Exit & Anti-Preemption Continuity: Scene ending obeys <exit_hook> and delivers characters in a state compatible with <upcoming_boundary_guard> without prematurely dramatizing or stealing events/first-meetings reserved for the next scene or next sequence.

If continuity is flawless and no contradictions exist, output strictly:
<audit_status>PASS</audit_status>

If physical or relational continuity is violated, output surgical replacement patches:
<surgical_patch>
<search>complete verbatim sentence or paragraph from draft</search>
<replace>exact corrected sentence or paragraph resolving the continuity violation</replace>
</surgical_patch>`;

        const auditorPrompt = `
${activeStateBlock}

${sceneBlueprintConstraints}${prevHandoffBlock}${upcomingGuardBlock}

<scene_draft>
${proseText}
</scene_draft>

${auditorTail}
`;
        const auditResponse = await effectiveCallAI(
            auditorPrompt,
            effectiveSystemPrompt,
            false,
            'Continuity Auditor (Tier 4)',
            'review'
        );

        if (
            auditResponse &&
            auditResponse.includes('<audit_status>PASS</audit_status>') &&
            !auditResponse.includes('<surgical_patch')
        ) {
            return { prose: proseText, status: 'PASS', patchesApplied: 0 };
        }

        if (auditResponse && auditResponse.includes('<surgical_patch')) {
            const patchReport = applySurgicalEditsDetailed(proseText, auditResponse);
            if (patchReport && patchReport.applied && patchReport.applied.length > 0) {
                return {
                    prose: patchReport.text,
                    status: 'PATCHED',
                    patchesApplied: patchReport.applied.length
                };
            }
        }
    } catch (err) {
        console.warn('[Continuity Auditor] Audit pass warning, proceeding with draft:', err);
    }
    return { prose: proseText, status: 'PASS', patchesApplied: 0 };
}
