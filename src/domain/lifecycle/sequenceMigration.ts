/**
 * @module domain/lifecycle/sequenceMigration
 * Load-time story migration into canonical sequence schema, voice profiles, and epistemic graph.
 */

import type { Sequence } from '@/types';
import { consolidateCastMember, isCastFieldLocked } from '@/domain/cast';
import { moveSheetOutOfInterview } from '@/domain/imports';
import {
    extractPersonalizedReferenceTextFromInterview,
    getDeterministicVoiceSeed,
    getVoiceDescriptionForCharacter,
    isLegacyInterviewSample,
    isValidVoiceDesignProfile,
    sanitizeVoiceReferenceText,
    spokenSample,
    synthesizeVoiceDesignProfile,
    type AudioStoryLike
} from '@/domain/audio';
import {
    classifyFactPersistence,
    createEmptyStoryMemory,
    ensureEpistemicGraph,
    ensureStoryMemory,
    sanitizeScenePlotDelta,
    type ContinuityStoryState
} from '@/domain/continuity';
import { repairCharacterStates } from '@/domain/continuity/characterStates';
import { migrateLegacyStoryToUnifiedMemory, type LegacyMigratableStory } from '@/domain/memory';
import { migrateLoreTitles } from '@/domain/lore';
import { normalizeSerialFields } from '@/domain/serial';
import { normalizeSeriesFields } from '@/domain/series/plan';
import {
    formOf,
    normalizeIntentionalOverrides,
    normalizeSceneBlueprint,
    normalizeSequences,
    parseActNumber
} from '@/domain/story';
import { backfillLegacyEventLogToMemory, migrateLegacyChaptersToSequences } from './legacyChapterMigration';
import {
    cleanupLegacyRelationships,
    deduplicateAliasCastMembers,
    remapEpistemicGraphReferences,
    remapSceneCharactersPresent,
    type MigratedStory,
    type MigrationCastMember
} from './migrationCastAndLinks';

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

    migrateLegacyChaptersToSequences(story);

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
        (!isUserEditedNarrator && !isValidVoiceDesignProfile(story.narrator_vocal_cadence))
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

    backfillLegacyEventLogToMemory(story, legacyEventLog);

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

    migrateLegacyStoryToUnifiedMemory(story as unknown as LegacyMigratableStory);

    return story as unknown as TStory;
}
