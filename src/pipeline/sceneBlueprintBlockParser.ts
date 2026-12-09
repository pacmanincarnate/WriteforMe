/**
 * @module pipeline/sceneBlueprintBlockParser
 * Per-block scene blueprint normalization: resilient field extraction (XML tags
 * and markdown labels), epistemic delta parsing, modality hand completion, and
 * narrative-mode resolution for a single scene block.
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
import { asArray, asRecord, asString, type PipelineStory } from './context';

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

    const atmosphericOverview =
        getField('atmospheric_overview', [
            'atmosphere',
            'setting overview',
            'spatial overview'
        ]) || '';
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

    const rawModalityHand =
        getField('modality_hand', [
            'modalities',
            'narrative modalities',
            'selected modalities'
        ]) || '';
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

    const prevHandRaw = prevModalityHand;
    const prevHand = asArray<string>(prevHandRaw);
    const prevSet = new Set(prevHand.map((m) => String(m).toLowerCase()));

    if (
        canonicalHand.length < 3 ||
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
        while (canonicalHand.length < 3 && shuffled.length > 0) {
            const popped = shuffled.pop();
            if (popped) canonicalHand.push(popped);
        }
    }
    const finalModalityHand = canonicalHand.slice(0, 5);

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
        getField('transition_jump', [
            'transition jump',
            'transition',
            'temporal jump',
            'spatial transition'
        ]) ||
        (idx === 0 && seqIdx === 0
            ? 'Opening scene of the novel'
            : 'Direct continuation from preceding scene');
    const entranceConditions =
        getField('entrance_conditions', [
            'entrance_condition',
            'entrance conditions',
            'entrance condition',
            'opening state',
            'entry state'
        ]) || '';
    const pov = getField('pov_character', ['pov', 'viewpoint', 'camera']) || '';
    const goal = getField('goal', ['objective', 'scene objective', 'scene goal']) || '';
    const sceneEvents =
        getField('scene_events', [
            'scene_event',
            'scene events',
            'scene event',
            'events',
            'event',
            'plot_events',
            'plot_event',
            'actions',
            'plot_points',
            'plot_point'
        ]) || '';
    const valueShift =
        getField('value_shift', ['emotional shift', 'valence shift', 'pivot']) || '';
    const exitHook = getField('exit_hook', ['hook', 'scene hook', 'ending hook']) || '';
    const exitConditions =
        getField('exit_conditions', [
            'exit_condition',
            'exit conditions',
            'exit condition'
        ]) ||
        exitHook ||
        '';
    const sceneTypeRaw =
        getField('scene_type', ['scene type', 'type']) ||
        (idx % 2 === 0 ? 'PROACTIVE' : 'REACTIVE');
    const epistemicFrictionLevel =
        getField('epistemic_friction_level', [
            'epistemic friction',
            'friction_level',
            'friction'
        ]) || 'MODERATE';
    const activationContexts =
        getField('activation_contexts', ['activation context', 'contexts', 'context']) || '';

    const surfaceActivity =
        getField('surface_activity', [
            'surface activity',
            'activity',
            'physical activity',
            'task',
            'grounded activity'
        ]) || '';
    const mainCharacterHeart =
        getField('main_character_heart', [
            'main character heart',
            'pov heart',
            'mc heart',
            'internal yearning',
            'quiet yearning'
        ]) || '';
    const otherCharacterHeart =
        getField('other_character_heart', [
            'other character heart',
            'partner heart',
            'challenger heart',
            'counterpart heart'
        ]) || '';
    const theHingeMoment =
        getField('the_hinge_moment', [
            'the hinge moment',
            'hinge moment',
            'the hinge',
            'hinge',
            'turning point',
            'emotional hinge'
        ]) || '';

    const rawDeltasXml =
        getField('target_epistemic_deltas', ['epistemic_deltas', 'target_deltas']) || '';
    const parsedDeltas: Array<Record<string, unknown>> = [];
    if (rawDeltasXml) {
        const deltaRegex = /<delta\s+([^>]*?)\/?>(?:<\/delta>)?/gi;
        let dMatch: RegExpExecArray | null;
        while ((dMatch = deltaRegex.exec(rawDeltasXml)) !== null) {
            const attrStr = dMatch[1];
            const getAttr = (attrName: string) => {
                const m = attrStr.match(new RegExp(`${attrName}=["']([^"']*)["']`, 'i'));
                return m ? m[1] : '';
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
    }

    if (parsedDeltas.length === 0 && Array.isArray(storyToUse.secret_vault)) {
        const currentScnNum = idx + 1;
        asArray<Record<string, unknown>>(storyToUse.secret_vault).forEach((sec) => {
            asArray<Record<string, unknown>>(sec.clue_schedule).forEach((clue) => {
                if (
                    Number(clue.sequence_number) === currentSeqNum &&
                    (Number(clue.scene_number || 1) === currentScnNum ||
                        (currentScnNum === 1 && !clue.scene_number))
                ) {
                    parsedDeltas.push({
                        holder: pov || 'Protagonist',
                        proposition_id: `prop_${asString(sec.id)}_truth`,
                        operation: 'ELEVATE_SUSPICION',
                        to_stance: 'SUSPECTS_TRUE',
                        to_confidence: 0.4,
                        trigger_clue:
                            asString(clue.behavioral_directive) ||
                            `Notice subtle hesitation regarding ${asString(sec.title)}`
                    });
                }
            });
            const revAnchor = asRecord(sec.reveal_anchor);
            if (
                Number(revAnchor.sequence_number || sec.reveal_target_sequence) ===
                    currentSeqNum &&
                (Number(revAnchor.scene_number || 1) === currentScnNum || currentScnNum === 1)
            ) {
                parsedDeltas.push({
                    holder: pov || 'Protagonist',
                    proposition_id: `prop_${asString(sec.id)}_truth`,
                    operation: 'ACQUIRE',
                    to_stance: 'BELIEVES_TRUE',
                    to_confidence: 0.95,
                    trigger_clue: `Major revelation of ${asString(sec.title)}`
                });
            }
        });
    }

    const rawDominantMode =
        getField('dominant_narrative_mode', [
            'dominant_mode',
            'narrative_mode',
            'narrative_style',
            'scene_narrative_style',
            'scene_mode',
            'mode',
            'style'
        ]) || '';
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
                    (mTitle &&
                        mTitle.toLowerCase() === rawDominantMode.trim().toLowerCase()) ||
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
                transition_jump: transitionJump,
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
                activation_contexts: activationContexts,
                target_epistemic_deltas: parsedDeltas,
                surface_activity: surfaceActivity,
                main_character_heart: mainCharacterHeart,
                other_character_heart: otherCharacterHeart,
                the_hinge_moment: theHingeMoment
            },
            idx,
            currentSeqNum,
            storyCast
        ) as SceneBlueprint & Record<string, unknown>
    );
}
