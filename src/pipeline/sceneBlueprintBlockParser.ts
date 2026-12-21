/**
 * @module pipeline/sceneBlueprintBlockParser
 * Per-block scene blueprint normalization: resilient field extraction (plain-craft
 * and legacy XML tags or markdown labels), knowledge-shift parsing with pre-reveal
 * clamping, thread/commitment/relationship extraction, and narrative-mode resolution.
 */

import {
    inferNarrativeModeForScene,
    resolveNarrativeModeId,
    type NarrativeModeDefinition
} from '@/config';
import { cleanCharacterNames, splitCharacterList } from '@/domain/continuity/characterNames';
import { normalizeSceneBlueprint, parseValueShiftInput } from '@/domain/story';
import type { CastMember, SceneBlueprint } from '@/types';
import { decodeXmlEntities, isSerializationPlaceholder } from '@/utils';
import { asArray, asString, type PipelineStory } from './context';
import {
    parseActiveThreadsBlock,
    parseCommitmentsBlock,
    parseKnowledgeShiftsBlock,
    parseRelationshipShiftsBlock
} from './sceneBlueprintBlockHelpers';

export interface SceneBlueprintBlockInput {
    block: string;
    idx: number;
    seqIdx: number;
    currentSeqNum: number;
    storyToUse: PipelineStory;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
    allModalities: string[];
    prevModalityHand: unknown;
    storyCast: CastMember[];
}

export function parseSceneBlueprintBlock(
    input: SceneBlueprintBlockInput
): SceneBlueprint & Record<string, unknown> {
    const {
        block,
        idx,
        seqIdx,
        currentSeqNum,
        storyToUse,
        allNarrativeModes,
        allModalities,
        prevModalityHand,
        storyCast
    } = input;

    const getField = (tagName: string, mdLabels: string[] = []): string => {
        if (!block) return '';
        const tagRegex = new RegExp(
            `<${tagName}(?:\\s+[^>]*)?>([\\s\\S]*?)</${tagName}>`,
            'i'
        );
        const tMatch = block.match(tagRegex);
        if (tMatch && tMatch[1].trim()) return decodeXmlEntities(tMatch[1].trim());

        const labels = [tagName, tagName.replace(/_/g, ' '), ...(mdLabels || [])];
        for (const label of labels) {
            const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const mdRegex = new RegExp(
                `(?:^|\\n)(?:[-*•]|\\d+\\.?)?\\s*(?:\\*\\*)?${escaped}(?:\\*\\*)?\\s*[:\\-]\\s*([^\\n]+(?:\\n(?!\\s*(?:[-*•]|\\d+\\.?)?\\s*(?:\\*\\*)?[A-Z][a-zA-Z\\s_]+(?:\\*\\*)?\\s*[:\\-])[^\\n]+)*)`,
                'i'
            );
            const mMatch = block.match(mdRegex);
            if (mMatch && mMatch[1].trim()) {
                return mMatch[1]
                    .trim()
                    .replace(/^[:\-\s]+/, '')
                    .replace(/[*_#]+$/, '')
                    .trim();
            }
        }
        return '';
    };

    const getFieldAny = (tagNames: string[], mdLabels: string[] = []): string => {
        for (const tag of tagNames) {
            const tagRegex = new RegExp(`<${tag}(?:\\s+[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i');
            const m = block.match(tagRegex);
            if (m && m[1].trim()) return decodeXmlEntities(m[1].trim());
        }
        for (const tag of tagNames) {
            const v = getField(tag, tag === tagNames[0] ? mdLabels : []);
            if (v) return v;
        }
        return '';
    };

    const atmosphericOverview =
        getFieldAny(
            ['staging_and_atmosphere', 'atmospheric_overview'],
            ['staging and atmosphere', 'atmosphere', 'setting overview', 'spatial overview']
        ) || '';

    const rawCharactersPresent =
        getField('characters_present', [
            'characters',
            'cast present',
            'cast names',
            'active characters'
        ]) || '';
    const rawCharTokens = splitCharacterList(rawCharactersPresent);
    const hadCharPlaceholder = rawCharTokens.some((s) => isSerializationPlaceholder(s));
    const charList = cleanCharacterNames(rawCharTokens);

    const hasSceneDynamicsTag = /<scene_dynamics(?:\s+[^>]*)?>/i.test(block);
    const rawModalityHand =
        getFieldAny(
            ['scene_dynamics', 'modality_hand'],
            ['scene dynamics', 'modalities', 'narrative modalities', 'selected modalities']
        ) || '';
    const modalityHandList = rawModalityHand
        ? rawModalityHand
              .split(/[,;\n]+/)
              .map((s) => s.trim().replace(/^-\s*/, ''))
              .filter(Boolean)
        : [];

    const canonicalHand: string[] = [];
    modalityHandList.forEach((mStr) => {
        const clean = String(mStr).trim().toLowerCase();
        const matched = allModalities.find(
            (am) =>
                am.toLowerCase() === clean ||
                am.toLowerCase().includes(clean) ||
                clean.includes(am.toLowerCase())
        );
        if (matched && !canonicalHand.includes(matched)) {
            canonicalHand.push(matched);
        }
    });

    const prevHand = asArray<string>(prevModalityHand);
    const prevSet = new Set(prevHand.map((m) => String(m).toLowerCase()));
    const targetMax = hasSceneDynamicsTag ? 2 : 3;
    const targetMin = hasSceneDynamicsTag ? 1 : 2;

    if (
        canonicalHand.length < targetMin ||
        (canonicalHand.length > 0 && canonicalHand.every((m) => prevSet.has(m.toLowerCase())))
    ) {
        const candidates = allModalities.filter(
            (m) => !prevSet.has(m.toLowerCase()) && !canonicalHand.includes(m)
        );
        const pool =
            candidates.length > 0
                ? candidates
                : allModalities.filter((m) => !canonicalHand.includes(m));
        const shuffled = [...pool].sort(() => 0.5 - Math.random());
        while (canonicalHand.length < Math.min(2, targetMax) && shuffled.length > 0) {
            const popped = shuffled.pop();
            if (popped) canonicalHand.push(popped);
        }
    }
    const finalModalityHand = canonicalHand.slice(0, targetMax);

    let title = getField('title', ['scene title', 'chapter title', 'name']);
    if (!title) {
        const headerMatch = block.match(
            /(?:^|\n)#{1,4}\s*(?:Scene\s*[\d.]*[:\s]*)?([^\n]+)/i
        );
        if (headerMatch && headerMatch[1].trim()) {
            title = headerMatch[1].trim().replace(/[*_]/g, '').trim();
        }
    }
    if (!title) title = `Scene ${idx + 1}`;

    const rawSceneId = getField('scene_id', ['id', 'scene number', 'number']) || '';
    const setting = getField('setting', ['location', 'place', 'scene setting']) || '';
    const transitionJump =
        getFieldAny(
            ['opening_bridge', 'transition_jump'],
            ['opening bridge', 'transition jump', 'transition', 'temporal jump', 'spatial transition']
        ) ||
        (idx === 0 && seqIdx === 0
            ? 'Opening scene of the novel'
            : 'Direct continuation from preceding scene');
    const entranceConditions =
        getFieldAny(
            ['opening_state', 'entrance_conditions', 'entrance_condition'],
            ['opening state', 'entrance conditions', 'entrance condition', 'entry state']
        ) || '';
    const pov = getField('pov_character', ['pov', 'viewpoint', 'camera']) || '';
    const goal = getField('goal', ['objective', 'scene objective', 'scene goal']) || '';
    const sceneEvents =
        getFieldAny(
            ['scene_events', 'scene_event', 'plot_events', 'plot_points'],
            ['scene events', 'scene event', 'events', 'event', 'actions', 'plot points']
        ) || '';
    const valueShift =
        getFieldAny(['stakes_shift', 'value_shift'], ['stakes shift', 'emotional shift', 'valence shift', 'pivot']) || '';
    const exitHook = getField('exit_hook', ['hook', 'scene hook', 'ending hook']) || '';
    const exitConditions =
        getFieldAny(
            ['closing_state', 'exit_conditions', 'exit_condition'],
            ['closing state', 'exit conditions', 'exit condition']
        ) ||
        exitHook ||
        '';
    const sceneTypeRaw =
        getField('scene_type', ['scene type', 'type']) ||
        (idx % 2 === 0 ? 'PROACTIVE' : 'REACTIVE');

    const rawFriction =
        getFieldAny(['secret_tension', 'epistemic_friction_level'], ['secret tension', 'epistemic friction', 'friction']) ||
        'MODERATE';
    const upperFriction = rawFriction.trim().toUpperCase();
    const epistemicFrictionLevel =
        upperFriction === 'HIGH' || upperFriction === 'LOW' || upperFriction === 'MODERATE'
            ? upperFriction
            : 'MODERATE';

    const surfaceActivity =
        getFieldAny(
            ['physical_activity', 'surface_activity'],
            ['physical activity', 'surface activity', 'activity', 'task', 'grounded activity']
        ) || '';
    const microConflictAndTactic =
        getFieldAny(
            ['immediate_friction', 'micro_conflict_and_tactic'],
            ['immediate friction', 'micro conflict', 'micro-conflict']
        ) || '';
    const mainCharacterHeart =
        getFieldAny(
            ['pov_inner_tension', 'main_character_heart'],
            ['pov inner tension', 'main character heart', 'pov heart', 'mc heart', 'internal yearning']
        ) || '';
    const otherCharacterHeart =
        getFieldAny(
            ['counterpart_pressure', 'other_character_heart'],
            ['counterpart pressure', 'other character heart', 'partner heart', 'counterpart heart']
        ) || '';
    const theHingeMoment =
        getFieldAny(
            ['turning_point', 'the_hinge_moment'],
            ['turning point', 'the hinge moment', 'hinge moment', 'hinge', 'emotional hinge']
        ) || '';
    const isBridgeScene = /^true$/i.test(getField('is_bridge_scene', ['bridge scene']));

    const { activeThreadIds, threadStorylines } = parseActiveThreadsBlock(
        getFieldAny(['active_threads', 'thread_storylines'], ['active threads']) || ''
    );
    const threadWeavingNotes =
        getFieldAny(['thread_collision', 'thread_weaving_notes'], ['thread collision', 'thread notes']) || '';
    const plotCommitments = parseCommitmentsBlock(
        getFieldAny(['story_commitments', 'plot_commitments'], ['story commitments', 'plot commitments']) || ''
    );
    const relationshipChanges = parseRelationshipShiftsBlock(
        getFieldAny(['relationship_shift', 'relationship_shifts', 'relationship_changes'], ['relationship shift']) || ''
    );
    const parsedDeltas = parseKnowledgeShiftsBlock(
        getFieldAny(['knowledge_shifts', 'target_epistemic_deltas'], ['knowledge shifts', 'epistemic deltas', 'target deltas']) || '',
        pov,
        storyToUse,
        currentSeqNum
    );

    const rawDominantMode =
        getFieldAny(
            ['scene_style', 'dominant_narrative_mode'],
            [
                'scene style',
                'dominant narrative mode',
                'dominant_mode',
                'narrative_mode',
                'narrative_style',
                'scene_narrative_style',
                'scene_mode',
                'mode',
                'style'
            ]
        ) || '';
    let matchedModeId: string | null = null;
    if (rawDominantMode) {
        const cleanMode = String(rawDominantMode)
            .trim()
            .toUpperCase()
            .replace(/[\s-]+/g, '_');
        const resolvedClean = resolveNarrativeModeId(cleanMode, allNarrativeModes);
        if (allNarrativeModes[resolvedClean]) {
            matchedModeId = resolvedClean;
        } else {
            const found = Object.values(allNarrativeModes).find((m) => {
                const mRec = m as unknown as Record<string, unknown>;
                const mName = asString(mRec.name);
                const mTitle = asString(mRec.title);
                return (
                    m.id.toUpperCase() === cleanMode ||
                    (mName && mName.toLowerCase() === rawDominantMode.trim().toLowerCase()) ||
                    (mTitle && mTitle.toLowerCase() === rawDominantMode.trim().toLowerCase()) ||
                    cleanMode.includes(m.id.toUpperCase())
                );
            });
            if (found) matchedModeId = resolveNarrativeModeId(found.id, allNarrativeModes);
        }
    }

    const parsedValueShift = parseValueShiftInput(valueShift);

    if (!matchedModeId) {
        matchedModeId = inferNarrativeModeForScene(
            {
                title,
                scene_events: sceneEvents,
                atmospheric_overview: atmosphericOverview,
                modality_hand: finalModalityHand,
                goal,
                objective: goal
            },
            allNarrativeModes
        );
    }

    const settingId = getFieldAny(['setting_id'], ['setting id'])?.trim() || '';
    const rawTimelineMode = getFieldAny(['timeline_mode'], ['timeline mode'])?.trim().toLowerCase() || '';
    const timelineMode =
        rawTimelineMode === 'linear' || rawTimelineMode === 'flashback' || rawTimelineMode === 'parallel'
            ? rawTimelineMode
            : undefined;
    const transitionFromPrev =
        getFieldAny(
            ['transition_from_prev', 'opening_bridge', 'transition_jump'],
            ['transition from prev', 'opening bridge', 'transition']
        ) || '';

    const factRequests: Array<{ query: string; entities?: string[] }> = [];
    const factReqBlockMatch = block.match(/<fact_requests(?:\s+[^>]*)?>([\s\S]*?)<\/fact_requests>/i);
    if (factReqBlockMatch && factReqBlockMatch[1]) {
        for (const reqMatch of factReqBlockMatch[1].matchAll(
            /<request(?:\s+[^>]*)?entities=["']([^"']*)["'][^>]*>([\s\S]*?)<\/request>|<request[^>]*>([\s\S]*?)<\/request>/gi
        )) {
            const rawEntities = (reqMatch[1] || '').trim();
            const qText = decodeXmlEntities((reqMatch[2] || reqMatch[3] || '').trim());
            if (!qText) continue;
            const entities = rawEntities
                ? rawEntities.split(/[,;]+/).map((e) => e.trim()).filter(Boolean)
                : undefined;
            factRequests.push(entities && entities.length > 0 ? { query: qText, entities } : { query: qText });
            if (factRequests.length >= 4) break;
        }
    }

    return (
        normalizeSceneBlueprint(
            {
                id: `scene_${Date.now()}_${idx}`,
                parsed_scene_id: rawSceneId,
                number: `${currentSeqNum}.${idx + 1}`,
                title,
                scene_type: sceneTypeRaw,
                pov_character: pov,
                setting,
                ...(settingId ? { setting_id: settingId } : {}),
                ...(timelineMode ? { timeline_mode: timelineMode } : {}),
                transition_jump: transitionJump,
                ...(transitionFromPrev ? { transition_from_prev: transitionFromPrev } : {}),
                ...(factRequests.length > 0 ? { fact_requests: factRequests } : {}),
                entrance_conditions: entranceConditions,
                exit_conditions: exitConditions,
                scene_events: sceneEvents,
                dominant_narrative_mode: matchedModeId,
                atmospheric_overview: atmosphericOverview,
                modality_hand: finalModalityHand,
                characters_present:
                    hadCharPlaceholder && charList.length === 0
                        ? ['[Circular]']
                        : [...charList],
                goal,
                objective: goal,
                value_shift: parsedValueShift,
                exit_hook: exitHook,
                epistemic_friction_level: epistemicFrictionLevel,
                target_epistemic_deltas: parsedDeltas,
                surface_activity: surfaceActivity,
                micro_conflict_and_tactic: microConflictAndTactic,
                main_character_heart: mainCharacterHeart,
                other_character_heart: otherCharacterHeart,
                the_hinge_moment: theHingeMoment,
                active_thread_ids: activeThreadIds,
                thread_storylines: threadStorylines,
                thread_weaving_notes: threadWeavingNotes,
                plot_commitments: plotCommitments,
                relationship_changes: relationshipChanges,
                relationship_shifts: relationshipChanges,
                is_bridge_scene: isBridgeScene
            },
            idx,
            currentSeqNum,
            storyCast
        ) as SceneBlueprint & Record<string, unknown>
    );
}
