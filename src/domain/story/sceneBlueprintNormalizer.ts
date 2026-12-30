/**
 * @module domain/story/sceneBlueprintNormalizer
 * Canonical scene blueprint, sequence scenes, and beat normalizers.
 */

import type { BeatItem, CastMember, SceneBlueprint } from '@/types';
import { inferNarrativeModeForScene } from '@/config';
import { STOPWORDS, isSerializationPlaceholder, tokenMatch } from '@/utils';
import { parseLegacyDescriptionFields, parseValueShiftInput } from './sceneLegacyFormat';

export interface EpistemicDeltaEntry {
    holder: string;
    proposition_id: string;
    operation: string;
    to_stance: string;
    to_confidence: number;
    trigger_clue: string;
    [key: string]: unknown;
}

/**
 * Strips planner meta-references to numbered or adjacent sequences from scene exit fields
 * (e.g. "—the exact opening of Sequence 2.") without touching in-world uses of "sequence".
 */
export function stripMetaSequenceRefs(text: string): string {
    const raw = String(text || '').trim();
    if (!raw || !/\b(?:sequence\s+\d+|next\s+sequence|this\s+sequence)\b/i.test(raw)) return raw;
    const endedWithPeriod = /[.!?]["'”’)]?\s*$/.test(raw);
    const cleaned = raw
        // Parenthetical meta-note like "(opening of Sequence 2)"
        .replace(
            /\s*\([^)]*\b(?:(?:opening|start|end|closing|handoff|threshold|bridge|setup)\s+(?:of|for|to|into)|leading\s+(?:directly\s+)?into|setting\s+up|preparing\s+for)\s+(?:the\s+)?(?:next\s+sequence|sequence\s+\d+)\b[^)]*\)/gi,
            ''
        )
        // Em-dash / double-hyphen / comma / semicolon trailing clause mentioning Sequence N / next sequence
        .replace(
            /\s*(?:[—–]|--|[,;])\s*(?:the\s+)?(?:exact\s+)?(?:opening|start|beginning|first\s+beat|closing|end|threshold|handoff|bridge|setup|setup\s+beat|lead-?in)\s+(?:of|for|to|into)\s+(?:the\s+)?(?:next\s+sequence|sequence\s+\d+)\b[^.!?]*/gi,
            ''
        )
        .replace(
            /\s*(?:[—–]|--|[,;])\s*(?:(?:leading|heading|feeding|bridging|handing\s+off|cutting|transitioning|preparing)\s+(?:directly\s+|straight\s+|cleanly\s+)?(?:into|to|for)|setting\s+up)\s+(?:the\s+)?(?:next\s+sequence|sequence\s+\d+)\b[^.!?]*/gi,
            ''
        )
        .replace(
            /\s*,?\s*\bas\s+(?:the\s+)?(?:next\s+sequence|sequence\s+\d+)\s+(?:opens|begins|starts)\b[^.!?]*/gi,
            ''
        )
        .replace(/\s{2,}/g, ' ')
        .replace(/\s+([,.;:!?])/g, '$1')
        .replace(/[—–,;\s-]+$/g, '')
        .trim();
    if (!cleaned) return '';
    return endedWithPeriod && !/[.!?]["'”’)]?$/.test(cleaned) ? `${cleaned}.` : cleaned;
}

/** Normalizes a raw scene blueprint object into strict canonical fields, resolving cast references and mode. */
export function normalizeSceneBlueprint(
    rawScene: Record<string, unknown> = {},
    idx = 0,
    sequenceNumber = 1,
    storyCast: CastMember[] = []
): SceneBlueprint {
    const safeRaw = rawScene && typeof rawScene === 'object' ? rawScene : {};
    const {
        description: legacyDesc,
        hinge_moment: legacyHingeAlias,
        mc_heart: legacyMcHeartAlias,
        counterpart_heart: legacyOtherHeartAlias,
        micro_conflict: legacyMicroAlias,
        pacing_tempo: legacyTempoAlias,
        cast_names: legacyCastNames,
        ...restScene
    } = safeRaw;
    const legacy = parseLegacyDescriptionFields(legacyDesc);
    const sceneNum = `${sequenceNumber}.${idx + 1}`;
    const rawType = String(restScene.scene_type || restScene.type || '').toUpperCase();
    let sceneType: string;

    if (rawType.includes('REACTIVE') || rawType.includes('SEQUEL')) {
        sceneType = 'REACTIVE';
    } else if (rawType.includes('PROACTIVE') || rawType.includes('SCENE')) {
        sceneType = 'PROACTIVE';
    } else {
        sceneType = idx % 2 === 0 ? 'PROACTIVE' : 'REACTIVE';
    }

    const parseStrList = (val: unknown): string[] => {
        if (Array.isArray(val)) {
            return val
                .map((x) =>
                    typeof x === 'string'
                        ? x.trim()
                        : ((x as Record<string, unknown>)?.name || String(x || '')).toString().trim()
                )
                .filter((x) => Boolean(x) && !isSerializationPlaceholder(x));
        }
        if (typeof val === 'string') {
            return val
                .split(/[,;\n]+/)
                .map((s) => s.trim().replace(/^-\s*/, ''))
                .filter((x) => Boolean(x) && !isSerializationPlaceholder(x));
        }
        return [];
    };

    const containsPlaceholder = (val: unknown): boolean => {
        if (typeof val === 'string') {
            return val
                .split(/[,;\n]+/)
                .some((s) => isSerializationPlaceholder(s.replace(/^-\s*/, '').trim()));
        }
        if (Array.isArray(val)) {
            return val.some((x) =>
                isSerializationPlaceholder(
                    typeof x === 'string'
                        ? x
                        : String((x as Record<string, unknown>)?.name || x || '')
                )
            );
        }
        return false;
    };

    const resolveCast = () => {
        const castList = Array.isArray(storyCast) ? storyCast : [];
        const presNames = parseStrList(restScene.characters_present);
        const castNamesRaw = parseStrList(legacyCastNames);
        const rawIds = parseStrList(restScene.cast_ids);
        let rawNames = [...presNames, ...castNamesRaw];
        if (rawNames.length === 0 && rawIds.length > 0) {
            rawNames = rawIds.map((id) => {
                const found = castList.find(
                    (c) => c.id === id || c.name?.toLowerCase() === id.toLowerCase()
                );
                return found ? found.name : id;
            });
        }
        const hadCastPlaceholder =
            containsPlaceholder(legacyCastNames) ||
            containsPlaceholder(restScene.characters_present) ||
            containsPlaceholder(restScene.cast_ids);
        if (rawNames.length === 0 && hadCastPlaceholder) {
            if (
                typeof restScene.pov_character === 'string' &&
                restScene.pov_character.trim() &&
                !isSerializationPlaceholder(restScene.pov_character)
            ) {
                rawNames.push(restScene.pov_character.trim());
            }
            if (Array.isArray(restScene.target_epistemic_deltas)) {
                restScene.target_epistemic_deltas.forEach((rawDelta) => {
                    const d = rawDelta as Record<string, unknown> | null;
                    if (
                        typeof d?.holder === 'string' &&
                        d.holder.trim() &&
                        !isSerializationPlaceholder(d.holder)
                    ) {
                        rawNames.push(d.holder.trim());
                    }
                });
            }
            const searchText = [
                restScene.title,
                restScene.pov_character,
                restScene.scene_events,
                restScene.objective,
                restScene.goal,
                restScene.entrance_conditions,
                restScene.entrance_condition,
                restScene.exit_conditions,
                restScene.exit_condition,
                restScene.exit_hook,
                restScene.surface_activity,
                restScene.main_character_heart,
                restScene.other_character_heart,
                restScene.the_hinge_moment,
                restScene.atmospheric_overview,
                legacyDesc
            ]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();
            if (searchText && castList.length > 0) {
                castList.forEach((ch) => {
                    if (!ch || !ch.name) return;
                    const cName = String(ch.name).trim().toLowerCase();
                    const cAliases = (
                        Array.isArray(ch.aliases)
                            ? (ch.aliases as unknown[])
                            : Array.isArray(ch.details?.aliases)
                              ? (ch.details!.aliases as unknown[])
                              : []
                    )
                        .map((a) => String(a).trim().toLowerCase())
                        .filter(Boolean);
                    const parts = cName.split(/\s+/);
                    const matched =
                        tokenMatch(searchText, cName) ||
                        cAliases.some((a) => tokenMatch(searchText, a)) ||
                        parts.some(
                            (p) => p.length >= 2 && !STOPWORDS.has(p) && tokenMatch(searchText, p)
                        );
                    if (matched) rawNames.push(ch.name);
                });
            }
        }
        const seen = new Set<string>();
        const uniqueInputs: string[] = [];
        for (const item of rawNames) {
            const key = item.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                uniqueInputs.push(item);
            }
        }
        if (castList.length > 0) {
            const castIds: string[] = [];
            const castNames: string[] = [];
            uniqueInputs.forEach((entry) => {
                const found = castList.find(
                    (c) => c.id === entry || c.name?.toLowerCase() === entry.toLowerCase()
                );
                if (found) {
                    castIds.push(found.id || entry);
                    castNames.push(found.name);
                } else {
                    castIds.push(entry);
                    castNames.push(entry);
                }
            });
            return {
                cast_ids: [...castIds],
                characters_present: [...castNames]
            };
        }
        return {
            cast_ids: rawIds.length > 0 ? [...rawIds] : [...uniqueInputs],
            characters_present: [...uniqueInputs]
        };
    };

    const castFields = resolveCast();
    const canonicalObjective = String(
        restScene.objective || restScene.goal || legacy.objective || ''
    ).trim();
    const canonicalEvents = String(
        restScene.scene_events || legacy.scene_events || legacy._loose_text || restScene.summary || ''
    ).trim();
    const canonicalAtmos = String(
        restScene.atmospheric_overview ||
            (legacy.atmospheric_overview && !legacy.atmospheric_overview.endsWith('...')
                ? legacy.atmospheric_overview
                : '') ||
            legacy.atmospheric_overview ||
            ''
    ).trim();
    const parsedVS = parseValueShiftInput(restScene.value_shift || legacy.value_shift);
    const modalityHand = parseStrList(restScene.modality_hand);

    const normalizeDeltas = (rawDeltas: unknown): EpistemicDeltaEntry[] => {
        if (!Array.isArray(rawDeltas)) return [];
        return rawDeltas
            .map((d) => {
                if (typeof d === 'object' && d !== null) {
                    const rec = d as Record<string, unknown>;
                    const conf = parseFloat(String(rec.to_confidence));
                    return {
                        ...rec,
                        holder: String(rec.holder || rec.character || rec.char || '').trim(),
                        proposition_id: String(
                            rec.proposition_id || rec.proposition || rec.delta || ''
                        ).trim(),
                        operation: String(rec.operation || 'ELEVATE_SUSPICION').trim(),
                        to_stance: String(rec.to_stance || rec.status || 'SUSPECTS_TRUE').trim(),
                        to_confidence: Number.isFinite(conf) ? conf : 0.45,
                        trigger_clue: String(
                            rec.trigger_clue || rec.trigger || rec.change || ''
                        ).trim()
                    };
                }
                const txt = String(d || '').trim();
                const colonIdx = txt.indexOf(':');
                if (colonIdx > 0 && colonIdx < 40) {
                    return {
                        holder: txt.slice(0, colonIdx).trim(),
                        proposition_id: '',
                        operation: 'ELEVATE_SUSPICION',
                        to_stance: 'SUSPECTS_TRUE',
                        to_confidence: 0.45,
                        trigger_clue: txt.slice(colonIdx + 1).trim()
                    };
                }
                return {
                    holder: '',
                    proposition_id: '',
                    operation: 'ELEVATE_SUSPICION',
                    to_stance: 'SUSPECTS_TRUE',
                    to_confidence: 0.45,
                    trigger_clue: txt
                };
            })
            .filter((d) => Boolean(d.holder || d.proposition_id || d.trigger_clue));
    };

    const parseCommitmentList = (
        val: unknown
    ): Array<string | Record<string, unknown>> => {
        if (Array.isArray(val)) {
            return val
                .map((x): string | Record<string, unknown> | null => {
                    if (typeof x === 'string') {
                        const s = x.trim();
                        return s && !isSerializationPlaceholder(s) ? s : null;
                    }
                    if (typeof x === 'object' && x !== null) {
                        const obj = x as Record<string, unknown>;
                        const desc = String(obj.description || '').trim();
                        const terms = String(obj.exact_terms || '').trim();
                        const cons = String(obj.consequence || '').trim();
                        if (!desc && !terms && !cons) return null;
                        return {
                            ...obj,
                            description: desc,
                            exact_terms: terms,
                            consequence: cons
                        };
                    }
                    const s = String(x || '').trim();
                    return s && !isSerializationPlaceholder(s) ? s : null;
                })
                .filter((x): x is string | Record<string, unknown> => x !== null);
        }
        if (typeof val === 'string' && val.trim()) {
            return val
                .split(/\n+/)
                .map((s) => s.replace(/^[-*]\s*/, '').trim())
                .filter((x) => Boolean(x) && !isSerializationPlaceholder(x));
        }
        return [];
    };

    const rawActiveThreads = parseStrList(restScene.active_thread_ids);
    const rawThreadStorylines = Array.isArray(restScene.thread_storylines)
        ? (restScene.thread_storylines as Array<Record<string, unknown>>)
              .map((ts) => ({
                  thread_id: String(ts?.thread_id || '').trim(),
                  scene_storyline: String(ts?.scene_storyline || '').trim()
              }))
              .filter((ts) => Boolean(ts.thread_id))
        : [];
    const activeThreadIds =
        rawActiveThreads.length > 0
            ? rawActiveThreads
            : rawThreadStorylines.map((ts) => ts.thread_id);

    const rawRelChanges = Array.isArray(restScene.relationship_changes)
        ? restScene.relationship_changes.filter((rc) => rc && !isSerializationPlaceholder(rc))
        : [];
    const rawRelShifts = Array.isArray(restScene.relationship_shifts)
        ? restScene.relationship_shifts.filter((rc) => rc && !isSerializationPlaceholder(rc))
        : [];
    const relChanges =
        rawRelChanges.length > 0
            ? rawRelChanges
            : rawRelShifts.length > 0
              ? rawRelShifts
              : parseCommitmentList(restScene.relationship_changes || restScene.relationship_shifts);

    const rawPov = String(restScene.pov_character || legacy.pov_character || '').trim();
    const cleanPov = isSerializationPlaceholder(rawPov) ? '' : rawPov;

    const rawBridgeSnap = restScene.bridged_to_scene_snapshot as Record<string, unknown> | undefined;
    const sanitizedBridgeSnapshot =
        rawBridgeSnap && typeof rawBridgeSnap === 'object'
            ? (() => {
                  const { cast_names: _snapCastNames, ...restSnap } = rawBridgeSnap;
                  const snapPres = parseStrList(rawBridgeSnap.characters_present);
                  return {
                      ...restSnap,
                      characters_present: snapPres.length > 0 ? snapPres : parseStrList(_snapCastNames)
                  };
              })()
            : rawBridgeSnap;

    const normalized: SceneBlueprint = {
        ...restScene,
        id: (restScene.id as string | undefined) || sceneNum,
        number: (restScene.number as string | number | undefined) || sceneNum,
        title: String(restScene.title || `Scene ${idx + 1}`).trim(),
        scene_type: sceneType,
        pov_character: cleanPov,
        setting: String(restScene.setting || legacy.setting || '').trim(),
        transition_jump: String(restScene.transition_jump || legacy.transition_jump || '').trim(),
        objective: canonicalObjective,
        goal: canonicalObjective,
        scene_events: canonicalEvents,
        value_shift: parsedVS,
        exit_hook: stripMetaSequenceRefs(String(restScene.exit_hook || legacy.exit_hook || '').trim()),
        surface_activity: String(restScene.surface_activity || legacy.surface_activity || '').trim(),
        the_hinge_moment: String(
            restScene.the_hinge_moment || legacyHingeAlias || legacy.the_hinge_moment || ''
        ).trim(),
        main_character_heart: String(restScene.main_character_heart || legacyMcHeartAlias || '').trim(),
        other_character_heart: String(
            restScene.other_character_heart || legacyOtherHeartAlias || ''
        ).trim(),
        atmospheric_overview: canonicalAtmos,
        entrance_conditions: String(
            restScene.entrance_conditions ||
                restScene.entrance_condition ||
                legacy.entrance_conditions ||
                ''
        ).trim(),
        exit_conditions: stripMetaSequenceRefs(
            String(
                restScene.exit_conditions || restScene.exit_condition || legacy.exit_conditions || ''
            ).trim()
        ),
        micro_conflict_and_tactic: String(
            restScene.micro_conflict_and_tactic || legacyMicroAlias || ''
        ).trim(),
        sensory_palette: String(restScene.sensory_palette || '').trim(),
        scene_pacing_tempo: String(restScene.scene_pacing_tempo || legacyTempoAlias || '').trim(),
        character_voice_directives: String(restScene.character_voice_directives || '').trim(),
        modality_hand: modalityHand,
        characters_present: castFields.characters_present,
        cast_ids: castFields.cast_ids,
        epistemic_friction_level: String(restScene.epistemic_friction_level || '').trim(),
        target_epistemic_deltas: normalizeDeltas(restScene.target_epistemic_deltas),
        plot_commitments: parseCommitmentList(
            restScene.plot_commitments ?? restScene.story_commitments
        ),
        active_thread_ids: activeThreadIds,
        thread_storylines: rawThreadStorylines,
        thread_weaving_notes: String(
            restScene.thread_weaving_notes || restScene.thread_collision || ''
        ).trim(),
        relationship_changes: [...relChanges],
        relationship_shifts: [...relChanges],
        ...(sanitizedBridgeSnapshot !== undefined
            ? { bridged_to_scene_snapshot: sanitizedBridgeSnapshot }
            : {}),
        ...(typeof restScene.transition_from_prev === 'string' && restScene.transition_from_prev.trim()
            ? { transition_from_prev: restScene.transition_from_prev.trim() }
            : {}),
        ...(typeof restScene.setting_id === 'string' && restScene.setting_id.trim()
            ? { setting_id: restScene.setting_id.trim() }
            : {}),
        ...(restScene.timeline_mode === 'linear' ||
        restScene.timeline_mode === 'flashback' ||
        restScene.timeline_mode === 'parallel'
            ? { timeline_mode: restScene.timeline_mode }
            : {}),
        ...(Array.isArray(restScene.fact_requests) && restScene.fact_requests.length > 0
            ? { fact_requests: restScene.fact_requests as SceneBlueprint['fact_requests'] }
            : {}),
        user_edited: Boolean(restScene.user_edited),
        is_bridge_scene: Boolean(restScene.is_bridge_scene)
    };

    normalized.dominant_narrative_mode =
        normalized.dominant_narrative_mode || inferNarrativeModeForScene(normalized);
    return normalized;
}

/** Normalizes every scene blueprint in a sequence array. */
export function normalizeScenesForSequence(
    rawScenes: unknown,
    sequenceNumber = 1,
    storyCast: CastMember[] = []
): SceneBlueprint[] {
    const scenes = Array.isArray(rawScenes) ? rawScenes : [];
    return scenes.map((scene, idx) =>
        normalizeSceneBlueprint((scene as Record<string, unknown>) || {}, idx, sequenceNumber, storyCast)
    );
}

/** Normalizes beats for a scene. */
export function normalizeBeatsForScene(rawBeats: unknown, sceneNumber = '1.1'): BeatItem[] {
    const beats = Array.isArray(rawBeats) ? rawBeats : [];
    return beats.map((rawBeat, idx) => {
        const beat = (rawBeat && typeof rawBeat === 'object' ? rawBeat : {}) as Record<string, unknown>;
        const beatId = `${sceneNumber}.b${idx + 1}`;
        return {
            ...beat,
            id: String(beat.id || beatId),
            scene_id: String(beat.scene_id || sceneNumber),
            action: String(beat.action || beat.char_A_action || 'Physical action unfolds.'),
            reaction: String(beat.reaction || beat.char_B_reaction || 'Immediate reaction follows.'),
            beat_type: beat.beat_type ? String(beat.beat_type).toUpperCase().trim() : 'DRAMATIC',
            initiator: String(beat.initiator || ''),
            reactor: String(beat.reactor || ''),
            participants: String(beat.participants || ''),
            anchor: String(beat.anchor || '—')
        };
    });
}
