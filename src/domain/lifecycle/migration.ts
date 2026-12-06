/**
 * @module domain/lifecycle/migration
 * Legacy chapter-to-sequence story migration and schema/voice/blueprint hydration pass.
 */

import type { Act, CastMember, Sequence, Story, StoryMemory, StoryMemorySceneEntry } from '@/types';
import { consolidateCastMember, isCastFieldLocked } from '@/domain/cast';
import { moveSheetOutOfInterview } from '@/domain/imports';
import type { AudioStoryLike } from '@/domain/audio';
import {
    classifyFactPersistence,
    createEmptyStoryMemory,
    ensureEpistemicGraph,
    ensureStoryMemory,
    sanitizeScenePlotDelta,
    type ContinuityStoryState
} from '@/domain/continuity';
import {
    findCastMember,
    normalizeEntityId,
    resolveRelationshipEndpoints
} from '@/domain/continuity/entityIds';
import {
    defaultSequenceFunction,
    formOf,
    formSequenceCount,
    normalizeIntentionalOverrides,
    normalizeSceneBlueprint,
    normalizeSequences,
    parseActNumber
} from '@/domain/story';
import { repairCharacterStates } from '@/domain/continuity/characterStates';
import { migrateLoreTitles } from '@/domain/lore';
import { normalizeSerialFields } from '@/domain/serial/story';
import { normalizeSeriesFields } from '@/domain/series/plan';
import {
    extractPersonalizedReferenceTextFromInterview,
    getDeterministicVoiceSeed,
    isLegacyInterviewSample,
    spokenSample,
    getVoiceDescriptionForCharacter,
    isValidQwenVoiceProfile,
    sanitizeVoiceReferenceText,
    synthesizeVoiceDesignProfile
} from '@/domain/audio';

export interface MigrationCastMember extends CastMember {
    user_edited_cadence?: boolean;
    user_edited_reference_text?: boolean;
    reference_text?: string;
    voice_seed?: number;
    vocal_cadence?: string;
    interview_psychology?: string;
    deep_profile?: string;
    canonical_interview_voice?: string;
    details?: {
        deep_profile?: string;
        goals?: string;
        [key: string]: unknown;
    };
}

export interface LegacyChapterInput {
    title?: string;
    sequence_function?: string;
    dramatic_question?: string;
    tactical_question?: string;
    description?: string;
    chapter_objective?: string;
    sequence_objective?: string;
    threads_advanced?: unknown[];
    characters_in_focus?: unknown[];
    chapter_climax?: string;
    sequence_climax?: string;
    ending_hook?: string;
}

export interface MigratedStory extends Partial<Omit<Story, 'scenes' | 'beats' | 'prose' | 'cast' | 'lore' | 'sequences'>> {
    chapters?: Record<string, LegacyChapterInput[]> | LegacyChapterInput[][];
    continuity_ledger?: Array<Record<string, unknown>>;
    knowledge_graph?: { nodes: unknown[]; edges: unknown[] };
    event_log?: unknown[];
    lore?: Array<Record<string, unknown>>;
    sequences?: Sequence[];
    acts?: Act[];
    scenes?: Record<string, unknown>;
    beats?: Record<string, unknown>;
    prose?: Record<string, unknown>;
    cast?: MigrationCastMember[];
    user_edited?: Record<string, boolean | undefined>;
    narrator_vocal_cadence?: string;
    narrator_voice_seed?: number;
    character_states?: Record<string, Record<string, unknown>>;
    target_word_count?: number;
    book_type?: string;
    length_control?: Record<string, unknown>;
    generation_ranges?: {
        scenes_per_sequence?: { min: number; max: number; justification: string };
        [key: string]: unknown;
    };
    story_so_far?: string;
    story_memory?: StoryMemory;
    slop_allowlist?: string[];
    editorial_harness?: {
        customConstitutionOverrides?: unknown;
        constitution?: {
            intentionalOverrides?: unknown;
            [key: string]: unknown;
        };
        novelignore?: unknown;
        [key: string]: unknown;
    } | null;
    [key: string]: unknown;
}

/** Migrates legacy chaptered or partial stories into the normalized sequence schema and voice profiles. */
export function migrateStoryToSequences<TStory>(storyData: TStory): TStory {
    if (!storyData || typeof storyData !== 'object') return storyData;
    const story = { ...(storyData as unknown as MigratedStory) };

    // 1. Fold legacy `characters` -> `cast` and delete `characters`
    if (Array.isArray((story as Record<string, unknown>).characters)) {
        if (!Array.isArray(story.cast) || story.cast.length === 0) {
            story.cast = (story as Record<string, unknown>).characters as MigrationCastMember[];
        }
        delete (story as Record<string, unknown>).characters;
    }

    // 2. Consolidate cast members & migrate lock keys
    const nextUserEdited: Record<string, boolean> = {};
    if (story.user_edited && typeof story.user_edited === 'object') {
        for (const [k, v] of Object.entries(story.user_edited)) {
            if (v) nextUserEdited[k] = true;
        }
    }
    if (Array.isArray(story.cast)) {
        story.cast = story.cast.map((member, idx) =>
            consolidateCastMember(
                moveSheetOutOfInterview(member) as Record<string, unknown>,
                idx,
                nextUserEdited
            ) as MigrationCastMember
        );
    }
    const { nameRemap, idRemap } = deduplicateAliasCastMembers(story);
    if (Object.keys(nextUserEdited).length > 0 || story.user_edited) {
        story.user_edited = nextUserEdited;
    }

    cleanupLegacyRelationships(story);

    // 3. Fold legacy `narrator_voice_profile` -> `narrator_vocal_cadence`
    const legacyNarratorVoice = (story as Record<string, unknown>).narrator_voice_profile;
    if (typeof legacyNarratorVoice === 'string' && legacyNarratorVoice.trim() && !story.narrator_vocal_cadence) {
        story.narrator_vocal_cadence = legacyNarratorVoice.trim();
    }
    delete (story as Record<string, unknown>).narrator_voice_profile;

    story.continuity_ledger = Array.isArray(story.continuity_ledger)
        ? story.continuity_ledger.map((entry) => {
              if (!entry || typeof entry !== 'object') return entry;
              const existingPersistence =
                  typeof entry.persistence === 'string' ? entry.persistence.trim() : '';
              if (existingPersistence) return entry;
              const hasFactFields =
                  entry.category !== undefined ||
                  entry.key !== undefined ||
                  entry.subject !== undefined ||
                  entry.name !== undefined ||
                  entry.detail !== undefined ||
                  entry.value !== undefined ||
                  entry.fact !== undefined ||
                  entry.description !== undefined;
              if (!hasFactFields) return entry;
              const category = String(entry.category || 'Fact');
              const key = String(entry.key || entry.subject || entry.name || 'Fact');
              const detail = String(
                  entry.detail || entry.value || entry.fact || entry.description || ''
              );
              return {
                  ...entry,
                  persistence: classifyFactPersistence(category, key, detail)
              };
          })
        : [];
    if (Array.isArray(story.lore)) {
        story.lore = migrateLoreTitles(story.lore);
    }

    const oldChapters = story.chapters;
    const newSequences: Sequence[] = [];
    const newScenes: Record<string, Array<Record<string, unknown>>> = {};
    const newBeats: Record<string, unknown> = {};
    const newProse: Record<string, unknown> = {};

    let seqCounter = 1;

    if (
        oldChapters &&
        typeof oldChapters === 'object' &&
        (!Array.isArray(story.sequences) || story.sequences.length === 0)
    ) {
        const chaptersRecord = oldChapters as Record<string, LegacyChapterInput[]>;
        const actKeys = Array.isArray(oldChapters)
            ? Object.keys(oldChapters)
            : Object.keys(oldChapters).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));

        actKeys.forEach((actKey) => {
            const actIdx = parseInt(actKey, 10);
            const chaptersInAct = Array.isArray(chaptersRecord[actKey])
                ? chaptersRecord[actKey]
                : [];
            const parentAct = actIdx + 1;

            chaptersInAct.forEach((chap, chapIdx) => {
                const seqIdx = newSequences.length;
                const seqNumber = seqCounter++;
                const legacyForm = formOf(story);
                const defaultFunc = defaultSequenceFunction((seqIdx % formSequenceCount(legacyForm)) + 1, legacyForm);

                newSequences.push({
                    number: seqNumber,
                    parent_act: parentAct,
                    title: chap.title || `Sequence ${seqNumber}`,
                    sequence_function: chap.sequence_function || defaultFunc,
                    dramatic_question:
                        chap.dramatic_question ||
                        chap.tactical_question ||
                        `Will the protagonist achieve their objective in ${chap.title || `Sequence ${seqNumber}`}?`,
                    tactical_question:
                        chap.dramatic_question ||
                        chap.tactical_question ||
                        `Will the protagonist achieve their objective in ${chap.title || `Sequence ${seqNumber}`}?`,
                    description: chap.description || '',
                    sequence_objective: chap.chapter_objective || chap.sequence_objective || '',
                    threads_advanced: chap.threads_advanced || [],
                    characters_in_focus: chap.characters_in_focus || [],
                    sequence_climax: chap.chapter_climax || chap.sequence_climax || '',
                    ending_hook: chap.ending_hook || ''
                });

                const oldSceneKey = `${actIdx}-${chapIdx}`;
                const rawSceneList = story.scenes?.[oldSceneKey];
                const chapScenes = Array.isArray(rawSceneList)
                    ? (rawSceneList as Array<Record<string, unknown>>)
                    : [];
                newScenes[`${seqIdx}`] = chapScenes.map((s, sIdx) => {
                    const sceneCopy = normalizeSceneBlueprint(
                        {
                            ...s,
                            id: `${seqNumber}.${sIdx + 1}`,
                            number: `${seqNumber}.${sIdx + 1}`,
                            scene_type: s?.scene_type || (sIdx % 2 === 0 ? 'PROACTIVE' : 'REACTIVE'),
                            transition_jump:
                                s?.transition_jump ||
                                (sIdx === 0
                                    ? 'Sequence opening'
                                    : 'Seamless temporal/spatial continuation')
                        },
                        sIdx,
                        seqNumber,
                        story.cast || []
                    ) as Record<string, unknown>;
                    sceneCopy.id = `${seqNumber}.${sIdx + 1}`;
                    sceneCopy.number = sceneCopy.id;
                    return sceneCopy;
                });

                chapScenes.forEach((_, sIdx) => {
                    const oldBeatKey = `${actIdx}-${chapIdx}-${sIdx}`;
                    const newBeatKey = `${seqIdx}-${sIdx}`;
                    const oldBeat = story.beats?.[oldBeatKey];
                    if (oldBeat) {
                        newBeats[newBeatKey] = Array.isArray(oldBeat)
                            ? oldBeat
                            : ((oldBeat as { beats?: unknown[] })?.beats || []);
                    }
                    if (story.prose?.[oldBeatKey]) {
                        newProse[newBeatKey] = story.prose[oldBeatKey];
                    }
                });
            });
        });

        story.sequences = newSequences;
        delete story.chapters;
        story.scenes = { ...(story.scenes || {}), ...newScenes };
        story.beats = { ...(story.beats || {}), ...newBeats };
        story.prose = { ...(story.prose || {}), ...newProse };
    }

    if (Array.isArray(story.sequences) && story.sequences.length > 0) {
        story.sequences = normalizeSequences(story.sequences, formOf(story)) as Sequence[];
        story.sequences.forEach((seq, seqIdx) => {
            if (Array.isArray(seq.scenes)) {
                seq.scenes = seq.scenes.map((sc, scIdx) =>
                    normalizeSceneBlueprint(
                        (sc as Record<string, unknown>) || {},
                        scIdx,
                        Number(seq.number) || seqIdx + 1,
                        story.cast || []
                    )
                );
            }
        });
    }

    if (Array.isArray((story as Record<string, unknown>).bridge_scenes)) {
        (story as Record<string, unknown>).bridge_scenes = (
            (story as Record<string, unknown>).bridge_scenes as Array<Record<string, unknown>>
        ).map((bs, idx) =>
            normalizeSceneBlueprint(bs || {}, idx, 1, story.cast || [])
        );
    }

    if (Array.isArray(story.acts) && story.acts.length > 0) {
        story.acts = story.acts.map((act, i) => ({
            ...act,
            number: parseActNumber(act.number != null ? act.number : i + 1, i + 1)
        }));
    } else if (Array.isArray(story.sequences) && story.sequences.length > 0) {
        story.acts = [
            {
                number: 1,
                title: 'Act I: Setup & Departure',
                description:
                    'The exposition, inciting incident, and the protagonist taking up the dramatic question.'
            },
            {
                number: 2,
                title: 'Act II: Confrontation & Midpoint',
                description:
                    'Rising stakes, trials, the major midpoint reversal, and the dark night of the soul.'
            },
            {
                number: 3,
                title: 'Act III: Climax & Resolution',
                description:
                    'The final confrontation, highest tension, resolution of main tension, and aftermath.'
            }
        ];
    }

    if (story.beats && typeof story.beats === 'object') {
        const beatsMap = story.beats;
        Object.keys(beatsMap).forEach((key) => {
            const val = beatsMap[key];
            if (!Array.isArray(val)) {
                if (val && typeof val === 'object' && Array.isArray((val as { beats?: unknown[] }).beats)) {
                    beatsMap[key] = (val as { beats: unknown[] }).beats;
                } else if (val && typeof val === 'object') {
                    beatsMap[key] = Object.values(val as Record<string, unknown>).filter(
                        (v) => typeof v === 'object'
                    );
                } else {
                    beatsMap[key] = [];
                }
            }
        });
    } else {
        story.beats = {};
    }

    if (story.scenes && typeof story.scenes === 'object') {
        const scenesMap = story.scenes;
        Object.keys(scenesMap).forEach((key) => {
            const rawVal = scenesMap[key];
            let arr: unknown[];
            if (Array.isArray(rawVal)) {
                arr = rawVal;
            } else if (
                rawVal &&
                typeof rawVal === 'object' &&
                Array.isArray((rawVal as { scenes?: unknown[] }).scenes)
            ) {
                arr = (rawVal as { scenes: unknown[] }).scenes;
            } else if (rawVal && typeof rawVal === 'object') {
                arr = Object.values(rawVal as Record<string, unknown>).filter(
                    (v) => typeof v === 'object'
                );
            } else {
                arr = [];
            }

            const seqIdx = parseInt(key, 10);
            const seqNum =
                (!isNaN(seqIdx) && Number(story.sequences?.[seqIdx]?.number)) ||
                (!isNaN(seqIdx) ? seqIdx + 1 : 1);
            scenesMap[key] = arr
                .filter((sc): sc is Record<string, unknown> => Boolean(sc && typeof sc === 'object'))
                .map((sc, idx) => {
                    const normalized = normalizeSceneBlueprint(
                        sc,
                        idx,
                        seqNum,
                        story.cast || []
                    ) as Record<string, unknown>;
                    normalized.id = `${seqNum}.${idx + 1}`;
                    normalized.number = `${seqNum}.${idx + 1}`;
                    return normalized;
                });
        });
    } else {
        story.scenes = {};
    }

    remapSceneCharactersPresent(story, nameRemap);
    remapEpistemicGraphReferences(story, idRemap);

    const audioStory = story as unknown as AudioStoryLike;
    const isUserEditedNarrator = Boolean(story.user_edited?.narrator_vocal_cadence);
    if (
        !story.narrator_vocal_cadence ||
        (!isUserEditedNarrator && !isValidQwenVoiceProfile(story.narrator_vocal_cadence))
    ) {
        story.narrator_vocal_cadence = synthesizeVoiceDesignProfile(
            { name: 'Narrator' },
            'Narrator',
            audioStory
        );
    }
    if (typeof story.narrator_voice_seed !== 'number' || !Number.isFinite(story.narrator_voice_seed)) {
        story.narrator_voice_seed = 718281;
    }

    if (!story.character_states || typeof story.character_states !== 'object') {
        story.character_states = {};
    }
    story.character_states = repairCharacterStates(story.character_states, story.cast);
    for (const state of Object.values(story.character_states)) {
        if (state && typeof state === 'object') {
            delete state.goals;
            delete state.vocal_cadence;
            delete state.held_items;
            delete state.relationships_status;
        }
    }
    if (Array.isArray(story.cast)) {
        story.cast.forEach((c, cIdx) => {
            if (!c || !c.name) return;
            const isUserEditedCadence = isCastFieldLocked(story, c, 'vocal_cadence', cIdx);
            if (!isUserEditedCadence || !String(c.vocal_cadence || '').trim()) {
                c.vocal_cadence = getVoiceDescriptionForCharacter(c, audioStory);
            }
            if (typeof c.voice_seed !== 'number' || !Number.isFinite(c.voice_seed)) {
                c.voice_seed = getDeterministicVoiceSeed(c, audioStory);
            }
            const isUserEditedRefText = isCastFieldLocked(story, c, 'reference_text', cIdx);
            if (!isUserEditedRefText) {
                const interviewSrc = c.details?.deep_profile || '';
                if (isLegacyInterviewSample(c.voice_sample, interviewSrc)) {
                    c.voice_sample = spokenSample(interviewSrc);
                }
                const derivedRef = extractPersonalizedReferenceTextFromInterview(interviewSrc, {
                    characterName: c.name
                });
                if (derivedRef) {
                    c.reference_text = derivedRef;
                } else if (c.reference_text) {
                    delete c.reference_text;
                }
            } else if (c.reference_text) {
                const sanitizedRef = sanitizeVoiceReferenceText(c.reference_text);
                if (sanitizedRef) c.reference_text = sanitizedRef;
            }
            if (!story.character_states![c.name]) {
                story.character_states![c.name] = {
                    name: c.name,
                    role: c.role || 'Character',
                    physical_state: 'Standard active condition',
                    emotional_state: c.core_flaw || 'Baseline tension',
                    unresolved_tension: c.core_flaw || '',
                    location: 'Active scene'
                };
            }
        });
    }

    if (!story.target_word_count) {
        story.target_word_count = 80000;
    }
    if (!story.book_type) {
        story.book_type = 'popular';
    }
    if (!story.length_control || typeof story.length_control !== 'object') {
        story.length_control = { sequences: {} };
    }

    if (!story.generation_ranges || !story.generation_ranges.scenes_per_sequence) {
        story.generation_ranges = {
            scenes_per_sequence: {
                min: 3,
                max: 10,
                justification: 'Calibrated for Popular novel format (80,000 words).'
            }
        };
    }

    const hasDraftedProse = Object.values(story.prose || {}).some((p) => {
        if (!p) return false;
        const txt =
            typeof p === 'string'
                ? p
                : (p as { final?: string; text?: string; draft?: string; prose?: string }).final ||
                  (p as { final?: string; text?: string; draft?: string; prose?: string }).text ||
                  (p as { final?: string; text?: string; draft?: string; prose?: string }).draft ||
                  (p as { final?: string; text?: string; draft?: string; prose?: string }).prose ||
                  '';
        return typeof txt === 'string' && txt.trim().length > 0;
    });
    const legacyEventLog = Array.isArray(story.event_log) ? story.event_log : [];
    story.story_memory = ensureStoryMemory(story.story_memory);
    if (!hasDraftedProse && legacyEventLog.length === 0) {
        if (story.story_so_far) {
            story.story_so_far = '';
        }
        story.story_memory = createEmptyStoryMemory();
    } else if (
        hasDraftedProse &&
        story.story_so_far &&
        Object.keys(story.story_memory.acts).length === 0 &&
        Object.keys(story.story_memory.sequences).length === 0 &&
        Object.keys(story.story_memory.scenes).length === 0
    ) {
        const cleanedLegacy = sanitizeScenePlotDelta(story.story_so_far);
        if (cleanedLegacy) {
            story.story_memory.manualBaseText = cleanedLegacy;
            story.story_so_far = cleanedLegacy;
        }
    }

    // Backfill story_memory.scenes from legacy event_log when story_memory.scenes is empty
    if (Object.keys(story.story_memory.scenes).length === 0 && legacyEventLog.length > 0) {
        const backfilledScenes: Record<string, StoryMemorySceneEntry> = {};
        legacyEventLog.forEach((rawEv, idx) => {
            if (!rawEv || typeof rawEv !== 'object') return;
            const ev = rawEv as Record<string, unknown>;
            const synopsis = String(
                ev.summary || (Array.isArray(ev.key_events) ? ev.key_events.join(' ') : '') || ''
            ).trim();
            if (!synopsis) return;

            let seqIdx = 0;
            let sceneIdx = idx;
            let sceneNumber = `1.${idx + 1}`;
            const rawSceneId = typeof ev.scene_id === 'string' ? ev.scene_id.trim() : '';
            const dotMatch = /^(\d+)\.(\d+)$/.exec(rawSceneId);
            const dashMatch = /^(\d+)-(\d+)$/.exec(rawSceneId);
            if (dotMatch) {
                const seqNum = Math.max(1, Number(dotMatch[1]));
                const scNum = Math.max(1, Number(dotMatch[2]));
                seqIdx = seqNum - 1;
                sceneIdx = scNum - 1;
                sceneNumber = `${seqNum}.${scNum}`;
            } else if (dashMatch) {
                seqIdx = Number(dashMatch[1]);
                sceneIdx = Number(dashMatch[2]);
                sceneNumber = `${seqIdx + 1}.${sceneIdx + 1}`;
            } else if (typeof ev.sequence === 'number' && typeof ev.scene === 'number') {
                seqIdx = Math.max(0, ev.sequence);
                sceneIdx = Math.max(0, ev.scene);
                sceneNumber = `${seqIdx + 1}.${sceneIdx + 1}`;
            }

            const key = `${seqIdx}-${sceneIdx}`;
            const sceneList = Array.isArray(story.scenes?.[String(seqIdx)])
                ? (story.scenes?.[String(seqIdx)] as Array<Record<string, unknown>>)
                : [];
            const matchingScene = sceneList[sceneIdx];
            const title =
                typeof matchingScene?.title === 'string' && matchingScene.title.trim()
                    ? matchingScene.title.trim()
                    : `Scene ${sceneNumber}`;
            const updatedAt = typeof ev.timestamp === 'number' ? ev.timestamp : Date.now();

            backfilledScenes[key] = {
                key,
                seqIdx,
                sceneIdx,
                sceneNumber,
                title,
                synopsis,
                updatedAt
            };
        });
        story.story_memory = {
            ...story.story_memory,
            scenes: backfilledScenes
        };
    }

    delete story.knowledge_graph;
    delete story.event_log;
    delete (story as Record<string, unknown>).graph_edges;

    if (!Array.isArray(story.slop_allowlist)) {
        story.slop_allowlist = [];
    } else {
        story.slop_allowlist = Array.from(
            new Set(story.slop_allowlist.map((x) => String(x || '').trim()).filter(Boolean))
        );
    }
    if (story.editorial_harness && typeof story.editorial_harness === 'object') {
        story.editorial_harness.customConstitutionOverrides = normalizeIntentionalOverrides(
            story.editorial_harness.customConstitutionOverrides ||
                story.editorial_harness.constitution?.intentionalOverrides ||
                story.editorial_harness.novelignore
        );
        if (
            story.editorial_harness.constitution &&
            typeof story.editorial_harness.constitution === 'object'
        ) {
            story.editorial_harness.constitution.intentionalOverrides =
                normalizeIntentionalOverrides(
                    story.editorial_harness.constitution.intentionalOverrides
                );
        }
        if (story.editorial_harness.novelignore) {
            story.editorial_harness.novelignore = normalizeIntentionalOverrides(
                story.editorial_harness.novelignore
            );
        }
    }

    // Series fields are optional: a story without them is left exactly as it was.
    normalizeSeriesFields(story as Record<string, unknown>);
    normalizeSerialFields(story as Record<string, unknown>);

    const hasLegacyOpinions =
        Array.isArray(story.continuity_ledger) &&
        story.continuity_ledger.some(
            (e) =>
                e &&
                typeof e === 'object' &&
                String((e as Record<string, unknown>).category || '').trim().toLowerCase() ===
                    'opinion'
        );
    if (
        (story.epistemic_graph && typeof story.epistemic_graph === 'object') ||
        hasLegacyOpinions
    ) {
        story.epistemic_graph = ensureEpistemicGraph(story as unknown as ContinuityStoryState);
    }
    if (hasLegacyOpinions && Array.isArray(story.continuity_ledger)) {
        story.continuity_ledger = story.continuity_ledger.filter(
            (e) =>
                !e ||
                typeof e !== 'object' ||
                String((e as Record<string, unknown>).category || '').trim().toLowerCase() !==
                    'opinion'
        );
    }

    return story as unknown as TStory;
}

function deduplicateAliasCastMembers(story: MigratedStory): {
    nameRemap: Map<string, string>;
    idRemap: Map<string, string>;
} {
    const nameRemap = new Map<string, string>();
    const idRemap = new Map<string, string>();
    if (!Array.isArray(story.cast) || story.cast.length < 2) {
        return { nameRemap, idRemap };
    }

    const deduped: MigrationCastMember[] = [];
    for (const member of story.cast) {
        if (!member || !member.name) {
            if (member) deduped.push(member);
            continue;
        }
        const canonical = findCastMember(member.name, deduped);
        if (!canonical) {
            deduped.push(member);
            continue;
        }

        const canonName = String(canonical.name || '').trim();
        const dupName = String(member.name || '').trim();
        const aliasSet = new Set<string>(
            Array.isArray(canonical.aliases)
                ? canonical.aliases.map((a) => String(a || '').trim()).filter(Boolean)
                : []
        );
        if (dupName && dupName.toLowerCase() !== canonName.toLowerCase()) {
            aliasSet.add(dupName);
        }
        if (Array.isArray(member.aliases)) {
            member.aliases.forEach((a) => {
                const clean = String(a || '').trim();
                if (clean && clean.toLowerCase() !== canonName.toLowerCase()) {
                    aliasSet.add(clean);
                }
            });
        }
        if (aliasSet.size > 0) {
            canonical.aliases = Array.from(aliasSet);
        }

        const dupHistory = String(member.details?.history || '').trim();
        if (dupHistory && !String(canonical.details?.history || '').trim()) {
            canonical.details = { ...(canonical.details || {}), history: dupHistory };
        }

        const dupEvents = (member as Record<string, unknown>).story_events;
        const canonEvents = (canonical as Record<string, unknown>).story_events;
        if (
            Array.isArray(dupEvents) &&
            dupEvents.length > 0 &&
            (!Array.isArray(canonEvents) || canonEvents.length === 0)
        ) {
            (canonical as Record<string, unknown>).story_events = [...dupEvents];
        }

        if (dupName && dupName.toLowerCase() !== canonName.toLowerCase()) {
            nameRemap.set(dupName.toLowerCase(), canonName);
        }
        const canonId = normalizeEntityId(canonical.id || canonName);
        const dupId = normalizeEntityId(member.id || dupName);
        const dupNameId = normalizeEntityId(dupName);
        if (dupId && dupId !== canonId) idRemap.set(dupId, canonId);
        if (dupNameId && dupNameId !== canonId) idRemap.set(dupNameId, canonId);
    }

    story.cast = deduped;

    if (nameRemap.size > 0 && story.character_states && typeof story.character_states === 'object') {
        for (const [key, state] of Object.entries(story.character_states)) {
            const mapped = nameRemap.get(key.trim().toLowerCase());
            if (!mapped || !state || typeof state !== 'object') continue;
            const existing = story.character_states[mapped];
            if (!existing || typeof existing !== 'object') {
                story.character_states[mapped] = { ...state, name: mapped };
            } else {
                for (const [field, val] of Object.entries(state)) {
                    if (field === 'name') continue;
                    if (
                        (existing[field] === undefined || existing[field] === '') &&
                        val !== undefined &&
                        val !== ''
                    ) {
                        existing[field] = val;
                    }
                }
            }
            delete story.character_states[key];
        }
    }

    return { nameRemap, idRemap };
}

function isNullishTension(val: unknown): boolean {
    if (val === null || val === undefined) return true;
    const trimmed = String(val).trim();
    return trimmed.length === 0 || /^(?:none|null|n\/a|resolved)$/i.test(trimmed);
}

function parseValidTrustLevel(val: unknown): number | undefined {
    if (val === null || val === undefined) return undefined;
    if (typeof val === 'string' && val.trim().length === 0) return undefined;
    const num = Number(val);
    return Number.isFinite(num) ? num : undefined;
}

function cleanupLegacyRelationships(story: MigratedStory): void {
    const rels = story.relationships;
    const cast = Array.isArray(story.cast) ? story.cast : [];
    if (!rels || typeof rels !== 'object' || Array.isArray(rels) || cast.length === 0) return;

    const cleaned: Record<string, Record<string, unknown>> = {};

    const mergeEntry = (key: string, entry: Record<string, unknown>) => {
        const entryHistory = Array.isArray(entry.history) ? entry.history : [];
        const entryTrust = parseValidTrustLevel(entry.trust_level);
        const entryTension = isNullishTension(entry.hidden_tension)
            ? undefined
            : String(entry.hidden_tension).trim();

        const existing = cleaned[key];
        if (!existing) {
            const copy: Record<string, unknown> = {
                ...entry,
                history: [...entryHistory]
            };
            if (entryTrust !== undefined) copy.trust_level = entryTrust;
            else delete copy.trust_level;
            if (entryTension !== undefined) copy.hidden_tension = entryTension;
            else delete copy.hidden_tension;
            cleaned[key] = copy;
            return;
        }

        const existingHistory = Array.isArray(existing.history) ? existing.history : [];
        existing.history = [...existingHistory, ...entryHistory];
        if (!String(existing.current || '').trim() && String(entry.current || '').trim()) {
            existing.current = entry.current;
        }
        const existingTrust = parseValidTrustLevel(existing.trust_level);
        if (existingTrust === undefined && entryTrust !== undefined) {
            existing.trust_level = entryTrust;
        }
        if (isNullishTension(existing.hidden_tension)) {
            if (entryTension !== undefined) existing.hidden_tension = entryTension;
            else delete existing.hidden_tension;
        }
    };

    for (const [relKey, rawEntry] of Object.entries(
        rels as Record<string, Record<string, unknown>>
    )) {
        if (!rawEntry || typeof rawEntry !== 'object') {
            cleaned[relKey] = rawEntry;
            continue;
        }
        const parts = relKey.split('->');
        const hasArrow = parts.length >= 2;
        if (!hasArrow && !rawEntry.from && !rawEntry.to) {
            cleaned[relKey] = rawEntry;
            continue;
        }
        const rawFrom = hasArrow ? parts[0].trim() : String(rawEntry.from || '').trim();
        const rawTo = hasArrow
            ? parts.slice(1).join('->').trim()
            : String(rawEntry.to || '').trim();
        if (!rawFrom || !rawTo) continue;

        const { from: resolvedFroms, to: resolvedTos } = resolveRelationshipEndpoints(
            rawFrom,
            rawTo,
            cast
        );
        if (resolvedFroms.length === 0 || resolvedTos.length === 0) continue;

        for (const cFrom of resolvedFroms) {
            for (const cTo of resolvedTos) {
                if (cFrom === cTo) continue;
                mergeEntry(`${cFrom}->${cTo}`, rawEntry);
            }
        }
    }

    story.relationships = cleaned;
}

function remapSceneCharactersPresent(
    story: MigratedStory,
    nameRemap: Map<string, string>
): void {
    if (nameRemap.size === 0) return;
    const remapList = (list: unknown): unknown => {
        if (!Array.isArray(list)) return list;
        const seen = new Set<string>();
        const out: string[] = [];
        for (const item of list) {
            const raw = String(item || '').trim();
            if (!raw) continue;
            const mapped = nameRemap.get(raw.toLowerCase()) || raw;
            const key = mapped.toLowerCase();
            if (!seen.has(key)) {
                seen.add(key);
                out.push(mapped);
            }
        }
        return out;
    };

    const updateScene = (sc: unknown) => {
        if (!sc || typeof sc !== 'object') return;
        const rec = sc as Record<string, unknown>;
        if (Array.isArray(rec.characters_present)) {
            rec.characters_present = remapList(rec.characters_present);
        }
    };

    if (Array.isArray(story.sequences)) {
        story.sequences.forEach((seq) => {
            if (Array.isArray(seq?.scenes)) seq.scenes.forEach(updateScene);
        });
    }
    if (story.scenes && typeof story.scenes === 'object') {
        Object.values(story.scenes).forEach((list) => {
            if (Array.isArray(list)) list.forEach(updateScene);
        });
    }
    if (Array.isArray((story as Record<string, unknown>).bridge_scenes)) {
        ((story as Record<string, unknown>).bridge_scenes as unknown[]).forEach(updateScene);
    }
}

function remapEpistemicGraphReferences(
    story: MigratedStory,
    idRemap: Map<string, string>
): void {
    if (idRemap.size === 0 || !story.epistemic_graph || typeof story.epistemic_graph !== 'object') {
        return;
    }
    const graph = story.epistemic_graph as Record<string, unknown>;
    const remapId = (val: unknown): unknown => {
        if (typeof val !== 'string') return val;
        return idRemap.get(val) || idRemap.get(normalizeEntityId(val)) || val;
    };

    if (graph.entities && typeof graph.entities === 'object') {
        const entities = graph.entities as Record<string, unknown>;
        for (const entityKey of Object.keys(entities)) {
            if (idRemap.has(entityKey) || idRemap.has(normalizeEntityId(entityKey))) {
                delete entities[entityKey];
            }
        }
    }
    if (graph.propositions && typeof graph.propositions === 'object') {
        Object.values(graph.propositions as Record<string, Record<string, unknown>>).forEach(
            (prop) => {
                if (!prop || typeof prop !== 'object') return;
                if (prop.subject_id) prop.subject_id = String(remapId(prop.subject_id));
                if (prop.object_id) prop.object_id = String(remapId(prop.object_id));
            }
        );
    }
    if (Array.isArray(graph.holds_belief_edges)) {
        graph.holds_belief_edges.forEach((edge: Record<string, unknown>) => {
            if (!edge || typeof edge !== 'object') return;
            if (edge.holder_id) edge.holder_id = String(remapId(edge.holder_id));
            if (edge.source_agent_id) edge.source_agent_id = remapId(edge.source_agent_id);
        });
    }
    if (Array.isArray(graph.second_order_edges)) {
        graph.second_order_edges.forEach((edge: Record<string, unknown>) => {
            if (!edge || typeof edge !== 'object') return;
            if (edge.observer_id) edge.observer_id = String(remapId(edge.observer_id));
            if (edge.target_agent_id) edge.target_agent_id = String(remapId(edge.target_agent_id));
        });
    }
}
