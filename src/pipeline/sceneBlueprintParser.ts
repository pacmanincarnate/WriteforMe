/**
 * @module pipeline/sceneBlueprintParser
 * Resilient multi-strategy scene blueprint parser: extracts scene blocks from
 * XML tags, alternate tags, DOM, or markdown sections, delegates per-block
 * normalization, then de-duplicates an all-baseline narrative-mode pass.
 */

import {
    inferNarrativeModeForScene,
    STRUCTURAL_MODALITIES,
    type NarrativeModeDefinition
} from '@/config';
import { parseSceneBlueprintBlock } from './sceneBlueprintBlockParser';
import type { CastMember, SceneBlueprint } from '@/types';
import { asArray, asRecord, type PipelineStory } from './context';

export interface ParseSceneBlueprintsInput {
    rawText: string;
    storyToUse: PipelineStory;
    seqIdx: number;
    currentSeqNum: number;
    allNarrativeModes: Record<string, NarrativeModeDefinition>;
}

export function parseSceneBlueprints(
    input: ParseSceneBlueprintsInput
): Array<SceneBlueprint & Record<string, unknown>> {
    const { rawText, storyToUse, seqIdx, currentSeqNum, allNarrativeModes } = input;

    if (!rawText || typeof rawText !== 'string') return [];
    const text = rawText.trim();
    const sceneBlocks: string[] = [];

    const sceneRegex = /<scene(?:\s+[^>]*)?>([\s\S]*?)<\/scene>/gi;
    let match: RegExpExecArray | null;
    while ((match = sceneRegex.exec(text)) !== null) {
        if (match[1] && match[1].trim()) sceneBlocks.push(match[1].trim());
    }

    if (sceneBlocks.length === 0) {
        const blueprintRegex = /<scene_blueprint(?:\s+[^>]*)?>([\s\S]*?)<\/scene_blueprint>/gi;
        while ((match = blueprintRegex.exec(text)) !== null) {
            if (match[1] && match[1].trim()) sceneBlocks.push(match[1].trim());
        }
    }

    if (sceneBlocks.length === 0) {
        const altRegex =
            /<(?:scene_plan|scene_dossier|chapter_scene)(?:\s+[^>]*)?>([\s\S]*?)<\/(?:scene_plan|scene_dossier|chapter_scene)>/gi;
        while ((match = altRegex.exec(text)) !== null) {
            if (match[1] && match[1].trim()) sceneBlocks.push(match[1].trim());
        }
    }

    if (sceneBlocks.length === 0 && typeof DOMParser !== 'undefined') {
        try {
            const parser = new DOMParser();
            const doc = parser.parseFromString(`<root>${text}</root>`, 'text/xml');
            const nodes = doc.querySelectorAll('scene, scene_blueprint, scene_plan, scene_dossier');
            if (nodes && nodes.length > 0) {
                nodes.forEach((n) => {
                    const inner = n.innerHTML || n.textContent;
                    if (inner && inner.trim()) sceneBlocks.push(inner.trim());
                });
            }
        } catch {
            // Ignore invalid partial XML
        }
    }

    if (sceneBlocks.length === 0) {
        const mdSections = text.split(
            /(?:^|\n)(?=(?:#{1,4}\s*(?:Scene|\d+[:.]|\bScene\b)|\*{2}Scene\s*\d+[:*]|\bScene\s+\d+[:.]))/i
        );
        for (const sec of mdSections) {
            const trimmed = sec.trim();
            if (
                trimmed.length > 60 &&
                (/title/i.test(trimmed) ||
                    /setting/i.test(trimmed) ||
                    /pov/i.test(trimmed) ||
                    /goal/i.test(trimmed) ||
                    /value_shift|emotional/i.test(trimmed) ||
                    /overview|atmosphere/i.test(trimmed))
            ) {
                sceneBlocks.push(trimmed);
            }
        }
    }

    if (sceneBlocks.length === 0) return [];

    const allModalities = Object.values(STRUCTURAL_MODALITIES).map((m) => m.name);
    const parsed: Array<SceneBlueprint & Record<string, unknown>> = [];
    const prevSeqScenes = asArray<Record<string, unknown>>(
        asRecord(storyToUse.scenes)[`${seqIdx - 1}`]
    );
    const storyCast = asArray<CastMember>(storyToUse.cast);

    const defaultLeadPov = String(
        storyCast.find((c) => c?.corner_role === 'MAIN_CHARACTER')?.name ||
            storyCast[0]?.name ||
            ''
    ).trim();
    const prevSeqLastPov = String(
        prevSeqScenes[prevSeqScenes.length - 1]?.pov_character || ''
    ).trim();

    for (let idx = 0; idx < sceneBlocks.length; idx++) {
        const sceneObj = parseSceneBlueprintBlock({
            block: sceneBlocks[idx],
            idx,
            seqIdx,
            currentSeqNum,
            storyToUse,
            allNarrativeModes,
            allModalities,
            prevModalityHand:
                idx > 0
                    ? parsed[idx - 1]?.modality_hand
                    : prevSeqScenes[prevSeqScenes.length - 1]?.modality_hand,
            storyCast
        });
        if (!String(sceneObj.pov_character || '').trim()) {
            const fallbackPov =
                (idx > 0 ? String(parsed[idx - 1]?.pov_character || '').trim() : '') ||
                prevSeqLastPov ||
                (Array.isArray(sceneObj.characters_present)
                    ? String(sceneObj.characters_present[0] || '').trim()
                    : '') ||
                defaultLeadPov;
            if (fallbackPov) {
                sceneObj.pov_character = fallbackPov;
            }
        }
        parsed.push(sceneObj);
    }

    if (
        parsed.length > 1 &&
        parsed.every((s) => s.dominant_narrative_mode === 'BASELINE_NEUTRAL')
    ) {
        const nonNeutralKeys = Object.keys(allNarrativeModes).filter(
            (k) => k !== 'BASELINE_NEUTRAL'
        );
        if (nonNeutralKeys.length > 0) {
            parsed.forEach((sc, i) => {
                if (i % 2 === 1) {
                    const inferred = inferNarrativeModeForScene(sc, allNarrativeModes);
                    if (inferred && inferred !== 'BASELINE_NEUTRAL') {
                        sc.dominant_narrative_mode = inferred;
                    } else {
                        sc.dominant_narrative_mode = nonNeutralKeys[i % nonNeutralKeys.length];
                    }
                }
            });
        }
    }

    return parsed;
}
