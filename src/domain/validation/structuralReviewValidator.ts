/**
 * @module domain/validation/structuralReviewValidator
 * Structural output validators for Story Arc, Act, Sequence, Scene, and Writing Agents.
 */

import type { CastMember, Story } from '@/types';
import type { SlopConfig } from '@/types/slop';
import {
    ensureCharacter,
    formActCount,
    formOf,
    formSequenceCount,
    resolveCharacter,
    sequenceBatchOf
} from '@/domain/story';
import { validateWritingAgentOutput } from './writingOutputValidator';

export interface StructuralValidationResult {
    valid: boolean;
    errors: string[];
    warnings: string[];
}

export interface ValidationContext {
    concept?: string;
    cast?: CastMember[];
    length_floor?: number | null;
    generation_ranges?: {
        scenes_per_sequence?: { min?: number };
    };
    writing_mode?: string;
    characters_present?: unknown;
    activeCast?: unknown;
    targetPacingMode?: string;
    slopConfig?: Partial<SlopConfig> & { enableSlopAudit?: boolean };
    bannedPhrases?: string[];
    story?: Partial<Story> | null;
    [key: string]: unknown;
}

/** Validates structural agent outputs and emits blocking errors plus non-blocking advisories. */
export function validateStructuralOutput(
    tierName: string,
    parsedData: unknown,
    context: ValidationContext = {}
): StructuralValidationResult {
    if (!parsedData || (typeof parsedData !== 'object' && typeof parsedData !== 'string')) {
        return {
            valid: false,
            errors: [`${tierName}: Parsed data is null or non-object`],
            warnings: []
        };
    }
    const dataObj: Record<string, unknown> =
        typeof parsedData === 'string'
            ? { prose: parsedData }
            : (parsedData as Record<string, unknown>);

    const errors: string[] = [];
    const warnings: string[] = [];

    if (tierName === 'Story Arc Agent') {
        const thematicArg = String(dataObj.core_thematic_argument || '');
        if (!thematicArg || thematicArg.trim().length === 0) {
            errors.push('Story Arc Agent: Missing core thematic argument');
        }
        if (!dataObj.starting_value_state || !dataObj.ending_value_state) {
            errors.push('Story Arc Agent: Must establish starting and ending value states');
        }
        const threads = (dataObj.threads || dataObj.narrative_threads || []) as Array<
            Record<string, unknown>
        >;
        if (!Array.isArray(threads) || threads.length < 2) {
            if (dataObj.inciting_incident || dataObj.core_thematic_argument || context.concept) {
                const repaired = [
                    {
                        id: 'T1',
                        name: 'Main Plot Thread (A-Story)',
                        description: dataObj.inciting_incident
                            ? `External conflict sparked by: ${dataObj.inciting_incident}`
                            : 'The core external conflict driving the narrative forward.'
                    },
                    {
                        id: 'T2',
                        name: 'Relationship / Thematic Mirror (B-Story)',
                        description: dataObj.core_thematic_argument
                            ? `Relationship dynamic testing: "${dataObj.core_thematic_argument}"`
                            : 'Subplot mirroring and testing the central thematic argument.'
                    },
                    {
                        id: 'T3',
                        name: 'Internal Arc (C-Story)',
                        description:
                            dataObj.starting_value_state && dataObj.ending_value_state
                                ? `Protagonist shift from "${dataObj.starting_value_state}" to "${dataObj.ending_value_state}"`
                                : "The protagonist's internal emotional transformation."
                    }
                ];
                dataObj.threads = repaired;
                warnings.push('Story Arc Agent: Synthesized missing narrative threads from story context.');
            } else {
                errors.push(
                    `Story Arc Agent: Must generate at least 2 narrative threads (got ${Array.isArray(threads) ? threads.length : 0})`
                );
            }
        }
        const charArcs = (dataObj.character_arcs || []) as Array<Record<string, unknown>>;
        if (!Array.isArray(charArcs) || charArcs.length === 0) {
            if (context.cast && context.cast.length > 0) {
                dataObj.character_arcs = context.cast.map((c, i) => ({
                    char_id: c.name || `C${i + 1}`,
                    description: `${c.name || 'Protagonist'} faces their core flaw (${c.core_flaw || 'blind devotion'}) and pursues desire (${c.core_desire || 'redemption'}).`,
                    lie_believed: c.core_flaw || 'They must control everything alone',
                    truth_needed: c.core_desire
                        ? `True strength comes through ${c.core_desire}`
                        : 'Vulnerability is essential for growth',
                    arc_catalyst: dataObj.inciting_incident || 'The catalytic disruption'
                }));
                warnings.push('Story Arc Agent: Synthesized missing character arcs from cast roster.');
            } else {
                errors.push('Story Arc Agent: Must generate character arcs for starting cast');
            }
        }
    } else if (tierName === 'Act Agent' || tierName === 'Act Planner') {
        const acts = (
            Array.isArray(dataObj.acts) ? dataObj.acts : Array.isArray(parsedData) ? parsedData : []
        ) as Array<Record<string, unknown>>;
        const actsWanted = formActCount(formOf(context.story || context));
        if (!Array.isArray(acts) || acts.length < actsWanted) {
            errors.push(
                `Act Agent: Must generate at least ${actsWanted} acts (got ${Array.isArray(acts) ? acts.length : 0})`
            );
        }
        for (const act of acts) {
            const desc = String(act.description || act.act_mandate || act.summary || '');
            if (desc.length < 50) {
                errors.push(
                    `Act Agent: Act ${act.number || '?'} mandate too short (${desc.length} chars, min 50 required)`
                );
            }
        }
    } else if (tierName === 'Sequence Agent') {
        const seqs = (
            Array.isArray(dataObj.sequences)
                ? dataObj.sequences
                : Array.isArray(parsedData)
                  ? parsedData
                  : []
        ) as unknown[];
        const form = formOf(context.story || context);
        const batch = sequenceBatchOf(context.story || context);
        const seqsWanted = batch ? batch.to - batch.from + 1 : formSequenceCount(form);
        if (!Array.isArray(seqs) || seqs.length !== seqsWanted) {
            const scope = batch
                ? `for Sequences ${batch.from} to ${batch.to}`
                : `across ${formActCount(form)} acts`;
            errors.push(
                `Sequence Agent: Exactly ${seqsWanted} sequences required ${scope} (got ${seqs.length || 0})`
            );
        }
    } else if (tierName === 'Scene Agent' || tierName === 'Scene Roster Agent') {
        const scenes = (
            Array.isArray(dataObj.scenes)
                ? dataObj.scenes
                : Array.isArray(parsedData)
                  ? parsedData
                  : []
        ) as Array<Record<string, unknown>>;
        const minScenes =
            context.length_floor !== undefined && context.length_floor !== null
                ? context.length_floor
                : context.generation_ranges && context.generation_ranges.scenes_per_sequence
                  ? context.generation_ranges.scenes_per_sequence.min || 3
                  : 3;
        if (!Array.isArray(scenes) || scenes.length < minScenes) {
            errors.push(
                `${tierName}: Generated ${scenes.length || 0} scenes (minimum ${minScenes} required)`
            );
        }

        const validCast = new Set<string>();
        const validCastNames: string[] = [];
        (context.cast || []).forEach((c) => {
            if (c.id) validCast.add(String(c.id).trim().toLowerCase());
            if (c.name) {
                const nameStr = String(c.name).trim().toLowerCase();
                validCast.add(nameStr);
                validCastNames.push(nameStr);
                const parts = nameStr.split(/\s+/);
                if (parts.length > 1 && parts[0].length >= 2) {
                    validCast.add(parts[0]);
                }
            }
        });

        scenes.forEach((sc) => {
            const briefs = (sc.new_character_briefs || []) as CastMember[];
            briefs.forEach((cb) => {
                if (cb.id) validCast.add(String(cb.id).trim().toLowerCase());
                if (cb.name) {
                    const nameStr = String(cb.name).trim().toLowerCase();
                    validCast.add(nameStr);
                    validCastNames.push(nameStr);
                    const parts = nameStr.split(/\s+/);
                    if (parts.length > 1 && parts[0].length >= 2) {
                        validCast.add(parts[0]);
                    }
                }
            });
        });

        for (let i = 0; i < scenes.length; i++) {
            const sc = scenes[i];
            const valShift = sc.value_shift as { start_state?: string; end_state?: string } | undefined;
            const rawType = String(sc.scene_type || sc.type || '').toUpperCase();
            if (
                tierName === 'Scene Agent' &&
                (!valShift || !valShift.start_state || !valShift.end_state)
            ) {
                errors.push(`${tierName}: Scene ${sc.number || i + 1} has missing value shift`);
            } else if (
                valShift &&
                valShift.start_state &&
                valShift.start_state === valShift.end_state
            ) {
                if (!rawType.includes('SEQUEL') && !rawType.includes('REACTIVE')) {
                    errors.push(`${tierName}: Scene ${sc.number || i + 1} has flat value shift`);
                }
            }
            if (
                !rawType ||
                (!rawType.includes('PROACTIVE') &&
                    !rawType.includes('REACTIVE') &&
                    !rawType.includes('SCENE') &&
                    !rawType.includes('SEQUEL'))
            ) {
                errors.push(
                    `${tierName}: Scene ${sc.number || i + 1} missing valid scene_type (PROACTIVE/REACTIVE)`
                );
            }
            const presentList = (
                Array.isArray(sc.characters_present) && sc.characters_present.length
                    ? sc.characters_present
                    : sc.cast_ids || []
            ) as unknown[];
            if (validCast.size > 0 && Array.isArray(presentList)) {
                const allCastForValidation: CastMember[] = [...(context.cast || [])];
                ((sc.new_character_briefs || []) as CastMember[]).forEach((cb) =>
                    allCastForValidation.push(cb)
                );

                for (const cid of presentList) {
                    const cleanCid = String(cid || '').trim();
                    if (!cleanCid) continue;
                    const cleanCidLower = cleanCid.toLowerCase();

                    const resolved = resolveCharacter(cleanCid, allCastForValidation);
                    const inSet = validCast.has(cleanCidLower);
                    const matchedPartial = validCastNames.some(
                        (name) => name.includes(cleanCidLower) || cleanCidLower.includes(name)
                    );

                    if (!resolved && !inSet && !matchedPartial) {
                        if (
                            cleanCid.length >= 2 &&
                            !cleanCid.startsWith('null') &&
                            !cleanCid.startsWith('undefined')
                        ) {
                            const newChar = ensureCharacter(
                                cleanCid,
                                context.cast || allCastForValidation
                            );
                            if (newChar) {
                                allCastForValidation.push(newChar);
                                validCast.add(cleanCidLower);
                                validCastNames.push(cleanCidLower);
                                continue;
                            }
                        }
                        errors.push(
                            `${tierName}: Scene ${sc.number || i + 1} references unknown character "${cid}"`
                        );
                    }
                }
            }
        }

        let consecutiveSolo = 0;
        for (let i = 0; i < scenes.length; i++) {
            const sc = scenes[i];
            const presentList = (
                Array.isArray(sc.characters_present) && sc.characters_present.length
                    ? sc.characters_present
                    : sc.cast_ids || []
            ) as unknown[];
            if (presentList.length <= 1) {
                consecutiveSolo++;
                if (consecutiveSolo > 2) {
                    errors.push(
                        `${tierName}: Protagonist is isolated for more than two consecutive scenes (Scene ${sc.number || i + 1} is the ${consecutiveSolo}th consecutive solo scene). You must create an opportunity for character interaction at least every two scenes.`
                    );
                }
            } else {
                consecutiveSolo = 0;
            }
        }
    } else if (tierName === 'Writing Agent') {
        validateWritingAgentOutput(dataObj, parsedData, context, errors, warnings);
    }

    return {
        valid: errors.length === 0,
        errors,
        warnings
    };
}

/** Finds proactive scenes whose start and end value shifts fail to change polarity or state. */
export function findFlatValueShiftScenes(
    scenes: Array<Record<string, unknown>>
): Array<{ index: number; scene: Record<string, unknown>; reason: string }> {
    const defective: Array<{ index: number; scene: Record<string, unknown>; reason: string }> = [];
    for (let i = 0; i < scenes.length; i++) {
        const sc = scenes[i];
        const valShift = sc.value_shift as { start_state?: string; end_state?: string } | undefined;
        const rawType = String(sc.scene_type || sc.type || '').toUpperCase();

        if (
            valShift &&
            valShift.start_state &&
            valShift.end_state &&
            valShift.start_state === valShift.end_state
        ) {
            if (!rawType.includes('SEQUEL') && !rawType.includes('REACTIVE')) {
                defective.push({
                    index: i,
                    scene: sc,
                    reason: `Flat value shift (${valShift.start_state}) in non-transitionary scene`
                });
            }
        }
    }
    return defective;
}
