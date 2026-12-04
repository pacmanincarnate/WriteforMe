/**
 * @module domain/lifecycle/migration
 * Legacy chapter-to-8-sequence story migration and schema/voice/blueprint hydration pass.
 */

import type { Act, CastMember, Sequence, Story, StoryMemory, StoryMemorySceneEntry } from '@/types';
import { consolidateCastMember, isCastFieldLocked } from '@/domain/cast';
import { moveSheetOutOfInterview } from '@/domain/imports';
import type { AudioStoryLike } from '@/domain/audio';
import {
    createEmptyStoryMemory,
    ensureStoryMemory,
    sanitizeScenePlotDelta
} from '@/domain/continuity';
import {
    SEQUENCE_DEFAULT_FUNCTIONS,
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

/** Migrates legacy chaptered or partial stories into normalized 8-sequence schema and voice profiles. */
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
    if (Object.keys(nextUserEdited).length > 0 || story.user_edited) {
        story.user_edited = nextUserEdited;
    }

    // 3. Fold legacy `narrator_voice_profile` -> `narrator_vocal_cadence`
    const legacyNarratorVoice = (story as Record<string, unknown>).narrator_voice_profile;
    if (typeof legacyNarratorVoice === 'string' && legacyNarratorVoice.trim() && !story.narrator_vocal_cadence) {
        story.narrator_vocal_cadence = legacyNarratorVoice.trim();
    }
    delete (story as Record<string, unknown>).narrator_voice_profile;

    story.continuity_ledger = Array.isArray(story.continuity_ledger)
        ? story.continuity_ledger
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
                const defaultFunc = SEQUENCE_DEFAULT_FUNCTIONS[seqIdx % 8] || `Sequence ${seqNumber}`;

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
        story.sequences = normalizeSequences(story.sequences) as Sequence[];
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

    return story as unknown as TStory;
}
